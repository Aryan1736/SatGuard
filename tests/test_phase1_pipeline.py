"""Tests for Phase 1 preprocessing, baselines, thresholding, evaluation, and experiment runner."""

from __future__ import annotations

import inspect
import json
from pathlib import Path

import numpy as np
import pytest

from satguard.data.preprocess import TelemetryScaler, split_train_validation
from satguard.data.windows import (
    DEFAULT_STRIDE,
    DEFAULT_WINDOW_LENGTH,
    WindowConfig,
    generate_windows,
)
from satguard.evaluation.metrics import (
    aggregate_channel_evaluations,
    evaluate_channel,
    sort_and_merge_intervals,
)
from satguard.evaluation.threshold import ThresholdConfig, select_threshold
from satguard.models.baselines import IsolationForestBaseline, RobustZScoreBaseline
from satguard.training.experiment import (
    ExperimentConfig,
    generate_synthetic_channels,
    load_experiment_config,
    main as experiment_main,
    run_experiment,
)


def test_chronological_split_and_boundary_isolation() -> None:
    train = np.arange(100, dtype=np.float64).reshape(50, 2)
    split = split_train_validation(train, val_fraction=0.2)

    assert split.train_range == (0, 40)
    assert split.val_range == (40, 50)
    assert np.array_equal(split.train_fit, train[:40])
    assert np.array_equal(split.val, train[40:])

    cfg = WindowConfig(window_length=10, stride=5)
    train_win = generate_windows(split.train_fit, cfg, "train_fit", source_offset=split.train_range[0])
    val_win = generate_windows(split.val, cfg, "val", source_offset=split.val_range[0])

    assert train_win.end_indices[-1] <= split.train_range[1]
    assert val_win.start_indices[0] >= split.val_range[0]
    assert train_win.window_labels is None
    assert val_win.window_labels is None


def test_train_only_scaling_and_zero_variance_feature() -> None:
    train_fit = np.array(
        [
            [5.0, 1.0],
            [5.0, 2.0],
            [5.0, 3.0],
            [5.0, 4.0],
        ],
        dtype=np.float64,
    )
    val = np.array([[5.0, 100.0], [5.0, -100.0]], dtype=np.float64)
    test = np.array([[5.0, 1000.0], [5.0, -1000.0]], dtype=np.float64)

    scaler = TelemetryScaler().fit(train_fit)
    assert scaler.zero_variance_features_ == (0,)
    assert scaler.effective_std_[0] == 1.0

    train_scaled = scaler.transform(train_fit)
    val_scaled = scaler.transform(val)
    test_scaled = scaler.transform(test)

    assert np.all(np.isfinite(train_scaled))
    assert np.allclose(train_scaled[:, 0], 0.0)
    # Refitting on train_fit alone must be invariant to val/test values
    scaler_again = TelemetryScaler().fit(train_fit)
    assert np.allclose(scaler.mean_, scaler_again.mean_)
    assert np.allclose(scaler.effective_std_, scaler_again.effective_std_)
    assert val_scaled.shape == val.shape
    assert test_scaled.shape == test.shape


def test_window_defaults_overlap_any_and_source_indices() -> None:
    default_cfg = WindowConfig()
    assert default_cfg.window_length == DEFAULT_WINDOW_LENGTH == 100
    assert default_cfg.stride == DEFAULT_STRIDE == 10
    assert default_cfg.label_rule == "overlap_any"

    series = np.arange(60, dtype=np.float64).reshape(30, 2)
    cfg = WindowConfig(window_length=10, stride=5)
    # Anomaly at timestep 12 overlaps windows [5, 15) and [10, 20), not [0, 10) or [15, 25)
    win = generate_windows(series, cfg, split_name="test", anomaly_intervals=((12, 12),))

    assert win.start_indices.tolist() == [0, 5, 10, 15, 20]
    assert win.end_indices.tolist() == [10, 15, 20, 25, 30]
    assert win.window_labels.tolist() == [0, 1, 1, 0, 0]


def test_detectors_are_deterministic_and_preserve_channel_evidence() -> None:
    rng = np.random.default_rng(7)
    train_windows = rng.normal(0.0, 0.2, size=(20, 25, 4))
    test_windows = rng.normal(0.0, 0.2, size=(5, 25, 4))
    # Inject a spike specifically in window 3, feature 2
    test_windows[3, 10:15, 2] += 8.0

    rz1 = RobustZScoreBaseline(rolling_window=5).fit(train_windows)
    rz2 = RobustZScoreBaseline(rolling_window=5).fit(train_windows)
    s1 = rz1.score_windows(test_windows)
    s2 = rz2.score_windows(test_windows)

    assert np.allclose(s1.window_scores, s2.window_scores)
    assert s1.channel_scores is not None
    assert np.argmax(s1.window_scores) == 3
    assert np.argmax(s1.channel_scores[3]) == 2

    if1 = IsolationForestBaseline(n_estimators=50, random_state=42).fit(train_windows)
    if2 = IsolationForestBaseline(n_estimators=50, random_state=42).fit(train_windows)
    i1 = if1.score_windows(test_windows)
    i2 = if2.score_windows(test_windows)

    assert np.allclose(i1.window_scores, i2.window_scores)
    assert i1.channel_scores is None
    assert np.argmax(i1.window_scores) == 3


def test_threshold_selection_does_not_accept_test_data() -> None:
    sig = inspect.signature(select_threshold)
    assert list(sig.parameters.keys()) == ["val_scores", "config"]

    val_scores = np.linspace(0.0, 1.0, 101)
    q_res = select_threshold(val_scores, ThresholdConfig(method="quantile", quantile=0.95))
    far_res = select_threshold(val_scores, ThresholdConfig(method="target_far", target_far=0.05))
    ms_res = select_threshold(val_scores, ThresholdConfig(method="mean_std", std_multiplier=2.0))

    assert q_res.threshold == pytest.approx(0.95)
    assert far_res.threshold == pytest.approx(0.95)
    assert ms_res.threshold == pytest.approx(np.mean(val_scores) + 2.0 * np.std(val_scores))


def test_evaluation_handles_unsorted_intervals_and_computes_event_metrics() -> None:
    unsorted = ((60, 70), (20, 30))
    sorted_merged = sort_and_merge_intervals(unsorted)
    assert sorted_merged == ((20, 30), (60, 70))

    starts = np.array([0, 10, 20, 30, 40, 50, 60, 70, 80, 90], dtype=np.int64)
    ends = starts + 10
    # Flag [20, 30) (exact hit on event 1, delay=0) and [60, 70) (hit on event 2, delay=0) and [80, 90) (false alarm)
    scores = np.array([0.1, 0.1, 5.0, 0.1, 0.1, 0.1, 5.0, 0.1, 5.0, 0.1], dtype=np.float64)

    eval_unsorted = evaluate_channel(
        channel_id="CH-1",
        test_length=100,
        anomaly_intervals=unsorted,
        start_indices=starts,
        end_indices=ends,
        window_scores=scores,
        threshold=1.0,
    )
    eval_sorted = evaluate_channel(
        channel_id="CH-1",
        test_length=100,
        anomaly_intervals=((20, 30), (60, 70)),
        start_indices=starts,
        end_indices=ends,
        window_scores=scores,
        threshold=1.0,
    )

    assert eval_unsorted == eval_sorted
    assert eval_unsorted.total_events == 2
    assert eval_unsorted.detected_events == 2
    assert eval_unsorted.event_recall == pytest.approx(1.0)
    assert eval_unsorted.false_alarm_events == 1
    assert eval_unsorted.mean_detection_delay == pytest.approx(0.0)

    agg = aggregate_channel_evaluations([eval_unsorted])
    assert agg["n_channels"] == 1
    assert agg["micro"]["detected_events"] == 2


@pytest.mark.parametrize("model_type", ["robust_zscore", "isolation_forest"])
def test_end_to_end_synthetic_pipeline_is_reproducible_and_test_isolated(
    tmp_path: Path, model_type: str
) -> None:
    channels = generate_synthetic_channels(seed=42, n_channels=2, train_length=400, test_length=400)
    cfg = ExperimentConfig(
        model_type=model_type,
        val_fraction=0.2,
        window_length=50,
        stride=10,
        threshold=ThresholdConfig(method="quantile", quantile=0.98),
        seed=42,
        dataset_name="synthetic_test",
    )

    out1 = tmp_path / "run1"
    out2 = tmp_path / "run2"
    sum1 = run_experiment(channels, cfg, out1)
    sum2 = run_experiment(channels, cfg, out2)

    assert (out1 / "run_summary.json").is_file()
    assert sum1["aggregate_metrics"] == sum2["aggregate_metrics"]

    # Mutating test data must NOT change the validation-selected threshold
    mutated_channels = [
        type(ch)(
            channel_id=ch.channel_id,
            train=ch.train,
            test=ch.test * 100.0 + 50.0,
            anomaly_intervals=ch.anomaly_intervals,
            spacecraft=ch.spacecraft,
        )
        for ch in channels
    ]
    out3 = tmp_path / "run3"
    sum3 = run_experiment(mutated_channels, cfg, out3)
    for c1, c3 in zip(sum1["channels"], sum3["channels"]):
        assert c1["threshold"]["threshold"] == pytest.approx(c3["threshold"]["threshold"])


def test_cli_synthetic_demo_and_config_loading(tmp_path: Path) -> None:
    cfg = load_experiment_config(Path("configs/phase1_baseline.yaml"))
    assert cfg.window_length == 100
    assert cfg.stride == 10

    out_dir = tmp_path / "cli_run"
    rc = experiment_main(["--synthetic", "--output-dir", str(out_dir)])
    assert rc == 0

    summary = json.loads((out_dir / "run_summary.json").read_text(encoding="utf-8"))
    assert summary["dataset"]["synthetic"] is True
    assert summary["aggregate_metrics"]["n_channels"] == 3
    assert summary["aggregate_metrics"]["micro"]["event_recall"] == pytest.approx(1.0)
