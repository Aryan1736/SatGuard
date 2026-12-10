import type {
  DatasetChannelSummarySchema,
  DatasetChannelsResponse,
  RunMetadataResponse,
  TelemetryUploadResponse,
} from "../../api/types";
import type { RunFilterValues } from "../../hooks/useRunsMetadata";
import type { TelemetryMode, TelemetrySourceKind } from "../../hooks/useTelemetryScoring";
import { DatasetChannelSelector } from "./DatasetChannelSelector";
import type { ComparisonLoadState } from "./RunComparisonView";
import { RunSelector } from "./RunSelector";
import { TelemetryUploadPanel } from "./TelemetryUploadPanel";

export type DataSourcePath = "dataset" | "upload" | "run";

interface DataSourceSelectorProps {
  activePath: DataSourcePath;
  onSelectPath: (path: DataSourcePath) => void;
  telemetrySource: TelemetrySourceKind;
  mode: TelemetryMode;
  // Channel props
  channelsState: ComparisonLoadState<DatasetChannelsResponse>;
  channelsList: DatasetChannelSummarySchema[];
  selectedChannelId: string;
  includedOnly: boolean;
  onChangeIncludedOnly: (value: boolean) => void;
  onSelectChannel: (channelId: string) => void;
  onRetryChannels: () => void;
  // Run props
  availableRuns: string[];
  filteredRuns: string[];
  runsMetadataStatus: "idle" | "loading" | "ready" | "error";
  runFilters: RunFilterValues;
  onChangeFilters: (next: RunFilterValues) => void;
  modelTypes: string[];
  datasets: string[];
  selectedRunId: string;
  selectedRunBId: string;
  runMetaState: ComparisonLoadState<RunMetadataResponse>;
  runBMetaState: ComparisonLoadState<RunMetadataResponse>;
  onSelectRunA: (runId: string) => void;
  onSelectRunB: (runId: string) => void;
  // Upload props
  uploadedTelemetry: TelemetryUploadResponse | null;
  onUploaded: (data: TelemetryUploadResponse) => void;
  onClearUpload: () => void;
}

export function DataSourceSelector({
  activePath,
  onSelectPath,
  mode,
  channelsState,
  channelsList,
  selectedChannelId,
  includedOnly,
  onChangeIncludedOnly,
  onSelectChannel,
  onRetryChannels,
  availableRuns,
  filteredRuns,
  runsMetadataStatus,
  runFilters,
  onChangeFilters,
  modelTypes,
  datasets,
  selectedRunId,
  selectedRunBId,
  runMetaState,
  runBMetaState,
  onSelectRunA,
  onSelectRunB,
  uploadedTelemetry,
  onUploaded,
  onClearUpload,
}: DataSourceSelectorProps) {
  const expectedInputFeatures =
    runMetaState.status === "ready"
      ? (runMetaState.data.expected_input_n_features ??
          (selectedChannelId
            ? runMetaState.data.channel_feature_counts[selectedChannelId]
            : undefined) ??
          runMetaState.data.n_features)
      : null;

  const windowLength =
    runMetaState.status === "ready"
      ? runMetaState.data.window_config.window_length
      : null;

  const channelSelectorBlock = (
    <DatasetChannelSelector
      channelsState={channelsState}
      channelsList={channelsList}
      selectedChannelId={selectedChannelId}
      includedOnly={includedOnly}
      onChangeIncludedOnly={onChangeIncludedOnly}
      onSelectChannel={onSelectChannel}
      onRetry={onRetryChannels}
    />
  );

  const runSelectorBlock = (
    <RunSelector
      mode={mode}
      availableRuns={availableRuns}
      filteredRuns={filteredRuns}
      runsMetadataStatus={runsMetadataStatus}
      runFilters={runFilters}
      onChangeFilters={onChangeFilters}
      modelTypes={modelTypes}
      datasets={datasets}
      selectedRunId={selectedRunId}
      selectedRunBId={selectedRunBId}
      selectedChannelId={selectedChannelId}
      runMetaState={runMetaState}
      runBMetaState={runBMetaState}
      onSelectRunA={onSelectRunA}
      onSelectRunB={onSelectRunB}
    />
  );

  return (
    <section className="card" aria-labelledby="step-1-heading">
      <div className="card-header">
        <div>
          <p className="wf-step-kicker">STEP 1 · DATA SOURCE &amp; MODEL</p>
          <h2 id="step-1-heading" className="card-title">
            Choose a data source
          </h2>
          <p className="card-subtitle">
            Start from a held-out NASA SMAP/MSL benchmark channel, upload your own{" "}
            <code className="mono">.csv</code>/<code className="mono">.npy</code>{" "}
            telemetry, or browse an existing trained model run first.
          </p>
        </div>
      </div>

      <div
        className="wf-source-cards"
        role="group"
        aria-label="Telemetry data source"
      >
        <button
          type="button"
          className={`wf-source-card${activePath === "dataset" ? " wf-source-card--active" : ""}`}
          aria-pressed={activePath === "dataset"}
          onClick={() => onSelectPath("dataset")}
        >
          <span className="wf-source-card-tag mono">PATH A · BENCHMARK</span>
          <span className="wf-source-card-title">Bundled SMAP/MSL</span>
          <span className="wf-source-card-desc">
            Analyze held-out NASA spacecraft test telemetry with reference labels when
            available.
          </span>
        </button>

        <button
          type="button"
          className={`wf-source-card${activePath === "upload" ? " wf-source-card--active" : ""}`}
          aria-pressed={activePath === "upload"}
          onClick={() => onSelectPath("upload")}
        >
          <span className="wf-source-card-tag mono">PATH B · CUSTOM FILE</span>
          <span className="wf-source-card-title">Custom Upload (.npy / .csv)</span>
          <span className="wf-source-card-desc">
            Validate and score your own telemetry matrix for this session without
            persisting files.
          </span>
        </button>

        <button
          type="button"
          className={`wf-source-card${activePath === "run" ? " wf-source-card--active" : ""}`}
          aria-pressed={activePath === "run"}
          onClick={() => onSelectPath("run")}
        >
          <span className="wf-source-card-tag mono">PATH C · SAVED ARTIFACTS</span>
          <span className="wf-source-card-title">Existing Model Run</span>
          <span className="wf-source-card-desc">
            Inspect a trained experiment run, its model architecture, and compatible
            channels first.
          </span>
        </button>
      </div>

      {activePath === "dataset" ? (
        <div className="wf-path-body">
          {channelSelectorBlock}
          {runSelectorBlock}
        </div>
      ) : null}

      {activePath === "upload" ? (
        <div className="wf-path-body">
          <div className="wf-subpanel">
            <h3 className="wf-subpanel-title">Upload Custom Telemetry</h3>
            <TelemetryUploadPanel
              runId={selectedRunId}
              channelId={selectedChannelId}
              expectedInputFeatures={expectedInputFeatures}
              windowLength={windowLength}
              uploadedTelemetry={uploadedTelemetry}
              onUploaded={onUploaded}
              onClear={onClearUpload}
            />
          </div>
          <div className="wf-subpanel">
            <h3 className="wf-subpanel-title">
              Target Model Artifact &amp; Channel Alignment
            </h3>
            <p className="muted-note" style={{ marginBottom: "10px" }}>
              Select the trained <code className="mono">(run_id, channel_id)</code>{" "}
              scaler and threshold artifact to score your uploaded telemetry against.
            </p>
            {runSelectorBlock}
            {channelSelectorBlock}
          </div>
        </div>
      ) : null}

      {activePath === "run" ? (
        <div className="wf-path-body">
          {runSelectorBlock}
          {channelSelectorBlock}
        </div>
      ) : null}
    </section>
  );
}
