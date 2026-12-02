"""Anomaly-interval grouping and post-processing for SatGuard inference."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable, Sequence

import numpy as np

from satguard.evaluation.metrics import mask_to_intervals


def _is_strict_int(value: Any) -> bool:
    return isinstance(value, (int, np.integer)) and not isinstance(value, bool)


@dataclass(frozen=True)
class IntervalConfig:
    """Configuration for grouping timestep detections into inclusive ``[start, end]`` intervals.

    Attributes:
        merge_gap_steps: Maximum number of non-anomalous timesteps between two consecutive
            detections to merge them into a single interval. ``0`` disables gap merging.
        min_interval_steps: Minimum inclusive interval duration (``end - start + 1``)
            required to retain an interval after gap merging.
    """

    merge_gap_steps: int = 0
    min_interval_steps: int = 1

    def __post_init__(self) -> None:
        if not _is_strict_int(self.merge_gap_steps) or int(self.merge_gap_steps) < 0:
            raise ValueError(
                f"merge_gap_steps must be an integer >= 0, got {self.merge_gap_steps!r}."
            )
        if not _is_strict_int(self.min_interval_steps) or int(self.min_interval_steps) < 1:
            raise ValueError(
                f"min_interval_steps must be an integer >= 1, got {self.min_interval_steps!r}."
            )
        object.__setattr__(self, "merge_gap_steps", int(self.merge_gap_steps))
        object.__setattr__(self, "min_interval_steps", int(self.min_interval_steps))

    def to_dict(self) -> dict[str, int]:
        """Return JSON-serializable interval post-processing configuration."""
        return {
            "merge_gap_steps": self.merge_gap_steps,
            "min_interval_steps": self.min_interval_steps,
        }


@dataclass(frozen=True)
class AnomalyInterval:
    """Grouped anomaly interval with inclusive ``[start_idx, end_idx]`` boundaries.

    Attributes:
        max_score: Maximum of ``timestep_scores`` across ``[start_idx, end_idx]``
            (where each timestep score is the maximum across covering windows).
        mean_score: Arithmetic mean of ``timestep_scores`` across ``[start_idx, end_idx]``
            (including any bridged gap timesteps when ``merge_gap_steps > 0``).
        channel_scores: Elementwise maximum of ``window_channel_scores`` across all
            anomalous windows (``window_score > threshold``) overlapping ``[start_idx, end_idx]``,
            or ``None`` when the detector does not provide per-feature scores.
    """

    channel_id: str
    start_idx: int
    end_idx: int
    duration_steps: int
    max_score: float
    mean_score: float
    threshold: float
    n_anomalous_windows: int
    start_timestamp: Any | None = None
    end_timestamp: Any | None = None
    channel_scores: tuple[float, ...] | None = None

    def to_dict(self) -> dict[str, Any]:
        """Return JSON-serializable dictionary representation."""
        return {
            "channel_id": self.channel_id,
            "start_idx": self.start_idx,
            "end_idx": self.end_idx,
            "duration_steps": self.duration_steps,
            "start_timestamp": self.start_timestamp,
            "end_timestamp": self.end_timestamp,
            "max_score": self.max_score,
            "mean_score": self.mean_score,
            "threshold": self.threshold,
            "n_anomalous_windows": self.n_anomalous_windows,
            "channel_scores": list(self.channel_scores) if self.channel_scores is not None else None,
        }


def postprocess_raw_intervals(
    intervals: Iterable[tuple[int, int]],
    merge_gap_steps: int = 0,
    min_interval_steps: int = 1,
) -> tuple[tuple[int, int], ...]:
    """Merge nearby inclusive ``(start, end)`` intervals and filter by minimum duration.

    Gap merging is applied first: two sorted intervals ``(s1, e1)`` and ``(s2, e2)``
    are merged when ``s2 - e1 - 1 <= merge_gap_steps``. Duration filtering then keeps
    intervals with ``end - start + 1 >= min_interval_steps``.
    """
    cfg = IntervalConfig(
        merge_gap_steps=merge_gap_steps,
        min_interval_steps=min_interval_steps,
    )
    raw = [(int(s), int(e)) for s, e in intervals]
    if not raw:
        return ()

    for start, end in raw:
        if start < 0 or end < start:
            raise ValueError(f"Invalid interval ({start}, {end}): must satisfy 0 <= start <= end.")

    raw.sort(key=lambda pair: (pair[0], pair[1]))
    merged: list[tuple[int, int]] = [raw[0]]
    for start, end in raw[1:]:
        prev_start, prev_end = merged[-1]
        if start - prev_end - 1 <= cfg.merge_gap_steps:
            merged[-1] = (prev_start, max(prev_end, end))
        else:
            merged.append((start, end))

    filtered = [
        (start, end)
        for start, end in merged
        if (end - start + 1) >= cfg.min_interval_steps
    ]
    return tuple(filtered)


def _to_json_scalar(value: Any) -> Any:
    return value.item() if hasattr(value, "item") else value


def build_anomaly_intervals(
    channel_id: str,
    timestep_predictions: np.ndarray,
    timestep_scores: np.ndarray,
    window_start_indices: np.ndarray,
    window_end_indices: np.ndarray,
    window_scores: np.ndarray,
    threshold: float,
    window_channel_scores: np.ndarray | None = None,
    timestamps: Sequence[Any] | np.ndarray | None = None,
    interval_config: IntervalConfig | None = None,
) -> tuple[AnomalyInterval, ...]:
    """Group timestep-level detections into ``AnomalyInterval`` objects with evidence.

    Applies gap merging before minimum-duration filtering. For each retained
    inclusive interval ``[start_idx, end_idx]``, ``max_score`` and ``mean_score``
    are computed over ``timestep_scores[start_idx : end_idx + 1]``, and
    ``channel_scores`` (when available) is the elementwise maximum across all
    anomalous windows (``window_scores > threshold``) overlapping the interval.
    """
    cfg = interval_config or IntervalConfig()
    raw_intervals = mask_to_intervals(timestep_predictions)
    grouped = postprocess_raw_intervals(
        raw_intervals,
        merge_gap_steps=cfg.merge_gap_steps,
        min_interval_steps=cfg.min_interval_steps,
    )
    if not grouped:
        return ()

    starts = np.asarray(window_start_indices, dtype=np.int64)
    ends = np.asarray(window_end_indices, dtype=np.int64)
    w_scores = np.asarray(window_scores, dtype=np.float64)
    anomalous_window_mask = w_scores > float(threshold)

    results: list[AnomalyInterval] = []
    for start_idx, end_idx in grouped:
        segment_scores = timestep_scores[start_idx : end_idx + 1]
        overlap_mask = anomalous_window_mask & (starts <= end_idx) & (ends > start_idx)
        n_anom_windows = int(np.sum(overlap_mask))

        chan_evidence: tuple[float, ...] | None = None
        if window_channel_scores is not None and n_anom_windows > 0:
            peak_per_feature = np.max(window_channel_scores[overlap_mask], axis=0)
            chan_evidence = tuple(float(v) for v in peak_per_feature)

        start_ts = _to_json_scalar(timestamps[start_idx]) if timestamps is not None else None
        end_ts = _to_json_scalar(timestamps[end_idx]) if timestamps is not None else None

        results.append(
            AnomalyInterval(
                channel_id=channel_id,
                start_idx=start_idx,
                end_idx=end_idx,
                duration_steps=end_idx - start_idx + 1,
                start_timestamp=start_ts,
                end_timestamp=end_ts,
                max_score=float(np.max(segment_scores)),
                mean_score=float(np.mean(segment_scores)),
                threshold=float(threshold),
                n_anomalous_windows=n_anom_windows,
                channel_scores=chan_evidence,
            )
        )

    return tuple(results)
