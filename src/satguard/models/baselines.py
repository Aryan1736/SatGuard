"""Statistical and classical ML anomaly detection baselines for SatGuard."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Protocol

import numpy as np
from sklearn.ensemble import IsolationForest

MAD_CONSISTENCY_CONSTANT = 1.4826


@dataclass(frozen=True)
class DetectorScores:
    """Window-level anomaly scores and optional per-channel contributions."""

    window_scores: np.ndarray
    channel_scores: np.ndarray | None = None


class AnomalyDetector(Protocol):
    """Common interface for Phase 1 anomaly detectors."""

    name: str

    def fit(self, train_windows: np.ndarray) -> AnomalyDetector:
        """Fit detector state on training windows only."""
        ...

    def score_windows(self, windows: np.ndarray) -> DetectorScores:
        """Score windows of shape ``(N, W, F)`` (higher = more anomalous)."""
        ...

    def get_config(self) -> dict[str, Any]:
        """Return JSON-serializable model configuration."""
        ...


def _validate_windows(windows: np.ndarray, name: str = "windows") -> np.ndarray:
    """Validate 3D window tensor of shape ``(N, W, F)``."""
    arr = np.asarray(windows, dtype=np.float64)
    if arr.ndim != 3:
        raise ValueError(f"{name} must be 3D (n_windows, window_length, n_features), got {arr.shape}.")
    if arr.shape[0] == 0 or arr.shape[1] == 0 or arr.shape[2] == 0:
        raise ValueError(f"{name} must be non-empty, got shape {arr.shape}.")
    if not np.all(np.isfinite(arr)):
        raise ValueError(f"{name} contains non-finite values (NaN or Inf).")
    return arr


def _fit_robust_center_and_scale(arr: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Fit per-feature median and MAD-based scale (with std and 1.0 fallbacks)."""
    flat = arr.reshape(-1, arr.shape[2])
    median = np.median(flat, axis=0)
    mad = np.median(np.abs(flat - median), axis=0)
    robust_scale = MAD_CONSISTENCY_CONSTANT * mad
    std_scale = np.std(flat, axis=0)
    scale = np.where(robust_scale > 0.0, robust_scale, np.where(std_scale > 0.0, std_scale, 1.0))
    return median.astype(np.float64), scale.astype(np.float64)


def _aggregate_timestep_errors(
    errors: np.ndarray,
    time_agg: str,
    channel_agg: str,
) -> DetectorScores:
    """Aggregate ``(N, W, F)`` timestep errors into channel and window scores."""
    channel_scores = np.max(errors, axis=1) if time_agg == "max" else np.mean(errors, axis=1)
    window_scores = (
        np.max(channel_scores, axis=1)
        if channel_agg == "max"
        else np.mean(channel_scores, axis=1)
    )
    return DetectorScores(
        window_scores=window_scores.astype(np.float64),
        channel_scores=channel_scores.astype(np.float64),
    )


class RobustZScoreBaseline:
    """Statistical baseline using training-fitted robust z-scores and optional causal rolling mean.

    For each feature, training median and MAD (scaled by ``1.4826``) are fitted on
    ``train_windows`` only. If MAD is zero, standard deviation is used as a fallback;
    if standard deviation is also zero, an effective scale of ``1.0`` is used.
    """

    name = "robust_zscore"

    def __init__(
        self,
        rolling_window: int | None = 20,
        time_agg: str = "max",
        channel_agg: str = "mean",
    ) -> None:
        if rolling_window is not None and rolling_window < 1:
            raise ValueError(f"rolling_window must be >= 1 or None, got {rolling_window}.")
        if time_agg not in ("max", "mean"):
            raise ValueError(f"time_agg must be 'max' or 'mean', got {time_agg!r}.")
        if channel_agg not in ("max", "mean"):
            raise ValueError(f"channel_agg must be 'max' or 'mean', got {channel_agg!r}.")

        self.rolling_window = rolling_window
        self.time_agg = time_agg
        self.channel_agg = channel_agg
        self.median_: np.ndarray | None = None
        self.scale_: np.ndarray | None = None
        self.n_features_: int | None = None

    def fit(self, train_windows: np.ndarray) -> RobustZScoreBaseline:
        """Fit per-feature median and robust scale on ``train_windows`` only."""
        arr = _validate_windows(train_windows, name="train_windows")
        self.median_, self.scale_ = _fit_robust_center_and_scale(arr)
        self.n_features_ = arr.shape[2]
        return self

    def _causal_rolling_mean(self, arr: np.ndarray) -> np.ndarray:
        """Compute causal rolling mean along the window time axis (no future leakage)."""
        assert self.rolling_window is not None
        n_win, win_len, n_feat = arr.shape
        k = min(self.rolling_window, win_len)
        if k <= 1:
            return arr

        cumsum = np.cumsum(arr, axis=1, dtype=np.float64)
        out = np.empty_like(arr, dtype=np.float64)
        # First k-1 steps use expanding causal average [0..t]
        counts_head = np.arange(1, k, dtype=np.float64)[None, :, None]
        out[:, : k - 1, :] = cumsum[:, : k - 1, :] / counts_head
        # Remaining steps use fixed causal window of size k
        out[:, k - 1 :, :] = (cumsum[:, k - 1 :, :] - np.concatenate(
            [np.zeros((n_win, 1, n_feat), dtype=np.float64), cumsum[:, : win_len - k, :]],
            axis=1,
        )) / float(k)
        return out

    def score_windows(self, windows: np.ndarray) -> DetectorScores:
        """Score windows using training-fitted robust z-scores."""
        if self.median_ is None or self.scale_ is None or self.n_features_ is None:
            raise RuntimeError("RobustZScoreBaseline must be fitted before calling score_windows().")

        arr = _validate_windows(windows, name="windows")
        if arr.shape[2] != self.n_features_:
            raise ValueError(
                f"windows feature count ({arr.shape[2]}) does not match fitted ({self.n_features_})."
            )

        target = self._causal_rolling_mean(arr) if self.rolling_window is not None else arr
        z_abs = np.abs(target - self.median_[None, None, :]) / self.scale_[None, None, :]
        return _aggregate_timestep_errors(z_abs, self.time_agg, self.channel_agg)

    def get_config(self) -> dict[str, Any]:
        """Return serializable configuration."""
        return {
            "model_type": self.name,
            "rolling_window": self.rolling_window,
            "time_agg": self.time_agg,
            "channel_agg": self.channel_agg,
        }


def extract_window_summary_features(windows: np.ndarray) -> np.ndarray:
    """Extract deterministic per-channel summary features ``(N, 5 * F)`` from ``(N, W, F)``."""
    arr = _validate_windows(windows, name="windows")
    mean = np.mean(arr, axis=1)
    std = np.std(arr, axis=1)
    minimum = np.min(arr, axis=1)
    maximum = np.max(arr, axis=1)
    delta = arr[:, -1, :] - arr[:, 0, :]
    return np.concatenate([mean, std, minimum, maximum, delta], axis=1).astype(np.float64)


class IsolationForestBaseline:
    """Classical ML baseline using scikit-learn IsolationForest on window summary features."""

    name = "isolation_forest"

    def __init__(
        self,
        n_estimators: int = 100,
        max_samples: int | float | str = "auto",
        contamination: float | str = "auto",
        random_state: int = 42,
    ) -> None:
        self.n_estimators = int(n_estimators)
        self.max_samples = max_samples
        self.contamination = contamination
        self.random_state = int(random_state)
        self._model: IsolationForest | None = None
        self.n_features_: int | None = None

    def fit(self, train_windows: np.ndarray) -> IsolationForestBaseline:
        """Fit IsolationForest on summary features extracted from ``train_windows`` only."""
        arr = _validate_windows(train_windows, name="train_windows")
        features = extract_window_summary_features(arr)
        model = IsolationForest(
            n_estimators=self.n_estimators,
            max_samples=self.max_samples,
            contamination=self.contamination,
            random_state=self.random_state,
            n_jobs=1,
        )
        model.fit(features)
        self._model = model
        self.n_features_ = arr.shape[2]
        return self

    def score_windows(self, windows: np.ndarray) -> DetectorScores:
        """Score windows using negated ``score_samples`` (higher = more anomalous)."""
        if self._model is None or self.n_features_ is None:
            raise RuntimeError("IsolationForestBaseline must be fitted before calling score_windows().")

        arr = _validate_windows(windows, name="windows")
        if arr.shape[2] != self.n_features_:
            raise ValueError(
                f"windows feature count ({arr.shape[2]}) does not match fitted ({self.n_features_})."
            )

        features = extract_window_summary_features(arr)
        scores = -self._model.score_samples(features)
        return DetectorScores(
            window_scores=scores.astype(np.float64),
            channel_scores=None,
        )

    def get_config(self) -> dict[str, Any]:
        """Return serializable configuration."""
        return {
            "model_type": self.name,
            "n_estimators": self.n_estimators,
            "max_samples": self.max_samples,
            "contamination": self.contamination,
            "random_state": self.random_state,
        }


class EWMABaseline:
    """Statistical baseline using causal exponentially weighted moving average residuals.

    For each feature, ``center_`` (median) and ``scale_`` (MAD * 1.4826 with std and 1.0
    fallbacks) are fitted on ``train_windows`` only. Within each window, the causal EWMA
    state is initialized at ``s_{-1} = center_`` and updated sequentially so each
    timestep's residual depends only on the current and preceding timesteps.
    """

    name = "ewma"

    def __init__(
        self,
        alpha: float = 0.2,
        time_agg: str = "max",
        channel_agg: str = "mean",
    ) -> None:
        alpha_val = float(alpha)
        if not np.isfinite(alpha_val) or alpha_val <= 0.0 or alpha_val > 1.0:
            raise ValueError(f"alpha must be in (0.0, 1.0], got {alpha!r}.")
        if time_agg not in ("max", "mean"):
            raise ValueError(f"time_agg must be 'max' or 'mean', got {time_agg!r}.")
        if channel_agg not in ("max", "mean"):
            raise ValueError(f"channel_agg must be 'max' or 'mean', got {channel_agg!r}.")

        self.alpha = alpha_val
        self.time_agg = time_agg
        self.channel_agg = channel_agg
        self.center_: np.ndarray | None = None
        self.scale_: np.ndarray | None = None
        self.n_features_: int | None = None

    def fit(self, train_windows: np.ndarray) -> EWMABaseline:
        """Fit per-feature median center and robust scale on ``train_windows`` only."""
        arr = _validate_windows(train_windows, name="train_windows")
        self.center_, self.scale_ = _fit_robust_center_and_scale(arr)
        self.n_features_ = arr.shape[2]
        return self

    def score_windows(self, windows: np.ndarray) -> DetectorScores:
        """Score windows using causal one-step-ahead EWMA prediction residuals."""
        if self.center_ is None or self.scale_ is None or self.n_features_ is None:
            raise RuntimeError("EWMABaseline must be fitted before calling score_windows().")

        arr = _validate_windows(windows, name="windows")
        if arr.shape[2] != self.n_features_:
            raise ValueError(
                f"windows feature count ({arr.shape[2]}) does not match fitted ({self.n_features_})."
            )

        n_win, win_len, n_feat = arr.shape
        errors = np.empty((n_win, win_len, n_feat), dtype=np.float64)
        state = np.broadcast_to(self.center_[None, :], (n_win, n_feat)).copy()
        inv_scale = 1.0 / self.scale_[None, :]
        one_minus_alpha = 1.0 - self.alpha

        for t in range(win_len):
            x_t = arr[:, t, :]
            errors[:, t, :] = np.abs(x_t - state) * inv_scale
            state = self.alpha * x_t + one_minus_alpha * state

        return _aggregate_timestep_errors(errors, self.time_agg, self.channel_agg)

    def get_config(self) -> dict[str, Any]:
        """Return serializable configuration."""
        return {
            "model_type": self.name,
            "alpha": self.alpha,
            "time_agg": self.time_agg,
            "channel_agg": self.channel_agg,
        }
