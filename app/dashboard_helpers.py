"""Data-loading, validation, and formatting helpers for the SatGuard Streamlit dashboard.

This module keeps the dashboard as a thin presentation/exploration layer by
reusing ``satguard.data`` and ``satguard.inference`` without duplicating
preprocessing, windowing, scoring, or thresholding logic.
"""

from __future__ import annotations

from dataclasses import dataclass
import io
import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from satguard.data.ingest import DataIngestionError, load_label_records
from satguard.data.preprocess import _validate_2d_finite
from satguard.inference import (
    AnomalyInterval,
    BatchInferenceResult,
    score_channel_from_run,
)

DEFAULT_RUNS_ROOT = Path("artifacts/runs")
DEFAULT_DATA_ROOT = Path("data/raw/smap_msl")


@dataclass(frozen=True)
class RunMetadata:
    """Parsed metadata and saved evaluation summary for a valid experiment run."""

    run_id: str
    run_dir: Path
    model_type: str
    timestamp_utc: str | None
    dataset_name: str | None
    dataset_root: str | None
    is_synthetic: bool
    channel_ids: tuple[str, ...]
    config: dict[str, Any]
    aggregate_metrics: dict[str, Any] | None
    channel_records: dict[str, dict[str, Any]]


@dataclass(frozen=True)
class RunDiscoveryResult:
    """Result of scanning a runs root for valid and incomplete run directories."""

    runs_root: Path
    valid_runs: tuple[RunMetadata, ...]
    incomplete_runs: tuple[tuple[str, str], ...]


@dataclass(frozen=True)
class LoadedTelemetry:
    """Validated 2D telemetry array with explicit provenance metadata."""

    telemetry: np.ndarray
    source_label: str
    is_uploaded: bool

    @property
    def n_timesteps(self) -> int:
        return int(self.telemetry.shape[0])

    @property
    def n_features(self) -> int:
        return int(self.telemetry.shape[1])


@dataclass(frozen=True)
class LoadedGroundTruth:
    """Validated ground-truth anomaly intervals matching a loaded telemetry sequence."""

    intervals: tuple[tuple[int, int], ...]
    classes: tuple[str, ...]
    num_values: int
    source_path: Path


def discover_runs(runs_root: str | Path = DEFAULT_RUNS_ROOT) -> RunDiscoveryResult:
    """Scan ``runs_root`` for valid runs and report incomplete run directories."""
    root = Path(runs_root)
    if not root.is_dir():
        return RunDiscoveryResult(runs_root=root, valid_runs=(), incomplete_runs=())

    root_resolved = root.resolve()
    valid_runs: list[RunMetadata] = []
    incomplete_runs: list[tuple[str, str]] = []

    for entry in sorted(root.iterdir(), key=lambda p: p.name):
        if not entry.is_dir():
            continue
        resolved_entry = entry.resolve()
        if resolved_entry == root_resolved or not resolved_entry.is_relative_to(root_resolved):
            incomplete_runs.append((entry.name, "Run directory escapes runs_root."))
            continue

        summary_path = entry / "run_summary.json"
        if not summary_path.is_file():
            incomplete_runs.append((entry.name, "Missing run_summary.json."))
            continue

        try:
            payload = json.loads(summary_path.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            incomplete_runs.append((entry.name, f"Invalid run_summary.json: {exc}"))
            continue

        if not isinstance(payload, dict):
            incomplete_runs.append((entry.name, "run_summary.json must be a JSON object."))
            continue

        config = payload.get("config")
        channels = payload.get("channels")
        if not isinstance(config, dict) or not isinstance(channels, list):
            incomplete_runs.append(
                (entry.name, "run_summary.json missing 'config' object or 'channels' list.")
            )
            continue

        model_type = str(config.get("model_type", "unknown"))
        dataset_info = payload.get("dataset")
        if not isinstance(dataset_info, dict):
            dataset_info = {}

        dataset_name = (
            str(dataset_info["dataset_name"])
            if dataset_info.get("dataset_name") is not None
            else (
                str(config["dataset_name"])
                if config.get("dataset_name") is not None
                else None
            )
        )
        dataset_root = (
            str(dataset_info["dataset_root"])
            if dataset_info.get("dataset_root") is not None
            else None
        )
        is_synthetic = bool(dataset_info.get("synthetic", False)) or (
            dataset_name is not None and "synthetic" in dataset_name.lower()
        )

        channel_ids: list[str] = []
        channel_records: dict[str, dict[str, Any]] = {}
        for rec in channels:
            if isinstance(rec, dict) and rec.get("channel_id") is not None:
                cid = str(rec["channel_id"])
                if cid not in channel_records:
                    channel_ids.append(cid)
                    channel_records[cid] = rec

        if not channel_ids:
            incomplete_runs.append((entry.name, "run_summary.json contains no channels."))
            continue

        agg = payload.get("aggregate_metrics")
        valid_runs.append(
            RunMetadata(
                run_id=entry.name,
                run_dir=entry,
                model_type=model_type,
                timestamp_utc=(
                    str(payload["timestamp_utc"])
                    if payload.get("timestamp_utc") is not None
                    else None
                ),
                dataset_name=dataset_name,
                dataset_root=dataset_root,
                is_synthetic=is_synthetic,
                channel_ids=tuple(channel_ids),
                config=config,
                aggregate_metrics=agg if isinstance(agg, dict) else None,
                channel_records=channel_records,
            )
        )

    return RunDiscoveryResult(
        runs_root=root,
        valid_runs=tuple(valid_runs),
        incomplete_runs=tuple(incomplete_runs),
    )


def _resolve_dataset_root(
    run_meta: RunMetadata,
    data_root: str | Path | None = None,
) -> Path | None:
    """Resolve the raw dataset root for a non-synthetic run."""
    if data_root is not None:
        return Path(data_root)
    if run_meta.dataset_root:
        candidate = Path(run_meta.dataset_root)
        if candidate.is_dir():
            return candidate
    if DEFAULT_DATA_ROOT.is_dir():
        return DEFAULT_DATA_ROOT
    return None


def load_channel_telemetry_from_dataset(
    run_meta: RunMetadata,
    channel_id: str,
    data_root: str | Path | None = None,
) -> tuple[LoadedTelemetry | None, str | None]:
    """Load held-out test telemetry ``.npy`` for ``channel_id`` if available.

    Returns ``(loaded_telemetry, status_message)``. Synthetic runs do not have
    raw test arrays on disk and return ``(None, reason)``.
    """
    if run_meta.is_synthetic:
        return (
            None,
            "Synthetic run does not include raw telemetry files on disk. "
            "Upload a .npy or .csv file to run inference.",
        )

    resolved_root = _resolve_dataset_root(run_meta, data_root=data_root)
    if resolved_root is None:
        return (
            None,
            "Raw dataset directory is unavailable on disk. "
            "Upload a .npy or .csv telemetry file to run inference.",
        )

    test_path = resolved_root / "test" / f"{channel_id}.npy"
    if not test_path.is_file():
        return (
            None,
            f"Test telemetry file not found at {test_path}. "
            "Upload a .npy or .csv telemetry file to run inference.",
        )

    try:
        raw_arr = np.load(test_path, allow_pickle=False)
        arr = _validate_2d_finite(raw_arr, name=f"{channel_id}.test")
    except (OSError, ValueError, TypeError) as exc:
        return None, f"Failed to load test telemetry from {test_path}: {exc}"

    return (
        LoadedTelemetry(
            telemetry=arr,
            source_label=f"Dataset test split ({test_path})",
            is_uploaded=False,
        ),
        None,
    )


def parse_uploaded_telemetry(file_bytes: bytes, filename: str) -> LoadedTelemetry:
    """Parse and validate an uploaded ``.npy`` or ``.csv`` telemetry file."""
    if not file_bytes:
        raise ValueError("Uploaded file is empty.")

    suffix = Path(filename).suffix.lower()
    if suffix == ".npy":
        try:
            raw_arr = np.load(io.BytesIO(file_bytes), allow_pickle=False)
        except Exception as exc:
            raise ValueError(f"Failed to read .npy file {filename!r}: {exc}") from exc
        arr = _validate_2d_finite(raw_arr, name=filename)
    elif suffix == ".csv":
        try:
            df = pd.read_csv(io.BytesIO(file_bytes))
        except Exception as exc:
            raise ValueError(f"Failed to parse .csv file {filename!r}: {exc}") from exc
        if df.empty:
            raise ValueError(f"Uploaded CSV file {filename!r} contains no rows.")
        try:
            numeric_df = df.astype(np.float64)
        except (ValueError, TypeError) as exc:
            raise ValueError(
                f"Uploaded CSV file {filename!r} must contain only numeric columns: {exc}"
            ) from exc
        arr = _validate_2d_finite(numeric_df.to_numpy(dtype=np.float64), name=filename)
    else:
        raise ValueError(
            f"Unsupported file extension {suffix!r} for {filename!r}; expected .npy or .csv."
        )

    return LoadedTelemetry(
        telemetry=arr,
        source_label=f"Uploaded file ({filename})",
        is_uploaded=True,
    )


def load_channel_ground_truth(
    run_meta: RunMetadata,
    channel_id: str,
    telemetry_length: int,
    data_root: str | Path | None = None,
    is_uploaded: bool = False,
) -> tuple[LoadedGroundTruth | None, str | None]:
    """Load ground-truth intervals only when a valid matching label source exists."""
    if is_uploaded:
        return (
            None,
            "Ground-truth labels are not shown for uploaded telemetry.",
        )
    if run_meta.is_synthetic:
        return (
            None,
            "Ground-truth labels are unavailable for synthetic runs without raw label files.",
        )

    resolved_root = _resolve_dataset_root(run_meta, data_root=data_root)
    if resolved_root is None:
        return None, "Ground-truth labels unavailable (dataset directory not found)."

    labels_path = resolved_root / "labeled_anomalies.csv"
    if not labels_path.is_file():
        return None, f"Ground-truth labels unavailable ({labels_path} not found)."

    try:
        records = load_label_records(labels_path)
    except DataIngestionError as exc:
        return None, f"Failed to read ground-truth labels: {exc}"

    channel_record = run_meta.channel_records.get(channel_id, {})
    expected_spacecraft = channel_record.get("spacecraft")

    matches = [
        rec
        for rec in records
        if rec.channel_id == channel_id
        and (expected_spacecraft is None or rec.spacecraft == expected_spacecraft)
    ]
    if not matches:
        return None, f"No matching ground-truth label record found for channel {channel_id!r}."
    if len(matches) > 1:
        return (
            None,
            f"Multiple ambiguous ground-truth records found for channel {channel_id!r}; labels hidden.",
        )

    record = matches[0]
    if record.num_values != telemetry_length:
        return (
            None,
            f"Ground-truth label length ({record.num_values}) does not match "
            f"telemetry length ({telemetry_length}); labels hidden.",
        )

    return (
        LoadedGroundTruth(
            intervals=record.anomaly_sequences,
            classes=record.anomaly_classes,
            num_values=record.num_values,
            source_path=labels_path,
        ),
        None,
    )


def run_dashboard_inference(
    run_dir: Path,
    channel_id: str,
    telemetry: np.ndarray,
    merge_gap_steps: int = 0,
    min_interval_steps: int = 1,
) -> BatchInferenceResult:
    """Run batch inference directly via ``satguard.inference.score_channel_from_run``."""
    return score_channel_from_run(
        run_dir=run_dir,
        channel_id=channel_id,
        telemetry=telemetry,
        merge_gap_steps=merge_gap_steps,
        min_interval_steps=min_interval_steps,
    )


def intervals_to_dataframe(result: BatchInferenceResult) -> pd.DataFrame:
    """Format detected ``AnomalyInterval`` objects into a display DataFrame."""
    rows: list[dict[str, Any]] = []
    for idx, interval in enumerate(result.intervals):
        top_feature: str | None = None
        if interval.channel_scores:
            best_idx = int(np.argmax(interval.channel_scores))
            top_feature = f"feature_{best_idx} ({interval.channel_scores[best_idx]:.4f})"
        rows.append(
            {
                "interval_id": idx + 1,
                "start_idx": interval.start_idx,
                "end_idx": interval.end_idx,
                "duration_steps": interval.duration_steps,
                "max_score": round(interval.max_score, 6),
                "mean_score": round(interval.mean_score, 6),
                "threshold": round(interval.threshold, 6),
                "n_anomalous_windows": interval.n_anomalous_windows,
                "top_contributing_feature": top_feature if top_feature is not None else "N/A",
            }
        )
    return pd.DataFrame(rows)


def format_interval_channel_evidence(interval: AnomalyInterval) -> pd.DataFrame | None:
    """Return sorted per-feature score contributions for ``interval``, or ``None``."""
    if interval.channel_scores is None:
        return None
    rows = [
        {
            "feature_idx": idx,
            "feature_name": f"feature_{idx}",
            "score": float(score),
        }
        for idx, score in enumerate(interval.channel_scores)
    ]
    df = pd.DataFrame(rows)
    if df.empty:
        return df
    return df.sort_values(by="score", ascending=False, kind="mergesort").reset_index(drop=True)
