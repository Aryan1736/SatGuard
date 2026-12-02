"""Unsupervised validation-only threshold selection for SatGuard."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np

SUPPORTED_THRESHOLD_METHODS = ("quantile", "target_far", "mean_std")


@dataclass(frozen=True)
class ThresholdConfig:
    """Configuration for unsupervised threshold selection on validation scores."""

    method: str = "quantile"
    quantile: float = 0.99
    target_far: float = 0.01
    std_multiplier: float = 3.0

    def __post_init__(self) -> None:
        if self.method not in SUPPORTED_THRESHOLD_METHODS:
            raise ValueError(
                f"Unsupported threshold method {self.method!r}. Supported: {SUPPORTED_THRESHOLD_METHODS}."
            )
        if not (0.0 < self.quantile < 1.0):
            raise ValueError(f"quantile must be strictly between 0 and 1, got {self.quantile}.")
        if not (0.0 < self.target_far < 1.0):
            raise ValueError(f"target_far must be strictly between 0 and 1, got {self.target_far}.")
        if self.std_multiplier < 0.0:
            raise ValueError(f"std_multiplier must be >= 0, got {self.std_multiplier}.")

    def to_dict(self) -> dict[str, Any]:
        """Return JSON-serializable threshold configuration."""
        return {
            "method": self.method,
            "quantile": self.quantile,
            "target_far": self.target_far,
            "std_multiplier": self.std_multiplier,
        }


@dataclass(frozen=True)
class ThresholdResult:
    """Result of validation-only threshold selection."""

    threshold: float
    method: str
    val_exceedance_rate: float
    n_val_scores: int
    config: ThresholdConfig

    def to_dict(self) -> dict[str, Any]:
        """Return JSON-serializable threshold result."""
        return {
            "threshold": self.threshold,
            "method": self.method,
            "val_exceedance_rate": self.val_exceedance_rate,
            "n_val_scores": self.n_val_scores,
            "config": self.config.to_dict(),
        }


def select_threshold(
    val_scores: np.ndarray,
    config: ThresholdConfig,
) -> ThresholdResult:
    """Select an anomaly threshold using validation scores only.

    Test scores and test labels are intentionally not accepted by this function.
    """
    scores = np.asarray(val_scores, dtype=np.float64)
    if scores.ndim != 1 or scores.size == 0:
        raise ValueError(f"val_scores must be a non-empty 1D array, got shape {scores.shape}.")
    if not np.all(np.isfinite(scores)):
        raise ValueError("val_scores contains non-finite values (NaN or Inf).")

    if config.method == "quantile":
        threshold = float(np.quantile(scores, config.quantile))
    elif config.method == "target_far":
        threshold = float(np.quantile(scores, 1.0 - config.target_far))
    elif config.method == "mean_std":
        threshold = float(np.mean(scores) + config.std_multiplier * np.std(scores))
    else:  # pragma: no cover - guarded by ThresholdConfig.__post_init__
        raise ValueError(f"Unsupported threshold method: {config.method!r}")

    val_exceedance_rate = float(np.mean(scores > threshold))
    return ThresholdResult(
        threshold=threshold,
        method=config.method,
        val_exceedance_rate=val_exceedance_rate,
        n_val_scores=int(scores.size),
        config=config,
    )
