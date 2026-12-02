"""Tests for validation-only threshold sensitivity sweep."""

from __future__ import annotations

import csv
import json
from pathlib import Path

import numpy as np
import pytest

from satguard.evaluation.threshold import ThresholdConfig
from satguard.training.experiment import (
    ChannelRunInput,
    ExperimentConfig,
    generate_synthetic_channels,
    run_experiment,
)
from satguard.training.sensitivity import (
    CachedChannelScores,
    RunSpec,
    SensitivityConfig,
    ThresholdSweepPoint,
    evaluate_threshold_point,
    load_sensitivity_config,
    run_sensitivity_sweep,
)


def test_load_threshold_sensitivity_yaml() -> None:
    cfg = load_sensitivity_config(Path("configs/threshold_sensitivity.yaml"))
    assert [r.name for r in cfg.runs] == ["E1", "E3"]
    assert [t.label for t in cfg.thresholds] == [
        "quantile_0.95",
        "quantile_0.99",
        "quantile_0.995",
        "mean_std_2.0",
        "mean_std_3.0",
        "mean_std_4.0",
    ]
    assert cfg.focus_channels == ("A-5", "A-6", "A-8", "A-9")


def test_load_sensitivity_config_validation_errors(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        load_sensitivity_config(tmp_path / "missing.yaml")

    bad_yaml = tmp_path / "bad.yaml"
    bad_yaml.write_text("runs: []\nthresholds: []\n", encoding="utf-8")
    with pytest.raises(ValueError):
        load_sensitivity_config(bad_yaml)


def test_sensitivity_sweep_reuses_artifacts_matches_baseline_and_is_deterministic(
    tmp_path: Path,
) -> None:
    channels = generate_synthetic_channels(seed=42, n_channels=2, train_length=400, test_length=450)
    run_dir = tmp_path / "e1_syn"
    exp_cfg = ExperimentConfig(
        model_type="robust_zscore",
        val_fraction=0.2,
        window_length=50,
        stride=10,
        threshold=ThresholdConfig(method="quantile", quantile=0.99),
        seed=42,
        model_params={"rolling_window": 10, "time_agg": "max", "channel_agg": "mean"},
    )
    run_summary = run_experiment(channels=channels, config=exp_cfg, output_dir=run_dir)

    sweep_cfg = SensitivityConfig(
        runs=(RunSpec(name="E1_SYN", run_dir=run_dir),),
        thresholds=(
            ThresholdSweepPoint("quantile_0.95", ThresholdConfig(method="quantile", quantile=0.95)),
            ThresholdSweepPoint("quantile_0.99", ThresholdConfig(method="quantile", quantile=0.99)),
            ThresholdSweepPoint("mean_std_3.0", ThresholdConfig(method="mean_std", std_multiplier=3.0)),
        ),
        output_dir=tmp_path / "sweep_out_1",
        focus_channels=("SYN-1",),
    )

    inputs_map = {"E1_SYN": {c.channel_id: c for c in channels}}
    payload_1 = run_sensitivity_sweep(sweep_cfg, channel_inputs_by_run=inputs_map)

    sweep_cfg_2 = SensitivityConfig(
        runs=sweep_cfg.runs,
        thresholds=sweep_cfg.thresholds,
        output_dir=tmp_path / "sweep_out_2",
        focus_channels=sweep_cfg.focus_channels,
    )
    payload_2 = run_sensitivity_sweep(sweep_cfg_2, channel_inputs_by_run=inputs_map)

    assert payload_1["aggregate_results"] == payload_2["aggregate_results"]
    assert payload_1["per_channel_results"] == payload_2["per_channel_results"]

    # quantile_0.99 in sweep must match run_summary.json identically
    q99 = next(
        row for row in payload_1["aggregate_results"] if row["threshold_label"] == "quantile_0.99"
    )
    orig_micro = run_summary["aggregate_metrics"]["micro"]
    assert q99["micro_precision"] == pytest.approx(orig_micro["precision"])
    assert q99["micro_recall"] == pytest.approx(orig_micro["recall"])
    assert q99["micro_f1"] == pytest.approx(orig_micro["f1"])
    assert q99["micro_far"] == pytest.approx(orig_micro["false_alarm_rate"])

    # Verify expected outputs exist
    out_dir = Path(sweep_cfg.output_dir)
    for fname in (
        "sensitivity_summary.json",
        "sensitivity_aggregate.csv",
        "sensitivity_per_channel.csv",
        "sensitivity_focus_channels.csv",
        "sensitivity_summary.md",
    ):
        assert (out_dir / fname).is_file()

    with (out_dir / "sensitivity_aggregate.csv").open("r", encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    assert len(rows) == 3
    assert "median_detection_delay" in rows[0]


def test_threshold_selection_is_invariant_to_test_scores_and_labels() -> None:
    val_scores = np.array([0.1, 0.2, 0.3, 0.4, 0.5], dtype=np.float64)
    starts = np.array([0, 10, 20], dtype=np.int64)
    ends = np.array([10, 20, 30], dtype=np.int64)

    cached_a = CachedChannelScores(
        channel_id="A-5",
        test_length=40,
        anomaly_intervals=((10, 15),),
        n_val_windows=5,
        val_scores=val_scores,
        test_start_indices=starts,
        test_end_indices=ends,
        test_scores=np.array([0.1, 0.2, 0.3], dtype=np.float64),
    )
    cached_b = CachedChannelScores(
        channel_id="A-5",
        test_length=40,
        anomaly_intervals=((0, 35),),
        n_val_windows=5,
        val_scores=val_scores,
        test_start_indices=starts,
        test_end_indices=ends,
        test_scores=np.array([100.0, 200.0, 300.0], dtype=np.float64),
    )

    for point in (
        ThresholdSweepPoint("quantile_0.99", ThresholdConfig(method="quantile", quantile=0.99)),
        ThresholdSweepPoint("mean_std_3.0", ThresholdConfig(method="mean_std", std_multiplier=3.0)),
    ):
        res_a = evaluate_threshold_point("E1", point, [cached_a], focus_channels=("A-5",))
        res_b = evaluate_threshold_point("E1", point, [cached_b], focus_channels=("A-5",))
        assert res_a["per_channel_rows"][0]["threshold"] == pytest.approx(
            res_b["per_channel_rows"][0]["threshold"]
        )
        assert res_a["focus_rows"][0]["threshold"] == pytest.approx(
            res_b["focus_rows"][0]["threshold"]
        )
