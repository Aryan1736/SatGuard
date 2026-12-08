"""Chronological streaming telemetry simulation for SatGuard inference."""

from __future__ import annotations

from dataclasses import dataclass
import math
import time
from typing import Any, Callable, Iterable, Literal, Sequence

import numpy as np

from satguard.data.preprocess import _validate_2d_finite
from satguard.data.windows import WindowConfig
from satguard.evaluation.metrics import (
    ChannelEvaluation,
    evaluate_channel,
    sort_and_merge_intervals,
)
from satguard.inference.artifacts import LoadedChannelArtifacts
from satguard.inference.batch import _validate_timestamps
from satguard.inference.intervals import (
    AnomalyInterval,
    IntervalConfig,
    _to_json_scalar,
    build_anomaly_intervals,
)

ReplayState = Literal["idle", "running", "paused", "completed"]


@dataclass(frozen=True)
class StreamingConfig:
    """Configuration for chronological streaming telemetry replay.

    Attributes:
        replay_speed: Wall-clock pacing multiplier (``> 0``). Affects sleep timing
            in ``run()`` only; never alters sample order, scores, or intervals.
        step_interval_seconds: Base wall-clock delay per step (``>= 0``) before
            dividing by ``replay_speed``. ``0.0`` runs without sleeping.
        merge_gap_steps: Maximum non-anomalous gap steps to merge adjacent detections.
        min_interval_steps: Minimum inclusive interval duration in timesteps.
    """

    replay_speed: float = 1.0
    step_interval_seconds: float = 0.0
    merge_gap_steps: int = 0
    min_interval_steps: int = 1

    def __post_init__(self) -> None:
        if (
            isinstance(self.replay_speed, bool)
            or not isinstance(self.replay_speed, (int, float))
            or not math.isfinite(float(self.replay_speed))
            or float(self.replay_speed) <= 0.0
        ):
            raise ValueError(
                f"replay_speed must be a finite number > 0, got {self.replay_speed!r}."
            )
        if (
            isinstance(self.step_interval_seconds, bool)
            or not isinstance(self.step_interval_seconds, (int, float))
            or not math.isfinite(float(self.step_interval_seconds))
            or float(self.step_interval_seconds) < 0.0
        ):
            raise ValueError(
                f"step_interval_seconds must be a finite number >= 0, got {self.step_interval_seconds!r}."
            )
        # Validate interval parameters through the canonical IntervalConfig.
        interval_cfg = IntervalConfig(
            merge_gap_steps=self.merge_gap_steps,
            min_interval_steps=self.min_interval_steps,
        )
        object.__setattr__(self, "replay_speed", float(self.replay_speed))
        object.__setattr__(self, "step_interval_seconds", float(self.step_interval_seconds))
        object.__setattr__(self, "merge_gap_steps", interval_cfg.merge_gap_steps)
        object.__setattr__(self, "min_interval_steps", interval_cfg.min_interval_steps)

    @property
    def interval_config(self) -> IntervalConfig:
        """Return the validated ``IntervalConfig`` for this streaming session."""
        return IntervalConfig(
            merge_gap_steps=self.merge_gap_steps,
            min_interval_steps=self.min_interval_steps,
        )


@dataclass(frozen=True)
class StreamingStepResult:
    """Output emitted after processing a single chronological telemetry sample."""

    sample_idx: int
    timestamp: Any | None
    state: ReplayState
    n_samples_received: int
    window_emitted: bool
    window_start_idx: int | None
    window_end_idx: int | None
    window_score: float | None
    window_prediction: bool | None
    window_channel_scores: tuple[float, ...] | None
    timestep_score: float
    timestep_prediction: bool
    provisional_intervals: tuple[AnomalyInterval, ...]
    finalized_intervals: tuple[AnomalyInterval, ...]


@dataclass(frozen=True)
class StreamingGroundTruthComparison:
    """Comparison of replayed detections against optional ground-truth intervals."""

    n_timesteps_evaluated: int
    ground_truth_intervals: tuple[tuple[int, int], ...]
    channel_evaluation: ChannelEvaluation
    finalized_interval_gt_overlaps: int
    finalized_interval_false_alarms: int


@dataclass(frozen=True)
class StreamingReplaySummary:
    """Final deterministic summary of a completed streaming replay session."""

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
    finalized_intervals: tuple[AnomalyInterval, ...]
    timestamps: tuple[Any, ...] | None = None
    ground_truth_comparison: StreamingGroundTruthComparison | None = None


def _clip_ground_truth_intervals(
    intervals: tuple[tuple[int, int], ...],
    n_timesteps: int,
) -> tuple[tuple[int, int], ...]:
    """Clip sorted ground-truth intervals to ``[0, n_timesteps - 1]`` for prefix comparison."""
    if n_timesteps <= 0 or not intervals:
        return ()
    clipped: list[tuple[int, int]] = []
    for start, end in intervals:
        if start >= n_timesteps:
            continue
        clipped.append((max(0, start), min(end, n_timesteps - 1)))
    return tuple(clipped)


def _validate_single_sample(sample: Sequence[float] | np.ndarray, expected_n_features: int, channel_id: str) -> np.ndarray:
    """Validate a single telemetry observation of shape ``(n_features,)``."""
    if isinstance(sample, (str, bytes)):
        raise ValueError(f"{channel_id}.sample must be a 1D numeric sequence, not str or bytes.")
    raw = np.asarray(sample)
    if raw.ndim != 1:
        raise ValueError(
            f"{channel_id}.sample must be 1D with {expected_n_features} features, got shape {raw.shape}."
        )
    try:
        arr = _validate_2d_finite(raw.reshape(1, -1), name=f"{channel_id}.sample")
    except TypeError as exc:
        raise ValueError(f"{channel_id}.sample must contain numeric values: {exc}") from exc
    if arr.shape[1] != expected_n_features:
        raise ValueError(
            f"{channel_id}.sample feature count ({arr.shape[1]}) does not match "
            f"loaded artifact feature count ({expected_n_features})."
        )
    return arr


class StreamingTelemetrySession:
    """Deterministic chronological replay simulator over pre-loaded SatGuard artifacts.

    Samples are ingested in strict chronological order without shuffling or access
    to future observations. Uses ``artifacts.window_config.window_length`` and
    ``artifacts.window_config.stride`` directly so end-of-stream outputs match
    ``score_telemetry_batch`` for the same sequence, configuration, and artifacts.
    """

    def __init__(
        self,
        artifacts: LoadedChannelArtifacts,
        config: StreamingConfig | None = None,
        ground_truth_intervals: Iterable[tuple[int, int]] | None = None,
    ) -> None:
        self.artifacts = artifacts
        self.config = config or StreamingConfig()
        self._interval_cfg = self.config.interval_config
        self._ground_truth_intervals: tuple[tuple[int, int], ...] | None = (
            sort_and_merge_intervals(ground_truth_intervals)
            if ground_truth_intervals is not None
            else None
        )
        if self._ground_truth_intervals is not None:
            for start, _ in self._ground_truth_intervals:
                if start < 0:
                    raise ValueError(f"Ground-truth interval start must be >= 0, got {start}.")

        self._source_telemetry: np.ndarray | None = None
        self._source_timestamps: tuple[Any, ...] | None = None
        self._init_runtime_state()

    def _init_runtime_state(self) -> None:
        self._state: ReplayState = "idle"
        self._pause_requested: bool = False
        self._cursor: int = 0
        self._scaled_samples: list[np.ndarray] = []
        self._timestamps: list[Any] = []
        self._has_timestamps: bool | None = None

        self._window_starts: list[int] = []
        self._window_ends: list[int] = []
        self._window_scores: list[float] = []
        self._window_predictions: list[bool] = []
        self._window_channel_scores: list[np.ndarray] = []

        # Per-timestep tracking: raw_timestep_scores stores -inf until covered by >= 1 window.
        self._raw_timestep_scores: list[float] = []
        self._timestep_predictions: list[bool] = []

        self._provisional_intervals: tuple[AnomalyInterval, ...] = ()
        self._finalized_intervals: tuple[AnomalyInterval, ...] = ()

    @property
    def state(self) -> ReplayState:
        """Current lifecycle state of the streaming session."""
        return self._state

    @property
    def n_samples_received(self) -> int:
        """Number of telemetry samples ingested so far."""
        return len(self._scaled_samples)

    @property
    def provisional_intervals(self) -> tuple[AnomalyInterval, ...]:
        """Currently visible intervals that may still extend or merge."""
        return self._provisional_intervals

    @property
    def finalized_intervals(self) -> tuple[AnomalyInterval, ...]:
        """Intervals that can no longer be extended or merged."""
        return self._finalized_intervals

    def load_sequence(
        self,
        telemetry: np.ndarray,
        timestamps: Sequence[Any] | np.ndarray | None = None,
    ) -> None:
        """Load a stored telemetry sequence for chronological replay and reset state."""
        try:
            arr = _validate_2d_finite(telemetry, name=f"{self.artifacts.channel_id}.telemetry")
        except TypeError as exc:
            raise ValueError(
                f"{self.artifacts.channel_id}.telemetry must contain numeric values: {exc}"
            ) from exc

        if arr.shape[1] != self.artifacts.n_features:
            raise ValueError(
                f"{self.artifacts.channel_id}.telemetry feature count ({arr.shape[1]}) does not match "
                f"loaded artifact feature count ({self.artifacts.n_features})."
            )

        ts_tuple = _validate_timestamps(timestamps, expected_length=arr.shape[0])
        self._source_telemetry = arr
        self._source_timestamps = ts_tuple
        self._init_runtime_state()

    def pause(self) -> None:
        """Pause replay without losing state; subsequent step() calls raise RuntimeError."""
        if self._state == "completed":
            raise RuntimeError("Cannot pause a completed streaming session.")
        self._pause_requested = True
        self._state = "paused"

    def resume(self) -> None:
        """Resume a paused session from the exact next sample."""
        if self._state != "paused":
            raise RuntimeError(f"Cannot resume session in state {self._state!r}; expected 'paused'.")
        self._pause_requested = False
        self._state = "running"

    def reset(self) -> None:
        """Reset replay progress and buffers back to sample 0 while keeping loaded source."""
        self._init_runtime_state()

    def _current_timestep_scores_array(self) -> np.ndarray:
        raw = np.asarray(self._raw_timestep_scores, dtype=np.float64)
        return np.where(np.isfinite(raw), raw, 0.0)

    def _next_window_start(self) -> int:
        if not self._window_starts:
            return 0
        return self._window_starts[-1] + self.artifacts.window_config.stride

    def _recompute_intervals(self, force_finalize: bool = False) -> None:
        if not self._window_starts:
            self._provisional_intervals = ()
            self._finalized_intervals = ()
            return

        ts_scores = self._current_timestep_scores_array()
        ts_preds = np.asarray(self._timestep_predictions, dtype=bool)
        w_starts = np.asarray(self._window_starts, dtype=np.int64)
        w_ends = np.asarray(self._window_ends, dtype=np.int64)
        w_scores = np.asarray(self._window_scores, dtype=np.float64)
        w_chan_scores = (
            np.stack(self._window_channel_scores, axis=0)
            if self._window_channel_scores
            else None
        )
        timestamps_seq = tuple(self._timestamps) if self._has_timestamps else None

        all_intervals = build_anomaly_intervals(
            channel_id=self.artifacts.channel_id,
            timestep_predictions=ts_preds,
            timestep_scores=ts_scores,
            window_start_indices=w_starts,
            window_end_indices=w_ends,
            window_scores=w_scores,
            threshold=self.artifacts.threshold,
            window_channel_scores=w_chan_scores,
            timestamps=timestamps_seq,
            interval_config=self._interval_cfg,
        )

        if force_finalize:
            self._finalized_intervals = all_intervals
            self._provisional_intervals = ()
            return

        next_w_start = self._next_window_start()
        finalized: list[AnomalyInterval] = []
        provisional: list[AnomalyInterval] = []
        for interval in all_intervals:
            # No future window can overlap end_idx or bridge within merge_gap_steps.
            if next_w_start > interval.end_idx + 1 + self._interval_cfg.merge_gap_steps:
                finalized.append(interval)
            else:
                provisional.append(interval)

        self._finalized_intervals = tuple(finalized)
        self._provisional_intervals = tuple(provisional)

    def ingest_sample(
        self,
        sample: Sequence[float] | np.ndarray,
        timestamp: Any | None = None,
    ) -> StreamingStepResult:
        """Ingest one chronological sample, emit window score on stride, and update intervals."""
        if self._state == "paused":
            raise RuntimeError("Cannot ingest or step while session is paused; call resume() first.")
        if self._state == "completed":
            raise RuntimeError("Session is already completed; call reset() before ingesting samples.")

        if self._has_timestamps is None:
            self._has_timestamps = timestamp is not None
        elif self._has_timestamps and timestamp is None:
            raise ValueError("Timestamp must be provided for all samples once timestamps are enabled.")
        elif not self._has_timestamps and timestamp is not None:
            raise ValueError("Timestamp cannot be provided mid-stream when earlier samples had no timestamps.")

        validated_ts: Any | None = None
        if timestamp is not None:
            validated_ts = _validate_timestamps([timestamp], expected_length=1)[0]

        sample_arr = _validate_single_sample(
            sample,
            expected_n_features=self.artifacts.n_features,
            channel_id=self.artifacts.channel_id,
        )
        scaled = self.artifacts.scaler.transform(
            sample_arr,
            name=f"{self.artifacts.channel_id}.streaming",
        )[0]

        self._state = "running"
        sample_idx = len(self._scaled_samples)
        self._scaled_samples.append(scaled)
        if validated_ts is not None:
            self._timestamps.append(_to_json_scalar(validated_ts))
        self._raw_timestep_scores.append(-np.inf)
        self._timestep_predictions.append(False)

        n_received = len(self._scaled_samples)
        win_cfg = self.artifacts.window_config

        window_emitted = False
        w_start: int | None = None
        w_end: int | None = None
        w_score: float | None = None
        w_pred: bool | None = None
        w_chan: tuple[float, ...] | None = None

        if n_received >= win_cfg.window_length:
            candidate_start = n_received - win_cfg.window_length
            if candidate_start % win_cfg.stride == 0:
                window_emitted = True
                w_start = candidate_start
                w_end = n_received
                window_arr = np.stack(
                    self._scaled_samples[w_start:w_end],
                    axis=0,
                )[None, :, :]

                detector_scores = self.artifacts.detector.score_windows(window_arr)
                score_arr = np.asarray(detector_scores.window_scores, dtype=np.float64)
                if score_arr.shape != (1,) or not np.all(np.isfinite(score_arr)):
                    raise ValueError("Detector returned invalid or non-finite streaming window score.")
                w_score = float(score_arr[0])
                w_pred = bool(w_score > self.artifacts.threshold)

                if detector_scores.channel_scores is not None:
                    chan_arr = np.asarray(detector_scores.channel_scores, dtype=np.float64)
                    if chan_arr.shape != (1, self.artifacts.n_features) or not np.all(np.isfinite(chan_arr)):
                        raise ValueError("Detector returned invalid or non-finite streaming channel scores.")
                    self._window_channel_scores.append(chan_arr[0])
                    w_chan = tuple(float(v) for v in chan_arr[0])

                self._window_starts.append(w_start)
                self._window_ends.append(w_end)
                self._window_scores.append(w_score)
                self._window_predictions.append(w_pred)

                # Match windows_to_timestep_predictions: update all timesteps in [w_start, w_end).
                for idx in range(w_start, w_end):
                    if w_score > self._raw_timestep_scores[idx]:
                        self._raw_timestep_scores[idx] = w_score
                    if w_pred:
                        self._timestep_predictions[idx] = True

        self._recompute_intervals(force_finalize=False)

        raw_ts_score = self._raw_timestep_scores[sample_idx]
        cur_ts_score = float(raw_ts_score) if np.isfinite(raw_ts_score) else 0.0

        return StreamingStepResult(
            sample_idx=sample_idx,
            timestamp=validated_ts,
            state=self._state,
            n_samples_received=n_received,
            window_emitted=window_emitted,
            window_start_idx=w_start,
            window_end_idx=w_end,
            window_score=w_score,
            window_prediction=w_pred,
            window_channel_scores=w_chan,
            timestep_score=cur_ts_score,
            timestep_prediction=self._timestep_predictions[sample_idx],
            provisional_intervals=self._provisional_intervals,
            finalized_intervals=self._finalized_intervals,
        )

    def step(self) -> StreamingStepResult:
        """Advance replay by one sample from the loaded sequence."""
        if self._source_telemetry is None:
            raise RuntimeError("No sequence loaded; call load_sequence() before step().")
        if self._state == "paused":
            raise RuntimeError("Cannot call step() while paused; call resume() first.")
        if self._state == "completed" or self._cursor >= self._source_telemetry.shape[0]:
            raise RuntimeError("Replay has already reached the end of the loaded sequence.")

        ts_val = (
            self._source_timestamps[self._cursor]
            if self._source_timestamps is not None
            else None
        )
        result = self.ingest_sample(self._source_telemetry[self._cursor], timestamp=ts_val)
        self._cursor += 1
        if self._cursor >= self._source_telemetry.shape[0]:
            self.finalize()
            result = StreamingStepResult(
                sample_idx=result.sample_idx,
                timestamp=result.timestamp,
                state=self._state,
                n_samples_received=result.n_samples_received,
                window_emitted=result.window_emitted,
                window_start_idx=result.window_start_idx,
                window_end_idx=result.window_end_idx,
                window_score=result.window_score,
                window_prediction=result.window_prediction,
                window_channel_scores=result.window_channel_scores,
                timestep_score=result.timestep_score,
                timestep_prediction=result.timestep_prediction,
                provisional_intervals=self._provisional_intervals,
                finalized_intervals=self._finalized_intervals,
            )
        return result

    def run(
        self,
        max_steps: int | None = None,
        sleep_fn: Callable[[float], None] = time.sleep,
        on_step: Callable[[StreamingStepResult], None] | None = None,
    ) -> list[StreamingStepResult]:
        """Replay loaded samples chronologically until completion, max_steps, or pause()."""
        if self._source_telemetry is None:
            raise RuntimeError("No sequence loaded; call load_sequence() before run().")
        if self._state == "paused":
            raise RuntimeError("Cannot call run() while paused; call resume() first.")
        if max_steps is not None and max_steps < 0:
            raise ValueError(f"max_steps must be >= 0, got {max_steps}.")

        self._pause_requested = False
        results: list[StreamingStepResult] = []
        steps_taken = 0
        delay = (
            self.config.step_interval_seconds / self.config.replay_speed
            if self.config.step_interval_seconds > 0.0
            else 0.0
        )

        while self._cursor < self._source_telemetry.shape[0]:
            if max_steps is not None and steps_taken >= max_steps:
                break
            if self._pause_requested or self._state == "paused":
                break
            step_result = self.step()
            results.append(step_result)
            steps_taken += 1
            if on_step is not None:
                on_step(step_result)
            if self._pause_requested or self._state == "paused":
                break
            if delay > 0.0 and self._cursor < self._source_telemetry.shape[0]:
                if max_steps is None or steps_taken < max_steps:
                    sleep_fn(delay)

        return results

    def finalize(self) -> StreamingReplaySummary:
        """Finalize all remaining qualifying intervals and return the replay summary."""
        self._pause_requested = False
        self._state = "completed"
        self._recompute_intervals(force_finalize=True)

        n_timesteps = self.n_samples_received
        ts_scores = self._current_timestep_scores_array()
        ts_preds = np.asarray(self._timestep_predictions, dtype=bool)
        w_starts = np.asarray(self._window_starts, dtype=np.int64)
        w_ends = np.asarray(self._window_ends, dtype=np.int64)
        w_scores = np.asarray(self._window_scores, dtype=np.float64)
        w_preds = np.asarray(self._window_predictions, dtype=bool)
        w_chan = (
            np.stack(self._window_channel_scores, axis=0)
            if self._window_channel_scores
            else None
        )
        timestamps_seq = tuple(self._timestamps) if self._has_timestamps else None

        gt_comparison: StreamingGroundTruthComparison | None = None
        if self._ground_truth_intervals is not None and n_timesteps > 0:
            clipped_gt = _clip_ground_truth_intervals(self._ground_truth_intervals, n_timesteps)
            ch_eval = evaluate_channel(
                channel_id=self.artifacts.channel_id,
                test_length=n_timesteps,
                anomaly_intervals=clipped_gt,
                start_indices=w_starts,
                end_indices=w_ends,
                window_scores=w_scores,
                threshold=self.artifacts.threshold,
                source_offset=0,
            )
            overlaps = sum(
                1
                for interval in self._finalized_intervals
                if any(interval.start_idx <= g_end and interval.end_idx >= g_start for g_start, g_end in clipped_gt)
            )
            false_alarms = len(self._finalized_intervals) - overlaps
            gt_comparison = StreamingGroundTruthComparison(
                n_timesteps_evaluated=n_timesteps,
                ground_truth_intervals=clipped_gt,
                channel_evaluation=ch_eval,
                finalized_interval_gt_overlaps=overlaps,
                finalized_interval_false_alarms=false_alarms,
            )

        return StreamingReplaySummary(
            channel_id=self.artifacts.channel_id,
            model_type=self.artifacts.model_type,
            n_timesteps=n_timesteps,
            n_features=self.artifacts.n_features,
            n_windows=len(self._window_starts),
            threshold=self.artifacts.threshold,
            threshold_method=self.artifacts.threshold_method,
            window_config=self.artifacts.window_config,
            interval_config=self._interval_cfg,
            window_start_indices=w_starts,
            window_end_indices=w_ends,
            window_scores=w_scores,
            window_predictions=w_preds,
            window_channel_scores=w_chan,
            timestep_scores=ts_scores,
            timestep_predictions=ts_preds,
            finalized_intervals=self._finalized_intervals,
            timestamps=timestamps_seq,
            ground_truth_comparison=gt_comparison,
        )
