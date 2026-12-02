"""Threshold selection and common evaluation metrics for SatGuard."""

from satguard.evaluation.metrics import (
    ChannelEvaluation,
    aggregate_channel_evaluations,
    evaluate_channel,
    mask_to_intervals,
    sort_and_merge_intervals,
    windows_to_timestep_predictions,
)
from satguard.evaluation.threshold import (
    SUPPORTED_THRESHOLD_METHODS,
    ThresholdConfig,
    ThresholdResult,
    select_threshold,
)

__all__ = [
    "SUPPORTED_THRESHOLD_METHODS",
    "ChannelEvaluation",
    "ThresholdConfig",
    "ThresholdResult",
    "aggregate_channel_evaluations",
    "evaluate_channel",
    "mask_to_intervals",
    "select_threshold",
    "sort_and_merge_intervals",
    "windows_to_timestep_predictions",
]
