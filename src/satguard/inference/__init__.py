"""Batch inference, artifact loading, and anomaly-interval generation for SatGuard."""

from satguard.inference.artifacts import (
    ArtifactValidationError,
    LoadedChannelArtifacts,
    load_channel_artifacts,
)
from satguard.inference.batch import (
    BatchInferenceResult,
    score_channel_from_run,
    score_telemetry_batch,
)
from satguard.inference.intervals import (
    AnomalyInterval,
    IntervalConfig,
    build_anomaly_intervals,
    postprocess_raw_intervals,
)
from satguard.inference.streaming import (
    ReplayState,
    StreamingConfig,
    StreamingGroundTruthComparison,
    StreamingReplaySummary,
    StreamingStepResult,
    StreamingTelemetrySession,
)

__all__ = [
    "AnomalyInterval",
    "ArtifactValidationError",
    "BatchInferenceResult",
    "IntervalConfig",
    "LoadedChannelArtifacts",
    "ReplayState",
    "StreamingConfig",
    "StreamingGroundTruthComparison",
    "StreamingReplaySummary",
    "StreamingStepResult",
    "StreamingTelemetrySession",
    "build_anomaly_intervals",
    "load_channel_artifacts",
    "postprocess_raw_intervals",
    "score_channel_from_run",
    "score_telemetry_batch",
]
