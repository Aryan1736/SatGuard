"""Focused tests for Phase 2 learned models."""

from __future__ import annotations

import json

import numpy as np
import pytest

from satguard.models import DetectorScores, ReconstructionAutoencoder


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
