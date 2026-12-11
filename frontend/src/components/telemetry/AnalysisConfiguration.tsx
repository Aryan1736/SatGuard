import type { RunMetadataResponse, TelemetryUploadResponse } from "../../api/types";
import type { HealthStatusState } from "../../hooks/useHealthStatus";
import type { TelemetryMode, TelemetrySourceKind } from "../../hooks/useTelemetryScoring";
import {
  formatDatasetName,
  getModelPresentation,
} from "../../utils/modelLabels";
import { AdvancedOptions } from "./AdvancedOptions";
import type { ComparisonLoadState } from "./RunComparisonView";

interface AnalysisConfigurationProps {
  health: HealthStatusState;
  mode: TelemetryMode;
  onChangeMode: (mode: TelemetryMode) => void;
  telemetrySource: TelemetrySourceKind;
  selectedRunId: string;
  selectedRunBId: string;
  selectedChannelId: string;
  availableRunsCount: number;
  runMetaState: ComparisonLoadState<RunMetadataResponse>;
  runBMetaState: ComparisonLoadState<RunMetadataResponse>;
  uploadedTelemetry: TelemetryUploadResponse | null;
  compareCompatibilityError: string | null;
  channelTrainedInRun: boolean;
  channelTrainedInRunB: boolean;
  mergeGapSteps: number;
  onChangeMergeGap: (value: number) => void;
  minIntervalSteps: number;
  onChangeMinInterval: (value: number) => void;
  contextBeforeSteps: number;
  onChangeContextBefore: (value: number) => void;
  contextAfterSteps: number;
  onChangeContextAfter: (value: number) => void;
  topKChannels: number;
  onChangeTopK: (value: number) => void;
  includeGroundTruth: boolean;
  onChangeIncludeGroundTruth: (value: boolean) => void;
  isScoringBusy: boolean;
  isReplayBusy: boolean;
  scoringCancelled: boolean;
  canScore: boolean;
  onRunScoring: () => void;
  onCancelScoring: () => void;
  onRunReplay: () => void;
}

export function AnalysisConfiguration({
  health,
  mode,
  onChangeMode,
  telemetrySource,
  selectedRunId,
  selectedRunBId,
  selectedChannelId,
  availableRunsCount,
  runMetaState,
  runBMetaState,
  uploadedTelemetry,
  compareCompatibilityError,
  channelTrainedInRun,
  channelTrainedInRunB,
  mergeGapSteps,
  onChangeMergeGap,
  minIntervalSteps,
  onChangeMinInterval,
  contextBeforeSteps,
  onChangeContextBefore,
  contextAfterSteps,
  onChangeContextAfter,
  topKChannels,
  onChangeTopK,
  includeGroundTruth,
  onChangeIncludeGroundTruth,
  isScoringBusy,
  isReplayBusy,
  scoringCancelled,
  canScore,
  onRunScoring,
  onCancelScoring,
  onRunReplay,
}: AnalysisConfigurationProps) {
  // Step 3: Pre-execution validation messages
  const blockingIssues: string[] = [];

  if (health.status === "error") {
    blockingIssues.push(
      "Backend inference service is unreachable. Start the FastAPI server and retry."
    );
  } else if (availableRunsCount === 0 && health.status === "ready") {
    blockingIssues.push(
      "No trained model runs are available on the server. Add or train a run artifact first."
    );
  } else {
    if (!selectedRunId) {
      blockingIssues.push("Select an experiment run to score.");
    }
    if (mode === "compare" && !selectedRunBId) {
      blockingIssues.push("Select Run B to run a two-model comparison.");
    }
  }

  if (!selectedChannelId) {
    blockingIssues.push("Select a dataset or target channel.");
  }

  if (telemetrySource === "upload") {
    if (!uploadedTelemetry) {
      blockingIssues.push(
        "Upload a valid .csv or .npy telemetry file before running analysis."
      );
    } else if (
      uploadedTelemetry.run_id !== selectedRunId ||
      uploadedTelemetry.channel_id !== selectedChannelId
    ) {
      blockingIssues.push(
        "Uploaded telemetry was validated for a different run or channel. Re-upload to validate against the current selection."
      );
    } else if (runMetaState.status === "ready") {
      const expected =
        runMetaState.data.expected_input_n_features ??
        runMetaState.data.channel_feature_counts[selectedChannelId] ??
        runMetaState.data.n_features;
      if (
        expected !== null &&
        expected !== undefined &&
        uploadedTelemetry.n_features !== expected
      ) {
        blockingIssues.push(
          `Uploaded file has ${uploadedTelemetry.n_features} features, but ${selectedRunId} expects ${expected}.`
        );
      }
      const winLen = runMetaState.data.window_config.window_length;
      if (uploadedTelemetry.n_timesteps < winLen) {
        blockingIssues.push(
          `Uploaded file has ${uploadedTelemetry.n_timesteps} timesteps, fewer than window_length=${winLen}.`
        );
      }
    }
  }

  if (compareCompatibilityError) {
    blockingIssues.push(compareCompatibilityError);
  }

  const runModelLabel =
    runMetaState.status === "ready"
      ? getModelPresentation(runMetaState.data.model_type).shortName
      : "—";
  const runBModelLabel =
    mode === "compare" && runBMetaState.status === "ready"
      ? getModelPresentation(runBMetaState.data.model_type).shortName
      : null;
  const datasetLabel =
    runMetaState.status === "ready"
      ? formatDatasetName(
          runMetaState.data.dataset.subset ??
            runMetaState.data.dataset.dataset_name
        )
      : "—";

  return (
    <section className="card" aria-labelledby="step-2-heading">
      <div className="card-header">
        <div>
          <p className="wf-step-kicker">STEP 2 · REVIEW &amp; RUN</p>
          <h2 id="step-2-heading" className="card-title">
            Analysis Configuration
          </h2>
          <p className="card-subtitle">
            Confirm your data source, channel, and detector before running
            anomaly detection.
          </p>
        </div>
      </div>

      <dl className="wf-summary-strip" aria-label="Selected analysis summary">
        <div>
          <dt>Data Source</dt>
          <dd className="mono">
            {telemetrySource === "upload"
              ? uploadedTelemetry
                ? `Upload (${uploadedTelemetry.filename})`
                : "Upload (no file loaded)"
              : "NASA Benchmark"}
          </dd>
        </div>
        <div>
          <dt>Dataset</dt>
          <dd className="mono">{datasetLabel}</dd>
        </div>
        <div>
          <dt>Channel</dt>
          <dd className="mono">{selectedChannelId || "None selected"}</dd>
        </div>
        <div>
          <dt>{mode === "compare" ? "Selected Models" : "Selected Trained Model"}</dt>
          <dd className="mono">
            {selectedRunId
              ? `${runModelLabel} (${selectedRunId})`
              : "None selected"}
            {mode === "compare" && selectedRunBId
              ? ` vs ${runBModelLabel ?? "—"} (${selectedRunBId})`
              : ""}
          </dd>
        </div>
      </dl>

      {!channelTrainedInRun ? (
        <div className="alert alert--warn" style={{ marginTop: "12px" }}>
          <div className="alert-title">Channel not in selected run</div>
          <p className="alert-body">
            Channel <code className="mono">{selectedChannelId}</code> is not listed in{" "}
            <code className="mono">{selectedRunId}</code>&apos;s{" "}
            <code className="mono">channel_ids</code>. Scoring this combination may fail
            if the selected run has no saved artifact for this channel.
          </p>
        </div>
      ) : null}

      {mode === "compare" && !channelTrainedInRunB ? (
        <div className="alert alert--warn" style={{ marginTop: "12px" }}>
          <div className="alert-title">Channel not in Run B</div>
          <p className="alert-body">
            Channel <code className="mono">{selectedChannelId}</code> is not listed in{" "}
            <code className="mono">{selectedRunBId}</code>&apos;s{" "}
            <code className="mono">channel_ids</code>.
          </p>
        </div>
      ) : null}

      {blockingIssues.length > 0 ? (
        <div
          className="alert alert--error"
          role="status"
          aria-label="Validation checks"
          style={{ marginTop: "12px" }}
        >
          <div className="alert-title">Action needed before running analysis</div>
          <ul className="wf-validation-list">
            {blockingIssues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {scoringCancelled ? (
        <div className="alert alert--warn" role="status" style={{ marginTop: "12px" }}>
          <div className="alert-title">Analysis cancelled</div>
          <p className="alert-body">
            The in-flight scoring request was cancelled. You can adjust your inputs or
            run the analysis again.
          </p>
        </div>
      ) : null}

      <div className="wf-execute-bar">
        <div className="export-actions">
          <button
            type="button"
            className="btn btn--primary"
            disabled={!canScore}
            onClick={onRunScoring}
          >
            {isScoringBusy
              ? "Running..."
              : mode === "compare"
                ? "Compare Runs"
                : "RUN ANOMALY DETECTION"}
          </button>

          {isScoringBusy ? (
            <button
              type="button"
              className="btn"
              onClick={onCancelScoring}
            >
              Cancel
            </button>
          ) : null}
        </div>

        <div className="wf-secondary-controls">
          <div className="mode-toggle-group" role="group" aria-label="Scoring mode">
            <button
              type="button"
              className={`btn btn--sm${mode === "single" ? " btn--active" : ""}`}
              aria-pressed={mode === "single"}
              onClick={() => onChangeMode("single")}
            >
              Single Run
            </button>
            <button
              type="button"
              className={`btn btn--sm${mode === "compare" ? " btn--active" : ""}`}
              aria-pressed={mode === "compare"}
              onClick={() => onChangeMode("compare")}
            >
              Compare Two Runs
            </button>
          </div>

          {mode === "single" ? (
            <button
              type="button"
              className="btn btn--sm"
              disabled={!canScore || isReplayBusy}
              onClick={onRunReplay}
            >
              {isReplayBusy ? "Replaying..." : "Replay Stream"}
            </button>
          ) : null}
        </div>
      </div>

      <AdvancedOptions
        mode={mode}
        onChangeMode={onChangeMode}
        telemetrySource={telemetrySource}
        mergeGapSteps={mergeGapSteps}
        onChangeMergeGap={onChangeMergeGap}
        minIntervalSteps={minIntervalSteps}
        onChangeMinInterval={onChangeMinInterval}
        contextBeforeSteps={contextBeforeSteps}
        onChangeContextBefore={onChangeContextBefore}
        contextAfterSteps={contextAfterSteps}
        onChangeContextAfter={onChangeContextAfter}
        topKChannels={topKChannels}
        onChangeTopK={onChangeTopK}
        includeGroundTruth={includeGroundTruth}
        onChangeIncludeGroundTruth={onChangeIncludeGroundTruth}
      />
    </section>
  );
}
