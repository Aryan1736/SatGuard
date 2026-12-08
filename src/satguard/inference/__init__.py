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
from satguard.inference.investigation import (
    CHANNEL_EVIDENCE_DISCLAIMER,
    ChannelEvidenceItem,
    ChannelEvidenceSummary,
    GroundTruthOverlapItem,
    GroundTruthOverlapSummary,
    IntervalInvestigationReport,
    InvestigationConfig,
    ModelProvenance,
    OverlapClassification,
    TelemetryContextWindow,
    build_model_provenance,
    compute_ground_truth_overlap,
    extract_telemetry_context,
    investigate_inference_result,
    investigate_interval,
    rank_channel_evidence,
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
    "CHANNEL_EVIDENCE_DISCLAIMER",
    "ChannelEvidenceItem",
    "ChannelEvidenceSummary",
    "GroundTruthOverlapItem",
    "GroundTruthOverlapSummary",
    "IntervalConfig",
    "IntervalInvestigationReport",
    "InvestigationConfig",
    "LoadedChannelArtifacts",
    "ModelProvenance",
    "OverlapClassification",
    "ReplayState",
    "StreamingConfig",
    "StreamingGroundTruthComparison",
    "StreamingReplaySummary",
    "StreamingStepResult",
    "StreamingTelemetrySession",
    "TelemetryContextWindow",
    "build_anomaly_intervals",
    "build_model_provenance",
    "compute_ground_truth_overlap",
    "extract_telemetry_context",
    "investigate_inference_result",
    "investigate_interval",
    "load_channel_artifacts",
    "postprocess_raw_intervals",
    "rank_channel_evidence",
    "score_channel_from_run",
    "score_telemetry_batch",
]
