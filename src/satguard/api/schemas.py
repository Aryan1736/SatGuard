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
