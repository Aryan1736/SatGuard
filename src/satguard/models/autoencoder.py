"""Compact PyTorch reconstruction autoencoder for SatGuard."""

from __future__ import annotations

from typing import Any

import numpy as np
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

from satguard.models.baselines import DetectorScores, _validate_windows


class _MLPAutoencoder(nn.Module):
    """Compact two-layer symmetric MLP autoencoder over flattened windows."""

    def __init__(self, input_dim: int, hidden_dim: int, latent_dim: int) -> None:
        super().__init__()
        self.encoder = nn.Sequential(
            nn.Linear(input_dim, hidden_dim),
            nn.ReLU(),
            nn.Linear(hidden_dim, latent_dim),
        )
        self.decoder = nn.Sequential(
            nn.Linear(latent_dim, hidden_dim),
            nn.ReLU(),
            nn.Linear(hidden_dim, input_dim),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        latent = self.encoder(x)
        return self.decoder(latent)


class ReconstructionAutoencoder:
    """Compact CPU-runnable reconstruction autoencoder anomaly detector.

    Trains a symmetric MLP autoencoder on flattened ``(W, F)`` training windows
    using MSE reconstruction loss. Anomaly scores are computed from squared
    reconstruction errors, aggregated across time into per-channel contributions
    and across channels into window-level scores.
    """

    name = "reconstruction_autoencoder"

    def __init__(
        self,
        hidden_dim: int = 32,
        latent_dim: int = 8,
        epochs: int = 20,
        batch_size: int = 32,
        learning_rate: float = 1e-3,
        weight_decay: float = 0.0,
        time_agg: str = "mean",
        channel_agg: str = "mean",
        random_state: int = 42,
    ) -> None:
        if hidden_dim < 1:
            raise ValueError(f"hidden_dim must be >= 1, got {hidden_dim}.")
        if latent_dim < 1:
            raise ValueError(f"latent_dim must be >= 1, got {latent_dim}.")
        if epochs < 1:
            raise ValueError(f"epochs must be >= 1, got {epochs}.")
        if batch_size < 1:
            raise ValueError(f"batch_size must be >= 1, got {batch_size}.")
        if learning_rate <= 0.0:
            raise ValueError(f"learning_rate must be > 0, got {learning_rate}.")
        if weight_decay < 0.0:
            raise ValueError(f"weight_decay must be >= 0, got {weight_decay}.")
        if time_agg not in ("mean", "max"):
            raise ValueError(f"time_agg must be 'mean' or 'max', got {time_agg!r}.")
        if channel_agg not in ("mean", "max"):
            raise ValueError(f"channel_agg must be 'mean' or 'max', got {channel_agg!r}.")

        self.hidden_dim = int(hidden_dim)
        self.latent_dim = int(latent_dim)
        self.epochs = int(epochs)
        self.batch_size = int(batch_size)
        self.learning_rate = float(learning_rate)
        self.weight_decay = float(weight_decay)
        self.time_agg = time_agg
        self.channel_agg = channel_agg
        self.random_state = int(random_state)

        self._device = torch.device("cpu")
        self._model: _MLPAutoencoder | None = None
        self.window_length_: int | None = None
        self.n_features_: int | None = None
        self.training_losses_: list[float] = []

    def fit(self, train_windows: np.ndarray) -> ReconstructionAutoencoder:
        """Fit autoencoder weights on ``train_windows`` only."""
        arr = _validate_windows(train_windows, name="train_windows")
        n_windows, window_length, n_features = arr.shape
        input_dim = window_length * n_features

        torch.manual_seed(self.random_state)
        generator = torch.Generator().manual_seed(self.random_state)

        model = _MLPAutoencoder(
            input_dim=input_dim,
            hidden_dim=self.hidden_dim,
            latent_dim=self.latent_dim,
        ).to(self._device)

        flat_train = torch.from_numpy(arr.reshape(n_windows, input_dim).astype(np.float32))
        loader = DataLoader(
            TensorDataset(flat_train),
            batch_size=min(self.batch_size, n_windows),
            shuffle=True,
            generator=generator,
        )

        optimizer = torch.optim.Adam(
            model.parameters(),
            lr=self.learning_rate,
            weight_decay=self.weight_decay,
        )
        criterion = nn.MSELoss()

        losses: list[float] = []
        model.train()
        for _ in range(self.epochs):
            epoch_loss = 0.0
            for (batch_x,) in loader:
                batch_x = batch_x.to(self._device)
                optimizer.zero_grad()
                recon = model(batch_x)
                loss = criterion(recon, batch_x)
                loss.backward()
                optimizer.step()
                epoch_loss += float(loss.item()) * batch_x.shape[0]
            losses.append(epoch_loss / float(n_windows))

        model.eval()
        self._model = model
        self.window_length_ = window_length
        self.n_features_ = n_features
        self.training_losses_ = losses
        return self

    def score_windows(self, windows: np.ndarray) -> DetectorScores:
        """Score windows by squared reconstruction error (higher = more anomalous)."""
        if self._model is None or self.window_length_ is None or self.n_features_ is None:
            raise RuntimeError(
                "ReconstructionAutoencoder must be fitted before calling score_windows()."
            )

        arr = _validate_windows(windows, name="windows")
        if arr.shape[2] != self.n_features_:
            raise ValueError(
                f"windows feature count ({arr.shape[2]}) does not match fitted ({self.n_features_})."
            )
        if arr.shape[1] != self.window_length_:
            raise ValueError(
                f"windows length ({arr.shape[1]}) does not match fitted ({self.window_length_})."
            )

        n_windows = arr.shape[0]
        flat = torch.from_numpy(
            arr.reshape(n_windows, self.window_length_ * self.n_features_).astype(np.float32)
        ).to(self._device)

        self._model.eval()
        with torch.no_grad():
            recon = self._model(flat).cpu().numpy()

        recon_windows = recon.reshape(n_windows, self.window_length_, self.n_features_).astype(
            np.float64
        )
        sq_error = (recon_windows - arr) ** 2

        channel_scores = (
            np.mean(sq_error, axis=1) if self.time_agg == "mean" else np.max(sq_error, axis=1)
        )
        window_scores = (
            np.mean(channel_scores, axis=1)
            if self.channel_agg == "mean"
            else np.max(channel_scores, axis=1)
        )
        return DetectorScores(
            window_scores=window_scores.astype(np.float64),
            channel_scores=channel_scores.astype(np.float64),
        )

    def get_config(self) -> dict[str, Any]:
        """Return JSON-serializable model configuration."""
        return {
            "model_type": self.name,
            "hidden_dim": self.hidden_dim,
            "latent_dim": self.latent_dim,
            "epochs": self.epochs,
            "batch_size": self.batch_size,
            "learning_rate": self.learning_rate,
            "weight_decay": self.weight_decay,
            "time_agg": self.time_agg,
            "channel_agg": self.channel_agg,
            "random_state": self.random_state,
        }
