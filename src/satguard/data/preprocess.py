"""Time-aware splitting and training-only scaling for SatGuard."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np


@dataclass(frozen=True)
class ChronologicalSplit:
    """Chronological train-fit / validation split carved from raw ``train/`` data."""

    train_fit: np.ndarray
    val: np.ndarray
    train_range: tuple[int, int]
    val_range: tuple[int, int]
    val_fraction: float


def _validate_2d_finite(array: np.ndarray, name: str = "array") -> np.ndarray:
    """Validate that an input array is 2D, non-empty, numeric, and finite."""
    arr = np.asarray(array, dtype=np.float64)
    if arr.ndim != 2:
        raise ValueError(f"{name} must be 2D (timesteps, features), got shape {arr.shape}.")
    if arr.shape[0] == 0 or arr.shape[1] == 0:
        raise ValueError(f"{name} must be non-empty, got shape {arr.shape}.")
    if not np.all(np.isfinite(arr)):
        raise ValueError(f"{name} contains non-finite values (NaN or Inf).")
    return arr


def split_train_validation(
    train_series: np.ndarray,
    val_fraction: float = 0.2,
) -> ChronologicalSplit:
    """Split a training sequence chronologically into ``train_fit`` and a tail ``val`` split.

    The labeled ``test/`` split is never touched here.
    """
    arr = _validate_2d_finite(train_series, name="train_series")
    if not (0.0 < val_fraction < 1.0):
        raise ValueError(f"val_fraction must be strictly between 0 and 1, got {val_fraction}.")

    n_samples = arr.shape[0]
    if n_samples < 2:
        raise ValueError(f"train_series must have at least 2 timesteps to split, got {n_samples}.")

    split_idx = int(np.floor(n_samples * (1.0 - val_fraction)))
    split_idx = max(1, min(split_idx, n_samples - 1))

    return ChronologicalSplit(
        train_fit=arr[:split_idx],
        val=arr[split_idx:],
        train_range=(0, split_idx),
        val_range=(split_idx, n_samples),
        val_fraction=float(val_fraction),
    )


class TelemetryScaler:
    """Standardizer fitted on training data only.

    Features with zero variance in the training split use an effective standard
    deviation of ``1.0`` so constant channels remain centered at ``0.0`` without
    division-by-zero or NaN outputs.
    """

    def __init__(self) -> None:
        self.mean_: np.ndarray | None = None
        self.raw_std_: np.ndarray | None = None
        self.effective_std_: np.ndarray | None = None
        self.zero_variance_features_: tuple[int, ...] = ()
        self.n_features_: int | None = None

    def fit(self, train_array: np.ndarray) -> TelemetryScaler:
        """Fit mean and standard deviation using ``train_array`` only."""
        arr = _validate_2d_finite(train_array, name="train_array")
        mean = np.mean(arr, axis=0, dtype=np.float64)
        raw_std = np.std(arr, axis=0, dtype=np.float64)
        zero_var_mask = raw_std == 0.0
        effective_std = np.where(zero_var_mask, 1.0, raw_std)

        self.mean_ = mean
        self.raw_std_ = raw_std
        self.effective_std_ = effective_std
        self.zero_variance_features_ = tuple(int(idx) for idx in np.flatnonzero(zero_var_mask))
        self.n_features_ = arr.shape[1]
        return self

    def transform(self, array: np.ndarray, name: str = "array") -> np.ndarray:
        """Transform ``array`` using training-fitted parameters."""
        if self.mean_ is None or self.effective_std_ is None or self.n_features_ is None:
            raise RuntimeError("TelemetryScaler must be fitted before calling transform().")

        arr = _validate_2d_finite(array, name=name)
        if arr.shape[1] != self.n_features_:
            raise ValueError(
                f"{name} feature count ({arr.shape[1]}) does not match fitted scaler ({self.n_features_})."
            )
        return (arr - self.mean_) / self.effective_std_

    def fit_transform(self, train_array: np.ndarray) -> np.ndarray:
        """Fit on ``train_array`` and return the scaled training array."""
        return self.fit(train_array).transform(train_array, name="train_array")

    def to_dict(self) -> dict[str, Any]:
        """Serialize fitted scaler state to a JSON-compatible dictionary."""
        if self.mean_ is None or self.raw_std_ is None or self.effective_std_ is None:
            raise RuntimeError("Cannot serialize an unfitted TelemetryScaler.")
        return {
            "n_features": self.n_features_,
            "mean": self.mean_.tolist(),
            "raw_std": self.raw_std_.tolist(),
            "effective_std": self.effective_std_.tolist(),
            "zero_variance_features": list(self.zero_variance_features_),
        }

    @classmethod
    def from_dict(cls, payload: dict[str, Any]) -> TelemetryScaler:
        """Restore a fitted ``TelemetryScaler`` from serialized dictionary state."""
        scaler = cls()
        scaler.n_features_ = int(payload["n_features"])
        scaler.mean_ = np.asarray(payload["mean"], dtype=np.float64)
        scaler.raw_std_ = np.asarray(payload["raw_std"], dtype=np.float64)
        scaler.effective_std_ = np.asarray(payload["effective_std"], dtype=np.float64)
        scaler.zero_variance_features_ = tuple(int(idx) for idx in payload["zero_variance_features"])
        return scaler
