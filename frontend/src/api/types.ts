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
  feature_indices?: number[] | null;
  expected_input_n_features?: number | null;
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

export interface InvestigateRequest extends ScoreRequest {
  interval_index?: number | null;
  context_before_steps?: number;
  context_after_steps?: number;
  top_k_channels?: number | null;
  feature_names?: string[] | null;
  include_ground_truth?: boolean;
}

export interface InvestigationConfigSchema {
  context_before_steps: number;
  context_after_steps: number;
  top_k_channels?: number | null;
}

export interface ModelProvenanceSchema {
  run_id: string;
  channel_id: string;
  model_type: string;
  spacecraft?: string | null;
  n_features: number;
  feature_indices?: number[] | null;
  threshold: number;
  threshold_method: string;
  threshold_config?: Record<string, unknown> | null;
  window_config: WindowConfigSchema;
  interval_config: IntervalConfigSchema;
  run_config: Record<string, unknown>;
  timestamp_utc?: string | null;
}

export interface ChannelEvidenceItemSchema {
  feature_index: number;
  feature_name: string;
  contribution_score: number;
  rank: number;
  relative_share?: number | null;
}

export interface ChannelEvidenceSummarySchema {
  available: boolean;
  evidence_type?: string | null;
  unavailable_reason?: string | null;
  ranked_channels: ChannelEvidenceItemSchema[];
  disclaimer: string;
}

export interface TelemetryContextWindowSchema {
  context_start_idx: number;
  context_end_idx: number;
  interval_start_idx: number;
  interval_end_idx: number;
  sample_indices: number[];
  timestamps?: TimestampValue[] | null;
  telemetry: number[][];
  timestep_scores: number[];
  timestep_predictions: boolean[];
  threshold: number;
}

export interface GroundTruthOverlapItemSchema {
  gt_start_idx: number;
  gt_end_idx: number;
  overlap_start_idx: number;
  overlap_end_idx: number;
  overlap_steps: number;
  iou: number;
  detection_delay_steps: number;
}

export interface GroundTruthOverlapSummarySchema {
  available: boolean;
  unavailable_reason?: string | null;
  matched_ground_truth: GroundTruthOverlapItemSchema[];
  total_overlap_steps: number;
  classification: string;
}

export interface IntervalInvestigationReportSchema {
  interval: AnomalyIntervalSchema;
  provenance: ModelProvenanceSchema;
  channel_evidence: ChannelEvidenceSummarySchema;
  context_window: TelemetryContextWindowSchema;
  ground_truth_overlap: GroundTruthOverlapSummarySchema;
}

export interface InvestigateResponse {
  run_id: string;
  channel_id: string;
  model_type: string;
  n_timesteps: number;
  n_features: number;
  n_intervals: number;
  include_ground_truth: boolean;
  investigation_config: InvestigationConfigSchema;
  reports: IntervalInvestigationReportSchema[];
}

export interface StreamReplayRequest extends ScoreRequest {
  include_ground_truth?: boolean;
}

export interface StreamEmittedWindowStepSchema {
  sample_idx: number;
  timestamp?: TimestampValue | null;
  window_start_idx: number;
  window_end_idx: number;
  window_score: number;
  window_prediction: boolean;
  window_channel_scores?: number[] | null;
  n_provisional_intervals: number;
  n_finalized_intervals: number;
}

export interface StreamGroundTruthComparisonSchema {
  n_timesteps_evaluated: number;
  ground_truth_intervals: number[][];
  channel_evaluation: Record<string, unknown>;
  finalized_interval_gt_overlaps: number;
  finalized_interval_false_alarms: number;
}

export interface StreamReplayResponse {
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
  include_ground_truth: boolean;
  window_scores: number[];
  timestep_scores: number[];
  timestep_predictions: boolean[];
  finalized_intervals: AnomalyIntervalSchema[];
  emitted_window_steps: StreamEmittedWindowStepSchema[];
  timestamps?: TimestampValue[] | null;
  ground_truth_comparison?: StreamGroundTruthComparisonSchema | null;
}

export interface DemoScenarioResponse {
  available: boolean;
  scenario_id?: string | null;
  title?: string | null;
  description?: string | null;
  provenance?: string | null;
  provenance_label?: string | null;
  is_synthetic: boolean;
  run_id?: string | null;
  channel_id?: string | null;
  model_type?: string | null;
  model_label?: string | null;
  spacecraft?: string | null;
  n_timesteps?: number | null;
  n_features?: number | null;
  feature_note?: string | null;
  telemetry?: number[][] | null;
  ground_truth_available: boolean;
  ground_truth_intervals: GroundTruthIntervalSchema[];
  unavailable_reason?: string | null;
  recovery_hint?: string | null;
}
