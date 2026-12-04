/**
 * TypeScript contracts matching `src/satguard/api/schemas.py`.
 * Do not invent fields not returned by the FastAPI backend.
 */

export type TimestampValue = string | number;

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  runs_root: string;
  runs_root_exists: boolean;
  available_runs: string[];
}

export interface ScoreRequest {
  run_id: string;
  channel_id: string;
  telemetry: number[][];
  timestamps?: TimestampValue[] | null;
  merge_gap_steps?: number;
  min_interval_steps?: number;
}

export interface WindowConfigSchema {
  window_length: number;
  stride: number;
  label_rule: string;
}

export interface IntervalConfigSchema {
  merge_gap_steps: number;
  min_interval_steps: number;
}

export interface AnomalyIntervalSchema {
  channel_id: string;
  start_idx: number;
  end_idx: number;
  duration_steps: number;
  start_timestamp?: TimestampValue | null;
  end_timestamp?: TimestampValue | null;
  max_score: number;
  mean_score: number;
  threshold: number;
  n_anomalous_windows: number;
  channel_scores?: number[] | null;
}

export interface ScoreResponse {
  run_id: string;
  channel_id: string;
  model_type: string;
  n_timesteps: number;
  n_features: number;
  n_windows: number;
  threshold: number;
  threshold_method: string;
  window_config: WindowConfigSchema;
  interval_config: IntervalConfigSchema;
  window_start_indices: number[];
  window_end_indices: number[];
  window_scores: number[];
  window_predictions: boolean[];
  window_channel_scores?: number[][] | null;
  timestep_scores: number[];
  timestep_predictions: boolean[];
  intervals: AnomalyIntervalSchema[];
  timestamps?: TimestampValue[] | null;
}

export interface RunDatasetMetadataSchema {
  dataset_name: string | null;
  subset: string | null;
  is_synthetic: boolean;
  n_channels: number;
}

export interface RunMetadataResponse {
  run_id: string;
  model_type: string;
  timestamp_utc: string | null;
  dataset: RunDatasetMetadataSchema;
  channel_ids: string[];
  n_features: number | null;
  channel_feature_counts: Record<string, number>;
  window_config: WindowConfigSchema;
  threshold_config: Record<string, unknown> | null;
  evaluation_summary: Record<string, unknown> | null;
}

export interface DatasetChannelSummarySchema {
  channel_id: string;
  spacecraft: string | null;
  included: boolean;
  sample_count: number | null;
  has_test_data: boolean;
  has_ground_truth: boolean;
  notes: string | null;
}

export interface DatasetChannelsResponse {
  dataset: string;
  subset_policy: string | null;
  total_channels: number;
  channels: DatasetChannelSummarySchema[];
}

export interface DatasetTelemetryResponse {
  channel_id: string;
  spacecraft: string | null;
  split: string;
  n_timesteps: number;
  n_features: number;
  telemetry: number[][];
}

export interface GroundTruthIntervalSchema {
  start_idx: number;
  end_idx: number;
  anomaly_class: string | null;
}

export interface DatasetGroundTruthResponse {
  channel_id: string;
  spacecraft: string | null;
  available: boolean;
  num_values: number | null;
  intervals: GroundTruthIntervalSchema[];
  reason: string | null;
}

export interface RunsListResponse {
  total_runs: number;
  runs: RunMetadataResponse[];
}

export interface TelemetryUploadResponse {
  filename: string;
  file_format: string;
  run_id: string | null;
  channel_id: string | null;
  n_timesteps: number;
  n_features: number;
  feature_names: string[] | null;
  timestamps: TimestampValue[] | null;
  telemetry: number[][];
}
