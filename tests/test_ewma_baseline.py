"""Unit and end-to-end tests for the causal EWMABaseline detector."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from satguard.inference import load_channel_artifacts, score_channel_from_run
from satguard.models import EWMABaseline
from satguard.training.experiment import (
    build_detector,
    generate_synthetic_channels,
    load_experiment_config,
    run_experiment,
)

REPO_ROOT = Path(__file__).resolve().parents[1]


def test_ewma_parameter_and_fit_validation() -> None:
    with pytest.raises(ValueError, match="alpha"):
        EWMABaseline(alpha=0.0)
    with pytest.raises(ValueError, match="alpha"):
        EWMABaseline(alpha=-0.1)
    with pytest.raises(ValueError, match="alpha"):
        EWMABaseline(alpha=1.1)
    with pytest.raises(ValueError, match="alpha"):
        EWMABaseline(alpha=float("nan"))
    with pytest.raises(ValueError, match="time_agg"):
        EWMABaseline(time_agg="min")
    with pytest.raises(ValueError, match="channel_agg"):
        EWMABaseline(channel_agg="sum")

    detector = EWMABaseline()
    with pytest.raises(RuntimeError, match="must be fitted"):
        detector.score_windows(np.zeros((2, 4, 2), dtype=np.float64))


def test_ewma_input_validation_and_feature_mismatch() -> None:
    train = np.ones((4, 5, 2), dtype=np.float64)
    detector = EWMABaseline().fit(train)

    with pytest.raises(ValueError, match="3D"):
        detector.score_windows(np.ones((5, 2), dtype=np.float64))
    with pytest.raises(ValueError, match="non-empty"):
        detector.score_windows(np.ones((0, 5, 2), dtype=np.float64))
    with pytest.raises(ValueError, match="non-finite"):
        bad = np.ones((1, 5, 2), dtype=np.float64)
        bad[0, 2, 1] = np.nan
        detector.score_windows(bad)
    with pytest.raises(ValueError, match="feature count"):
        detector.score_windows(np.ones((2, 5, 3), dtype=np.float64))


def test_ewma_exact_recurrence_shapes_and_config() -> None:
    # Single feature with known median=0.0 and MAD=1.0 -> scale=1.4826
    train = np.array(
        [
            [[-1.0], [0.0], [1.0]],
            [[-1.0], [0.0], [1.0]],
        ],
        dtype=np.float64,
    )
    detector = EWMABaseline(alpha=0.5, time_agg="mean", channel_agg="mean").fit(train)
    assert detector.center_ is not None and np.isclose(detector.center_[0], 0.0)
    assert detector.scale_ is not None and np.isclose(detector.scale_[0], 1.4826)

    # Test window [2.0, 2.0]:
    # t=0: s_{-1}=0.0 -> err_0 = |2.0 - 0.0| / 1.4826, s_0 = 0.5*2.0 + 0.5*0.0 = 1.0
    # t=1: s_0=1.0    -> err_1 = |2.0 - 1.0| / 1.4826, s_1 = 0.5*2.0 + 0.5*1.0 = 1.5
    test_win = np.array([[[2.0], [2.0]]], dtype=np.float64)
    scores = detector.score_windows(test_win)

    expected_mean_err = ((2.0 / 1.4826) + (1.0 / 1.4826)) / 2.0
    assert scores.window_scores.shape == (1,)
    assert scores.channel_scores is not None
    assert scores.channel_scores.shape == (1, 1)
    assert np.isclose(scores.channel_scores[0, 0], expected_mean_err)
    assert np.isclose(scores.window_scores[0], expected_mean_err)
    assert detector.get_config() == {
        "model_type": "ewma",
        "alpha": 0.5,
        "time_agg": "mean",
        "channel_agg": "mean",
    }


def test_ewma_zero_variance_fallback() -> None:
    train = np.zeros((3, 5, 2), dtype=np.float64)
    train[:, :, 1] = np.array([[0.0, 1.0, 2.0, 1.0, 0.0]])
    detector = EWMABaseline(alpha=0.2, time_agg="max", channel_agg="mean").fit(train)

    assert detector.scale_ is not None
    assert detector.scale_[0] == 1.0

    # Constant feature stays at 0.0 -> score 0.0; spike to 3.0 -> residual 3.0 / 1.0
    test_const = np.zeros((1, 4, 2), dtype=np.float64)
    test_const[:, :, 1] = 1.0
    scores_const = detector.score_windows(test_const)
    assert scores_const.channel_scores is not None
    assert scores_const.channel_scores[0, 0] == 0.0
    assert np.all(np.isfinite(scores_const.window_scores))

    test_spike = test_const.copy()
    test_spike[0, 2, 0] = 3.0
    scores_spike = detector.score_windows(test_spike)
    assert scores_spike.channel_scores is not None
    assert np.isclose(scores_spike.channel_scores[0, 0], 3.0)


def test_ewma_causality_prefix_invariance_and_train_only_fit() -> None:
    rng = np.random.default_rng(7)
    train = rng.normal(0.0, 1.0, size=(8, 12, 3))
    detector = EWMABaseline(alpha=0.25, time_agg="max", channel_agg="mean").fit(train)

    assert detector.center_ is not None and detector.scale_ is not None
    fitted_center = detector.center_.copy()
    fitted_scale = detector.scale_.copy()

    base_windows = rng.normal(0.0, 1.0, size=(4, 12, 3))
    modified_future = base_windows.copy()
    prefix_len = 6
    modified_future[:, prefix_len:, :] += 100.0

    prefix_scores_before = detector.score_windows(base_windows[:, :prefix_len, :])
    prefix_scores_after = detector.score_windows(modified_future[:, :prefix_len, :])

    np.testing.assert_allclose(prefix_scores_before.window_scores, prefix_scores_after.window_scores, atol=0.0, rtol=0.0)
    assert prefix_scores_before.channel_scores is not None and prefix_scores_after.channel_scores is not None
    np.testing.assert_allclose(
        prefix_scores_before.channel_scores,
        prefix_scores_after.channel_scores,
        atol=0.0,
        rtol=0.0,
    )

    # Scoring arbitrary test/val inputs must not mutate fitted training statistics
    _ = detector.score_windows(modified_future)
    np.testing.assert_array_equal(detector.center_, fitted_center)
    np.testing.assert_array_equal(detector.scale_, fitted_scale)


def test_ewma_config_and_end_to_end_inference_roundtrip(tmp_path: Path) -> None:
    config = load_experiment_config(REPO_ROOT / "configs" / "phase1_ewma.yaml")
    assert config.model_type == "ewma"
    assert config.model_params["alpha"] == 0.2

    detector = build_detector(config)
    assert isinstance(detector, EWMABaseline)

    channels = generate_synthetic_channels(seed=42, n_channels=2, train_length=600, test_length=200, n_features=3)
    output_dir = tmp_path / "ewma_synth_run"
    summary = run_experiment(config=config, channels=channels, output_dir=output_dir)

    assert summary["config"]["model_type"] == "ewma"
    assert len(summary["channels"]) == 2

    channel_id = channels[0].channel_id
    artifacts = load_channel_artifacts(output_dir, channel_id)
    assert artifacts.model_type == "ewma"

    result = score_channel_from_run(
        run_dir=output_dir,
        channel_id=channel_id,
        telemetry=channels[0].test,
    )
    assert result.model_type == "ewma"
    assert result.window_channel_scores is not None
    assert result.window_channel_scores.shape == (result.n_windows, channels[0].test.shape[1])
    assert np.all(np.isfinite(result.timestep_scores))


def test_ewma_smap_msl_configs_and_leaderboard_entries() -> None:
    from satguard.training.leaderboard import load_leaderboard_config

    smap_cfg = load_experiment_config(REPO_ROOT / "configs" / "phase1_ewma.yaml")
    assert smap_cfg.subset == "SMAP"
    assert smap_cfg.exclude_channels == ("D-12",)
    assert smap_cfg.model_type == "ewma"

    msl_cfg = load_experiment_config(REPO_ROOT / "configs" / "msl_ewma.yaml")
    assert msl_cfg.subset == "MSL"
    assert msl_cfg.exclude_channels == ("T-9",)
    assert msl_cfg.model_type == "ewma"
    assert msl_cfg.model_params == {"alpha": 0.2, "time_agg": "max", "channel_agg": "mean"}

    lb_cfg = load_leaderboard_config(REPO_ROOT / "configs" / "leaderboard.yaml")
    names = {entry.name: entry.benchmark for entry in lb_cfg.entries}
    assert names.get("E1-EWMA") == "SMAP"
    assert names.get("E1-EWMA-MSL") == "MSL"
