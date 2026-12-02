"""Artifact loading and consistency validation for SatGuard inference."""

from __future__ import annotations

from dataclasses import dataclass
import json
from pathlib import Path
import pickle
from typing import Any

import numpy as np

from satguard.data.preprocess import TelemetryScaler
from satguard.data.windows import WindowConfig
from satguard.evaluation.threshold import ThresholdConfig
from satguard.models.baselines import AnomalyDetector


class ArtifactValidationError(ValueError):
    """Raised when saved run metadata or channel artifacts are corrupted or inconsistent."""


@dataclass(frozen=True)
class LoadedChannelArtifacts:
    """Validated artifact bundle for a single channel from a saved experiment run."""

    run_dir: Path
    channel_id: str
    model_type: str
    spacecraft: str | None
    n_features: int
    window_config: WindowConfig
    threshold: float
    threshold_method: str
    threshold_config: ThresholdConfig | None
    scaler: TelemetryScaler
    detector: AnomalyDetector
    run_config: dict[str, Any]
    timestamp_utc: str | None = None


def _read_json_dict(path: Path, label: str) -> dict[str, Any]:
    """Read and parse a JSON object from ``path`` with explicit validation errors."""
    if not path.is_file():
        raise FileNotFoundError(f"{label} not found: {path}")
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ArtifactValidationError(f"Failed to parse {label} at {path}: {exc}") from exc
    if not isinstance(payload, dict):
        raise ArtifactValidationError(f"{label} at {path} must be a JSON object.")
    return payload


def _validate_loaded_scaler(scaler_payload: dict[str, Any], channel_id: str) -> TelemetryScaler:
    """Restore and validate a serialized ``TelemetryScaler``."""
    required_keys = ("n_features", "mean", "raw_std", "effective_std", "zero_variance_features")
    for key in required_keys:
        if key not in scaler_payload:
            raise ArtifactValidationError(
                f"scaler.json for channel {channel_id!r} is missing required key {key!r}."
            )
    try:
        scaler = TelemetryScaler.from_dict(scaler_payload)
    except (KeyError, TypeError, ValueError) as exc:
        raise ArtifactValidationError(
            f"Invalid scaler.json for channel {channel_id!r}: {exc}"
        ) from exc

    if scaler.n_features_ is None or scaler.n_features_ < 1:
        raise ArtifactValidationError(
            f"scaler.json for channel {channel_id!r} has invalid n_features={scaler.n_features_}."
        )

    expected_shape = (scaler.n_features_,)
    for attr_name in ("mean_", "raw_std_", "effective_std_"):
        arr = getattr(scaler, attr_name)
        if arr is None or arr.shape != expected_shape or not np.all(np.isfinite(arr)):
            raise ArtifactValidationError(
                f"scaler.json for channel {channel_id!r} has invalid or non-finite {attr_name}."
            )

    if np.any(scaler.effective_std_ <= 0.0):
        raise ArtifactValidationError(
            f"scaler.json for channel {channel_id!r} has non-positive effective_std values."
        )

    return scaler


def _validate_loaded_threshold(
    threshold_payload: dict[str, Any],
    channel_id: str,
) -> tuple[float, str, ThresholdConfig | None]:
    """Validate serialized ``threshold.json`` payload."""
    if "threshold" not in threshold_payload or "method" not in threshold_payload:
        raise ArtifactValidationError(
            f"threshold.json for channel {channel_id!r} must contain 'threshold' and 'method'."
        )
    try:
        threshold = float(threshold_payload["threshold"])
    except (TypeError, ValueError) as exc:
        raise ArtifactValidationError(
            f"Invalid threshold value in threshold.json for channel {channel_id!r}: {exc}"
        ) from exc

    if not np.isfinite(threshold):
        raise ArtifactValidationError(
            f"Non-finite threshold in threshold.json for channel {channel_id!r}: {threshold}."
        )

    method = str(threshold_payload["method"])
    cfg_obj: ThresholdConfig | None = None
    if "config" in threshold_payload and threshold_payload["config"] is not None:
        cfg_raw = threshold_payload["config"]
        if not isinstance(cfg_raw, dict):
            raise ArtifactValidationError(
                f"threshold.json 'config' for channel {channel_id!r} must be a JSON object."
            )
        try:
            cfg_obj = ThresholdConfig(
                method=str(cfg_raw.get("method", method)),
                quantile=float(cfg_raw.get("quantile", 0.99)),
                target_far=float(cfg_raw.get("target_far", 0.01)),
                std_multiplier=float(cfg_raw.get("std_multiplier", 3.0)),
            )
        except (TypeError, ValueError) as exc:
            raise ArtifactValidationError(
                f"Invalid threshold config in threshold.json for channel {channel_id!r}: {exc}"
            ) from exc
        if cfg_obj.method != method:
            raise ArtifactValidationError(
                f"threshold.json method mismatch for channel {channel_id!r}: "
                f"{method!r} != {cfg_obj.method!r}."
            )

    return threshold, method, cfg_obj


def _load_and_validate_detector(
    model_path: Path,
    channel_id: str,
    expected_model_type: str,
    expected_n_features: int,
    expected_window_length: int,
) -> AnomalyDetector:
    """Load ``model.pkl`` and verify it matches run metadata and scaler dimensions."""
    if not model_path.is_file():
        raise FileNotFoundError(f"model.pkl not found: {model_path}")

    try:
        with model_path.open("rb") as handle:
            detector = pickle.load(handle)
    except Exception as exc:
        raise ArtifactValidationError(
            f"Failed to unpickle model.pkl for channel {channel_id!r}: {exc}"
        ) from exc

    if not (
        hasattr(detector, "score_windows")
        and callable(detector.score_windows)
        and hasattr(detector, "get_config")
        and callable(detector.get_config)
    ):
        raise ArtifactValidationError(
            f"Loaded model.pkl for channel {channel_id!r} does not implement AnomalyDetector."
        )

    try:
        detector_cfg = detector.get_config()
    except Exception as exc:
        raise ArtifactValidationError(
            f"Failed to read get_config() from model.pkl for channel {channel_id!r}: {exc}"
        ) from exc

    detector_model_type = getattr(detector, "name", None) or (
        detector_cfg.get("model_type") if isinstance(detector_cfg, dict) else None
    )
    if detector_model_type != expected_model_type:
        raise ArtifactValidationError(
            f"Model type mismatch for channel {channel_id!r}: "
            f"run_summary.json specifies {expected_model_type!r}, "
            f"but model.pkl is {detector_model_type!r}."
        )

    detector_n_features = getattr(detector, "n_features_", None)
    if detector_n_features is None:
        raise ArtifactValidationError(
            f"Loaded detector for channel {channel_id!r} appears unfitted (n_features_ is None)."
        )
    if int(detector_n_features) != expected_n_features:
        raise ArtifactValidationError(
            f"Feature count mismatch for channel {channel_id!r}: "
            f"scaler.json has {expected_n_features}, model.pkl has {detector_n_features}."
        )

    detector_window_length = getattr(detector, "window_length_", None)
    if detector_window_length is not None and int(detector_window_length) != expected_window_length:
        raise ArtifactValidationError(
            f"Window length mismatch for channel {channel_id!r}: "
            f"run_summary.json has {expected_window_length}, model.pkl has {detector_window_length}."
        )

    return detector


def load_channel_artifacts(run_dir: str | Path, channel_id: str) -> LoadedChannelArtifacts:
    """Load and cross-validate saved experiment artifacts for ``(run_dir, channel_id)``.

    Reads ``run_summary.json`` from ``run_dir`` and loads ``scaler.json``,
    ``threshold.json``, and ``model.pkl`` from ``<run_dir>/artifacts/<channel_id>``.
    """
    if not isinstance(channel_id, str) or not channel_id.strip():
        raise ValueError(f"channel_id must be a non-empty string, got {channel_id!r}.")

    root = Path(run_dir)
    if not root.is_dir():
        raise FileNotFoundError(f"Run directory not found: {root}")

    summary = _read_json_dict(root / "run_summary.json", label="run_summary.json")

    run_config = summary.get("config")
    if not isinstance(run_config, dict):
        raise ArtifactValidationError("run_summary.json is missing a valid 'config' object.")

    for req_key in ("model_type", "window_length", "stride"):
        if req_key not in run_config:
            raise ArtifactValidationError(
                f"run_summary.json 'config' is missing required key {req_key!r}."
            )

    model_type = str(run_config["model_type"])
    try:
        window_config = WindowConfig(
            window_length=int(run_config["window_length"]),
            stride=int(run_config["stride"]),
            label_rule=str(run_config.get("label_rule", "overlap_any")),
        )
    except (TypeError, ValueError) as exc:
        raise ArtifactValidationError(
            f"Invalid window configuration in run_summary.json: {exc}"
        ) from exc

    channels_list = summary.get("channels")
    if not isinstance(channels_list, list):
        raise ArtifactValidationError("run_summary.json is missing a valid 'channels' list.")

    matching_records = [
        rec for rec in channels_list
        if isinstance(rec, dict) and rec.get("channel_id") == channel_id
    ]
    if not matching_records:
        raise ArtifactValidationError(
            f"Channel {channel_id!r} not found in run_summary.json at {root}."
        )
    if len(matching_records) > 1:
        raise ArtifactValidationError(
            f"Duplicate entries for channel {channel_id!r} in run_summary.json at {root}."
        )
    channel_record = matching_records[0]

    channel_dir = root / "artifacts" / channel_id
    if not channel_dir.is_dir():
        raise FileNotFoundError(
            f"Channel artifact directory not found for {channel_id!r}: {channel_dir}"
        )

    scaler_payload = _read_json_dict(channel_dir / "scaler.json", label="scaler.json")
    scaler = _validate_loaded_scaler(scaler_payload, channel_id=channel_id)
    assert scaler.n_features_ is not None

    if "zero_variance_features" in channel_record:
        summary_zvf = [int(i) for i in channel_record["zero_variance_features"]]
        if list(scaler.zero_variance_features_) != summary_zvf:
            raise ArtifactValidationError(
                f"zero_variance_features mismatch for channel {channel_id!r}: "
                f"run_summary.json has {summary_zvf}, scaler.json has "
                f"{list(scaler.zero_variance_features_)}."
            )

    threshold_payload = _read_json_dict(channel_dir / "threshold.json", label="threshold.json")
    threshold, threshold_method, threshold_cfg = _validate_loaded_threshold(
        threshold_payload, channel_id=channel_id
    )

    summary_thresh = channel_record.get("threshold")
    if isinstance(summary_thresh, dict) and "threshold" in summary_thresh:
        expected_thresh = float(summary_thresh["threshold"])
        if not np.isclose(threshold, expected_thresh, rtol=0.0, atol=1e-12):
            raise ArtifactValidationError(
                f"Threshold mismatch for channel {channel_id!r}: "
                f"run_summary.json has {expected_thresh}, threshold.json has {threshold}."
            )

    summary_thresh_cfg = run_config.get("threshold")
    if isinstance(summary_thresh_cfg, dict) and "method" in summary_thresh_cfg:
        if str(summary_thresh_cfg["method"]) != threshold_method:
            raise ArtifactValidationError(
                f"Threshold method mismatch for channel {channel_id!r}: "
                f"run_summary.json has {summary_thresh_cfg['method']!r}, "
                f"threshold.json has {threshold_method!r}."
            )

    detector = _load_and_validate_detector(
        model_path=channel_dir / "model.pkl",
        channel_id=channel_id,
        expected_model_type=model_type,
        expected_n_features=scaler.n_features_,
        expected_window_length=window_config.window_length,
    )

    return LoadedChannelArtifacts(
        run_dir=root,
        channel_id=channel_id,
        model_type=model_type,
        spacecraft=(
            str(channel_record["spacecraft"])
            if channel_record.get("spacecraft") is not None
            else None
        ),
        n_features=scaler.n_features_,
        window_config=window_config,
        threshold=threshold,
        threshold_method=threshold_method,
        threshold_config=threshold_cfg,
        scaler=scaler,
        detector=detector,
        run_config=dict(run_config),
        timestamp_utc=(
            str(summary["timestamp_utc"])
            if summary.get("timestamp_utc") is not None
            else None
        ),
    )
