"""Configurable sliding-window generation with source-index preservation."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable

import numpy as np

from satguard.data.preprocess import _validate_2d_finite

DEFAULT_WINDOW_LENGTH = 100
DEFAULT_STRIDE = 10
SUPPORTED_LABEL_RULES = ("overlap_any",)


@dataclass(frozen=True)
class WindowConfig:
    """Experiment-level sliding-window configuration."""

    window_length: int = DEFAULT_WINDOW_LENGTH
    stride: int = DEFAULT_STRIDE
    label_rule: str = "overlap_any"

    def __post_init__(self) -> None:
        if self.window_length < 1:
            raise ValueError(f"window_length must be >= 1, got {self.window_length}.")
        if self.stride < 1:
            raise ValueError(f"stride must be >= 1, got {self.stride}.")
        if self.label_rule not in SUPPORTED_LABEL_RULES:
            raise ValueError(
                f"Unsupported label_rule {self.label_rule!r}. Supported: {SUPPORTED_LABEL_RULES}."
            )


@dataclass(frozen=True)
class WindowedSplit:
    """Windowed telemetry split preserving source-sequence index mappings."""

    split_name: str
    windows: np.ndarray
    start_indices: np.ndarray
    end_indices: np.ndarray
    window_labels: np.ndarray | None
    source_length: int
    source_offset: int
    config: WindowConfig


def intervals_to_timestep_mask(
    total_length: int,
    anomaly_intervals: Iterable[tuple[int, int]],
) -> np.ndarray:
    """Convert inclusive ``[start, end]`` anomaly intervals (in any order) to a boolean mask."""
    if total_length < 0:
        raise ValueError(f"total_length must be >= 0, got {total_length}.")
    mask = np.zeros(total_length, dtype=bool)
    for start, end in anomaly_intervals:
        if start < 0 or end < start or end >= total_length:
            raise ValueError(
                f"Anomaly interval [{start}, {end}] is out of bounds for length {total_length}."
            )
        mask[start : end + 1] = True
    return mask


def generate_windows(
    series: np.ndarray,
    config: WindowConfig,
    split_name: str,
    source_offset: int = 0,
    anomaly_intervals: tuple[tuple[int, int], ...] | None = None,
) -> WindowedSplit:
    """Generate fixed-length windows from a single contiguous split without crossing boundaries.

    Args:
        series: 2D array of shape ``(T, F)`` for a single split.
        config: Window length, stride, and label-to-window rule.
        split_name: Name of the split (e.g., ``"train_fit"``, ``"val"``, ``"test"``).
        source_offset: Starting index of ``series`` in the original unsplit sequence.
        anomaly_intervals: Optional inclusive ``(start, end)`` anomaly intervals relative
            to ``series`` (or ``None`` when the split is unlabeled).
    """
    arr = _validate_2d_finite(series, name=f"{split_name}_series")
    n_timesteps = arr.shape[0]
    if n_timesteps < config.window_length:
        raise ValueError(
            f"Split {split_name!r} has length {n_timesteps}, which is shorter than "
            f"window_length={config.window_length}."
        )

    rel_starts = np.arange(0, n_timesteps - config.window_length + 1, config.stride, dtype=np.int64)
    windows = np.stack(
        [arr[idx : idx + config.window_length] for idx in rel_starts],
        axis=0,
    )
    start_indices = rel_starts + int(source_offset)
    end_indices = start_indices + config.window_length

    window_labels: np.ndarray | None = None
    if anomaly_intervals is not None:
        timestep_mask = intervals_to_timestep_mask(n_timesteps, anomaly_intervals)
        window_labels = np.array(
            [1 if np.any(timestep_mask[idx : idx + config.window_length]) else 0 for idx in rel_starts],
            dtype=np.int64,
        )

    return WindowedSplit(
        split_name=split_name,
        windows=windows,
        start_indices=start_indices,
        end_indices=end_indices,
        window_labels=window_labels,
        source_length=n_timesteps,
        source_offset=int(source_offset),
        config=config,
    )
