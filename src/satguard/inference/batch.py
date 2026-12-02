"""Batch telemetry scoring and anomaly-interval generation for SatGuard."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Sequence

import numpy as np

from satguard.data.preprocess import _validate_2d_finite
from satguard.data.windows import WindowConfig, generate_windows
from satguard.evaluation.metrics import windows_to_timestep_predictions
from satguard.inference.artifacts import LoadedChannelArtifacts, load_channel_artifacts
from satguard.inference.intervals import (
    AnomalyInterval,
    IntervalConfig,
    _to_json_scalar,
    build_anomaly_intervals,
)


@dataclass(frozen=True)
class BatchInferenceResult:
    """Batch inference outputs at window, timestep, and grouped-interval levels."""

    channel_id: str
    model_type: str
    n_timesteps: int
    n_features: int
    n_windows: int
    threshold: float
    threshold_method: str
    window_config: WindowConfig
    interval_config: IntervalConfig
    window_start_indices: np.ndarray
    window_end_indices: np.ndarray
    window_scores: np.ndarray
    window_predictions: np.ndarray
    window_channel_scores: np.ndarray | None
    timestep_scores: np.ndarray
    timestep_predictions: np.ndarray
    intervals: tuple[AnomalyInterval, ...]
    timestamps: tuple[Any, ...] | None = None

    def to_dict(self) -> dict[str, Any]:
        """Return a JSON-serializable dictionary representation of the inference result."""
        return {
            "channel_id": self.channel_id,
            "model_type": self.model_type,
            "n_timesteps": self.n_timesteps,
            "n_features": self.n_features,
            "n_windows": self.n_windows,
            "threshold": self.threshold,
            "threshold_method": self.threshold_method,
            "window_config": {
                "window_length": self.window_config.window_length,
                "stride": self.window_config.stride,
                "label_rule": self.window_config.label_rule,
            },
            "interval_config": self.interval_config.to_dict(),
            "window_start_indices": self.window_start_indices.tolist(),
            "window_end_indices": self.window_end_indices.tolist(),
            "window_scores": self.window_scores.tolist(),
            "window_predictions": self.window_predictions.tolist(),
            "window_channel_scores": (
                self.window_channel_scores.tolist()
                if self.window_channel_scores is not None
                else None
            ),
            "timestep_scores": self.timestep_scores.tolist(),
            "timestep_predictions": self.timestep_predictions.tolist(),
            "intervals": [interval.to_dict() for interval in self.intervals],
            "timestamps": list(self.timestamps) if self.timestamps is not None else None,
        }


def _validate_inference_telemetry(
    telemetry: np.ndarray,
    expected_n_features: int,
    min_sequence_length: int,
    channel_id: str,
) -> np.ndarray:
    """Validate incoming 2D telemetry array for batch inference."""
    try:
        arr = _validate_2d_finite(telemetry, name=f"{channel_id}.telemetry")
    except TypeError as exc:
        raise ValueError(f"{channel_id}.telemetry must contain numeric values: {exc}") from exc

    if arr.shape[1] != expected_n_features:
        raise ValueError(
            f"{channel_id}.telemetry feature count ({arr.shape[1]}) does not match "
            f"loaded artifact feature count ({expected_n_features})."
        )
    if arr.shape[0] < min_sequence_length:
        raise ValueError(
            f"{channel_id}.telemetry has length {arr.shape[0]}, which is shorter than "
            f"required window_length={min_sequence_length}."
        )
    return arr


def _validate_timestamps(
    timestamps: Sequence[Any] | np.ndarray | None,
    expected_length: int,
) -> tuple[Any, ...] | None:
    """Validate optional 1D timestamps matching the telemetry sequence length."""
    if timestamps is None:
        return None
    if isinstance(timestamps, (str, bytes)):
        raise ValueError("timestamps must be a 1D sequence, not a string or bytes.")
    if isinstance(timestamps, np.ndarray):
        if timestamps.ndim != 1:
            raise ValueError(f"timestamps must be 1D, got shape {timestamps.shape}.")
        if timestamps.shape[0] != expected_length:
            raise ValueError(
                f"timestamps length ({timestamps.shape[0]}) does not match telemetry length ({expected_length})."
            )
        return tuple(_to_json_scalar(v) for v in timestamps)
    try:
        ts_list = list(timestamps)
    except TypeError as exc:
        raise ValueError(f"timestamps must be a sequence: {exc}") from exc
    if len(ts_list) != expected_length:
        raise ValueError(
            f"timestamps length ({len(ts_list)}) does not match telemetry length ({expected_length})."
        )
    return tuple(_to_json_scalar(v) for v in ts_list)


def score_telemetry_batch(
    artifacts: LoadedChannelArtifacts,
    telemetry: np.ndarray,
    timestamps: Sequence[Any] | np.ndarray | None = None,
    merge_gap_steps: int = 0,
    min_interval_steps: int = 1,
) -> BatchInferenceResult:
    """Score a batch of telemetry using pre-loaded artifacts without retraining.

    Applies the exact training-fitted ``TelemetryScaler``, ``WindowConfig``,
    ``AnomalyDetector.score_windows``, and validation-selected ``threshold``
    used during evaluation. Overlapping windows map to timestep scores via
    elementwise maximum, and a timestep is predicted anomalous when at least one
    covering window has ``window_score > threshold``.
    """
    interval_cfg = IntervalConfig(
        merge_gap_steps=merge_gap_steps,
        min_interval_steps=min_interval_steps,
    )
    arr = _validate_inference_telemetry(
        telemetry=telemetry,
        expected_n_features=artifacts.n_features,
        min_sequence_length=artifacts.window_config.window_length,
        channel_id=artifacts.channel_id,
    )
    ts_tuple = _validate_timestamps(timestamps, expected_length=arr.shape[0])

    scaled = artifacts.scaler.transform(arr, name=f"{artifacts.channel_id}.inference")
    windowed = generate_windows(
        scaled,
        config=artifacts.window_config,
        split_name="inference",
        source_offset=0,
        anomaly_intervals=None,
    )

    detector_scores = artifacts.detector.score_windows(windowed.windows)
    window_scores = np.asarray(detector_scores.window_scores, dtype=np.float64)
    if window_scores.ndim != 1 or window_scores.shape[0] != windowed.windows.shape[0]:
        raise ValueError(
            f"Detector returned unexpected window_scores shape {window_scores.shape} "
            f"for {windowed.windows.shape[0]} windows."
        )
    if not np.all(np.isfinite(window_scores)):
        raise ValueError("Detector returned non-finite window_scores.")

    window_channel_scores: np.ndarray | None = None
    if detector_scores.channel_scores is not None:
        chan_arr = np.asarray(detector_scores.channel_scores, dtype=np.float64)
        if chan_arr.shape != (windowed.windows.shape[0], artifacts.n_features):
            raise ValueError(
                f"Detector returned unexpected channel_scores shape {chan_arr.shape}, "
                f"expected ({windowed.windows.shape[0]}, {artifacts.n_features})."
            )
        if not np.all(np.isfinite(chan_arr)):
            raise ValueError("Detector returned non-finite channel_scores.")
        window_channel_scores = chan_arr

    window_predictions = window_scores > artifacts.threshold
    timestep_predictions, timestep_scores = windows_to_timestep_predictions(
        test_length=arr.shape[0],
        start_indices=windowed.start_indices,
        end_indices=windowed.end_indices,
        window_scores=window_scores,
        threshold=artifacts.threshold,
        source_offset=0,
    )

    intervals = build_anomaly_intervals(
        channel_id=artifacts.channel_id,
        timestep_predictions=timestep_predictions,
        timestep_scores=timestep_scores,
        window_start_indices=windowed.start_indices,
        window_end_indices=windowed.end_indices,
        window_scores=window_scores,
        threshold=artifacts.threshold,
        window_channel_scores=window_channel_scores,
        timestamps=ts_tuple,
        interval_config=interval_cfg,
    )

    return BatchInferenceResult(
        channel_id=artifacts.channel_id,
        model_type=artifacts.model_type,
        n_timesteps=int(arr.shape[0]),
        n_features=int(arr.shape[1]),
        n_windows=int(windowed.windows.shape[0]),
        threshold=artifacts.threshold,
        threshold_method=artifacts.threshold_method,
        window_config=artifacts.window_config,
        interval_config=interval_cfg,
        window_start_indices=windowed.start_indices,
        window_end_indices=windowed.end_indices,
        window_scores=window_scores,
        window_predictions=window_predictions,
        window_channel_scores=window_channel_scores,
        timestep_scores=timestep_scores,
        timestep_predictions=timestep_predictions,
        intervals=intervals,
        timestamps=ts_tuple,
    )


def score_channel_from_run(
    run_dir: str | Path,
    channel_id: str,
    telemetry: np.ndarray,
    timestamps: Sequence[Any] | np.ndarray | None = None,
    merge_gap_steps: int = 0,
    min_interval_steps: int = 1,
) -> BatchInferenceResult:
    """Load saved artifacts for ``(run_dir, channel_id)`` and score ``telemetry``."""
    artifacts = load_channel_artifacts(run_dir=run_dir, channel_id=channel_id)
    return score_telemetry_batch(
        artifacts=artifacts,
        telemetry=telemetry,
        timestamps=timestamps,
        merge_gap_steps=merge_gap_steps,
        min_interval_steps=min_interval_steps,
    )
