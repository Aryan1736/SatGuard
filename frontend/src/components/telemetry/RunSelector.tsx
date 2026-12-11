import type { RunMetadataResponse } from "../../api/types";
import type { RunFilterValues } from "../../hooks/useRunsMetadata";
import {
  formatDatasetName,
  getModelPresentation,
} from "../../utils/modelLabels";
import { RunFilterControls } from "../runs/RunFilterControls";
import type { ComparisonLoadState } from "./RunComparisonView";

interface RunSelectorProps {
  mode: "single" | "compare";
  availableRuns: string[];
  filteredRuns: string[];
  runsMetadataStatus: "idle" | "loading" | "ready" | "error";
  runFilters: RunFilterValues;
  onChangeFilters: (next: RunFilterValues) => void;
  modelTypes: string[];
  datasets: string[];
  selectedRunId: string;
  selectedRunBId: string;
  selectedChannelId: string;
  runMetaState: ComparisonLoadState<RunMetadataResponse>;
  runBMetaState: ComparisonLoadState<RunMetadataResponse>;
  onSelectRunA: (runId: string) => void;
  onSelectRunB: (runId: string) => void;
}

function RunMetadataSummary({
  label,
  metaState,
  selectedChannelId,
}: {
  label: string;
  metaState: ComparisonLoadState<RunMetadataResponse>;
  selectedChannelId: string;
}) {
  if (metaState.status === "loading") {
    return (
      <p className="muted-note" style={{ marginTop: "8px" }}>
        Loading {label} metadata...
      </p>
    );
  }
  if (metaState.status === "error") {
    return (
      <div className="alert alert--error" role="alert" style={{ marginTop: "8px" }}>
        <div className="alert-title">Unable to load {label} metadata</div>
        <p className="alert-body">{metaState.error.message}</p>
      </div>
    );
  }
  if (metaState.status !== "ready") {
    return null;
  }

  const meta = metaState.data;
  const modelInfo = getModelPresentation(meta.model_type);
  const rawDataset = meta.dataset.subset ?? meta.dataset.dataset_name;
  const datasetLabel = formatDatasetName(rawDataset);
  const expectedFeatures =
    meta.expected_input_n_features ??
    (selectedChannelId ? meta.channel_feature_counts[selectedChannelId] : undefined) ??
    meta.n_features;
  const channelTrained =
    !selectedChannelId || meta.channel_ids.includes(selectedChannelId);

  return (
    <div className="wf-model-card" aria-label={`${label} metadata`}>
      <div className="wf-model-card-head">
        <div>
          <span className="wf-model-card-title">{modelInfo.label}</span>
          <p className="wf-model-card-summary">{modelInfo.summary}</p>
        </div>
        <span className="wf-model-card-dataset mono">
          {datasetLabel}
          {meta.dataset.is_synthetic ? " (Synthetic)" : ""}
        </span>
      </div>

      <p className="wf-model-card-compat">
        <strong>Compatibility:</strong> {modelInfo.compatibility}
      </p>

      <details className="wf-details-disclosure">
        <summary>Technical details</summary>
        <dl className="wf-details-grid">
          <div>
            <dt>Model Identifier</dt>
            <dd className="mono">{meta.model_type}</dd>
          </div>
          <div>
            <dt>Window / Stride</dt>
            <dd className="mono">
              {meta.window_config.window_length} / {meta.window_config.stride}
            </dd>
          </div>
          <div>
            <dt>Expected Input Features</dt>
            <dd className="mono">
              {expectedFeatures !== null && expectedFeatures !== undefined
                ? expectedFeatures
                : "Varies by channel"}
              {meta.feature_indices && meta.feature_indices.length > 0
                ? ` (uses [${meta.feature_indices.join(", ")}])`
                : ""}
            </dd>
          </div>
          <div>
            <dt>Trained Channels</dt>
            <dd className="mono">
              {meta.channel_ids.length}
              {selectedChannelId
                ? channelTrained
                  ? ` · ${selectedChannelId} supported`
                  : ` · ${selectedChannelId} not listed`
                : ""}
            </dd>
          </div>
        </dl>
      </details>
    </div>
  );
}

export function RunSelector({
  mode,
  availableRuns,
  filteredRuns,
  runsMetadataStatus,
  runFilters,
  onChangeFilters,
  modelTypes,
  datasets,
  selectedRunId,
  selectedRunBId,
  selectedChannelId,
  runMetaState,
  runBMetaState,
  onSelectRunA,
  onSelectRunB,
}: RunSelectorProps) {
  return (
    <div className="wf-subpanel">
      {availableRuns.length > 0 ? (
        <RunFilterControls
          filters={runFilters}
          onChange={onChangeFilters}
          modelTypes={modelTypes}
          datasets={datasets}
          totalCount={availableRuns.length}
          filteredCount={filteredRuns.length}
          idPrefix="telemetry-runs-filter"
        />
      ) : (
        <div className="alert alert--warn" role="status">
          <div className="alert-title">No trained model runs available</div>
          <p className="alert-body">
            {runsMetadataStatus === "loading"
              ? "Checking backend for available experiment runs..."
              : "No saved runs were discovered under the backend runs directory. Train or mount an artifact run, or try Demo Mode."}
          </p>
        </div>
      )}

      <div className="controls-grid" style={{ marginTop: "12px" }}>
        <div className="field">
          <label htmlFor="telemetry-run-select" className="field-label">
            {mode === "compare" ? "Run A" : "Experiment Run"}
          </label>
          <select
            id="telemetry-run-select"
            className="field-select mono"
            value={selectedRunId}
            disabled={availableRuns.length === 0 || filteredRuns.length === 0}
            onChange={(event) => onSelectRunA(event.target.value)}
          >
            {availableRuns.length === 0 ? (
              <option value="">No runs available</option>
            ) : filteredRuns.length === 0 ? (
              <option value="">No matching runs</option>
            ) : null}
            {filteredRuns.map((runId) => (
              <option key={runId} value={runId}>
                {runId}
              </option>
            ))}
          </select>
        </div>

        {mode === "compare" ? (
          <div className="field">
            <label htmlFor="telemetry-run-b-select" className="field-label">
              Run B
            </label>
            <select
              id="telemetry-run-b-select"
              className="field-select mono"
              value={selectedRunBId}
              disabled={availableRuns.length === 0 || filteredRuns.length === 0}
              onChange={(event) => onSelectRunB(event.target.value)}
            >
              {filteredRuns.length === 0 ? (
                <option value="">No matching runs</option>
              ) : null}
              {filteredRuns.map((runId) => (
                <option key={runId} value={runId}>
                  {runId}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      <RunMetadataSummary
        label={mode === "compare" ? "Run A" : "Selected run"}
        metaState={runMetaState}
        selectedChannelId={selectedChannelId}
      />
      {mode === "compare" ? (
        <RunMetadataSummary
          label="Run B"
          metaState={runBMetaState}
          selectedChannelId={selectedChannelId}
        />
      ) : null}
    </div>
  );
}
