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
    subset: str | None = None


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
        subset = (
            str(config["subset"])
            if (not is_synthetic and config.get("subset") is not None)
            else None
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
                subset=subset,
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


VALID_CHANNEL_STATUS_FILTERS = ("all", "missed_events", "false_alarms")

INTERVAL_CSV_COLUMNS = [
    "run_id",
    "model_type",
    "channel_id",
    "dataset_name",
    "is_synthetic",
    "threshold_method",
    "merge_gap_steps",
    "min_interval_steps",
    "interval_id",
    "start_idx",
    "end_idx",
    "duration_steps",
    "max_score",
    "mean_score",
    "threshold",
    "n_anomalous_windows",
    "top_contributing_feature",
]


def filter_runs(
    runs: tuple[RunMetadata, ...] | list[RunMetadata],
    model_types: set[str] | tuple[str, ...] | list[str] | None = None,
    subsets: set[str] | tuple[str, ...] | list[str] | None = None,
    include_synthetic: bool = True,
) -> tuple[RunMetadata, ...]:
    """Filter discovered runs by model type, dataset subset, and synthetic flag."""
    allowed_models = set(model_types) if model_types else None
    allowed_subsets = set(subsets) if subsets else None
    filtered: list[RunMetadata] = []
    for run in runs:
        if not include_synthetic and run.is_synthetic:
            continue
        if allowed_models is not None and run.model_type not in allowed_models:
            continue
        if allowed_subsets is not None and run.subset not in allowed_subsets:
            continue
        filtered.append(run)
    return tuple(filtered)


def filter_channels(
    run_meta: RunMetadata,
    search_query: str = "",
    status_filter: str = "all",
) -> tuple[str, ...]:
    """Filter ``run_meta.channel_ids`` by substring and saved evaluation status."""
    if status_filter not in VALID_CHANNEL_STATUS_FILTERS:
        raise ValueError(
            f"Unknown channel status_filter {status_filter!r}; "
            f"expected one of {VALID_CHANNEL_STATUS_FILTERS}."
        )
    query = search_query.strip().lower()
    matched: list[str] = []
    for cid in run_meta.channel_ids:
        if query and query not in cid.lower():
            continue
        if status_filter == "all":
            matched.append(cid)
            continue
        eval_rec = run_meta.channel_records.get(cid, {}).get("evaluation")
        if not isinstance(eval_rec, dict):
            continue
        if status_filter == "missed_events":
            detected = eval_rec.get("detected_events")
            total = eval_rec.get("total_events")
            if isinstance(detected, (int, float)) and isinstance(total, (int, float)):
                if int(detected) < int(total):
                    matched.append(cid)
        elif status_filter == "false_alarms":
            fa_events = eval_rec.get("false_alarm_events")
            if isinstance(fa_events, (int, float)) and int(fa_events) > 0:
                matched.append(cid)
    return tuple(matched)


def check_run_comparison_compatibility(
    primary_run: RunMetadata,
    secondary_run: RunMetadata,
    channel_id: str,
    is_uploaded: bool = False,
) -> tuple[bool, str | None]:
    """Preliminary metadata check before attempting two-run comparison on ``channel_id``."""
    if secondary_run.run_id == primary_run.run_id:
        return False, "Select a different run to compare against the primary run."
    if channel_id not in secondary_run.channel_ids:
        return False, f"Run '{secondary_run.run_id}' does not include channel '{channel_id}'."
    if not is_uploaded and primary_run.is_synthetic != secondary_run.is_synthetic:
        return (
            False,
            "Cannot compare a synthetic run with a real dataset run on dataset telemetry.",
        )
    if not is_uploaded:
        p_sc = primary_run.channel_records.get(channel_id, {}).get("spacecraft")
        s_sc = secondary_run.channel_records.get(channel_id, {}).get("spacecraft")
        if p_sc is not None and s_sc is not None and str(p_sc) != str(s_sc):
            return (
                False,
                f"Spacecraft mismatch for channel '{channel_id}' ({p_sc} vs {s_sc}).",
            )
    return True, None


def validate_comparison_results(
    primary_result: BatchInferenceResult,
    secondary_result: BatchInferenceResult,
) -> tuple[bool, str | None]:
    """Verify post-inference score arrays match in length and finiteness before plotting."""
    if (
        primary_result.n_timesteps != secondary_result.n_timesteps
        or len(primary_result.timestep_scores) != len(secondary_result.timestep_scores)
    ):
        return (
            False,
            f"Score length mismatch ({primary_result.n_timesteps} vs "
            f"{secondary_result.n_timesteps} timesteps).",
        )
    if not np.all(np.isfinite(secondary_result.timestep_scores)):
        return False, "Secondary run produced non-finite timestep scores."
    return True, None


def _extract_micro_metric(run_meta: RunMetadata, key: str) -> float | None:
    if not run_meta.aggregate_metrics:
        return None
    micro = run_meta.aggregate_metrics.get("micro")
    if not isinstance(micro, dict):
        return None
    val = micro.get(key)
    if isinstance(val, (int, float)) and np.isfinite(val):
        return round(float(val), 4)
    return None


def discovered_runs_summary_dataframe(
    runs: tuple[RunMetadata, ...] | list[RunMetadata],
) -> pd.DataFrame:
    """Build a compact cross-run summary table from discovered ``RunMetadata``."""
    rows: list[dict[str, Any]] = []
    for run in runs:
        rows.append(
            {
                "run_id": run.run_id,
                "model_type": run.model_type,
                "dataset": run.dataset_name or "unknown",
                "subset": run.subset or ("synthetic" if run.is_synthetic else "unknown"),
                "synthetic": run.is_synthetic,
                "n_channels": len(run.channel_ids),
                "micro_f1": _extract_micro_metric(run, "f1"),
                "micro_event_recall": _extract_micro_metric(run, "event_recall"),
                "micro_fa_events_per_1k": _extract_micro_metric(
                    run, "false_alarm_events_per_1k_steps"
                ),
            }
        )
    return pd.DataFrame(rows)


def _comparison_row(
    role: str,
    run_meta: RunMetadata,
    result: BatchInferenceResult,
    channel_id: str,
) -> dict[str, Any]:
    eval_rec = run_meta.channel_records.get(channel_id, {}).get("evaluation")
    f1_val = None
    er_val = None
    fa_val = None
    if isinstance(eval_rec, dict):
        for src_key, target_name in (
            ("f1", "f1"),
            ("event_recall", "er"),
            ("false_alarm_events_per_1k_steps", "fa"),
        ):
            raw = eval_rec.get(src_key)
            if isinstance(raw, (int, float)) and np.isfinite(raw):
                rounded = round(float(raw), 4)
                if target_name == "f1":
                    f1_val = rounded
                elif target_name == "er":
                    er_val = rounded
                else:
                    fa_val = rounded
    return {
        "role": role,
        "run_id": run_meta.run_id,
        "model_type": run_meta.model_type,
        "threshold": round(float(result.threshold), 6),
        "threshold_method": result.threshold_method,
        "detected_intervals": len(result.intervals),
        "saved_channel_f1": f1_val,
        "saved_event_recall": er_val,
        "saved_fa_events_per_1k": fa_val,
    }


def build_comparison_summary_dataframe(
    primary_run: RunMetadata,
    primary_result: BatchInferenceResult,
    secondary_run: RunMetadata,
    secondary_result: BatchInferenceResult,
    channel_id: str,
) -> pd.DataFrame:
    """Build a side-by-side summary DataFrame for two runs on ``channel_id``."""
    return pd.DataFrame(
        [
            _comparison_row("Primary", primary_run, primary_result, channel_id),
            _comparison_row("Secondary", secondary_run, secondary_result, channel_id),
        ]
    )


def _interval_records(result: BatchInferenceResult) -> list[dict[str, Any]]:
    df = intervals_to_dataframe(result)
    if df.empty:
        return []
    return df.to_dict(orient="records")


def export_intervals_csv(
    result: BatchInferenceResult,
    run_meta: RunMetadata,
    merge_gap_steps: int = 0,
    min_interval_steps: int = 1,
) -> str:
    """Serialize detected intervals and run provenance to a deterministic CSV string."""
    records = _interval_records(result)
    if not records:
        return pd.DataFrame(columns=INTERVAL_CSV_COLUMNS).to_csv(index=False)

    enriched = [
        {
            "run_id": run_meta.run_id,
            "model_type": run_meta.model_type,
            "channel_id": result.channel_id,
            "dataset_name": run_meta.dataset_name or "unknown",
            "is_synthetic": run_meta.is_synthetic,
            "threshold_method": result.threshold_method,
            "merge_gap_steps": int(merge_gap_steps),
            "min_interval_steps": int(min_interval_steps),
            **rec,
        }
        for rec in records
    ]
    return pd.DataFrame(enriched, columns=INTERVAL_CSV_COLUMNS).to_csv(index=False)


def export_intervals_json(
    result: BatchInferenceResult,
    run_meta: RunMetadata,
    merge_gap_steps: int = 0,
    min_interval_steps: int = 1,
    comparison_result: BatchInferenceResult | None = None,
    comparison_run: RunMetadata | None = None,
) -> str:
    """Serialize detected intervals, provenance, and optional comparison to JSON."""
    payload: dict[str, Any] = {
        "provenance": {
            "run_id": run_meta.run_id,
            "model_type": run_meta.model_type,
            "channel_id": result.channel_id,
            "dataset_name": run_meta.dataset_name,
            "subset": run_meta.subset,
            "is_synthetic": run_meta.is_synthetic,
            "timestamp_utc": run_meta.timestamp_utc,
            "threshold": round(float(result.threshold), 6),
            "threshold_method": result.threshold_method,
            "window_length": int(result.window_config.window_length),
            "stride": int(result.window_config.stride),
            "label_rule": result.window_config.label_rule,
            "merge_gap_steps": int(merge_gap_steps),
            "min_interval_steps": int(min_interval_steps),
            "n_timesteps": int(result.n_timesteps),
            "n_features": int(result.n_features),
            "n_detected_intervals": len(result.intervals),
        },
        "intervals": _interval_records(result),
    }
    if comparison_result is not None and comparison_run is not None:
        payload["comparison"] = {
            "run_id": comparison_run.run_id,
            "model_type": comparison_run.model_type,
            "threshold": round(float(comparison_result.threshold), 6),
            "threshold_method": comparison_result.threshold_method,
            "n_detected_intervals": len(comparison_result.intervals),
            "intervals": _interval_records(comparison_result),
        }
    return json.dumps(payload, indent=2)
