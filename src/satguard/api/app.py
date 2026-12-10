"""FastAPI inference application for SatGuard."""

from __future__ import annotations

from collections.abc import Sequence
import csv
import json
import logging
import os
from pathlib import Path
import re
import time
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
import numpy as np

from satguard import __version__
from satguard.api.schemas import (
    AblationVariantSchema,
    DatasetChannelSummarySchema,
    DatasetChannelsResponse,
    DatasetGroundTruthResponse,
    DatasetTelemetryResponse,
    DemoScenarioResponse,
    GroundTruthIntervalSchema,
    HealthResponse,
    InvestigateRequest,
    InvestigateResponse,
    InvestigationConfigSchema,
    LeaderboardEntrySchema,
    LeaderboardSectionSchema,
    MultichannelAblationSectionSchema,
    ResearchArtifactsResponse,
    RunChannelEvaluationResponse,
    RunChannelEvaluationSchema,
    RunDatasetMetadataSchema,
    RunMetadataResponse,
    RunsListResponse,
    ScoreRequest,
    ScoreResponse,
    StreamReplayRequest,
    StreamReplayResponse,
    TelemetryUploadResponse,
    ThresholdSensitivityEntrySchema,
    ThresholdSensitivitySectionSchema,
    WindowConfigSchema,
)
from satguard.data.ingest import DataIngestionError, load_label_records
from satguard.data.preprocess import _validate_2d_finite
from satguard.data.upload import (
    MAX_UPLOAD_BYTES,
    UploadValidationError,
    parse_uploaded_telemetry,
)
from satguard.inference import (
    ArtifactValidationError,
    InvestigationConfig,
    StreamingConfig,
    StreamingTelemetrySession,
    investigate_inference_result,
    load_channel_artifacts,
    score_channel_from_run,
)
from satguard.inference.artifacts import (
    _parse_feature_indices,
    _resolve_expected_input_n_features,
    select_model_features,
)
from satguard.training.experiment import generate_synthetic_channels

logger = logging.getLogger("satguard.api")

DEFAULT_RUNS_ROOT = Path("artifacts/runs")
SATGUARD_RUNS_ROOT_ENV = "SATGUARD_RUNS_ROOT"
DEFAULT_DATA_ROOT = Path("data/raw/smap_msl")
SATGUARD_DATA_ROOT_ENV = "SATGUARD_DATA_ROOT"
DEFAULT_MANIFEST_PATH = Path("data/processed/smap_msl_manifest.json")
SATGUARD_MANIFEST_PATH_ENV = "SATGUARD_MANIFEST_PATH"
DEFAULT_CORS_ORIGINS: tuple[str, ...] = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
)
SATGUARD_CORS_ORIGINS_ENV = "SATGUARD_CORS_ORIGINS"
_SPACECRAFT_NOTE_RE = re.compile(r"spacecraft=([A-Za-z0-9_-]+)")


def _resolve_configured_path(
    override: str | Path | None,
    env_var: str,
    default: Path,
) -> Path:
    """Resolve a server-side path from an explicit override, environment variable, or default."""
    if override is not None:
        return Path(override)
    env_value = os.environ.get(env_var)
    if env_value is not None and env_value.strip():
        return Path(env_value.strip())
    return default


def _resolve_cors_origins(cors_origins: Sequence[str] | str | None) -> list[str]:
    """Resolve allowed CORS origins from an explicit override, environment variable, or default."""
    if cors_origins is None:
        raw_env = os.environ.get(SATGUARD_CORS_ORIGINS_ENV)
        if raw_env is None:
            return list(DEFAULT_CORS_ORIGINS)
        if not raw_env.strip():
            return []
        return [origin.strip() for origin in raw_env.split(",") if origin.strip()]
    if isinstance(cors_origins, str):
        return [origin.strip() for origin in cors_origins.split(",") if origin.strip()]
    return [str(origin).strip() for origin in cors_origins if str(origin).strip()]


def _validate_safe_identifier(value: str, field_name: str) -> str:
    """Reject path separators, traversal segments, and absolute path syntax."""
    if (
        not value
        or value != value.strip()
        or value in {".", ".."}
        or "/" in value
        or "\\" in value
        or "\x00" in value
        or ":" in value
        or Path(value).is_absolute()
    ):
        raise HTTPException(
            status_code=400,
            detail=(
                f"Invalid {field_name}: must be a single path-safe identifier "
                "without separators or traversal segments."
            ),
        )
    return value


def _resolve_run_dir(runs_root: Path, run_id: str) -> tuple[Path, Path]:
    """Safely resolve ``run_dir`` under ``runs_root`` and verify containment."""
    safe_run_id = _validate_safe_identifier(run_id, "run_id")
    root_resolved = runs_root.resolve()
    run_dir = (root_resolved / safe_run_id).resolve()
    if run_dir == root_resolved or not run_dir.is_relative_to(root_resolved):
        raise HTTPException(
            status_code=400,
            detail="Invalid run_id: resolved path escapes runs_root.",
        )
    return root_resolved, run_dir


def _resolve_artifact_paths(runs_root: Path, run_id: str, channel_id: str) -> Path:
    """Safely resolve ``run_dir`` under ``runs_root`` and verify containment."""
    root_resolved, run_dir = _resolve_run_dir(runs_root, run_id)
    safe_channel_id = _validate_safe_identifier(channel_id, "channel_id")

    artifacts_root = (run_dir / "artifacts").resolve()
    if not artifacts_root.is_relative_to(run_dir) or not artifacts_root.is_relative_to(root_resolved):
        raise HTTPException(
            status_code=400,
            detail="Invalid run_id: resolved artifacts directory escapes run directory.",
        )

    channel_dir = (artifacts_root / safe_channel_id).resolve()
    if (
        channel_dir == artifacts_root
        or not channel_dir.is_relative_to(artifacts_root)
        or not channel_dir.is_relative_to(run_dir)
        or not channel_dir.is_relative_to(root_resolved)
    ):
        raise HTTPException(
            status_code=400,
            detail="Invalid channel_id: resolved path escapes run artifacts directory.",
        )

    return run_dir


def _list_available_runs(runs_root: Path) -> list[str]:
    """List valid run directory names directly under ``runs_root``."""
    if not runs_root.is_dir():
        return []
    root_resolved = runs_root.resolve()
    runs: list[str] = []
    for entry in sorted(runs_root.iterdir(), key=lambda p: p.name):
        resolved_entry = entry.resolve()
        if (
            entry.is_dir()
            and resolved_entry != root_resolved
            and resolved_entry.is_relative_to(root_resolved)
            and (entry / "run_summary.json").is_file()
        ):
            runs.append(entry.name)
    return runs


def _read_run_metadata(runs_root: Path, run_id: str) -> RunMetadataResponse:
    """Load frontend-relevant metadata for ``run_id`` without exposing server paths."""
    _, run_dir = _resolve_run_dir(runs_root, run_id)
    summary_path = run_dir / "run_summary.json"
    if not run_dir.is_dir() or not summary_path.is_file():
        raise HTTPException(
            status_code=404,
            detail=f"Run not found for run_id={run_id!r}.",
        )

    try:
        payload = json.loads(summary_path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Corrupt or unreadable run metadata for run_id={run_id!r}.",
        ) from exc

    if not isinstance(payload, dict):
        raise HTTPException(
            status_code=500,
            detail=f"Corrupt run metadata for run_id={run_id!r}: expected JSON object.",
        )

    config = payload.get("config")
    channels = payload.get("channels")
    if not isinstance(config, dict) or not isinstance(channels, list):
        raise HTTPException(
            status_code=500,
            detail=f"Corrupt run metadata for run_id={run_id!r}: missing config or channels.",
        )

    for req_key in ("model_type", "window_length", "stride"):
        if req_key not in config:
            raise HTTPException(
                status_code=500,
                detail=f"Corrupt run metadata for run_id={run_id!r}: missing config.{req_key}.",
            )

    try:
        window_config = WindowConfigSchema(
            window_length=int(config["window_length"]),
            stride=int(config["stride"]),
            label_rule=str(config.get("label_rule", "overlap_any")),
        )
    except (TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Corrupt window config for run_id={run_id!r}.",
        ) from exc

    channel_ids: list[str] = []
    seen_channels: set[str] = set()
    for rec in channels:
        if isinstance(rec, dict) and rec.get("channel_id") is not None:
            cid = str(rec["channel_id"])
            if cid not in seen_channels:
                seen_channels.add(cid)
                channel_ids.append(cid)

    if not channel_ids:
        raise HTTPException(
            status_code=500,
            detail=f"Corrupt run metadata for run_id={run_id!r}: no channels recorded.",
        )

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
    is_synthetic = bool(dataset_info.get("synthetic", False)) or (
        dataset_name is not None and "synthetic" in dataset_name.lower()
    )
    raw_subset = (
        dataset_info.get("subset")
        if dataset_info.get("subset") is not None
        else config.get("subset")
    )
    subset = str(raw_subset) if (not is_synthetic and raw_subset is not None) else None

    channel_feature_counts: dict[str, int] = {}
    artifacts_root = (run_dir / "artifacts").resolve()
    if artifacts_root.is_dir() and artifacts_root.is_relative_to(run_dir):
        for cid in channel_ids:
            try:
                safe_cid = _validate_safe_identifier(cid, "channel_id")
            except HTTPException:
                continue
            scaler_path = (artifacts_root / safe_cid / "scaler.json").resolve()
            if not scaler_path.is_relative_to(artifacts_root) or not scaler_path.is_file():
                continue
            try:
                scaler_payload = json.loads(scaler_path.read_text(encoding="utf-8"))
                n_feat = scaler_payload.get("n_features")
                if isinstance(n_feat, int) and not isinstance(n_feat, bool) and n_feat >= 1:
                    channel_feature_counts[cid] = n_feat
            except (OSError, UnicodeDecodeError, json.JSONDecodeError, AttributeError):
                continue

    unique_counts = set(channel_feature_counts.values())
    n_features = next(iter(unique_counts)) if len(unique_counts) == 1 else None

    feature_indices_list: list[int] | None = None
    expected_input_n_features: int | None = None
    if n_features is not None:
        try:
            parsed_indices = _parse_feature_indices(
                payload,
                expected_n_features=n_features,
                channel_id=channel_ids[0],
            )
            if parsed_indices is not None:
                feature_indices_list = list(parsed_indices)
                first_channel_rec = next(
                    (
                        rec
                        for rec in channels
                        if isinstance(rec, dict) and str(rec.get("channel_id")) == channel_ids[0]
                    ),
                    {},
                )
                expected_input_n_features = _resolve_expected_input_n_features(
                    payload,
                    channel_record=first_channel_rec if isinstance(first_channel_rec, dict) else {},
                    feature_indices=parsed_indices,
                )
        except ArtifactValidationError:
            feature_indices_list = None
            expected_input_n_features = None
    if expected_input_n_features is None and n_features is not None and feature_indices_list is None:
        expected_input_n_features = n_features

    threshold_cfg = config.get("threshold")
    agg_metrics = payload.get("aggregate_metrics")

    return RunMetadataResponse(
        run_id=run_id,
        model_type=str(config["model_type"]),
        timestamp_utc=(
            str(payload["timestamp_utc"])
            if payload.get("timestamp_utc") is not None
            else None
        ),
        dataset=RunDatasetMetadataSchema(
            dataset_name=dataset_name,
            subset=subset,
            is_synthetic=is_synthetic,
            n_channels=len(channel_ids),
        ),
        channel_ids=channel_ids,
        n_features=n_features,
        channel_feature_counts=channel_feature_counts,
        feature_indices=feature_indices_list,
        expected_input_n_features=expected_input_n_features,
        window_config=window_config,
        threshold_config=threshold_cfg if isinstance(threshold_cfg, dict) else None,
        evaluation_summary=agg_metrics if isinstance(agg_metrics, dict) else None,
    )


def _load_validated_manifest(manifest_path: Path) -> dict[str, Any]:
    """Load the server-configured dataset manifest JSON."""
    if not manifest_path.is_file():
        raise HTTPException(
            status_code=503,
            detail="Bundled dataset manifest is unavailable on this server.",
        )
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise HTTPException(
            status_code=500,
            detail="Bundled dataset manifest is unreadable or invalid.",
        ) from exc
    if not isinstance(manifest, dict) or not isinstance(manifest.get("channels"), list):
        raise HTTPException(
            status_code=500,
            detail="Bundled dataset manifest has an invalid structure.",
        )
    return manifest


def _parse_spacecraft(notes: object) -> str | None:
    if not isinstance(notes, str):
        return None
    match = _SPACECRAFT_NOTE_RE.search(notes)
    return match.group(1) if match else None


def _resolve_manifest_channel(
    manifest: dict[str, Any],
    channel_id: str,
) -> dict[str, Any]:
    """Look up a validated ``channel_id`` in the trusted manifest."""
    safe_channel_id = _validate_safe_identifier(channel_id, "channel_id")
    for entry in manifest["channels"]:
        if isinstance(entry, dict) and entry.get("channel_id") == safe_channel_id:
            return entry
    raise HTTPException(
        status_code=404,
        detail=f"Channel {safe_channel_id!r} not found in dataset manifest.",
    )


def _resolve_safe_dataset_file(data_root: Path, *parts: str) -> Path:
    """Resolve a relative dataset file path and verify containment within ``data_root``."""
    if not data_root.is_dir():
        raise HTTPException(
            status_code=503,
            detail="Bundled dataset directory is unavailable on this server.",
        )
    root_resolved = data_root.resolve()
    target = root_resolved.joinpath(*parts).resolve()
    if target == root_resolved or not target.is_relative_to(root_resolved):
        raise HTTPException(
            status_code=400,
            detail="Invalid dataset resource path: escapes data_root.",
        )
    return target


def _has_ground_truth_in_manifest(entry: dict[str, Any]) -> bool:
    notes = str(entry.get("notes") or "")
    label_format = str(entry.get("label_format") or "none")
    if label_format == "none":
        return False
    if "conflicting_duplicate_label_rows" in notes or "missing_label_row" in notes:
        return False
    return True


_DEMO_NASA_CANDIDATES: tuple[tuple[str, str, str], ...] = (
    ("e4_forecasting_cnn_smap52", "P-1", "Causal 1D CNN Forecaster (E4)"),
    ("e1_robust_zscore_smap52", "P-1", "Robust Z-Score Baseline (E1)"),
    ("e3_reconstruction_autoencoder_smap52", "P-1", "Reconstruction Autoencoder (E3)"),
)


def _resolve_demo_scenario(
    runs_root: Path,
    data_root: Path,
) -> DemoScenarioResponse:
    """Resolve a self-contained, artifact-backed demo scenario without fabricating results."""
    if runs_root.is_dir() and data_root.is_dir():
        for run_id, channel_id, model_label in _DEMO_NASA_CANDIDATES:
            try:
                run_dir = _resolve_artifact_paths(runs_root, run_id, channel_id)
                load_channel_artifacts(run_dir, channel_id)
                meta = _read_run_metadata(runs_root, run_id)
                test_path = _resolve_safe_dataset_file(data_root, "test", f"{channel_id}.npy")
                if not test_path.is_file():
                    continue
                raw_arr = np.load(test_path, allow_pickle=False)
                arr = _validate_2d_finite(raw_arr, name=f"{channel_id}.test")
            except (HTTPException, FileNotFoundError, ArtifactValidationError, OSError, ValueError, TypeError):
                continue

            gt_intervals: list[GroundTruthIntervalSchema] = []
            gt_available = False
            labels_path = data_root / "labeled_anomalies.csv"
            if labels_path.is_file():
                try:
                    records = load_label_records(labels_path)
                    matches = [
                        rec
                        for rec in records
                        if rec.channel_id == channel_id and rec.spacecraft == "SMAP"
                    ]
                    if len(matches) == 1 and matches[0].num_values == int(arr.shape[0]):
                        rec = matches[0]
                        gt_available = True
                        gt_intervals = [
                            GroundTruthIntervalSchema(
                                start_idx=start,
                                end_idx=end,
                                anomaly_class=(
                                    rec.anomaly_classes[idx]
                                    if idx < len(rec.anomaly_classes)
                                    else None
                                ),
                            )
                            for idx, (start, end) in enumerate(rec.anomaly_sequences)
                        ]
                except (DataIngestionError, OSError, ValueError):
                    gt_available = False
                    gt_intervals = []

            return DemoScenarioResponse(
                available=True,
                scenario_id=f"smap-{channel_id.lower()}-{run_id}",
                title=f"NASA SMAP Telemetry — Channel {channel_id}",
                description=(
                    "Held-out spacecraft telemetry from NASA's Soil Moisture Active Passive (SMAP) "
                    f"mission (channel {channel_id}), scored with a pre-trained {model_label} "
                    "using its validation-selected threshold."
                ),
                provenance="nasa_smap_benchmark",
                provenance_label="NASA SMAP Public Benchmark (Held-Out Test Split)",
                is_synthetic=False,
                run_id=run_id,
                channel_id=channel_id,
                model_type=meta.model_type,
                model_label=model_label,
                spacecraft="SMAP",
                n_timesteps=int(arr.shape[0]),
                n_features=int(arr.shape[1]),
                feature_note=(
                    "Feature 0 is continuous spacecraft telemetry; features 1–24 are binary "
                    "command/status flags."
                ),
                telemetry=arr.tolist(),
                ground_truth_available=gt_available,
                ground_truth_intervals=gt_intervals,
            )

    # Fallback: check for deterministic synthetic_demo artifacts under runs_root
    if runs_root.is_dir():
        try:
            syn_run_dir = _resolve_artifact_paths(runs_root, "synthetic_demo", "SYN-1")
            load_channel_artifacts(syn_run_dir, "SYN-1")
            syn_meta = _read_run_metadata(runs_root, "synthetic_demo")
            syn_channels = generate_synthetic_channels(seed=42)
            syn1 = next((ch for ch in syn_channels if ch.channel_id == "SYN-1"), None)
            if syn1 is not None:
                return DemoScenarioResponse(
                    available=True,
                    scenario_id="synthetic-demo-syn1",
                    title="Simulated Spacecraft Telemetry — Channel SYN-1",
                    description=(
                        "Deterministic 3-channel synthetic telemetry with injected test anomalies, "
                        "scored with the Robust Z-Score Baseline (E1) artifact."
                    ),
                    provenance="synthetic_demo",
                    provenance_label="Synthetic / Simulated Demo Data (Not NASA Benchmark)",
                    is_synthetic=True,
                    run_id="synthetic_demo",
                    channel_id="SYN-1",
                    model_type=syn_meta.model_type,
                    model_label="Robust Z-Score Baseline (E1)",
                    spacecraft="SYNTHETIC",
                    n_timesteps=int(syn1.test.shape[0]),
                    n_features=int(syn1.test.shape[1]),
                    feature_note=(
                        "3-channel deterministic synthetic telemetry (seed=42) generated for "
                        "CPU demonstration when NASA SMAP/MSL files are not mounted."
                    ),
                    telemetry=syn1.test.tolist(),
                    ground_truth_available=True,
                    ground_truth_intervals=[
                        GroundTruthIntervalSchema(
                            start_idx=start,
                            end_idx=end,
                            anomaly_class="synthetic",
                        )
                        for start, end in syn1.anomaly_intervals
                    ],
                )
        except (HTTPException, FileNotFoundError, ArtifactValidationError, OSError, ValueError, TypeError):
            pass

    return DemoScenarioResponse(
        available=False,
        unavailable_reason=(
            "No compatible model artifacts or demo telemetry were found on the backend."
        ),
        recovery_hint=(
            "Generate the deterministic synthetic demo run with: "
            "python -m satguard.training.experiment --config configs/phase1_baseline.yaml "
            "--synthetic --output-dir artifacts/runs/synthetic_demo"
        ),
    )


def _opt_float(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        parsed = float(value)
        return parsed if np.isfinite(parsed) else None
    except (TypeError, ValueError):
        return None


def _opt_int(value: Any) -> int | None:
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _read_research_artifacts(runs_root: Path) -> ResearchArtifactsResponse:
    """Read recorded leaderboard, threshold-sensitivity, and ablation artifacts without model loading."""
    root_resolved = runs_root.resolve()

    # 1. Leaderboard
    leaderboard = LeaderboardSectionSchema(
        available=False,
        unavailable_reason=(
            "No leaderboard artifact found at artifacts/runs/leaderboard/leaderboard.json. "
            "Generate it with: python -m satguard.evaluation.leaderboard"
        ),
    )
    lb_path = (root_resolved / "leaderboard" / "leaderboard.json").resolve()
    if lb_path.is_relative_to(root_resolved) and lb_path.is_file():
        try:
            lb_payload = json.loads(lb_path.read_text(encoding="utf-8"))
            raw_entries = lb_payload.get("entries")
            if isinstance(lb_payload, dict) and isinstance(raw_entries, list):
                entries: list[LeaderboardEntrySchema] = []
                for item in raw_entries:
                    if not isinstance(item, dict):
                        continue
                    entries.append(
                        LeaderboardEntrySchema(
                            name=str(item.get("name", "")),
                            benchmark=str(item.get("benchmark", "")),
                            subset=str(item["subset"]) if item.get("subset") is not None else None,
                            dataset_name=(
                                str(item["dataset_name"])
                                if item.get("dataset_name") is not None
                                else None
                            ),
                            model_type=str(item.get("model_type", "")),
                            run_dir=str(item["run_dir"]) if item.get("run_dir") is not None else None,
                            notes=str(item["notes"]) if item.get("notes") is not None else None,
                            n_channels=int(item.get("n_channels", 0)),
                            excluded_channels=(
                                [str(c) for c in item["excluded_channels"]]
                                if isinstance(item.get("excluded_channels"), list)
                                else None
                            ),
                            total_timesteps=_opt_int(item.get("total_timesteps")),
                            total_events=_opt_int(item.get("total_events")),
                            detected_events=_opt_int(item.get("detected_events")),
                            val_fraction=_opt_float(item.get("val_fraction")),
                            window_length=_opt_int(item.get("window_length")),
                            stride=_opt_int(item.get("stride")),
                            label_rule=(
                                str(item["label_rule"])
                                if item.get("label_rule") is not None
                                else None
                            ),
                            threshold_method=(
                                str(item["threshold_method"])
                                if item.get("threshold_method") is not None
                                else None
                            ),
                            threshold_rule=(
                                str(item["threshold_rule"])
                                if item.get("threshold_rule") is not None
                                else None
                            ),
                            time_agg=(
                                str(item["time_agg"]) if item.get("time_agg") is not None else None
                            ),
                            channel_agg=(
                                str(item["channel_agg"])
                                if item.get("channel_agg") is not None
                                else None
                            ),
                            seed=_opt_int(item.get("seed")),
                            micro_precision=_opt_float(item.get("micro_precision")),
                            micro_recall=_opt_float(item.get("micro_recall")),
                            micro_f1=_opt_float(item.get("micro_f1")),
                            micro_far=_opt_float(item.get("micro_far")),
                            micro_fa_per_1k_steps=_opt_float(item.get("micro_fa_per_1k_steps")),
                            micro_event_recall=_opt_float(item.get("micro_event_recall")),
                            micro_event_precision=_opt_float(item.get("micro_event_precision")),
                            micro_fa_events_per_1k_steps=_opt_float(
                                item.get("micro_fa_events_per_1k_steps")
                            ),
                            micro_mean_detection_delay=_opt_float(
                                item.get("micro_mean_detection_delay")
                            ),
                            macro_precision=_opt_float(item.get("macro_precision")),
                            macro_recall=_opt_float(item.get("macro_recall")),
                            macro_f1=_opt_float(item.get("macro_f1")),
                            macro_far=_opt_float(item.get("macro_far")),
                            macro_event_recall=_opt_float(item.get("macro_event_recall")),
                            zero_detection_channels=_opt_int(item.get("zero_detection_channels")),
                            high_far_channels=_opt_int(item.get("high_far_channels")),
                            protocol_compatible=(
                                bool(item["protocol_compatible"])
                                if item.get("protocol_compatible") is not None
                                else None
                            ),
                            protocol_mismatches=[
                                str(m) for m in (item.get("protocol_mismatches") or [])
                            ],
                            protocol_warnings=[
                                str(w) for w in (item.get("protocol_warnings") or [])
                            ],
                            rank=_opt_int(item.get("rank")),
                        )
                    )
                leaderboard = LeaderboardSectionSchema(
                    available=len(entries) > 0,
                    source_artifact="artifacts/runs/leaderboard/leaderboard.json",
                    sort_by=(
                        str(lb_payload["sort_by"])
                        if lb_payload.get("sort_by") is not None
                        else None
                    ),
                    strict_protocol=(
                        bool(lb_payload["strict_protocol"])
                        if lb_payload.get("strict_protocol") is not None
                        else None
                    ),
                    protocol_compatibility=(
                        lb_payload.get("protocol_compatibility")
                        if isinstance(lb_payload.get("protocol_compatibility"), dict)
                        else None
                    ),
                    entries=entries,
                    unavailable_reason=None if entries else "Leaderboard artifact contains 0 entries.",
                )
        except (OSError, UnicodeDecodeError, json.JSONDecodeError, TypeError, ValueError) as exc:
            logger.warning("Failed to parse leaderboard artifact: %s", exc)

    # 2. Threshold Sensitivity
    threshold_sensitivity = ThresholdSensitivitySectionSchema(
        available=False,
        unavailable_reason=(
            "No threshold-sensitivity artifact found at "
            "artifacts/runs/threshold_sensitivity/sensitivity_aggregate.csv. "
            "Generate it with: python -m satguard.training.sensitivity --config configs/threshold_sensitivity.yaml"
        ),
    )
    sens_path = (root_resolved / "threshold_sensitivity" / "sensitivity_aggregate.csv").resolve()
    if sens_path.is_relative_to(root_resolved) and sens_path.is_file():
        try:
            with sens_path.open("r", encoding="utf-8", newline="") as handle:
                reader = csv.DictReader(handle)
                sens_entries: list[ThresholdSensitivityEntrySchema] = []
                for row in reader:
                    sens_entries.append(
                        ThresholdSensitivityEntrySchema(
                            run_name=str(row.get("run_name", "")),
                            threshold_label=str(row.get("threshold_label", "")),
                            threshold_method=str(row.get("threshold_method", "")),
                            quantile=_opt_float(row.get("quantile")),
                            std_multiplier=_opt_float(row.get("std_multiplier")),
                            n_channels=int(row.get("n_channels") or 0),
                            total_timesteps=_opt_int(row.get("total_timesteps")),
                            micro_precision=_opt_float(row.get("micro_precision")),
                            micro_recall=_opt_float(row.get("micro_recall")),
                            micro_f1=_opt_float(row.get("micro_f1")),
                            micro_far=_opt_float(row.get("micro_far")),
                            micro_fa_per_1k_steps=_opt_float(row.get("micro_fa_per_1k_steps")),
                            micro_event_recall=_opt_float(row.get("micro_event_recall")),
                            detected_events=_opt_int(row.get("detected_events")),
                            total_events=_opt_int(row.get("total_events")),
                            micro_event_precision=_opt_float(row.get("micro_event_precision")),
                            micro_fa_events_per_1k_steps=_opt_float(
                                row.get("micro_fa_events_per_1k_steps")
                            ),
                            mean_detection_delay=_opt_float(row.get("mean_detection_delay")),
                            median_detection_delay=_opt_float(row.get("median_detection_delay")),
                            macro_precision=_opt_float(row.get("macro_precision")),
                            macro_recall=_opt_float(row.get("macro_recall")),
                            macro_f1=_opt_float(row.get("macro_f1")),
                            macro_far=_opt_float(row.get("macro_far")),
                            macro_event_recall=_opt_float(row.get("macro_event_recall")),
                            zero_detection_channel_count=_opt_int(
                                row.get("zero_detection_channel_count")
                            ),
                            high_far_channel_count=_opt_int(row.get("high_far_channel_count")),
                        )
                    )
            if sens_entries:
                threshold_sensitivity = ThresholdSensitivitySectionSchema(
                    available=True,
                    source_artifact="artifacts/runs/threshold_sensitivity/sensitivity_aggregate.csv",
                    entries=sens_entries,
                )
        except (OSError, UnicodeDecodeError, csv.Error, TypeError, ValueError) as exc:
            logger.warning("Failed to parse threshold sensitivity artifact: %s", exc)

    # 3. Multichannel Ablation (Stage 1 + Stage 2)
    ablation_sources: list[str] = []
    ablation_variants: list[AblationVariantSchema] = []
    seen_variants: set[str] = set()
    for fname in ("ablation_summary_stage1.json", "ablation_summary.json"):
        abl_path = (root_resolved / "multichannel_ablation" / fname).resolve()
        if not abl_path.is_relative_to(root_resolved) or not abl_path.is_file():
            continue
        try:
            abl_payload = json.loads(abl_path.read_text(encoding="utf-8"))
            raw_variants = abl_payload.get("variants")
            if not isinstance(abl_payload, dict) or not isinstance(raw_variants, list):
                continue
            ablation_sources.append(f"artifacts/runs/multichannel_ablation/{fname}")
            for item in raw_variants:
                if not isinstance(item, dict):
                    continue
                v_name = str(item.get("name", ""))
                if not v_name or v_name in seen_variants:
                    continue
                seen_variants.add(v_name)
                ablation_variants.append(
                    AblationVariantSchema(
                        name=v_name,
                        ablation_type=str(item.get("ablation_type", "")),
                        model_type=str(item.get("model_type", "")),
                        subset=str(item.get("subset", "")),
                        feature_selection=str(item.get("feature_selection", "")),
                        n_selected_features=int(item.get("n_selected_features", 0)),
                        channel_agg=str(item.get("channel_agg", "")),
                        channel_agg_target=(
                            str(item["channel_agg_target"])
                            if item.get("channel_agg_target") is not None
                            else None
                        ),
                        n_channels=int(item.get("n_channels", 0)),
                        micro_precision=_opt_float(item.get("micro_precision")),
                        micro_recall=_opt_float(item.get("micro_recall")),
                        micro_f1=_opt_float(item.get("micro_f1")),
                        micro_far=_opt_float(item.get("micro_far")),
                        micro_event_recall=_opt_float(item.get("micro_event_recall")),
                        micro_event_precision=_opt_float(item.get("micro_event_precision")),
                        micro_fa_events_per_1k=_opt_float(item.get("micro_fa_events_per_1k")),
                        micro_mean_delay=_opt_float(item.get("micro_mean_delay")),
                        macro_f1=_opt_float(item.get("macro_f1")),
                        macro_event_recall=_opt_float(item.get("macro_event_recall")),
                    )
                )
        except (OSError, UnicodeDecodeError, json.JSONDecodeError, TypeError, ValueError) as exc:
            logger.warning("Failed to parse ablation artifact %s: %s", fname, exc)

    if ablation_variants:
        multichannel_ablation = MultichannelAblationSectionSchema(
            available=True,
            source_artifacts=ablation_sources,
            variants=ablation_variants,
        )
    else:
        multichannel_ablation = MultichannelAblationSectionSchema(
            available=False,
            unavailable_reason=(
                "No multichannel ablation summary found under artifacts/runs/multichannel_ablation/. "
                "Generate it with: python -m satguard.training.ablation --config configs/multichannel_ablation.yaml"
            ),
        )

    return ResearchArtifactsResponse(
        leaderboard=leaderboard,
        threshold_sensitivity=threshold_sensitivity,
        multichannel_ablation=multichannel_ablation,
    )


def _read_run_channel_evaluation(runs_root: Path, run_id: str) -> RunChannelEvaluationResponse:
    """Read per-channel evaluation metrics for one run from run_summary.json."""
    meta = _read_run_metadata(runs_root, run_id)
    _, run_dir = _resolve_run_dir(runs_root, run_id)
    summary_path = run_dir / "run_summary.json"
    payload = json.loads(summary_path.read_text(encoding="utf-8"))
    raw_channels = payload.get("channels") or []

    channel_rows: list[RunChannelEvaluationSchema] = []
    for rec in raw_channels:
        if not isinstance(rec, dict) or rec.get("channel_id") is None:
            continue
        thresh = rec.get("threshold") if isinstance(rec.get("threshold"), dict) else {}
        ev = rec.get("evaluation") if isinstance(rec.get("evaluation"), dict) else {}
        channel_rows.append(
            RunChannelEvaluationSchema(
                channel_id=str(rec["channel_id"]),
                spacecraft=str(rec["spacecraft"]) if rec.get("spacecraft") is not None else None,
                test_length=_opt_int(rec.get("test_length")),
                n_train_windows=_opt_int(rec.get("n_train_windows")),
                n_val_windows=_opt_int(rec.get("n_val_windows")),
                n_test_windows=_opt_int(rec.get("n_test_windows")),
                threshold=_opt_float(thresh.get("threshold")),
                threshold_method=(
                    str(thresh["method"]) if thresh.get("method") is not None else None
                ),
                precision=_opt_float(ev.get("precision")),
                recall=_opt_float(ev.get("recall")),
                f1=_opt_float(ev.get("f1")),
                false_alarm_rate=_opt_float(ev.get("false_alarm_rate")),
                false_alarms_per_1k_steps=_opt_float(ev.get("false_alarms_per_1k_steps")),
                total_events=_opt_int(ev.get("total_events")),
                detected_events=_opt_int(ev.get("detected_events")),
                event_recall=_opt_float(ev.get("event_recall")),
                pred_events=_opt_int(ev.get("pred_events")),
                false_alarm_events=_opt_int(ev.get("false_alarm_events")),
                event_precision=_opt_float(ev.get("event_precision")),
                false_alarm_events_per_1k_steps=_opt_float(
                    ev.get("false_alarm_events_per_1k_steps")
                ),
                mean_detection_delay=_opt_float(ev.get("mean_detection_delay")),
            )
        )

    return RunChannelEvaluationResponse(
        run_id=meta.run_id,
        model_type=meta.model_type,
        dataset=meta.dataset,
        window_config=meta.window_config,
        threshold_config=meta.threshold_config,
        aggregate_metrics=meta.evaluation_summary,
        channels=channel_rows,
    )


def create_app(
    runs_root: str | Path | None = None,
    *,
    data_root: str | Path | None = None,
    manifest_path: str | Path | None = None,
    cors_origins: Sequence[str] | str | None = None,
) -> FastAPI:
    """Create and configure the SatGuard FastAPI inference application."""
    configured_root = _resolve_configured_path(runs_root, SATGUARD_RUNS_ROOT_ENV, DEFAULT_RUNS_ROOT)
    configured_data_root = _resolve_configured_path(data_root, SATGUARD_DATA_ROOT_ENV, DEFAULT_DATA_ROOT)
    configured_manifest_path = _resolve_configured_path(
        manifest_path, SATGUARD_MANIFEST_PATH_ENV, DEFAULT_MANIFEST_PATH
    )
    resolved_cors_origins = _resolve_cors_origins(cors_origins)

    application = FastAPI(
        title="SatGuard Inference API",
        description=(
            "Research prototype API for scoring spacecraft telemetry using "
            "saved SatGuard experiment artifacts without retraining."
        ),
        version=__version__,
    )
    application.state.runs_root = configured_root
    application.state.data_root = configured_data_root
    application.state.manifest_path = configured_manifest_path
    application.state.cors_origins = resolved_cors_origins

    if resolved_cors_origins:
        application.add_middleware(
            CORSMiddleware,
            allow_origins=resolved_cors_origins,
            allow_credentials=False,
            allow_methods=["GET", "POST", "OPTIONS"],
            allow_headers=["*"],
        )

    @application.get("/health", response_model=HealthResponse)
    def health(request: Request) -> HealthResponse:
        """Return API health status and available experiment runs."""
        root: Path = request.app.state.runs_root
        return HealthResponse(
            status="ok",
            service="satguard-inference-api",
            version=__version__,
            runs_root=str(root),
            runs_root_exists=root.is_dir(),
            available_runs=_list_available_runs(root),
        )

    @application.get("/demo/scenario", response_model=DemoScenarioResponse)
    def get_demo_scenario(request: Request) -> DemoScenarioResponse:
        """Return a self-contained, artifact-backed demo scenario for first-time users."""
        runs_root: Path = request.app.state.runs_root
        data_root: Path = request.app.state.data_root
        return _resolve_demo_scenario(runs_root=runs_root, data_root=data_root)

    @application.post("/score", response_model=ScoreResponse)
    def score(payload: ScoreRequest, request: Request) -> ScoreResponse:
        """Score a telemetry batch using saved artifacts for (run_id, channel_id)."""
        started = time.perf_counter()
        root: Path = request.app.state.runs_root

        try:
            run_dir = _resolve_artifact_paths(
                runs_root=root,
                run_id=payload.run_id,
                channel_id=payload.channel_id,
            )
        except HTTPException as exc:
            logger.warning(
                "Rejected unsafe artifact identifier run_id=%r channel_id=%r: %s",
                payload.run_id,
                payload.channel_id,
                exc.detail,
            )
            raise

        telemetry_arr = np.asarray(payload.telemetry, dtype=np.float64)

        try:
            result = score_channel_from_run(
                run_dir=run_dir,
                channel_id=payload.channel_id,
                telemetry=telemetry_arr,
                timestamps=payload.timestamps,
                merge_gap_steps=payload.merge_gap_steps,
                min_interval_steps=payload.min_interval_steps,
            )
        except FileNotFoundError as exc:
            logger.warning(
                "Missing artifact for run_id=%r channel_id=%r: %s",
                payload.run_id,
                payload.channel_id,
                exc,
            )
            raise HTTPException(
                status_code=404,
                detail=(
                    f"Artifacts not found for run_id={payload.run_id!r} "
                    f"and channel_id={payload.channel_id!r}."
                ),
            ) from exc
        except ArtifactValidationError as exc:
            logger.error(
                "Corrupt or inconsistent artifact for run_id=%r channel_id=%r: %s",
                payload.run_id,
                payload.channel_id,
                exc,
            )
            raise HTTPException(
                status_code=500,
                detail=(
                    f"Corrupt or inconsistent artifact for run_id={payload.run_id!r} "
                    f"and channel_id={payload.channel_id!r}: {exc}"
                ),
            ) from exc
        except ValueError as exc:
            logger.warning(
                "Invalid scoring payload for run_id=%r channel_id=%r: %s",
                payload.run_id,
                payload.channel_id,
                exc,
            )
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        elapsed_ms = (time.perf_counter() - started) * 1000.0
        logger.info(
            "Scored telemetry run_id=%r channel_id=%r model_type=%r n_timesteps=%d "
            "n_features=%d n_windows=%d n_intervals=%d elapsed_ms=%.2f",
            payload.run_id,
            payload.channel_id,
            result.model_type,
            result.n_timesteps,
            result.n_features,
            result.n_windows,
            len(result.intervals),
            elapsed_ms,
        )

        return ScoreResponse(run_id=payload.run_id, **result.to_dict())

    @application.get("/runs", response_model=RunsListResponse)
    def list_runs(
        request: Request,
        model_type: str | None = Query(
            default=None,
            description="Optional exact model_type filter.",
        ),
        dataset: str | None = Query(
            default=None,
            description="Optional dataset/subset filter matching dataset.subset or dataset.dataset_name.",
        ),
        q: str | None = Query(
            default=None,
            description="Optional case-insensitive substring filter on run_id, model_type, or dataset.",
        ),
    ) -> RunsListResponse:
        """List metadata summaries for all valid experiment runs under runs_root."""
        root: Path = request.app.state.runs_root
        run_ids = _list_available_runs(root)
        runs: list[RunMetadataResponse] = []
        for run_id in run_ids:
            try:
                meta = _read_run_metadata(root, run_id)
            except HTTPException as exc:
                logger.warning("Skipping invalid run %r in GET /runs: %s", run_id, exc.detail)
                continue

            if model_type is not None and model_type.strip():
                if meta.model_type != model_type.strip():
                    continue
            if dataset is not None and dataset.strip():
                ds_label = meta.dataset.subset or meta.dataset.dataset_name or ""
                if ds_label != dataset.strip():
                    continue
            if q is not None and q.strip():
                needle = q.strip().lower()
                haystack = " ".join(
                    part
                    for part in (
                        meta.run_id,
                        meta.model_type,
                        meta.dataset.dataset_name,
                        meta.dataset.subset,
                    )
                    if part
                ).lower()
                if needle not in haystack:
                    continue
            runs.append(meta)

        return RunsListResponse(total_runs=len(runs), runs=runs)

    @application.get("/runs/{run_id}", response_model=RunMetadataResponse)
    def get_run_metadata(run_id: str, request: Request) -> RunMetadataResponse:
        """Return frontend-relevant metadata for a single saved experiment run."""
        root: Path = request.app.state.runs_root
        return _read_run_metadata(root, run_id)

    @application.get("/runs/{run_id}/evaluation", response_model=RunChannelEvaluationResponse)
    def get_run_evaluation(run_id: str, request: Request) -> RunChannelEvaluationResponse:
        """Return per-channel evaluation metrics for a single saved experiment run."""
        root: Path = request.app.state.runs_root
        return _read_run_channel_evaluation(root, run_id)

    @application.get("/research/artifacts", response_model=ResearchArtifactsResponse)
    def get_research_artifacts(request: Request) -> ResearchArtifactsResponse:
        """Return recorded leaderboard, threshold sensitivity, and ablation summaries."""
        root: Path = request.app.state.runs_root
        return _read_research_artifacts(root)

    @application.post("/telemetry/upload", response_model=TelemetryUploadResponse)
    async def upload_telemetry(
        request: Request,
        file: UploadFile = File(...),
        run_id: str | None = Form(default=None),
        channel_id: str | None = Form(default=None),
    ) -> TelemetryUploadResponse:
        """Parse and validate a user-uploaded .npy or .csv telemetry file without persisting it."""
        clean_run_id = run_id.strip() if run_id is not None and run_id.strip() else None
        clean_channel_id = (
            channel_id.strip() if channel_id is not None and channel_id.strip() else None
        )
        if (clean_run_id is None) != (clean_channel_id is None):
            raise HTTPException(
                status_code=422,
                detail="Both run_id and channel_id must be provided together when validating against an artifact.",
            )

        raw_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
        if len(raw_bytes) > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=413,
                detail=f"Uploaded file exceeds maximum allowed size ({MAX_UPLOAD_BYTES} bytes).",
            )

        try:
            parsed = parse_uploaded_telemetry(file.filename, raw_bytes)
        except UploadValidationError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        if clean_run_id is not None and clean_channel_id is not None:
            root: Path = request.app.state.runs_root
            run_dir = _resolve_artifact_paths(
                runs_root=root,
                run_id=clean_run_id,
                channel_id=clean_channel_id,
            )
            channel_dir = run_dir / "artifacts" / clean_channel_id
            if not run_dir.is_dir() or not channel_dir.is_dir():
                raise HTTPException(
                    status_code=404,
                    detail=(
                        f"Artifacts not found for run_id={clean_run_id!r} "
                        f"and channel_id={clean_channel_id!r}."
                    ),
                )
            try:
                artifacts = load_channel_artifacts(run_dir=run_dir, channel_id=clean_channel_id)
            except FileNotFoundError as exc:
                raise HTTPException(
                    status_code=404,
                    detail=(
                        f"Artifacts not found for run_id={clean_run_id!r} "
                        f"and channel_id={clean_channel_id!r}."
                    ),
                ) from exc
            except ArtifactValidationError as exc:
                raise HTTPException(
                    status_code=500,
                    detail=(
                        f"Corrupt or inconsistent artifact for run_id={clean_run_id!r} "
                        f"and channel_id={clean_channel_id!r}: {exc}"
                    ),
                ) from exc

            try:
                select_model_features(
                    parsed.telemetry,
                    artifacts,
                    context=f"Uploaded telemetry for ({clean_run_id!r}, {clean_channel_id!r})",
                )
            except ValueError as exc:
                raise HTTPException(status_code=422, detail=str(exc)) from exc
            if parsed.n_timesteps < artifacts.window_config.window_length:
                raise HTTPException(
                    status_code=422,
                    detail=(
                        f"Uploaded telemetry has {parsed.n_timesteps} timesteps, which is shorter "
                        f"than required window_length={artifacts.window_config.window_length} for "
                        f"({clean_run_id!r}, {clean_channel_id!r})."
                    ),
                )

        return TelemetryUploadResponse(
            filename=parsed.filename,
            file_format=parsed.file_format,
            run_id=clean_run_id,
            channel_id=clean_channel_id,
            n_timesteps=parsed.n_timesteps,
            n_features=parsed.n_features,
            feature_names=list(parsed.feature_names) if parsed.feature_names is not None else None,
            timestamps=list(parsed.timestamps) if parsed.timestamps is not None else None,
            telemetry=parsed.telemetry.tolist(),
        )

    @application.get("/datasets/smap-msl/channels", response_model=DatasetChannelsResponse)
    def list_dataset_channels(
        request: Request,
        included_only: bool = Query(
            default=False,
            description="When true, return only channels marked included=true in the manifest.",
        ),
    ) -> DatasetChannelsResponse:
        """List bundled SMAP/MSL channels resolved through the validated manifest."""
        manifest_file: Path = request.app.state.manifest_path
        data_dir: Path = request.app.state.data_root
        manifest = _load_validated_manifest(manifest_file)

        summaries: list[DatasetChannelSummarySchema] = []
        for entry in manifest["channels"]:
            if not isinstance(entry, dict) or entry.get("channel_id") is None:
                continue
            included = bool(entry.get("included", False))
            if included_only and not included:
                continue
            cid = str(entry["channel_id"])
            source_files = entry.get("source_files") or []
            expected_test_rel = f"test/{cid}.npy"
            has_test_data = False
            if expected_test_rel in source_files and data_dir.is_dir():
                try:
                    test_path = _resolve_safe_dataset_file(data_dir, "test", f"{cid}.npy")
                    has_test_data = test_path.is_file()
                except HTTPException:
                    has_test_data = False

            raw_sample_count = entry.get("sample_count")
            sample_count = (
                int(raw_sample_count)
                if isinstance(raw_sample_count, int) and not isinstance(raw_sample_count, bool)
                else None
            )
            notes_raw = entry.get("notes")
            summaries.append(
                DatasetChannelSummarySchema(
                    channel_id=cid,
                    spacecraft=_parse_spacecraft(notes_raw),
                    included=included,
                    sample_count=sample_count,
                    has_test_data=has_test_data,
                    has_ground_truth=_has_ground_truth_in_manifest(entry),
                    notes=str(notes_raw) if notes_raw is not None else None,
                )
            )

        return DatasetChannelsResponse(
            dataset="smap_msl",
            subset_policy=(
                str(manifest["subset_policy"])
                if manifest.get("subset_policy") is not None
                else None
            ),
            total_channels=len(summaries),
            channels=summaries,
        )

    @application.get(
        "/datasets/smap-msl/channels/{channel_id}/telemetry",
        response_model=DatasetTelemetryResponse,
    )
    def get_dataset_channel_telemetry(
        channel_id: str,
        request: Request,
    ) -> DatasetTelemetryResponse:
        """Return read-only held-out test telemetry for a manifest-validated channel."""
        manifest_file: Path = request.app.state.manifest_path
        data_dir: Path = request.app.state.data_root
        manifest = _load_validated_manifest(manifest_file)
        entry = _resolve_manifest_channel(manifest, channel_id)
        safe_cid = str(entry["channel_id"])

        source_files = entry.get("source_files") or []
        expected_test_rel = f"test/{safe_cid}.npy"
        if expected_test_rel not in source_files:
            raise HTTPException(
                status_code=404,
                detail=f"Test telemetry is not listed in manifest for channel {safe_cid!r}.",
            )

        test_path = _resolve_safe_dataset_file(data_dir, "test", f"{safe_cid}.npy")
        if not test_path.is_file():
            raise HTTPException(
                status_code=404,
                detail=f"Test telemetry file not found for channel {safe_cid!r}.",
            )

        try:
            raw_arr = np.load(test_path, allow_pickle=False)
            arr = _validate_2d_finite(raw_arr, name=f"{safe_cid}.test")
        except (OSError, ValueError, TypeError) as exc:
            raise HTTPException(
                status_code=500,
                detail=f"Failed to load valid test telemetry for channel {safe_cid!r}.",
            ) from exc

        return DatasetTelemetryResponse(
            channel_id=safe_cid,
            spacecraft=_parse_spacecraft(entry.get("notes")),
            split="test",
            n_timesteps=int(arr.shape[0]),
            n_features=int(arr.shape[1]),
            telemetry=arr.tolist(),
        )

    @application.get(
        "/datasets/smap-msl/channels/{channel_id}/ground-truth",
        response_model=DatasetGroundTruthResponse,
    )
    def get_dataset_channel_ground_truth(
        channel_id: str,
        request: Request,
    ) -> DatasetGroundTruthResponse:
        """Return read-only ground-truth intervals for a manifest-validated channel."""
        manifest_file: Path = request.app.state.manifest_path
        data_dir: Path = request.app.state.data_root
        manifest = _load_validated_manifest(manifest_file)
        entry = _resolve_manifest_channel(manifest, channel_id)
        safe_cid = str(entry["channel_id"])
        spacecraft = _parse_spacecraft(entry.get("notes"))

        labels_filename = str(manifest.get("labels_file") or "labeled_anomalies.csv")
        safe_labels_name = _validate_safe_identifier(labels_filename, "labels_file")
        labels_path = _resolve_safe_dataset_file(data_dir, safe_labels_name)
        if not labels_path.is_file():
            raise HTTPException(
                status_code=503,
                detail="Ground-truth labels file is unavailable on this server.",
            )

        try:
            records = load_label_records(labels_path)
        except DataIngestionError as exc:
            raise HTTPException(
                status_code=500,
                detail="Failed to parse bundled ground-truth labels.",
            ) from exc

        matches = [
            rec
            for rec in records
            if rec.channel_id == safe_cid
            and (spacecraft is None or rec.spacecraft == spacecraft)
        ]
        if not matches:
            return DatasetGroundTruthResponse(
                channel_id=safe_cid,
                spacecraft=spacecraft,
                available=False,
                num_values=None,
                intervals=[],
                reason=f"No matching ground-truth label record found for channel {safe_cid!r}.",
            )
        if len(matches) > 1:
            return DatasetGroundTruthResponse(
                channel_id=safe_cid,
                spacecraft=spacecraft,
                available=False,
                num_values=None,
                intervals=[],
                reason=(
                    f"Multiple ambiguous ground-truth records found for channel {safe_cid!r}; "
                    "labels hidden."
                ),
            )

        record = matches[0]
        test_path = _resolve_safe_dataset_file(data_dir, "test", f"{safe_cid}.npy")
        if test_path.is_file():
            try:
                raw_arr = np.load(test_path, mmap_mode="r", allow_pickle=False)
                if raw_arr.ndim >= 1 and int(raw_arr.shape[0]) != record.num_values:
                    return DatasetGroundTruthResponse(
                        channel_id=safe_cid,
                        spacecraft=record.spacecraft,
                        available=False,
                        num_values=record.num_values,
                        intervals=[],
                        reason=(
                            f"Ground-truth label length ({record.num_values}) does not match "
                            f"test telemetry length ({int(raw_arr.shape[0])}); labels hidden."
                        ),
                    )
            except (OSError, ValueError):
                pass

        intervals = [
            GroundTruthIntervalSchema(
                start_idx=start,
                end_idx=end,
                anomaly_class=(
                    record.anomaly_classes[idx]
                    if idx < len(record.anomaly_classes)
                    else None
                ),
            )
            for idx, (start, end) in enumerate(record.anomaly_sequences)
        ]
        return DatasetGroundTruthResponse(
            channel_id=safe_cid,
            spacecraft=record.spacecraft,
            available=True,
            num_values=record.num_values,
            intervals=intervals,
            reason=None,
        )

    @application.post("/investigate", response_model=InvestigateResponse)
    def investigate(payload: InvestigateRequest, request: Request) -> InvestigateResponse:
        """Score telemetry and return evidence-based investigation reports for detected intervals."""
        started = time.perf_counter()
        root: Path = request.app.state.runs_root

        try:
            run_dir = _resolve_artifact_paths(
                runs_root=root,
                run_id=payload.run_id,
                channel_id=payload.channel_id,
            )
        except HTTPException as exc:
            logger.warning(
                "Rejected unsafe artifact identifier run_id=%r channel_id=%r: %s",
                payload.run_id,
                payload.channel_id,
                exc.detail,
            )
            raise

        telemetry_arr = np.asarray(payload.telemetry, dtype=np.float64)
        inv_cfg = InvestigationConfig(
            context_before_steps=payload.context_before_steps,
            context_after_steps=payload.context_after_steps,
            top_k_channels=payload.top_k_channels,
        )

        try:
            artifacts = load_channel_artifacts(run_dir=run_dir, channel_id=payload.channel_id)
            score_result = score_channel_from_run(
                run_dir=run_dir,
                channel_id=payload.channel_id,
                telemetry=telemetry_arr,
                timestamps=payload.timestamps,
                merge_gap_steps=payload.merge_gap_steps,
                min_interval_steps=payload.min_interval_steps,
            )

            gt_intervals: tuple[tuple[int, int], ...] | None = None
            if payload.include_ground_truth:
                manifest_file: Path = request.app.state.manifest_path
                data_dir: Path = request.app.state.data_root
                if manifest_file.is_file() and data_dir.is_dir():
                    try:
                        gt_resp = get_dataset_channel_ground_truth(
                            channel_id=payload.channel_id,
                            request=request,
                        )
                        if (
                            gt_resp.available
                            and (
                                gt_resp.num_values is None
                                or gt_resp.num_values == score_result.n_timesteps
                            )
                            and all(
                                0 <= item.start_idx <= item.end_idx < score_result.n_timesteps
                                for item in gt_resp.intervals
                            )
                        ):
                            gt_intervals = tuple(
                                (item.start_idx, item.end_idx) for item in gt_resp.intervals
                            )
                    except HTTPException:
                        gt_intervals = None

            reports = investigate_inference_result(
                result=score_result,
                artifacts=artifacts,
                telemetry=telemetry_arr,
                interval_index=payload.interval_index,
                ground_truth_intervals=gt_intervals,
                feature_names=payload.feature_names,
                config=inv_cfg,
            )
        except FileNotFoundError as exc:
            logger.warning(
                "Missing artifact for investigate run_id=%r channel_id=%r: %s",
                payload.run_id,
                payload.channel_id,
                exc,
            )
            raise HTTPException(
                status_code=404,
                detail=(
                    f"Artifacts not found for run_id={payload.run_id!r} "
                    f"and channel_id={payload.channel_id!r}."
                ),
            ) from exc
        except ArtifactValidationError as exc:
            logger.error(
                "Corrupt or inconsistent artifact for investigate run_id=%r channel_id=%r: %s",
                payload.run_id,
                payload.channel_id,
                exc,
            )
            raise HTTPException(
                status_code=500,
                detail=(
                    f"Corrupt or inconsistent artifact for run_id={payload.run_id!r} "
                    f"and channel_id={payload.channel_id!r}: {exc}"
                ),
            ) from exc
        except (ValueError, IndexError) as exc:
            logger.warning(
                "Invalid investigate payload for run_id=%r channel_id=%r: %s",
                payload.run_id,
                payload.channel_id,
                exc,
            )
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        serialized_reports: list[dict[str, Any]] = []
        for rep in reports:
            rep_dict = rep.to_dict()
            rep_dict["provenance"].pop("run_dir", None)
            serialized_reports.append(rep_dict)

        elapsed_ms = (time.perf_counter() - started) * 1000.0
        logger.info(
            "Investigated telemetry run_id=%r channel_id=%r model_type=%r n_timesteps=%d "
            "n_intervals=%d n_reports=%d include_ground_truth=%s elapsed_ms=%.2f",
            payload.run_id,
            payload.channel_id,
            score_result.model_type,
            score_result.n_timesteps,
            len(score_result.intervals),
            len(serialized_reports),
            payload.include_ground_truth,
            elapsed_ms,
        )

        return InvestigateResponse(
            run_id=payload.run_id,
            channel_id=score_result.channel_id,
            model_type=score_result.model_type,
            n_timesteps=score_result.n_timesteps,
            n_features=score_result.n_features,
            n_intervals=len(score_result.intervals),
            include_ground_truth=payload.include_ground_truth,
            investigation_config=InvestigationConfigSchema(**inv_cfg.to_dict()),
            reports=serialized_reports,
        )

    @application.post("/stream/replay", response_model=StreamReplayResponse)
    def stream_replay(payload: StreamReplayRequest, request: Request) -> StreamReplayResponse:
        """Chronologically replay telemetry through StreamingTelemetrySession without server state."""
        started = time.perf_counter()
        root: Path = request.app.state.runs_root

        try:
            run_dir = _resolve_artifact_paths(
                runs_root=root,
                run_id=payload.run_id,
                channel_id=payload.channel_id,
            )
        except HTTPException as exc:
            logger.warning(
                "Rejected unsafe artifact identifier run_id=%r channel_id=%r: %s",
                payload.run_id,
                payload.channel_id,
                exc.detail,
            )
            raise

        telemetry_arr = np.asarray(payload.telemetry, dtype=np.float64)

        try:
            artifacts = load_channel_artifacts(run_dir=run_dir, channel_id=payload.channel_id)
            if telemetry_arr.shape[0] < artifacts.window_config.window_length:
                raise ValueError(
                    f"{payload.channel_id}.telemetry has length {telemetry_arr.shape[0]}, "
                    f"which is shorter than required window_length={artifacts.window_config.window_length}."
                )

            gt_intervals: tuple[tuple[int, int], ...] | None = None
            if payload.include_ground_truth:
                manifest_file: Path = request.app.state.manifest_path
                data_dir: Path = request.app.state.data_root
                if manifest_file.is_file() and data_dir.is_dir():
                    try:
                        gt_resp = get_dataset_channel_ground_truth(
                            channel_id=payload.channel_id,
                            request=request,
                        )
                        if (
                            gt_resp.available
                            and (
                                gt_resp.num_values is None
                                or gt_resp.num_values == telemetry_arr.shape[0]
                            )
                            and all(
                                0 <= item.start_idx <= item.end_idx < telemetry_arr.shape[0]
                                for item in gt_resp.intervals
                            )
                        ):
                            gt_intervals = tuple(
                                (item.start_idx, item.end_idx) for item in gt_resp.intervals
                            )
                    except HTTPException:
                        gt_intervals = None

            session = StreamingTelemetrySession(
                artifacts=artifacts,
                config=StreamingConfig(
                    merge_gap_steps=payload.merge_gap_steps,
                    min_interval_steps=payload.min_interval_steps,
                ),
                ground_truth_intervals=gt_intervals,
            )
            session.load_sequence(telemetry_arr, timestamps=payload.timestamps)
            steps = session.run()
            summary = session.finalize()
        except FileNotFoundError as exc:
            logger.warning(
                "Missing artifact for stream_replay run_id=%r channel_id=%r: %s",
                payload.run_id,
                payload.channel_id,
                exc,
            )
            raise HTTPException(
                status_code=404,
                detail=(
                    f"Artifacts not found for run_id={payload.run_id!r} "
                    f"and channel_id={payload.channel_id!r}."
                ),
            ) from exc
        except ArtifactValidationError as exc:
            logger.error(
                "Corrupt or inconsistent artifact for stream_replay run_id=%r channel_id=%r: %s",
                payload.run_id,
                payload.channel_id,
                exc,
            )
            raise HTTPException(
                status_code=500,
                detail=(
                    f"Corrupt or inconsistent artifact for run_id={payload.run_id!r} "
                    f"and channel_id={payload.channel_id!r}: {exc}"
                ),
            ) from exc
        except ValueError as exc:
            logger.warning(
                "Invalid stream_replay payload for run_id=%r channel_id=%r: %s",
                payload.run_id,
                payload.channel_id,
                exc,
            )
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        emitted_steps = [
            {
                "sample_idx": step.sample_idx,
                "timestamp": step.timestamp,
                "window_start_idx": step.window_start_idx,
                "window_end_idx": step.window_end_idx,
                "window_score": step.window_score,
                "window_prediction": step.window_prediction,
                "window_channel_scores": (
                    list(step.window_channel_scores)
                    if step.window_channel_scores is not None
                    else None
                ),
                "n_provisional_intervals": len(step.provisional_intervals),
                "n_finalized_intervals": len(step.finalized_intervals),
            }
            for step in steps
            if step.window_emitted
        ]

        gt_cmp_payload: dict[str, Any] | None = None
        if summary.ground_truth_comparison is not None:
            cmp = summary.ground_truth_comparison
            gt_cmp_payload = {
                "n_timesteps_evaluated": cmp.n_timesteps_evaluated,
                "ground_truth_intervals": [list(pair) for pair in cmp.ground_truth_intervals],
                "channel_evaluation": cmp.channel_evaluation.to_dict(),
                "finalized_interval_gt_overlaps": cmp.finalized_interval_gt_overlaps,
                "finalized_interval_false_alarms": cmp.finalized_interval_false_alarms,
            }

        elapsed_ms = (time.perf_counter() - started) * 1000.0
        logger.info(
            "Replayed telemetry run_id=%r channel_id=%r model_type=%r n_timesteps=%d "
            "n_windows=%d n_intervals=%d include_ground_truth=%s elapsed_ms=%.2f",
            payload.run_id,
            payload.channel_id,
            summary.model_type,
            summary.n_timesteps,
            summary.n_windows,
            len(summary.finalized_intervals),
            payload.include_ground_truth,
            elapsed_ms,
        )

        return StreamReplayResponse(
            run_id=payload.run_id,
            channel_id=summary.channel_id,
            model_type=summary.model_type,
            n_timesteps=summary.n_timesteps,
            n_features=summary.n_features,
            n_windows=summary.n_windows,
            threshold=summary.threshold,
            threshold_method=summary.threshold_method,
            window_config={
                "window_length": summary.window_config.window_length,
                "stride": summary.window_config.stride,
                "label_rule": summary.window_config.label_rule,
            },
            interval_config=summary.interval_config.to_dict(),
            include_ground_truth=payload.include_ground_truth,
            window_scores=summary.window_scores.tolist(),
            timestep_scores=summary.timestep_scores.tolist(),
            timestep_predictions=summary.timestep_predictions.tolist(),
            finalized_intervals=[i.to_dict() for i in summary.finalized_intervals],
            emitted_window_steps=emitted_steps,
            timestamps=list(summary.timestamps) if summary.timestamps is not None else None,
            ground_truth_comparison=gt_cmp_payload,
        )

    return application


app = create_app()
