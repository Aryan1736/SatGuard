"""Pydantic request and response schemas for the SatGuard inference API."""

from __future__ import annotations

import math
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator, model_validator


TimestampValue = str | int | float


class HealthResponse(BaseModel):
    """Service health and artifact-root status payload."""

    model_config = ConfigDict(extra="forbid")

    status: str
    service: str
    version: str
    runs_root: str
    runs_root_exists: bool
    available_runs: list[str]


class ScoreRequest(BaseModel):
    """Validated telemetry scoring request payload."""

    model_config = ConfigDict(extra="forbid")

    run_id: str = Field(..., min_length=1, description="Experiment run directory name under runs_root.")
    channel_id: str = Field(..., min_length=1, description="Telemetry channel identifier.")
    telemetry: list[list[float]] = Field(..., min_length=1, description="2D numeric telemetry matrix [n_timesteps, n_features].")
    timestamps: list[TimestampValue] | None = Field(
        default=None,
        description="Optional 1D timestamps matching telemetry length.",
    )
    merge_gap_steps: StrictInt = Field(
        default=0,
        ge=0,
        description="Maximum non-anomalous gap steps to merge adjacent detections.",
    )
    min_interval_steps: StrictInt = Field(
        default=1,
        ge=1,
        description="Minimum inclusive interval duration in timesteps.",
    )

    @field_validator("run_id", "channel_id")
    @classmethod
    def _validate_non_blank_identifier(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Identifier must not be blank.")
        return value

    @field_validator("telemetry", mode="before")
    @classmethod
    def _validate_telemetry_matrix(cls, value: object) -> object:
        if not isinstance(value, (list, tuple)) or not value:
            raise ValueError("telemetry must contain at least one timestep.")
        first_row = value[0]
        if not isinstance(first_row, (list, tuple)) or len(first_row) < 1:
            raise ValueError("telemetry rows must contain at least one feature.")
        n_features = len(first_row)
        for row_idx, row in enumerate(value):
            if not isinstance(row, (list, tuple)):
                raise ValueError(
                    f"telemetry[{row_idx}] must be a list of finite numeric values."
                )
            if len(row) != n_features:
                raise ValueError(
                    f"telemetry must be rectangular: row {row_idx} has {len(row)} features, expected {n_features}."
                )
            for col_idx, item in enumerate(row):
                if (
                    isinstance(item, bool)
                    or not isinstance(item, (int, float))
                    or not math.isfinite(float(item))
                ):
                    raise ValueError(
                        f"telemetry[{row_idx}][{col_idx}] must be a finite numeric value."
                    )
        return value

    @field_validator("timestamps", mode="before")
    @classmethod
    def _validate_timestamps_values(
        cls, value: object
    ) -> object:
        if value is None:
            return None
        if not isinstance(value, (list, tuple)):
            raise ValueError("timestamps must be a list of str, int, or float values.")
        for idx, item in enumerate(value):
            if isinstance(item, bool):
                raise ValueError(f"timestamps[{idx}] must be str, int, or float, not bool.")
            if isinstance(item, float) and not math.isfinite(item):
                raise ValueError(f"timestamps[{idx}] must be finite.")
        return value

    @model_validator(mode="after")
    def _validate_timestamps_length(self) -> ScoreRequest:
        if self.timestamps is not None and len(self.timestamps) != len(self.telemetry):
            raise ValueError(
                f"timestamps length ({len(self.timestamps)}) must match telemetry length ({len(self.telemetry)})."
            )
        return self


class WindowConfigSchema(BaseModel):
    """Serialized sliding-window configuration."""

    model_config = ConfigDict(extra="forbid")

    window_length: int
    stride: int
    label_rule: str


class IntervalConfigSchema(BaseModel):
    """Serialized interval post-processing configuration."""

    model_config = ConfigDict(extra="forbid")

    merge_gap_steps: int
    min_interval_steps: int


class AnomalyIntervalSchema(BaseModel):
    """Grouped anomaly interval with inclusive [start_idx, end_idx] boundaries."""

    model_config = ConfigDict(extra="forbid")

    channel_id: str
    start_idx: int
    end_idx: int
    duration_steps: int
    start_timestamp: TimestampValue | None = None
    end_timestamp: TimestampValue | None = None
    max_score: float
    mean_score: float
    threshold: float
    n_anomalous_windows: int
    channel_scores: list[float] | None = None


class ScoreResponse(BaseModel):
    """Validated scoring response containing window, timestep, and interval outputs."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    channel_id: str
    model_type: str
    n_timesteps: int
    n_features: int
    n_windows: int
    threshold: float
    threshold_method: str
    window_config: WindowConfigSchema
    interval_config: IntervalConfigSchema
    window_start_indices: list[int]
    window_end_indices: list[int]
    window_scores: list[float]
    window_predictions: list[bool]
    window_channel_scores: list[list[float]] | None = None
    timestep_scores: list[float]
    timestep_predictions: list[bool]
    intervals: list[AnomalyIntervalSchema]
    timestamps: list[TimestampValue] | None = None


class RunDatasetMetadataSchema(BaseModel):
    """Frontend-relevant dataset metadata for a saved experiment run."""

    model_config = ConfigDict(extra="forbid")

    dataset_name: str | None = None
    subset: str | None = None
    is_synthetic: bool = False
    n_channels: int


class RunMetadataResponse(BaseModel):
    """Read-only metadata summary for a saved experiment run."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    model_type: str
    timestamp_utc: str | None = None
    dataset: RunDatasetMetadataSchema
    channel_ids: list[str]
    n_features: int | None = None
    channel_feature_counts: dict[str, int] = Field(default_factory=dict)
    feature_indices: list[int] | None = None
    expected_input_n_features: int | None = None
    window_config: WindowConfigSchema
    threshold_config: dict[str, Any] | None = None
    evaluation_summary: dict[str, Any] | None = None


class DatasetChannelSummarySchema(BaseModel):
    """Manifest-backed summary for a single bundled dataset channel."""

    model_config = ConfigDict(extra="forbid")

    channel_id: str
    spacecraft: str | None = None
    included: bool
    sample_count: int | None = None
    has_test_data: bool
    has_ground_truth: bool
    notes: str | None = None


class DatasetChannelsResponse(BaseModel):
    """List of bundled dataset channels resolved from the validated manifest."""

    model_config = ConfigDict(extra="forbid")

    dataset: str
    subset_policy: str | None = None
    total_channels: int
    channels: list[DatasetChannelSummarySchema]


class DatasetTelemetryResponse(BaseModel):
    """Read-only held-out test telemetry for a manifest-validated channel."""

    model_config = ConfigDict(extra="forbid")

    channel_id: str
    spacecraft: str | None = None
    split: str
    n_timesteps: int
    n_features: int
    telemetry: list[list[float]]


class GroundTruthIntervalSchema(BaseModel):
    """Single ground-truth anomaly interval with optional class tag."""

    model_config = ConfigDict(extra="forbid")

    start_idx: int
    end_idx: int
    anomaly_class: str | None = None


class DatasetGroundTruthResponse(BaseModel):
    """Read-only ground-truth anomaly intervals for a manifest-validated channel."""

    model_config = ConfigDict(extra="forbid")

    channel_id: str
    spacecraft: str | None = None
    available: bool
    num_values: int | None = None
    intervals: list[GroundTruthIntervalSchema] = Field(default_factory=list)
    reason: str | None = None


class InvestigateRequest(ScoreRequest):
    """Validated request payload for stateless interval investigation."""

    model_config = ConfigDict(extra="forbid")

    interval_index: StrictInt | None = Field(
        default=None,
        ge=0,
        description="Optional 0-based index of a specific detected interval to investigate.",
    )
    context_before_steps: StrictInt = Field(
        default=50,
        ge=0,
        description="Number of timesteps before the interval to include in context.",
    )
    context_after_steps: StrictInt = Field(
        default=50,
        ge=0,
        description="Number of timesteps after the interval to include in context.",
    )
    top_k_channels: StrictInt | None = Field(
        default=5,
        ge=1,
        description="Maximum number of ranked channel contributions to return (None for all).",
    )
    feature_names: list[str] | None = Field(
        default=None,
        description="Optional custom feature names matching n_features.",
    )
    include_ground_truth: bool = Field(
        default=False,
        description="Whether to attach evaluation-only ground-truth overlap from the bundled dataset.",
    )


class InvestigationConfigSchema(BaseModel):
    """Serialized investigation configuration."""

    model_config = ConfigDict(extra="forbid")

    context_before_steps: int
    context_after_steps: int
    top_k_channels: int | None = None


class ModelProvenanceSchema(BaseModel):
    """Reproducibility provenance for an investigated interval (excludes local paths)."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    channel_id: str
    model_type: str
    spacecraft: str | None = None
    n_features: int
    feature_indices: list[int] | None = None
    threshold: float
    threshold_method: str
    threshold_config: dict[str, Any] | None = None
    window_config: WindowConfigSchema
    interval_config: IntervalConfigSchema
    run_config: dict[str, Any]
    timestamp_utc: str | None = None


class ChannelEvidenceItemSchema(BaseModel):
    """Single ranked feature contribution item."""

    model_config = ConfigDict(extra="forbid")

    feature_index: int
    feature_name: str
    contribution_score: float
    rank: int
    relative_share: float | None = None


class ChannelEvidenceSummarySchema(BaseModel):
    """Ranked channel evidence or explicit unavailability notice."""

    model_config = ConfigDict(extra="forbid")

    available: bool
    evidence_type: str | None = None
    unavailable_reason: str | None = None
    ranked_channels: list[ChannelEvidenceItemSchema]
    disclaimer: str


class TelemetryContextWindowSchema(BaseModel):
    """Bounded raw telemetry and aligned score/prediction context."""

    model_config = ConfigDict(extra="forbid")

    context_start_idx: int
    context_end_idx: int
    interval_start_idx: int
    interval_end_idx: int
    sample_indices: list[int]
    timestamps: list[TimestampValue] | None = None
    telemetry: list[list[float]]
    timestep_scores: list[float]
    timestep_predictions: list[bool]
    threshold: float


class GroundTruthOverlapItemSchema(BaseModel):
    """Overlap details between a detected interval and one ground-truth interval."""

    model_config = ConfigDict(extra="forbid")

    gt_start_idx: int
    gt_end_idx: int
    overlap_start_idx: int
    overlap_end_idx: int
    overlap_steps: int
    iou: float
    detection_delay_steps: int


class GroundTruthOverlapSummarySchema(BaseModel):
    """Evaluation-only comparison against reference ground truth."""

    model_config = ConfigDict(extra="forbid")

    available: bool
    unavailable_reason: str | None = None
    matched_ground_truth: list[GroundTruthOverlapItemSchema]
    total_overlap_steps: int
    classification: str


class IntervalInvestigationReportSchema(BaseModel):
    """Complete evidence-based investigation report for one detected interval."""

    model_config = ConfigDict(extra="forbid")

    interval: AnomalyIntervalSchema
    provenance: ModelProvenanceSchema
    channel_evidence: ChannelEvidenceSummarySchema
    context_window: TelemetryContextWindowSchema
    ground_truth_overlap: GroundTruthOverlapSummarySchema


class InvestigateResponse(BaseModel):
    """Validated response payload for POST /investigate."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    channel_id: str
    model_type: str
    n_timesteps: int
    n_features: int
    n_intervals: int
    include_ground_truth: bool
    investigation_config: InvestigationConfigSchema
    reports: list[IntervalInvestigationReportSchema]


class StreamReplayRequest(ScoreRequest):
    """Validated request payload for stateless chronological streaming replay."""

    model_config = ConfigDict(extra="forbid")

    include_ground_truth: bool = Field(
        default=False,
        description="Whether to attach evaluation-only ground-truth comparison from the bundled dataset.",
    )


class StreamEmittedWindowStepSchema(BaseModel):
    """Summary of a single window-emission step during chronological replay."""

    model_config = ConfigDict(extra="forbid")

    sample_idx: int
    timestamp: TimestampValue | None = None
    window_start_idx: int
    window_end_idx: int
    window_score: float
    window_prediction: bool
    window_channel_scores: list[float] | None = None
    n_provisional_intervals: int
    n_finalized_intervals: int


class StreamGroundTruthComparisonSchema(BaseModel):
    """Evaluation-only comparison of replayed detections against ground truth."""

    model_config = ConfigDict(extra="forbid")

    n_timesteps_evaluated: int
    ground_truth_intervals: list[list[int]]
    channel_evaluation: dict[str, Any]
    finalized_interval_gt_overlaps: int
    finalized_interval_false_alarms: int


class StreamReplayResponse(BaseModel):
    """Validated response payload for POST /stream/replay."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    channel_id: str
    model_type: str
    n_timesteps: int
    n_features: int
    n_windows: int
    threshold: float
    threshold_method: str
    window_config: WindowConfigSchema
    interval_config: IntervalConfigSchema
    include_ground_truth: bool
    window_scores: list[float]
    timestep_scores: list[float]
    timestep_predictions: list[bool]
    finalized_intervals: list[AnomalyIntervalSchema]
    emitted_window_steps: list[StreamEmittedWindowStepSchema]
    timestamps: list[TimestampValue] | None = None
    ground_truth_comparison: StreamGroundTruthComparisonSchema | None = None


class RunsListResponse(BaseModel):
    """List of valid experiment runs and their metadata summaries."""

    model_config = ConfigDict(extra="forbid")

    total_runs: int
    runs: list[RunMetadataResponse] = Field(default_factory=list)


class TelemetryUploadResponse(BaseModel):
    """Validated custom telemetry parsed from an uploaded .npy or .csv file."""

    model_config = ConfigDict(extra="forbid")

    filename: str
    file_format: str
    run_id: str | None = None
    channel_id: str | None = None
    n_timesteps: int
    n_features: int
    feature_names: list[str] | None = None
    timestamps: list[TimestampValue] | None = None
    telemetry: list[list[float]]


class DemoScenarioResponse(BaseModel):
    """Self-contained demo scenario metadata and telemetry resolved from available artifacts."""

    model_config = ConfigDict(extra="forbid")

    available: bool
    scenario_id: str | None = None
    title: str | None = None
    description: str | None = None
    provenance: str | None = None
    provenance_label: str | None = None
    is_synthetic: bool = False
    run_id: str | None = None
    channel_id: str | None = None
    model_type: str | None = None
    model_label: str | None = None
    spacecraft: str | None = None
    n_timesteps: int | None = None
    n_features: int | None = None
    feature_note: str | None = None
    telemetry: list[list[float]] | None = None
    ground_truth_available: bool = False
    ground_truth_intervals: list[GroundTruthIntervalSchema] = Field(default_factory=list)
    unavailable_reason: str | None = None
    recovery_hint: str | None = None


class LeaderboardEntrySchema(BaseModel):
    """Single benchmark run entry from the recorded leaderboard artifact."""

    model_config = ConfigDict(extra="forbid")

    name: str
    benchmark: str
    subset: str | None = None
    dataset_name: str | None = None
    model_type: str
    run_dir: str | None = None
    notes: str | None = None
    n_channels: int
    excluded_channels: list[str] | None = None
    total_timesteps: int | None = None
    total_events: int | None = None
    detected_events: int | None = None
    val_fraction: float | None = None
    window_length: int | None = None
    stride: int | None = None
    label_rule: str | None = None
    threshold_method: str | None = None
    threshold_rule: str | None = None
    time_agg: str | None = None
    channel_agg: str | None = None
    seed: int | None = None
    micro_precision: float | None = None
    micro_recall: float | None = None
    micro_f1: float | None = None
    micro_far: float | None = None
    micro_fa_per_1k_steps: float | None = None
    micro_event_recall: float | None = None
    micro_event_precision: float | None = None
    micro_fa_events_per_1k_steps: float | None = None
    micro_mean_detection_delay: float | None = None
    macro_precision: float | None = None
    macro_recall: float | None = None
    macro_f1: float | None = None
    macro_far: float | None = None
    macro_event_recall: float | None = None
    zero_detection_channels: int | None = None
    high_far_channels: int | None = None
    protocol_compatible: bool | None = None
    protocol_mismatches: list[str] = Field(default_factory=list)
    protocol_warnings: list[str] = Field(default_factory=list)
    rank: int | None = None


class LeaderboardSectionSchema(BaseModel):
    """Recorded experiment leaderboard summary with protocol compatibility metadata."""

    model_config = ConfigDict(extra="forbid")

    available: bool
    source_artifact: str | None = None
    sort_by: str | None = None
    strict_protocol: bool | None = None
    protocol_compatibility: dict[str, Any] | None = None
    entries: list[LeaderboardEntrySchema] = Field(default_factory=list)
    unavailable_reason: str | None = None


class ThresholdSensitivityEntrySchema(BaseModel):
    """Aggregate threshold sensitivity row for one run and threshold setting."""

    model_config = ConfigDict(extra="forbid")

    run_name: str
    threshold_label: str
    threshold_method: str
    quantile: float | None = None
    std_multiplier: float | None = None
    n_channels: int
    total_timesteps: int | None = None
    micro_precision: float | None = None
    micro_recall: float | None = None
    micro_f1: float | None = None
    micro_far: float | None = None
    micro_fa_per_1k_steps: float | None = None
    micro_event_recall: float | None = None
    detected_events: int | None = None
    total_events: int | None = None
    micro_event_precision: float | None = None
    micro_fa_events_per_1k_steps: float | None = None
    mean_detection_delay: float | None = None
    median_detection_delay: float | None = None
    macro_precision: float | None = None
    macro_recall: float | None = None
    macro_f1: float | None = None
    macro_far: float | None = None
    macro_event_recall: float | None = None
    zero_detection_channel_count: int | None = None
    high_far_channel_count: int | None = None


class ThresholdSensitivitySectionSchema(BaseModel):
    """Recorded threshold-sensitivity sweep aggregate results."""

    model_config = ConfigDict(extra="forbid")

    available: bool
    source_artifact: str | None = None
    entries: list[ThresholdSensitivityEntrySchema] = Field(default_factory=list)
    unavailable_reason: str | None = None


class AblationVariantSchema(BaseModel):
    """Single multichannel ablation variant record (M1 or M2)."""

    model_config = ConfigDict(extra="forbid")

    name: str
    ablation_type: str
    model_type: str
    subset: str
    feature_selection: str
    n_selected_features: int
    channel_agg: str
    channel_agg_target: str | None = None
    n_channels: int
    micro_precision: float | None = None
    micro_recall: float | None = None
    micro_f1: float | None = None
    micro_far: float | None = None
    micro_event_recall: float | None = None
    micro_event_precision: float | None = None
    micro_fa_events_per_1k: float | None = None
    micro_mean_delay: float | None = None
    macro_f1: float | None = None
    macro_event_recall: float | None = None


class MultichannelAblationSectionSchema(BaseModel):
    """Recorded M1/M2 multichannel ablation study results."""

    model_config = ConfigDict(extra="forbid")

    available: bool
    source_artifacts: list[str] = Field(default_factory=list)
    variants: list[AblationVariantSchema] = Field(default_factory=list)
    unavailable_reason: str | None = None


class ResearchArtifactsResponse(BaseModel):
    """Read-only summary of recorded research artifacts under runs_root."""

    model_config = ConfigDict(extra="forbid")

    leaderboard: LeaderboardSectionSchema
    threshold_sensitivity: ThresholdSensitivitySectionSchema
    multichannel_ablation: MultichannelAblationSectionSchema


class RunChannelEvaluationSchema(BaseModel):
    """Per-channel evaluation record extracted from a run's run_summary.json."""

    model_config = ConfigDict(extra="forbid")

    channel_id: str
    spacecraft: str | None = None
    test_length: int | None = None
    n_train_windows: int | None = None
    n_val_windows: int | None = None
    n_test_windows: int | None = None
    threshold: float | None = None
    threshold_method: str | None = None
    precision: float | None = None
    recall: float | None = None
    f1: float | None = None
    false_alarm_rate: float | None = None
    false_alarms_per_1k_steps: float | None = None
    total_events: int | None = None
    detected_events: int | None = None
    event_recall: float | None = None
    pred_events: int | None = None
    false_alarm_events: int | None = None
    event_precision: float | None = None
    false_alarm_events_per_1k_steps: float | None = None
    mean_detection_delay: float | None = None


class RunChannelEvaluationResponse(BaseModel):
    """Read-only per-channel evaluation breakdown for one saved experiment run."""

    model_config = ConfigDict(extra="forbid")

    run_id: str
    model_type: str
    dataset: RunDatasetMetadataSchema
    window_config: WindowConfigSchema
    threshold_config: dict[str, Any] | None = None
    aggregate_metrics: dict[str, Any] | None = None
    channels: list[RunChannelEvaluationSchema] = Field(default_factory=list)
