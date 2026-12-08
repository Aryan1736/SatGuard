"""Evidence-based anomaly interval investigation for SatGuard inference."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable, Literal, Sequence

import numpy as np

from satguard.data.preprocess import _validate_2d_finite
from satguard.data.windows import WindowConfig
from satguard.evaluation.metrics import sort_and_merge_intervals
from satguard.evaluation.threshold import ThresholdConfig
from satguard.inference.artifacts import LoadedChannelArtifacts, select_model_features
from satguard.inference.batch import BatchInferenceResult, _validate_timestamps
from satguard.inference.intervals import AnomalyInterval, IntervalConfig, _is_strict_int
from satguard.inference.streaming import StreamingReplaySummary

CHANNEL_EVIDENCE_DISCLAIMER = (
    "Channel-level scores reflect model anomaly contributions only; "
    "they do not diagnose physical spacecraft faults or root causes."
)

OverlapClassification = Literal[
    "true_positive_overlap",
    "false_positive_no_overlap",
    "unavailable",
]


@dataclass(frozen=True)
class InvestigationConfig:
    """Configuration for interval evidence extraction and context bounding."""

    context_before_steps: int = 50
    context_after_steps: int = 50
    top_k_channels: int | None = 5

    def __post_init__(self) -> None:
        if not _is_strict_int(self.context_before_steps) or int(self.context_before_steps) < 0:
            raise ValueError(
                f"context_before_steps must be an integer >= 0, got {self.context_before_steps!r}."
            )
        if not _is_strict_int(self.context_after_steps) or int(self.context_after_steps) < 0:
            raise ValueError(
                f"context_after_steps must be an integer >= 0, got {self.context_after_steps!r}."
            )
        if self.top_k_channels is not None:
            if not _is_strict_int(self.top_k_channels) or int(self.top_k_channels) < 1:
                raise ValueError(
                    f"top_k_channels must be None or an integer >= 1, got {self.top_k_channels!r}."
                )
            object.__setattr__(self, "top_k_channels", int(self.top_k_channels))
        object.__setattr__(self, "context_before_steps", int(self.context_before_steps))
        object.__setattr__(self, "context_after_steps", int(self.context_after_steps))

    def to_dict(self) -> dict[str, Any]:
        """Return JSON-serializable investigation configuration."""
        return {
            "context_before_steps": self.context_before_steps,
            "context_after_steps": self.context_after_steps,
            "top_k_channels": self.top_k_channels,
        }


@dataclass(frozen=True)
class ModelProvenance:
    """Reproducibility provenance linking an interval report to its model and run config."""

    run_id: str
    run_dir: str
    channel_id: str
    model_type: str
    spacecraft: str | None
    n_features: int
    threshold: float
    threshold_method: str
    threshold_config: ThresholdConfig | None
    window_config: WindowConfig
    interval_config: IntervalConfig
    run_config: dict[str, Any]
    timestamp_utc: str | None = None
    feature_indices: tuple[int, ...] | None = None

    def to_dict(self) -> dict[str, Any]:
        """Return deterministic JSON-serializable provenance dictionary."""
        thresh_cfg_dict: dict[str, Any] | None = None
        if self.threshold_config is not None:
            thresh_cfg_dict = {
                "method": self.threshold_config.method,
                "quantile": self.threshold_config.quantile,
                "target_far": self.threshold_config.target_far,
                "std_multiplier": self.threshold_config.std_multiplier,
            }
        return {
            "run_id": self.run_id,
            "run_dir": self.run_dir,
            "channel_id": self.channel_id,
            "model_type": self.model_type,
            "spacecraft": self.spacecraft,
            "n_features": self.n_features,
            "feature_indices": (
                list(self.feature_indices) if self.feature_indices is not None else None
            ),
            "threshold": self.threshold,
            "threshold_method": self.threshold_method,
            "threshold_config": thresh_cfg_dict,
            "window_config": {
                "window_length": self.window_config.window_length,
                "stride": self.window_config.stride,
                "label_rule": self.window_config.label_rule,
            },
            "interval_config": self.interval_config.to_dict(),
            "run_config": dict(self.run_config),
            "timestamp_utc": self.timestamp_utc,
        }


@dataclass(frozen=True)
class ChannelEvidenceItem:
    """Single ranked telemetry feature contribution for a detected interval."""

    feature_index: int
    feature_name: str
    contribution_score: float
    rank: int
    relative_share: float | None

    def to_dict(self) -> dict[str, Any]:
        """Return JSON-serializable feature contribution item."""
        return {
            "feature_index": self.feature_index,
            "feature_name": self.feature_name,
            "contribution_score": self.contribution_score,
            "rank": self.rank,
            "relative_share": self.relative_share,
        }


@dataclass(frozen=True)
class ChannelEvidenceSummary:
    """Ranked channel/feature evidence or explicit unavailability notice."""

    available: bool
    evidence_type: str | None
    unavailable_reason: str | None
    ranked_channels: tuple[ChannelEvidenceItem, ...]
    disclaimer: str = CHANNEL_EVIDENCE_DISCLAIMER

    def to_dict(self) -> dict[str, Any]:
        """Return JSON-serializable channel evidence summary."""
        return {
            "available": self.available,
            "evidence_type": self.evidence_type,
            "unavailable_reason": self.unavailable_reason,
            "ranked_channels": [item.to_dict() for item in self.ranked_channels],
            "disclaimer": self.disclaimer,
        }


@dataclass(frozen=True)
class TelemetryContextWindow:
    """Bounded raw telemetry and aligned score/prediction context around an interval."""

    context_start_idx: int
    context_end_idx: int
    interval_start_idx: int
    interval_end_idx: int
    sample_indices: tuple[int, ...]
    timestamps: tuple[Any, ...] | None
    telemetry: np.ndarray
    timestep_scores: np.ndarray
    timestep_predictions: np.ndarray
    threshold: float

    def to_dict(self) -> dict[str, Any]:
        """Return JSON-serializable telemetry context window."""
        return {
            "context_start_idx": self.context_start_idx,
            "context_end_idx": self.context_end_idx,
            "interval_start_idx": self.interval_start_idx,
            "interval_end_idx": self.interval_end_idx,
            "sample_indices": list(self.sample_indices),
            "timestamps": list(self.timestamps) if self.timestamps is not None else None,
            "telemetry": self.telemetry.tolist(),
            "timestep_scores": self.timestep_scores.tolist(),
            "timestep_predictions": self.timestep_predictions.tolist(),
            "threshold": self.threshold,
        }


@dataclass(frozen=True)
class GroundTruthOverlapItem:
    """Overlap details between a detected interval and one ground-truth interval."""

    gt_start_idx: int
    gt_end_idx: int
    overlap_start_idx: int
    overlap_end_idx: int
    overlap_steps: int
    iou: float
    detection_delay_steps: int

    def to_dict(self) -> dict[str, Any]:
        """Return JSON-serializable ground-truth overlap item."""
        return {
            "gt_start_idx": self.gt_start_idx,
            "gt_end_idx": self.gt_end_idx,
            "overlap_start_idx": self.overlap_start_idx,
            "overlap_end_idx": self.overlap_end_idx,
            "overlap_steps": self.overlap_steps,
            "iou": self.iou,
            "detection_delay_steps": self.detection_delay_steps,
        }


@dataclass(frozen=True)
class GroundTruthOverlapSummary:
    """Evaluation-only comparison of a detected interval against reference ground truth."""

    available: bool
    unavailable_reason: str | None
    matched_ground_truth: tuple[GroundTruthOverlapItem, ...]
    total_overlap_steps: int
    classification: OverlapClassification

    def to_dict(self) -> dict[str, Any]:
        """Return JSON-serializable ground-truth overlap summary."""
        return {
            "available": self.available,
            "unavailable_reason": self.unavailable_reason,
            "matched_ground_truth": [item.to_dict() for item in self.matched_ground_truth],
            "total_overlap_steps": self.total_overlap_steps,
            "classification": self.classification,
        }


@dataclass(frozen=True)
class IntervalInvestigationReport:
    """Complete evidence-based investigation report for one detected anomaly interval."""

    interval: AnomalyInterval
    provenance: ModelProvenance
    channel_evidence: ChannelEvidenceSummary
    context_window: TelemetryContextWindow
    ground_truth_overlap: GroundTruthOverlapSummary

    def to_dict(self) -> dict[str, Any]:
        """Return JSON-serializable investigation report."""
        return {
            "interval": self.interval.to_dict(),
            "provenance": self.provenance.to_dict(),
            "channel_evidence": self.channel_evidence.to_dict(),
            "context_window": self.context_window.to_dict(),
            "ground_truth_overlap": self.ground_truth_overlap.to_dict(),
        }


def _resolve_feature_names(
    n_features: int,
    feature_names: Sequence[str] | None = None,
) -> tuple[str, ...]:
    """Validate optional feature names or generate default ``feature_i`` labels."""
    if n_features < 1:
        raise ValueError(f"n_features must be >= 1, got {n_features}.")
    if feature_names is None:
        return tuple(f"feature_{idx}" for idx in range(n_features))
    if isinstance(feature_names, (str, bytes)):
        raise ValueError("feature_names must be a sequence of strings, not str or bytes.")
    names_list = list(feature_names)
    if len(names_list) != n_features:
        raise ValueError(
            f"feature_names length ({len(names_list)}) does not match n_features ({n_features})."
        )
    resolved: list[str] = []
    for idx, name in enumerate(names_list):
        if not isinstance(name, str) or not name.strip():
            raise ValueError(f"feature_names[{idx}] must be a non-blank string, got {name!r}.")
        resolved.append(name)
    return tuple(resolved)


def build_model_provenance(
    artifacts: LoadedChannelArtifacts,
    interval_config: IntervalConfig,
) -> ModelProvenance:
    """Extract deterministic model, run, and configuration provenance from loaded artifacts."""
    return ModelProvenance(
        run_id=artifacts.run_dir.name,
        run_dir=str(artifacts.run_dir),
        channel_id=artifacts.channel_id,
        model_type=artifacts.model_type,
        spacecraft=artifacts.spacecraft,
        n_features=artifacts.n_features,
        threshold=float(artifacts.threshold),
        threshold_method=artifacts.threshold_method,
        threshold_config=artifacts.threshold_config,
        window_config=artifacts.window_config,
        interval_config=interval_config,
        run_config=dict(artifacts.run_config),
        timestamp_utc=artifacts.timestamp_utc,
        feature_indices=artifacts.feature_indices,
    )


def rank_channel_evidence(
    interval: AnomalyInterval,
    model_type: str,
    top_k: int | None = 5,
    feature_names: Sequence[str] | None = None,
    expected_n_features: int | None = None,
    feature_indices: tuple[int, ...] | None = None,
    raw_n_features: int | None = None,
) -> ChannelEvidenceSummary:
    """Rank per-feature contributions for an interval when supplied by the detector."""
    if top_k is not None:
        if not _is_strict_int(top_k) or int(top_k) < 1:
            raise ValueError(f"top_k must be None or an integer >= 1, got {top_k!r}.")
        top_k = int(top_k)

    name_count = raw_n_features if raw_n_features is not None else expected_n_features
    if name_count is not None and feature_names is not None:
        _resolve_feature_names(name_count, feature_names)

    if interval.channel_scores is None:
        return ChannelEvidenceSummary(
            available=False,
            evidence_type=None,
            unavailable_reason=(
                f"Model type {model_type!r} does not provide per-feature channel scores."
            ),
            ranked_channels=(),
        )

    scores = [float(s) for s in interval.channel_scores]
    n_model_features = len(scores)
    if expected_n_features is not None and n_model_features != expected_n_features:
        raise ValueError(
            f"interval.channel_scores length ({n_model_features}) does not match "
            f"expected_n_features ({expected_n_features})."
        )
    if feature_indices is not None and len(feature_indices) != n_model_features:
        raise ValueError(
            f"feature_indices length ({len(feature_indices)}) does not match "
            f"interval.channel_scores length ({n_model_features})."
        )
    if not scores or any(not np.isfinite(s) for s in scores):
        raise ValueError("interval.channel_scores must be non-empty and finite.")

    source_indices = (
        list(feature_indices) if feature_indices is not None else list(range(n_model_features))
    )
    if feature_names is not None:
        resolved_count = (
            raw_n_features
            if raw_n_features is not None
            else max(source_indices) + 1
        )
        all_names = _resolve_feature_names(resolved_count, feature_names)
        names = tuple(all_names[src_idx] for src_idx in source_indices)
    else:
        names = tuple(f"feature_{src_idx}" for src_idx in source_indices)

    all_non_negative = all(s >= 0.0 for s in scores)
    total_score = float(sum(scores))

    ordered_positions = sorted(
        range(n_model_features),
        key=lambda pos: (-scores[pos], source_indices[pos]),
    )
    if top_k is not None:
        ordered_positions = ordered_positions[:top_k]

    ranked: list[ChannelEvidenceItem] = []
    for rank_pos, pos in enumerate(ordered_positions, start=1):
        val = scores[pos]
        src_idx = source_indices[pos]
        share = (
            float(val / total_score)
            if (all_non_negative and total_score > 0.0)
            else None
        )
        ranked.append(
            ChannelEvidenceItem(
                feature_index=src_idx,
                feature_name=names[pos],
                contribution_score=val,
                rank=rank_pos,
                relative_share=share,
            )
        )

    return ChannelEvidenceSummary(
        available=True,
        evidence_type="per_feature_max_anomalous_window_score",
        unavailable_reason=None,
        ranked_channels=tuple(ranked),
    )


def extract_telemetry_context(
    telemetry: np.ndarray,
    timestep_scores: np.ndarray,
    timestep_predictions: np.ndarray,
    threshold: float,
    start_idx: int,
    end_idx: int,
    before_steps: int = 50,
    after_steps: int = 50,
    timestamps: Sequence[Any] | np.ndarray | None = None,
) -> TelemetryContextWindow:
    """Extract a clamped raw-telemetry context window aligned with scores and predictions."""
    raw_arr = _validate_2d_finite(telemetry, name="telemetry")
    n_timesteps = raw_arr.shape[0]

    scores_arr = np.asarray(timestep_scores, dtype=np.float64)
    if scores_arr.ndim != 1 or scores_arr.shape[0] != n_timesteps:
        raise ValueError(
            f"timestep_scores must be 1D of length {n_timesteps}, got shape {scores_arr.shape}."
        )
    if not np.all(np.isfinite(scores_arr)):
        raise ValueError("timestep_scores contains non-finite values.")

    preds_arr = np.asarray(timestep_predictions, dtype=bool)
    if preds_arr.ndim != 1 or preds_arr.shape[0] != n_timesteps:
        raise ValueError(
            f"timestep_predictions must be 1D of length {n_timesteps}, got shape {preds_arr.shape}."
        )

    if not _is_strict_int(before_steps) or int(before_steps) < 0:
        raise ValueError(f"before_steps must be an integer >= 0, got {before_steps!r}.")
    if not _is_strict_int(after_steps) or int(after_steps) < 0:
        raise ValueError(f"after_steps must be an integer >= 0, got {after_steps!r}.")

    if (
        not _is_strict_int(start_idx)
        or not _is_strict_int(end_idx)
        or start_idx < 0
        or end_idx < start_idx
        or end_idx >= n_timesteps
    ):
        raise ValueError(
            f"Interval [{start_idx}, {end_idx}] is out of bounds for n_timesteps={n_timesteps}."
        )

    ts_tuple = _validate_timestamps(timestamps, expected_length=n_timesteps)
    ctx_start = max(0, int(start_idx) - int(before_steps))
    ctx_end = min(n_timesteps - 1, int(end_idx) + int(after_steps))

    ctx_timestamps = (
        ts_tuple[ctx_start : ctx_end + 1]
        if ts_tuple is not None
        else None
    )

    return TelemetryContextWindow(
        context_start_idx=ctx_start,
        context_end_idx=ctx_end,
        interval_start_idx=int(start_idx),
        interval_end_idx=int(end_idx),
        sample_indices=tuple(range(ctx_start, ctx_end + 1)),
        timestamps=ctx_timestamps,
        telemetry=raw_arr[ctx_start : ctx_end + 1].copy(),
        timestep_scores=scores_arr[ctx_start : ctx_end + 1].copy(),
        timestep_predictions=preds_arr[ctx_start : ctx_end + 1].copy(),
        threshold=float(threshold),
    )


def compute_ground_truth_overlap(
    interval_start_idx: int,
    interval_end_idx: int,
    ground_truth_intervals: Iterable[tuple[int, int]] | None,
    n_timesteps: int,
) -> GroundTruthOverlapSummary:
    """Compute evaluation-only overlap between a detected interval and ground truth."""
    if (
        not _is_strict_int(interval_start_idx)
        or not _is_strict_int(interval_end_idx)
        or interval_start_idx < 0
        or interval_end_idx < interval_start_idx
        or interval_end_idx >= n_timesteps
    ):
        raise ValueError(
            f"Interval [{interval_start_idx}, {interval_end_idx}] is out of bounds for n_timesteps={n_timesteps}."
        )

    if ground_truth_intervals is None:
        return GroundTruthOverlapSummary(
            available=False,
            unavailable_reason="No ground-truth intervals were provided.",
            matched_ground_truth=(),
            total_overlap_steps=0,
            classification="unavailable",
        )

    normalized_gt = sort_and_merge_intervals(ground_truth_intervals)
    for gt_start, gt_end in normalized_gt:
        if gt_start < 0 or gt_end >= n_timesteps:
            raise ValueError(
                f"Ground-truth interval [{gt_start}, {gt_end}] is out of bounds for n_timesteps={n_timesteps}."
            )

    matched: list[GroundTruthOverlapItem] = []
    total_overlap = 0
    det_len = interval_end_idx - interval_start_idx + 1

    for gt_start, gt_end in normalized_gt:
        if interval_start_idx <= gt_end and interval_end_idx >= gt_start:
            ov_start = max(interval_start_idx, gt_start)
            ov_end = min(interval_end_idx, gt_end)
            ov_steps = ov_end - ov_start + 1
            gt_len = gt_end - gt_start + 1
            union_steps = det_len + gt_len - ov_steps
            iou = float(ov_steps / union_steps) if union_steps > 0 else 0.0
            delay = max(0, interval_start_idx - gt_start)
            total_overlap += ov_steps
            matched.append(
                GroundTruthOverlapItem(
                    gt_start_idx=gt_start,
                    gt_end_idx=gt_end,
                    overlap_start_idx=ov_start,
                    overlap_end_idx=ov_end,
                    overlap_steps=ov_steps,
                    iou=iou,
                    detection_delay_steps=delay,
                )
            )

    classification: OverlapClassification = (
        "true_positive_overlap" if matched else "false_positive_no_overlap"
    )
    return GroundTruthOverlapSummary(
        available=True,
        unavailable_reason=None,
        matched_ground_truth=tuple(matched),
        total_overlap_steps=total_overlap,
        classification=classification,
    )


def investigate_interval(
    interval: AnomalyInterval,
    artifacts: LoadedChannelArtifacts,
    telemetry: np.ndarray,
    timestep_scores: np.ndarray,
    timestep_predictions: np.ndarray,
    interval_config: IntervalConfig,
    timestamps: Sequence[Any] | np.ndarray | None = None,
    ground_truth_intervals: Iterable[tuple[int, int]] | None = None,
    feature_names: Sequence[str] | None = None,
    config: InvestigationConfig | None = None,
) -> IntervalInvestigationReport:
    """Build a complete evidence-based investigation report for one detected interval."""
    cfg = config or InvestigationConfig()
    if interval.channel_id != artifacts.channel_id:
        raise ValueError(
            f"Interval channel_id {interval.channel_id!r} does not match "
            f"artifact channel_id {artifacts.channel_id!r}."
        )

    raw_arr = _validate_2d_finite(telemetry, name="telemetry")
    select_model_features(raw_arr, artifacts=artifacts, context="telemetry")

    provenance = build_model_provenance(artifacts=artifacts, interval_config=interval_config)
    channel_evidence = rank_channel_evidence(
        interval=interval,
        model_type=artifacts.model_type,
        top_k=cfg.top_k_channels,
        feature_names=feature_names,
        expected_n_features=artifacts.n_features,
        feature_indices=artifacts.feature_indices,
        raw_n_features=raw_arr.shape[1],
    )
    context_window = extract_telemetry_context(
        telemetry=raw_arr,
        timestep_scores=timestep_scores,
        timestep_predictions=timestep_predictions,
        threshold=artifacts.threshold,
        start_idx=interval.start_idx,
        end_idx=interval.end_idx,
        before_steps=cfg.context_before_steps,
        after_steps=cfg.context_after_steps,
        timestamps=timestamps,
    )
    gt_overlap = compute_ground_truth_overlap(
        interval_start_idx=interval.start_idx,
        interval_end_idx=interval.end_idx,
        ground_truth_intervals=ground_truth_intervals,
        n_timesteps=raw_arr.shape[0],
    )

    return IntervalInvestigationReport(
        interval=interval,
        provenance=provenance,
        channel_evidence=channel_evidence,
        context_window=context_window,
        ground_truth_overlap=gt_overlap,
    )


def investigate_inference_result(
    result: BatchInferenceResult | StreamingReplaySummary,
    artifacts: LoadedChannelArtifacts,
    telemetry: np.ndarray,
    interval_index: int | None = None,
    ground_truth_intervals: Iterable[tuple[int, int]] | None = None,
    feature_names: Sequence[str] | None = None,
    config: InvestigationConfig | None = None,
) -> tuple[IntervalInvestigationReport, ...]:
    """Build investigation reports for detected intervals in a batch or streaming result."""
    if isinstance(result, BatchInferenceResult):
        intervals = result.intervals
    elif isinstance(result, StreamingReplaySummary):
        intervals = result.finalized_intervals
    else:
        raise TypeError(
            "result must be a BatchInferenceResult or StreamingReplaySummary, "
            f"got {type(result).__name__}."
        )

    if result.channel_id != artifacts.channel_id:
        raise ValueError(
            f"Result channel_id {result.channel_id!r} does not match "
            f"artifact channel_id {artifacts.channel_id!r}."
        )

    raw_arr = _validate_2d_finite(telemetry, name="telemetry")
    if raw_arr.shape[0] != result.n_timesteps:
        raise ValueError(
            f"telemetry timestep count ({raw_arr.shape[0]}) does not match result dimensions "
            f"({result.n_timesteps}, {result.n_features})."
        )
    select_model_features(raw_arr, artifacts=artifacts, context="telemetry")

    if interval_index is not None:
        if not _is_strict_int(interval_index) or interval_index < 0 or interval_index >= len(intervals):
            raise IndexError(
                f"interval_index {interval_index!r} out of range for {len(intervals)} intervals."
            )
        selected = (intervals[interval_index],)
    else:
        selected = intervals

    return tuple(
        investigate_interval(
            interval=interval,
            artifacts=artifacts,
            telemetry=raw_arr,
            timestep_scores=result.timestep_scores,
            timestep_predictions=result.timestep_predictions,
            interval_config=result.interval_config,
            timestamps=result.timestamps,
            ground_truth_intervals=ground_truth_intervals,
            feature_names=feature_names,
            config=config,
        )
        for interval in selected
    )
