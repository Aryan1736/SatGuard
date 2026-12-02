"""Common point-level and event-level evaluation metrics for SatGuard."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable

import numpy as np

from satguard.data.windows import intervals_to_timestep_mask


def sort_and_merge_intervals(
    intervals: Iterable[tuple[int, int]],
) -> tuple[tuple[int, int], ...]:
    """Return sorted, merged inclusive ``(start, end)`` intervals without mutating input."""
    raw = [(int(start), int(end)) for start, end in intervals]
    if not raw:
        return ()
    for start, end in raw:
        if end < start:
            raise ValueError(f"Invalid interval ({start}, {end}): end < start.")

    raw.sort(key=lambda item: (item[0], item[1]))
    merged: list[tuple[int, int]] = [raw[0]]
    for start, end in raw[1:]:
        prev_start, prev_end = merged[-1]
        if start <= prev_end + 1:
            merged[-1] = (prev_start, max(prev_end, end))
        else:
            merged.append((start, end))
    return tuple(merged)


def mask_to_intervals(mask: np.ndarray) -> tuple[tuple[int, int], ...]:
    """Convert a 1D boolean prediction mask to sorted inclusive ``(start, end)`` intervals."""
    arr = np.asarray(mask, dtype=bool)
    if arr.ndim != 1:
        raise ValueError(f"mask must be 1D, got shape {arr.shape}.")
    if arr.size == 0 or not np.any(arr):
        return ()

    padded = np.concatenate([[False], arr, [False]])
    diff = np.diff(padded.astype(np.int8))
    starts = np.flatnonzero(diff == 1)
    ends = np.flatnonzero(diff == -1) - 1
    return tuple((int(s), int(e)) for s, e in zip(starts, ends))


def windows_to_timestep_predictions(
    test_length: int,
    start_indices: np.ndarray,
    end_indices: np.ndarray,
    window_scores: np.ndarray,
    threshold: float,
    source_offset: int = 0,
) -> tuple[np.ndarray, np.ndarray]:
    """Map window scores and threshold back to timestep-level predictions and scores."""
    if test_length < 1:
        raise ValueError(f"test_length must be >= 1, got {test_length}.")

    starts = np.asarray(start_indices, dtype=np.int64) - int(source_offset)
    ends = np.asarray(end_indices, dtype=np.int64) - int(source_offset)
    scores = np.asarray(window_scores, dtype=np.float64)

    if not (starts.shape == ends.shape == scores.shape) or starts.ndim != 1:
        raise ValueError("start_indices, end_indices, and window_scores must be 1D with equal length.")
    if not np.all(np.isfinite(scores)):
        raise ValueError("window_scores contains non-finite values.")

    pred_mask = np.zeros(test_length, dtype=bool)
    timestep_scores = np.full(test_length, -np.inf, dtype=np.float64)

    for w_start, w_end, w_score in zip(starts, ends, scores):
        if w_start < 0 or w_end <= w_start or w_end > test_length:
            raise ValueError(
                f"Window [{w_start}, {w_end}) is out of bounds for test_length={test_length}."
            )
        timestep_scores[w_start:w_end] = np.maximum(timestep_scores[w_start:w_end], w_score)
        if w_score > threshold:
            pred_mask[w_start:w_end] = True

    timestep_scores = np.where(np.isfinite(timestep_scores), timestep_scores, 0.0)
    return pred_mask, timestep_scores


def _safe_div(num: float, den: float) -> float:
    return float(num / den) if den > 0 else 0.0


@dataclass(frozen=True)
class ChannelEvaluation:
    """Evaluation metrics for a single telemetry channel."""

    channel_id: str
    n_timesteps: int
    threshold: float
    tp: int
    fp: int
    tn: int
    fn: int
    precision: float
    recall: float
    f1: float
    false_alarm_rate: float
    false_alarms_per_1k_steps: float
    total_events: int
    detected_events: int
    event_recall: float
    pred_events: int
    false_alarm_events: int
    event_precision: float
    false_alarm_events_per_1k_steps: float
    detection_delays: tuple[int, ...]
    mean_detection_delay: float | None

    def to_dict(self) -> dict[str, Any]:
        """Return JSON-serializable evaluation dictionary."""
        return {
            "channel_id": self.channel_id,
            "n_timesteps": self.n_timesteps,
            "threshold": self.threshold,
            "tp": self.tp,
            "fp": self.fp,
            "tn": self.tn,
            "fn": self.fn,
            "precision": self.precision,
            "recall": self.recall,
            "f1": self.f1,
            "false_alarm_rate": self.false_alarm_rate,
            "false_alarms_per_1k_steps": self.false_alarms_per_1k_steps,
            "total_events": self.total_events,
            "detected_events": self.detected_events,
            "event_recall": self.event_recall,
            "pred_events": self.pred_events,
            "false_alarm_events": self.false_alarm_events,
            "event_precision": self.event_precision,
            "false_alarm_events_per_1k_steps": self.false_alarm_events_per_1k_steps,
            "detection_delays": list(self.detection_delays),
            "mean_detection_delay": self.mean_detection_delay,
        }


def evaluate_channel(
    channel_id: str,
    test_length: int,
    anomaly_intervals: Iterable[tuple[int, int]],
    start_indices: np.ndarray,
    end_indices: np.ndarray,
    window_scores: np.ndarray,
    threshold: float,
    source_offset: int = 0,
) -> ChannelEvaluation:
    """Evaluate window-level scores against timestep and event-level ground-truth intervals."""
    pred_mask, _ = windows_to_timestep_predictions(
        test_length=test_length,
        start_indices=start_indices,
        end_indices=end_indices,
        window_scores=window_scores,
        threshold=threshold,
        source_offset=source_offset,
    )

    gt_intervals = sort_and_merge_intervals(anomaly_intervals)
    gt_mask = intervals_to_timestep_mask(test_length, gt_intervals)

    tp = int(np.sum(pred_mask & gt_mask))
    fp = int(np.sum(pred_mask & ~gt_mask))
    tn = int(np.sum(~pred_mask & ~gt_mask))
    fn = int(np.sum(~pred_mask & gt_mask))

    precision = _safe_div(tp, tp + fp)
    recall = _safe_div(tp, tp + fn)
    f1 = _safe_div(2.0 * precision * recall, precision + recall)
    false_alarm_rate = _safe_div(fp, fp + tn)
    false_alarms_per_1k_steps = _safe_div(fp * 1000.0, test_length)

    pred_intervals = mask_to_intervals(pred_mask)

    detected_events = 0
    detection_delays: list[int] = []
    for g_start, g_end in gt_intervals:
        segment = pred_mask[g_start : g_end + 1]
        if np.any(segment):
            detected_events += 1
            first_offset = int(np.flatnonzero(segment)[0])
            detection_delays.append(first_offset)

    false_alarm_events = 0
    for p_start, p_end in pred_intervals:
        overlaps_gt = any(p_start <= g_end and p_end >= g_start for g_start, g_end in gt_intervals)
        if not overlaps_gt:
            false_alarm_events += 1

    total_events = len(gt_intervals)
    n_pred_events = len(pred_intervals)
    event_recall = _safe_div(detected_events, total_events)
    event_precision = _safe_div(n_pred_events - false_alarm_events, n_pred_events)
    false_alarm_events_per_1k_steps = _safe_div(false_alarm_events * 1000.0, test_length)
    mean_delay = float(np.mean(detection_delays)) if detection_delays else None

    return ChannelEvaluation(
        channel_id=channel_id,
        n_timesteps=test_length,
        threshold=float(threshold),
        tp=tp,
        fp=fp,
        tn=tn,
        fn=fn,
        precision=precision,
        recall=recall,
        f1=f1,
        false_alarm_rate=false_alarm_rate,
        false_alarms_per_1k_steps=false_alarms_per_1k_steps,
        total_events=total_events,
        detected_events=detected_events,
        event_recall=event_recall,
        pred_events=n_pred_events,
        false_alarm_events=false_alarm_events,
        event_precision=event_precision,
        false_alarm_events_per_1k_steps=false_alarm_events_per_1k_steps,
        detection_delays=tuple(detection_delays),
        mean_detection_delay=mean_delay,
    )


def aggregate_channel_evaluations(results: list[ChannelEvaluation]) -> dict[str, Any]:
    """Compute micro-pooled and macro-averaged metrics across evaluated channels."""
    if not results:
        raise ValueError("Cannot aggregate an empty list of ChannelEvaluation results.")

    total_timesteps = sum(r.n_timesteps for r in results)
    tp = sum(r.tp for r in results)
    fp = sum(r.fp for r in results)
    tn = sum(r.tn for r in results)
    fn = sum(r.fn for r in results)

    micro_precision = _safe_div(tp, tp + fp)
    micro_recall = _safe_div(tp, tp + fn)
    micro_f1 = _safe_div(2.0 * micro_precision * micro_recall, micro_precision + micro_recall)
    micro_far = _safe_div(fp, fp + tn)

    total_events = sum(r.total_events for r in results)
    detected_events = sum(r.detected_events for r in results)
    pred_events = sum(r.pred_events for r in results)
    false_alarm_events = sum(r.false_alarm_events for r in results)
    all_delays = [d for r in results for d in r.detection_delays]

    return {
        "n_channels": len(results),
        "total_timesteps": total_timesteps,
        "micro": {
            "tp": tp,
            "fp": fp,
            "tn": tn,
            "fn": fn,
            "precision": micro_precision,
            "recall": micro_recall,
            "f1": micro_f1,
            "false_alarm_rate": micro_far,
            "false_alarms_per_1k_steps": _safe_div(fp * 1000.0, total_timesteps),
            "total_events": total_events,
            "detected_events": detected_events,
            "event_recall": _safe_div(detected_events, total_events),
            "pred_events": pred_events,
            "false_alarm_events": false_alarm_events,
            "event_precision": _safe_div(pred_events - false_alarm_events, pred_events),
            "false_alarm_events_per_1k_steps": _safe_div(false_alarm_events * 1000.0, total_timesteps),
            "mean_detection_delay": float(np.mean(all_delays)) if all_delays else None,
        },
        "macro": {
            "precision": float(np.mean([r.precision for r in results])),
            "recall": float(np.mean([r.recall for r in results])),
            "f1": float(np.mean([r.f1 for r in results])),
            "false_alarm_rate": float(np.mean([r.false_alarm_rate for r in results])),
            "event_recall": float(np.mean([r.event_recall for r in results])),
        },
    }
