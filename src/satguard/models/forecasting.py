"""Compact causal 1D CNN forecasting anomaly detector for SatGuard."""

from __future__ import annotations

from typing import Any

import numpy as np
import torch
from torch import nn
import torch.nn.functional as F
from torch.utils.data import DataLoader, TensorDataset

from satguard.models.baselines import DetectorScores, _validate_windows


class _CausalCNNForecaster(nn.Module):
    """Compact two-layer causal 1D CNN predicting the next horizon step(s)."""

    def __init__(
        self,
        n_features: int,
        hidden_channels: int,
        kernel_size: int,
        horizon: int,
    ) -> None:
        super().__init__()
        self.n_features = n_features
        self.kernel_size = kernel_size
        self.horizon = horizon
        self.conv1 = nn.Conv1d(n_features, hidden_channels, kernel_size, padding=0)
        self.conv2 = nn.Conv1d(hidden_channels, hidden_channels, kernel_size, padding=0)
        self.head = nn.Linear(hidden_channels, horizon * n_features)

    def _causal_pad(self, x: torch.Tensor) -> torch.Tensor:
        if self.kernel_size <= 1:
            return x
        return F.pad(x, (self.kernel_size - 1, 0))

    def forward(self, x_context: torch.Tensor) -> torch.Tensor:
        """Predict ``(B, horizon, n_features)`` from ``(B, context_len, n_features)``."""
        # Conv1d expects (B, F, T)
        h = x_context.transpose(1, 2)
        h = F.relu(self.conv1(self._causal_pad(h)))
        h = F.relu(self.conv2(self._causal_pad(h)))
        last_hidden = h[:, :, -1]
        out = self.head(last_hidden)
        return out.reshape(x_context.shape[0], self.horizon, self.n_features)


class ForecastingCNN:
    """Compact CPU-runnable causal 1D CNN forecasting anomaly detector.

    For each ``(W, F)`` window, the first ``W - horizon`` timesteps form the
    causal context and the final ``horizon`` timesteps are the forecast target.
    Anomaly scores are computed from squared forecasting errors, aggregated
    across horizon steps into per-channel contributions and across channels
    into window-level scores.
    """

    name = "forecasting_cnn"

    def __init__(
        self,
        horizon: int = 1,
        hidden_channels: int = 32,
        kernel_size: int = 5,
        epochs: int = 20,
        batch_size: int = 32,
        learning_rate: float = 1e-3,
        weight_decay: float = 0.0,
        time_agg: str = "mean",
        channel_agg: str = "mean",
        random_state: int = 42,
    ) -> None:
        if horizon < 1:
            raise ValueError(f"horizon must be >= 1, got {horizon}.")
        if hidden_channels < 1:
            raise ValueError(f"hidden_channels must be >= 1, got {hidden_channels}.")
        if kernel_size < 1:
            raise ValueError(f"kernel_size must be >= 1, got {kernel_size}.")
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

        self.horizon = int(horizon)
        self.hidden_channels = int(hidden_channels)
        self.kernel_size = int(kernel_size)
        self.epochs = int(epochs)
        self.batch_size = int(batch_size)
        self.learning_rate = float(learning_rate)
        self.weight_decay = float(weight_decay)
        self.time_agg = time_agg
        self.channel_agg = channel_agg
        self.random_state = int(random_state)

        self._device = torch.device("cpu")
        self._model: _CausalCNNForecaster | None = None
        self.window_length_: int | None = None
        self.n_features_: int | None = None
        self.training_losses_: list[float] = []

    def _split_context_target(self, arr: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Split ``(N, W, F)`` windows into causal context ``(N, W-H, F)`` and target ``(N, H, F)``."""
        context_len = arr.shape[1] - self.horizon
        if context_len < 1:
            raise ValueError(
                f"window_length ({arr.shape[1]}) must be > horizon ({self.horizon})."
            )
        return arr[:, :context_len, :], arr[:, context_len:, :]

    def fit(self, train_windows: np.ndarray) -> ForecastingCNN:
        """Fit causal 1D CNN weights on ``train_windows`` only."""
        arr = _validate_windows(train_windows, name="train_windows")
        n_windows, window_length, n_features = arr.shape
        x_ctx_np, y_tgt_np = self._split_context_target(arr)

        torch.manual_seed(self.random_state)
        generator = torch.Generator().manual_seed(self.random_state)

        model = _CausalCNNForecaster(
            n_features=n_features,
            hidden_channels=self.hidden_channels,
            kernel_size=self.kernel_size,
            horizon=self.horizon,
        ).to(self._device)

        x_ctx = torch.from_numpy(x_ctx_np.astype(np.float32))
        y_tgt = torch.from_numpy(y_tgt_np.astype(np.float32))
        loader = DataLoader(
            TensorDataset(x_ctx, y_tgt),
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
            for batch_x, batch_y in loader:
                batch_x = batch_x.to(self._device)
                batch_y = batch_y.to(self._device)
                optimizer.zero_grad()
                pred = model(batch_x)
                loss = criterion(pred, batch_y)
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
        """Score windows by squared forecasting error (higher = more anomalous)."""
        if self._model is None or self.window_length_ is None or self.n_features_ is None:
            raise RuntimeError("ForecastingCNN must be fitted before calling score_windows().")

        arr = _validate_windows(windows, name="windows")
        if arr.shape[2] != self.n_features_:
            raise ValueError(
                f"windows feature count ({arr.shape[2]}) does not match fitted ({self.n_features_})."
            )
        if arr.shape[1] != self.window_length_:
            raise ValueError(
                f"windows length ({arr.shape[1]}) does not match fitted ({self.window_length_})."
            )

        x_ctx_np, y_tgt_np = self._split_context_target(arr)
        x_ctx = torch.from_numpy(x_ctx_np.astype(np.float32)).to(self._device)

        self._model.eval()
        with torch.no_grad():
            pred = self._model(x_ctx).cpu().numpy().astype(np.float64)

        sq_error = (pred - y_tgt_np) ** 2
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
            "horizon": self.horizon,
            "hidden_channels": self.hidden_channels,
            "kernel_size": self.kernel_size,
            "epochs": self.epochs,
            "batch_size": self.batch_size,
            "learning_rate": self.learning_rate,
            "weight_decay": self.weight_decay,
            "time_agg": self.time_agg,
            "channel_agg": self.channel_agg,
            "random_state": self.random_state,
        }
