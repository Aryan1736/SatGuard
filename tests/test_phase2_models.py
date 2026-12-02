"""Focused tests for Phase 2 learned models."""

from __future__ import annotations

import json
from pathlib import Path
import pickle

import numpy as np
import pytest
import torch

from satguard.inference import score_channel_from_run
from satguard.models import DetectorScores, ForecastingCNN, ReconstructionAutoencoder
from satguard.training.experiment import (
    ExperimentConfig,
    build_detector,
    generate_synthetic_channels,
    load_experiment_config,
    main as experiment_main,
    run_experiment,
)


def _make_synthetic_windows(
    n_windows: int = 24,
    window_length: int = 20,
    n_features: int = 4,
    seed: int = 7,
) -> np.ndarray:
    rng = np.random.default_rng(seed)
    return rng.normal(0.0, 0.2, size=(n_windows, window_length, n_features)).astype(np.float64)


def test_autoencoder_output_shapes_finite_scores_and_config() -> None:
    train_windows = _make_synthetic_windows(n_windows=20, window_length=16, n_features=5, seed=1)
    test_windows = _make_synthetic_windows(n_windows=6, window_length=16, n_features=5, seed=2)

    ae = ReconstructionAutoencoder(
        hidden_dim=16,
        latent_dim=4,
        epochs=5,
        batch_size=8,
        learning_rate=1e-3,
        random_state=42,
    )
    fitted = ae.fit(train_windows)
    assert fitted is ae
    assert len(ae.training_losses_) == 5
    assert all(np.isfinite(loss) for loss in ae.training_losses_)

    scores = ae.score_windows(test_windows)
    assert isinstance(scores, DetectorScores)
    assert scores.window_scores.shape == (6,)
    assert scores.channel_scores is not None
    assert scores.channel_scores.shape == (6, 5)
    assert scores.window_scores.dtype == np.float64
    assert scores.channel_scores.dtype == np.float64
    assert np.all(np.isfinite(scores.window_scores))
    assert np.all(np.isfinite(scores.channel_scores))
    assert np.all(scores.window_scores >= 0.0)
    assert np.all(scores.channel_scores >= 0.0)

    cfg = ae.get_config()
    assert cfg["model_type"] == "reconstruction_autoencoder"
    assert cfg["hidden_dim"] == 16
    assert cfg["latent_dim"] == 4
    assert cfg["epochs"] == 5
    assert cfg["random_state"] == 42
    json.dumps(cfg)


def test_autoencoder_deterministic_with_seed() -> None:
    train_windows = _make_synthetic_windows(n_windows=18, window_length=12, n_features=3, seed=11)
    test_windows = _make_synthetic_windows(n_windows=5, window_length=12, n_features=3, seed=12)

    ae1 = ReconstructionAutoencoder(hidden_dim=12, latent_dim=4, epochs=6, random_state=123).fit(
        train_windows
    )
    ae2 = ReconstructionAutoencoder(hidden_dim=12, latent_dim=4, epochs=6, random_state=123).fit(
        train_windows
    )

    s1 = ae1.score_windows(test_windows)
    s2 = ae2.score_windows(test_windows)

    assert np.allclose(ae1.training_losses_, ae2.training_losses_, atol=0.0, rtol=0.0)
    assert np.allclose(s1.window_scores, s2.window_scores, atol=0.0, rtol=0.0)
    assert s1.channel_scores is not None and s2.channel_scores is not None
    assert np.allclose(s1.channel_scores, s2.channel_scores, atol=0.0, rtol=0.0)


def test_autoencoder_detects_synthetic_perturbation_and_channel() -> None:
    train_windows = _make_synthetic_windows(n_windows=32, window_length=15, n_features=4, seed=21)
    test_windows = _make_synthetic_windows(n_windows=6, window_length=15, n_features=4, seed=22)
    test_windows[4, 5:10, 2] += 6.0

    ae = ReconstructionAutoencoder(hidden_dim=16, latent_dim=4, epochs=15, random_state=42).fit(
        train_windows
    )
    scores = ae.score_windows(test_windows)

    assert np.argmax(scores.window_scores) == 4
    assert scores.channel_scores is not None
    assert np.argmax(scores.channel_scores[4]) == 2


def test_autoencoder_validation_and_error_handling() -> None:
    ae = ReconstructionAutoencoder(epochs=2)
    train_windows = _make_synthetic_windows(n_windows=8, window_length=10, n_features=3, seed=31)

    with pytest.raises(RuntimeError, match="must be fitted"):
        ae.score_windows(train_windows)

    ae.fit(train_windows)

    with pytest.raises(ValueError, match="feature count"):
        ae.score_windows(_make_synthetic_windows(n_windows=4, window_length=10, n_features=4))

    with pytest.raises(ValueError, match="windows length"):
        ae.score_windows(_make_synthetic_windows(n_windows=4, window_length=8, n_features=3))

    with pytest.raises(ValueError, match="must be 3D"):
        ae.score_windows(np.zeros((10, 3)))

    bad = train_windows.copy()
    bad[0, 0, 0] = np.nan
    with pytest.raises(ValueError, match="non-finite"):
        ae.score_windows(bad)

    with pytest.raises(ValueError, match="hidden_dim"):
        ReconstructionAutoencoder(hidden_dim=0)
    with pytest.raises(ValueError, match="time_agg"):
        ReconstructionAutoencoder(time_agg="sum")


def test_phase2_config_loading_and_build_detector() -> None:
    cfg = load_experiment_config(Path("configs/phase2_autoencoder.yaml"))
    assert cfg.model_type == "reconstruction_autoencoder"
    assert cfg.val_fraction == 0.2
    assert cfg.window_length == 100
    assert cfg.stride == 10
    assert cfg.label_rule == "overlap_any"
    assert cfg.threshold.method == "quantile"
    assert cfg.threshold.quantile == 0.99
    assert cfg.seed == 42

    detector = build_detector(cfg)
    assert isinstance(detector, ReconstructionAutoencoder)
    assert detector.get_config()["hidden_dim"] == cfg.model_params["hidden_dim"]
    assert detector.get_config()["latent_dim"] == cfg.model_params["latent_dim"]
    assert detector.get_config()["epochs"] == cfg.model_params["epochs"]


def test_autoencoder_end_to_end_synthetic_and_pickle_roundtrip(tmp_path: Path) -> None:
    channels = generate_synthetic_channels(seed=42, n_channels=2, train_length=400, test_length=400)
    cfg = ExperimentConfig(
        model_type="reconstruction_autoencoder",
        val_fraction=0.2,
        window_length=50,
        stride=10,
        seed=42,
        model_params={"hidden_dim": 16, "latent_dim": 4, "epochs": 6, "batch_size": 16},
        dataset_name="synthetic_test",
    )

    out1 = tmp_path / "run1"
    out2 = tmp_path / "run2"
    sum1 = run_experiment(channels, cfg, out1)
    sum2 = run_experiment(channels, cfg, out2)

    assert sum1["software_versions"]["torch"] == torch.__version__
    assert sum1["aggregate_metrics"] == sum2["aggregate_metrics"]

    # Verify pickle serialization/restoration produces identical scores
    model_path = out1 / "artifacts" / channels[0].channel_id / "model.pkl"
    assert model_path.is_file()
    with model_path.open("rb") as handle:
        restored = pickle.load(handle)
    assert isinstance(restored, ReconstructionAutoencoder)

    probe_windows = _make_synthetic_windows(n_windows=4, window_length=50, n_features=6, seed=99)
    direct = build_detector(cfg).fit(
        _make_synthetic_windows(n_windows=10, window_length=50, n_features=6, seed=1)
    )
    assert direct.score_windows(probe_windows).window_scores.shape == (4,)

    restored_scores = restored.score_windows(probe_windows)
    assert np.all(np.isfinite(restored_scores.window_scores))
    assert restored_scores.channel_scores is not None
    assert restored_scores.channel_scores.shape == (4, 6)

    # Re-pickling and unpickling preserves exact scores
    restored_again = pickle.loads(pickle.dumps(restored))
    again_scores = restored_again.score_windows(probe_windows)
    assert np.allclose(restored_scores.window_scores, again_scores.window_scores, atol=0.0, rtol=0.0)
    assert again_scores.channel_scores is not None
    assert np.allclose(restored_scores.channel_scores, again_scores.channel_scores, atol=0.0, rtol=0.0)

    # CLI synthetic smoke run with phase2_autoencoder.yaml
    cli_out = tmp_path / "cli_ae"
    rc = experiment_main(
        ["--config", "configs/phase2_autoencoder.yaml", "--synthetic", "--output-dir", str(cli_out)]
    )
    assert rc == 0
    cli_summary = json.loads((cli_out / "run_summary.json").read_text(encoding="utf-8"))
    assert cli_summary["config"]["model_type"] == "reconstruction_autoencoder"
    assert cli_summary["software_versions"]["torch"] == torch.__version__
    assert cli_summary["aggregate_metrics"]["n_channels"] == 3


def test_phase2_max_config_matches_e3_except_time_agg() -> None:
    cfg_mean = load_experiment_config(Path("configs/phase2_autoencoder.yaml"))
    cfg_max = load_experiment_config(Path("configs/phase2_autoencoder_max.yaml"))

    assert cfg_max.model_type == cfg_mean.model_type == "reconstruction_autoencoder"
    assert cfg_max.val_fraction == cfg_mean.val_fraction
    assert cfg_max.window_length == cfg_mean.window_length
    assert cfg_max.stride == cfg_mean.stride
    assert cfg_max.label_rule == cfg_mean.label_rule
    assert cfg_max.threshold == cfg_mean.threshold
    assert cfg_max.seed == cfg_mean.seed
    assert cfg_max.dataset_name == cfg_mean.dataset_name
    assert cfg_max.subset == cfg_mean.subset

    params_mean = dict(cfg_mean.model_params)
    params_max = dict(cfg_max.model_params)
    assert params_mean.pop("time_agg") == "mean"
    assert params_max.pop("time_agg") == "max"
    assert params_max == params_mean

    detector = build_detector(cfg_max)
    assert isinstance(detector, ReconstructionAutoencoder)
    assert detector.get_config()["time_agg"] == "max"


def test_autoencoder_time_agg_max_is_gte_mean_and_matches_spike() -> None:
    train_windows = _make_synthetic_windows(n_windows=24, window_length=12, n_features=3, seed=7)
    probe = _make_synthetic_windows(n_windows=4, window_length=12, n_features=3, seed=9)
    probe[1, 0, 2] += 10.0

    ae_mean = ReconstructionAutoencoder(
        hidden_dim=8, latent_dim=4, epochs=5, batch_size=8, time_agg="mean", random_state=42
    ).fit(train_windows)
    ae_max = ReconstructionAutoencoder(
        hidden_dim=8, latent_dim=4, epochs=5, batch_size=8, time_agg="max", random_state=42
    ).fit(train_windows)

    scores_mean = ae_mean.score_windows(probe)
    scores_max = ae_max.score_windows(probe)

    assert scores_mean.channel_scores is not None
    assert scores_max.channel_scores is not None
    assert np.all(scores_max.channel_scores >= scores_mean.channel_scores - 1e-12)
    assert np.all(scores_max.window_scores >= scores_mean.window_scores - 1e-12)
    assert scores_max.channel_scores[1, 2] > scores_mean.channel_scores[1, 2]


def test_forecasting_cnn_output_shapes_finite_scores_and_config() -> None:
    train_windows = _make_synthetic_windows(n_windows=20, window_length=16, n_features=5, seed=1)
    test_windows = _make_synthetic_windows(n_windows=6, window_length=16, n_features=5, seed=2)

    cnn = ForecastingCNN(
        horizon=2,
        hidden_channels=16,
        kernel_size=3,
        epochs=5,
        batch_size=8,
        learning_rate=1e-3,
        random_state=42,
    )
    fitted = cnn.fit(train_windows)
    assert fitted is cnn
    assert len(cnn.training_losses_) == 5
    assert all(np.isfinite(loss) for loss in cnn.training_losses_)

    scores = cnn.score_windows(test_windows)
    assert isinstance(scores, DetectorScores)
    assert scores.window_scores.shape == (6,)
    assert scores.channel_scores is not None
    assert scores.channel_scores.shape == (6, 5)
    assert scores.window_scores.dtype == np.float64
    assert scores.channel_scores.dtype == np.float64
    assert np.all(np.isfinite(scores.window_scores))
    assert np.all(np.isfinite(scores.channel_scores))
    assert np.all(scores.window_scores >= 0.0)
    assert np.all(scores.channel_scores >= 0.0)

    cfg = cnn.get_config()
    assert cfg["model_type"] == "forecasting_cnn"
    assert cfg["horizon"] == 2
    assert cfg["hidden_channels"] == 16
    assert cfg["kernel_size"] == 3
    assert cfg["epochs"] == 5
    assert cfg["random_state"] == 42
    json.dumps(cfg)


def test_forecasting_cnn_deterministic_with_seed() -> None:
    train_windows = _make_synthetic_windows(n_windows=18, window_length=12, n_features=3, seed=11)
    test_windows = _make_synthetic_windows(n_windows=5, window_length=12, n_features=3, seed=12)

    m1 = ForecastingCNN(hidden_channels=12, kernel_size=3, epochs=6, random_state=123).fit(
        train_windows
    )
    m2 = ForecastingCNN(hidden_channels=12, kernel_size=3, epochs=6, random_state=123).fit(
        train_windows
    )

    s1 = m1.score_windows(test_windows)
    s2 = m2.score_windows(test_windows)

    assert np.allclose(m1.training_losses_, m2.training_losses_, atol=0.0, rtol=0.0)
    assert np.allclose(s1.window_scores, s2.window_scores, atol=0.0, rtol=0.0)
    assert s1.channel_scores is not None and s2.channel_scores is not None
    assert np.allclose(s1.channel_scores, s2.channel_scores, atol=0.0, rtol=0.0)


def test_forecasting_cnn_causal_slicing_and_future_invariance() -> None:
    train_windows = _make_synthetic_windows(n_windows=20, window_length=14, n_features=4, seed=41)
    test_windows = _make_synthetic_windows(n_windows=5, window_length=14, n_features=4, seed=42)

    cnn = ForecastingCNN(horizon=2, hidden_channels=12, kernel_size=3, epochs=5, random_state=42)
    cnn.fit(train_windows)
    assert cnn._model is not None

    # Mutate future horizon steps in test_windows: context and model predictions must be identical.
    mutated = test_windows.copy()
    mutated[:, -2:, :] += 50.0

    ctx_orig, tgt_orig = cnn._split_context_target(test_windows)
    ctx_mut, tgt_mut = cnn._split_context_target(mutated)
    assert ctx_orig.shape == (5, 12, 4)
    assert tgt_orig.shape == (5, 2, 4)
    assert np.array_equal(ctx_orig, ctx_mut)
    assert not np.array_equal(tgt_orig, tgt_mut)

    with torch.no_grad():
        pred_orig = cnn._model(torch.from_numpy(ctx_orig.astype(np.float32))).numpy()
        pred_mut = cnn._model(torch.from_numpy(ctx_mut.astype(np.float32))).numpy()
    assert np.allclose(pred_orig, pred_mut, atol=0.0, rtol=0.0)

    # Perturbing only the horizon step on a single window/channel flags that window and channel.
    probe = _make_synthetic_windows(n_windows=5, window_length=14, n_features=4, seed=43)
    probe[3, -1, 1] += 8.0
    scores = cnn.score_windows(probe)
    assert np.argmax(scores.window_scores) == 3
    assert scores.channel_scores is not None
    assert np.argmax(scores.channel_scores[3]) == 1


def test_forecasting_cnn_validation_and_error_handling() -> None:
    with pytest.raises(ValueError, match="horizon"):
        ForecastingCNN(horizon=0)
    with pytest.raises(ValueError, match="hidden_channels"):
        ForecastingCNN(hidden_channels=0)
    with pytest.raises(ValueError, match="kernel_size"):
        ForecastingCNN(kernel_size=0)
    with pytest.raises(ValueError, match="time_agg"):
        ForecastingCNN(time_agg="median")

    cnn = ForecastingCNN(horizon=4, epochs=2)
    train_windows = _make_synthetic_windows(n_windows=8, window_length=10, n_features=3, seed=31)

    with pytest.raises(RuntimeError, match="must be fitted"):
        cnn.score_windows(train_windows)

    with pytest.raises(ValueError, match="must be > horizon"):
        ForecastingCNN(horizon=10, epochs=2).fit(train_windows)

    cnn.fit(train_windows)

    with pytest.raises(ValueError, match="feature count"):
        cnn.score_windows(_make_synthetic_windows(n_windows=4, window_length=10, n_features=4))

    with pytest.raises(ValueError, match="windows length"):
        cnn.score_windows(_make_synthetic_windows(n_windows=4, window_length=8, n_features=3))


def test_forecasting_cnn_experiment_and_artifact_roundtrip(tmp_path: Path) -> None:
    cfg = load_experiment_config(Path("configs/phase2_forecasting.yaml"))
    assert cfg.model_type == "forecasting_cnn"
    assert cfg.subset == "SMAP"

    msl_cfg = load_experiment_config(Path("configs/msl_forecasting.yaml"))
    assert msl_cfg.model_type == "forecasting_cnn"
    assert msl_cfg.subset == "MSL"
    assert msl_cfg.exclude_channels == ("T-9",)

    detector = build_detector(cfg)
    assert isinstance(detector, ForecastingCNN)

    fast_cfg = ExperimentConfig(
        val_fraction=0.2,
        window_length=20,
        stride=5,
        label_rule="overlap_any",
        seed=42,
        model_type="forecasting_cnn",
        model_params={
            "horizon": 1,
            "hidden_channels": 12,
            "kernel_size": 3,
            "epochs": 4,
            "batch_size": 8,
            "learning_rate": 1e-3,
            "random_state": 42,
        },
    )
    channels = generate_synthetic_channels(seed=42, n_channels=2, train_length=180, test_length=180)
    run_dir = tmp_path / "e4_synth"
    summary = run_experiment(
        channels=channels,
        config=fast_cfg,
        output_dir=run_dir,
        dataset_metadata={"dataset": "synth"},
    )
    assert summary["config"]["model_type"] == "forecasting_cnn"
    assert (run_dir / "run_summary.json").exists()

    # Verify inference/artifact loader round-trip compatibility
    channel = channels[0]
    scored = score_channel_from_run(
        run_dir=run_dir,
        channel_id=channel.channel_id,
        telemetry=channel.test,
    )
    assert scored.model_type == "forecasting_cnn"
    assert scored.n_timesteps == channel.test.shape[0]
    assert np.all(np.isfinite(scored.timestep_scores))

    # CLI synthetic smoke run
    cli_out = tmp_path / "cli_e4"
    rc = experiment_main(
        ["--config", "configs/phase2_forecasting.yaml", "--synthetic", "--output-dir", str(cli_out)]
    )
    assert rc == 0
    cli_summary = json.loads((cli_out / "run_summary.json").read_text(encoding="utf-8"))
    assert cli_summary["config"]["model_type"] == "forecasting_cnn"
    assert cli_summary["software_versions"]["torch"] == torch.__version__


