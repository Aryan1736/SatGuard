"""Tests for Feature 1: chronological streaming telemetry simulation."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pytest

from satguard.data.preprocess import TelemetryScaler
from satguard.data.windows import WindowConfig
from satguard.evaluation.threshold import ThresholdConfig
from satguard.inference import (
    LoadedChannelArtifacts,
    StreamingConfig,
    StreamingTelemetrySession,
    load_channel_artifacts,
    score_telemetry_batch,
)
from satguard.models.baselines import DetectorScores
from satguard.training.experiment import (
    ExperimentConfig,
    generate_synthetic_channels,
    run_experiment,
)


def _run_synthetic_experiment(
    tmp_path: Path,
    model_type: str,
    window_length: int = 40,
    stride: int = 10,
) -> tuple[Path, list]:
    channels = generate_synthetic_channels(
        seed=42,
        n_channels=1,
        train_length=240,
        test_length=240,
        n_features=5,
    )
    if model_type == "robust_zscore":
        model_params: dict[str, object] = {"rolling_window": 10, "time_agg": "max", "channel_agg": "mean"}
    elif model_type == "isolation_forest":
        model_params = {"n_estimators": 25, "random_state": 42}
    else:
        raise ValueError(f"Unsupported test model_type={model_type!r}")

    cfg = ExperimentConfig(
        model_type=model_type,
        val_fraction=0.2,
        window_length=window_length,
        stride=stride,
        threshold=ThresholdConfig(method="quantile", quantile=0.95),
        seed=42,
        model_params=model_params,
    )
    run_dir = tmp_path / f"stream_{model_type}"
    run_experiment(channels=channels, config=cfg, output_dir=run_dir)
    return run_dir, channels


@dataclass
class _PeakFeatureDetector:
    """Deterministic toy detector scoring each window by max absolute value of feature 0."""

    def score_windows(self, windows: np.ndarray) -> DetectorScores:
        channel_scores = np.max(np.abs(windows), axis=1)
        window_scores = np.max(channel_scores, axis=1)
        return DetectorScores(
            window_scores=window_scores.astype(np.float64),
            channel_scores=channel_scores.astype(np.float64),
        )


def _make_toy_artifacts(
    window_length: int = 20,
    stride: int = 5,
    n_features: int = 3,
    threshold: float = 2.0,
) -> LoadedChannelArtifacts:
    scaler = TelemetryScaler().fit(np.zeros((10, n_features), dtype=np.float64))
    return LoadedChannelArtifacts(
        run_dir=Path("."),
        channel_id="TOY-1",
        model_type="toy_peak",
        spacecraft="SYN",
        n_features=n_features,
        window_config=WindowConfig(window_length=window_length, stride=stride, label_rule="overlap_any"),
        threshold=threshold,
        threshold_method="fixed",
        threshold_config=None,
        scaler=scaler,
        detector=_PeakFeatureDetector(),
        run_config={},
    )


@pytest.mark.parametrize("model_type", ["robust_zscore", "isolation_forest"])
def test_streaming_matches_batch_end_to_end(tmp_path: Path, model_type: str) -> None:
    """End-of-stream replay must match score_telemetry_batch exactly."""
    run_dir, channels = _run_synthetic_experiment(tmp_path, model_type=model_type, window_length=40, stride=10)
    channel = channels[0]
    artifacts = load_channel_artifacts(run_dir=run_dir, channel_id=channel.channel_id)
    timestamps = [f"2026-01-01T00:{idx // 60:02d}:{idx % 60:02d}Z" for idx in range(channel.test.shape[0])]

    batch = score_telemetry_batch(
        artifacts=artifacts,
        telemetry=channel.test,
        timestamps=timestamps,
        merge_gap_steps=5,
        min_interval_steps=15,
    )

    session = StreamingTelemetrySession(
        artifacts=artifacts,
        config=StreamingConfig(merge_gap_steps=5, min_interval_steps=15),
    )
    session.load_sequence(channel.test, timestamps=timestamps)
    steps = session.run()
    summary = session.finalize()

    assert len(steps) == channel.test.shape[0]
    assert summary.n_timesteps == batch.n_timesteps
    assert summary.n_windows == batch.n_windows
    assert np.array_equal(summary.window_start_indices, batch.window_start_indices)
    assert np.array_equal(summary.window_end_indices, batch.window_end_indices)
    assert np.allclose(summary.window_scores, batch.window_scores, atol=1e-12)
    assert np.array_equal(summary.window_predictions, batch.window_predictions)
    if batch.window_channel_scores is None:
        assert summary.window_channel_scores is None
    else:
        assert summary.window_channel_scores is not None
        assert np.allclose(summary.window_channel_scores, batch.window_channel_scores, atol=1e-12)
    assert np.allclose(summary.timestep_scores, batch.timestep_scores, atol=1e-12)
    assert np.array_equal(summary.timestep_predictions, batch.timestep_predictions)
    assert summary.finalized_intervals == batch.intervals
    assert summary.timestamps == batch.timestamps


def test_streaming_startup_and_stride_cadence() -> None:
    """No window is emitted before window_length; thereafter emissions follow stride."""
    artifacts = _make_toy_artifacts(window_length=20, stride=5, n_features=2, threshold=2.0)
    telemetry = np.zeros((32, 2), dtype=np.float64)
    telemetry[15, 0] = 3.0  # covered by windows [0,20), [5,25), [10,30)

    session = StreamingTelemetrySession(artifacts=artifacts)
    session.load_sequence(telemetry)
    steps = session.run()

    emitted_indices = [s.sample_idx for s in steps if s.window_emitted]
    assert emitted_indices == [19, 24, 29]
    for idx in range(19):
        assert steps[idx].window_emitted is False
        assert steps[idx].window_score is None
        assert steps[idx].timestep_score == 0.0
        assert steps[idx].timestep_prediction is False

    assert steps[19].window_start_idx == 0
    assert steps[19].window_end_idx == 20
    assert steps[19].window_prediction is True


def test_streaming_short_sequence_startup_only() -> None:
    """A sequence shorter than window_length replays and finalizes cleanly with 0 windows."""
    artifacts = _make_toy_artifacts(window_length=20, stride=5, n_features=2)
    telemetry = np.zeros((12, 2), dtype=np.float64)

    session = StreamingTelemetrySession(artifacts=artifacts)
    session.load_sequence(telemetry)
    steps = session.run()
    summary = session.finalize()

    assert len(steps) == 12
    assert all(not s.window_emitted for s in steps)
    assert summary.n_windows == 0
    assert summary.finalized_intervals == ()
    assert np.all(summary.timestep_scores == 0.0)


def test_provisional_and_finalized_interval_lifecycle_with_min_duration() -> None:
    """Intervals obey min_interval_steps before appearing and finalize past merge_gap_steps."""
    artifacts = _make_toy_artifacts(window_length=20, stride=5, n_features=2, threshold=2.0)
    # Spike at sample 18:
    # - Window [0, 20) emitted at idx=19 -> interval [0, 19] has duration 20 (< min_interval_steps=25): hidden.
    # - Window [5, 25) emitted at idx=24 -> interval [0, 24] has duration 25 (>= 25): visible as provisional!
    # - Window [10, 30) emitted at idx=29 -> interval [0, 29], still provisional.
    # - Window [15, 35) emitted at idx=34 -> interval [0, 29] (15..34 includes 18 -> extends to 34!).
    # Wait: sample 18 is in [0,20), [5,25), [10,30), [15,35); NOT in [20,40)!
    # After [15, 35) at idx=34, end_idx=34 and next_w_start=20 (<= 34+1+2), so provisional.
    # Once [40, 60) is emitted at idx=59, next_w_start=45 > 34 + 1 + 2 = 37 -> finalized!
    telemetry = np.zeros((65, 2), dtype=np.float64)
    telemetry[18, 0] = 5.0

    session = StreamingTelemetrySession(
        artifacts=artifacts,
        config=StreamingConfig(merge_gap_steps=2, min_interval_steps=25),
    )
    session.load_sequence(telemetry)
    steps = session.run()

    # At idx=19: duration 20 < 25 -> not exposed as provisional
    assert steps[19].provisional_intervals == ()
    assert steps[19].finalized_intervals == ()

    # At idx=24: duration 25 >= 25 -> exposed as provisional, not finalized
    assert len(steps[24].provisional_intervals) == 1
    assert steps[24].provisional_intervals[0].start_idx == 0
    assert steps[24].provisional_intervals[0].end_idx == 24
    assert steps[24].finalized_intervals == ()

    # At idx=59 (window [40, 60) emitted, next_w_start=45 > 34 + 1 + 2): finalized!
    assert steps[59].provisional_intervals == ()
    assert len(steps[59].finalized_intervals) == 1
    assert steps[59].finalized_intervals[0].start_idx == 0
    assert steps[59].finalized_intervals[0].end_idx == 34


def test_pause_resume_reset_and_speed_invariance() -> None:
    """Pause/resume, reset, and replay_speed must not alter sample order or outputs."""
    artifacts = _make_toy_artifacts(window_length=10, stride=2, n_features=2, threshold=2.0)
    telemetry = np.zeros((30, 2), dtype=np.float64)
    telemetry[12, 0] = 4.0

    sleep_calls_fast: list[float] = []
    session = StreamingTelemetrySession(
        artifacts=artifacts,
        config=StreamingConfig(replay_speed=4.0, step_interval_seconds=0.02),
    )
    session.load_sequence(telemetry)

    def _pause_at_15(res) -> None:
        if res.sample_idx == 15:
            session.pause()

    part1 = session.run(sleep_fn=sleep_calls_fast.append, on_step=_pause_at_15)
    assert len(part1) == 16
    assert session.state == "paused"

    # Direct step() or run() while paused must raise RuntimeError
    with pytest.raises(RuntimeError, match="paused"):
        session.step()
    with pytest.raises(RuntimeError, match="paused"):
        session.run()

    session.resume()
    part2 = session.run(sleep_fn=sleep_calls_fast.append)
    assert len(part2) == 14
    summary_paused = session.finalize()

    assert [r.sample_idx for r in part1 + part2] == list(range(30))
    assert len(sleep_calls_fast) > 0
    assert all(pytest.approx(0.005) == d for d in sleep_calls_fast)

    # Reset and run at a different speed without pausing
    sleep_calls_slow: list[float] = []
    session_slow = StreamingTelemetrySession(
        artifacts=artifacts,
        config=StreamingConfig(replay_speed=0.5, step_interval_seconds=0.02),
    )
    session_slow.load_sequence(telemetry)
    session_slow.run(sleep_fn=sleep_calls_slow.append)
    summary_slow = session_slow.finalize()

    assert all(pytest.approx(0.04) == d for d in sleep_calls_slow)
    assert np.allclose(summary_paused.timestep_scores, summary_slow.timestep_scores)
    assert summary_paused.finalized_intervals == summary_slow.finalized_intervals

    # Reset reproduces identical outputs
    session.reset()
    assert session.state == "idle"
    assert session.n_samples_received == 0
    session.run()
    summary_reset = session.finalize()
    assert np.allclose(summary_paused.timestep_scores, summary_reset.timestep_scores)
    assert summary_paused.finalized_intervals == summary_reset.finalized_intervals


def test_streaming_rejects_invalid_and_non_finite_inputs() -> None:
    """Invalid feature counts, NaN/Inf values, and bad timestamps raise ValueError."""
    artifacts = _make_toy_artifacts(window_length=10, stride=2, n_features=2)
    session = StreamingTelemetrySession(artifacts=artifacts)

    with pytest.raises(ValueError, match="finite"):
        session.ingest_sample([1.0, float("nan")])
    with pytest.raises(ValueError, match="finite"):
        session.ingest_sample([float("inf"), 0.0])
    with pytest.raises(ValueError, match="feature count"):
        session.ingest_sample([1.0, 2.0, 3.0])
    with pytest.raises(ValueError, match="1D"):
        session.ingest_sample(np.zeros((1, 2)))

    # Valid sample without timestamp, then attempting timestamp mid-stream raises ValueError
    session.ingest_sample([0.0, 0.0])
    with pytest.raises(ValueError, match="Timestamp"):
        session.ingest_sample([0.0, 0.0], timestamp="2026-01-01T00:00:01Z")

    # Bad sequence in load_sequence
    bad_seq = np.zeros((15, 2), dtype=np.float64)
    bad_seq[5, 1] = np.nan
    with pytest.raises(ValueError, match="non-finite"):
        session.load_sequence(bad_seq)


def test_ground_truth_alignment_does_not_affect_inference() -> None:
    """Ground-truth intervals enable evaluation comparison without altering scores/intervals."""
    artifacts = _make_toy_artifacts(window_length=10, stride=2, n_features=2, threshold=2.0)
    telemetry = np.zeros((40, 2), dtype=np.float64)
    telemetry[15, 0] = 4.0

    s_no_gt = StreamingTelemetrySession(artifacts=artifacts)
    s_no_gt.load_sequence(telemetry)
    s_no_gt.run()
    sum_no_gt = s_no_gt.finalize()

    s_with_gt = StreamingTelemetrySession(
        artifacts=artifacts,
        ground_truth_intervals=[(14, 18), (32, 36)],
    )
    s_with_gt.load_sequence(telemetry)
    s_with_gt.run()
    sum_with_gt = s_with_gt.finalize()

    assert np.allclose(sum_no_gt.timestep_scores, sum_with_gt.timestep_scores)
    assert np.array_equal(sum_no_gt.timestep_predictions, sum_with_gt.timestep_predictions)
    assert sum_no_gt.finalized_intervals == sum_with_gt.finalized_intervals
    assert sum_no_gt.ground_truth_comparison is None

    cmp = sum_with_gt.ground_truth_comparison
    assert cmp is not None
    assert cmp.n_timesteps_evaluated == 40
    assert cmp.channel_evaluation.total_events == 2
    assert cmp.channel_evaluation.detected_events == 1
    assert cmp.finalized_interval_gt_overlaps == 1
    assert cmp.finalized_interval_false_alarms == 0
