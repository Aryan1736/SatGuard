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
          <p className="wf-step-kicker">STEP 1 · CHOOSE DATA &amp; MODEL</p>
          <h2 id="step-1-heading" className="card-title">
            Choose a data source
          </h2>
          <p className="card-subtitle">
            Select a NASA benchmark channel, upload your own telemetry file, or
            start from an existing trained experiment.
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
          <div className="wf-source-card-top">
            <span className="wf-source-card-tag mono">BENCHMARK DATA</span>
            <svg className="wf-source-card-icon" width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <circle cx="9" cy="9" r="6.5" stroke="currentColor" strokeWidth="1.3" />
              <ellipse cx="9" cy="9" rx="6.5" ry="2.6" stroke="currentColor" strokeWidth="1.2" />
            </svg>
          </div>
          <span className="wf-source-card-title">NASA Benchmark</span>
          <span className="wf-source-card-desc">
            Analyze held-out SMAP or MSL spacecraft sensor streams with
            reference labels when available.
          </span>
        </button>

        <button
          type="button"
          className={`wf-source-card${activePath === "upload" ? " wf-source-card--active" : ""}`}
          aria-pressed={activePath === "upload"}
          onClick={() => onSelectPath("upload")}
        >
          <div className="wf-source-card-top">
            <span className="wf-source-card-tag mono">CUSTOM FILE</span>
            <svg className="wf-source-card-icon" width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <path d="M9 12V3.5M9 3.5L5.5 7M9 3.5L12.5 7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M3 12.5V14.5H15V12.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <span className="wf-source-card-title">Upload Telemetry</span>
          <span className="wf-source-card-desc">
            Drop or browse a .csv or .npy telemetry matrix to score for this
            session.
          </span>
        </button>

        <button
          type="button"
          className={`wf-source-card${activePath === "run" ? " wf-source-card--active" : ""}`}
          aria-pressed={activePath === "run"}
          onClick={() => onSelectPath("run")}
        >
          <div className="wf-source-card-top">
            <span className="wf-source-card-tag mono">TRAINED RUNS</span>
            <svg className="wf-source-card-icon" width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <rect x="2.5" y="3" width="13" height="3.5" stroke="currentColor" strokeWidth="1.3" />
              <rect x="2.5" y="8" width="13" height="3.5" stroke="currentColor" strokeWidth="1.3" />
              <line x1="4.5" y1="14" x2="13.5" y2="14" stroke="currentColor" strokeWidth="1.3" />
            </svg>
          </div>
          <span className="wf-source-card-title">Existing Experiment</span>
          <span className="wf-source-card-desc">
            Browse a saved experiment run, its detector model, and compatible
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
            <h3 className="wf-subpanel-title">Upload Telemetry File</h3>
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
              Target Detector &amp; Channel Alignment
            </h3>
            <p className="muted-note" style={{ marginBottom: "10px" }}>
              Choose the trained detector and reference channel matching your
              uploaded telemetry dimensions.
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
