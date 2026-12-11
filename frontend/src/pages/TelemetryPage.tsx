import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ApiError, apiClient } from "../api/client";
import type {
  RunMetadataResponse,
  TelemetryUploadResponse,
} from "../api/types";
import { AnalysisConfiguration } from "../components/telemetry/AnalysisConfiguration";
import { AnalysisSummary } from "../components/telemetry/AnalysisSummary";
import {
  DataSourceSelector,
  type DataSourcePath,
} from "../components/telemetry/DataSourceSelector";
import { FeatureSelector } from "../components/telemetry/FeatureSelector";
import { IntervalInvestigationPanel } from "../components/telemetry/IntervalInvestigationPanel";
import { IntervalsTableCard } from "../components/telemetry/IntervalsTableCard";
import {
  RunComparisonView,
  type ComparisonLoadState,
} from "../components/telemetry/RunComparisonView";
import {
  FEATURE_PALETTE,
  ScoreTimelineChart,
  type TelemetrySeriesItem,
} from "../components/telemetry/ScoreTimelineChart";
import { StreamReplayPlayer } from "../components/telemetry/StreamReplayPlayer";
import { useDatasetChannels } from "../hooks/useDatasetChannels";
import type { HealthStatusState } from "../hooks/useHealthStatus";
import {
  filterRunIds,
  useRunsMetadata,
  type RunFilterValues,
} from "../hooks/useRunsMetadata";
import {
  useTelemetryScoring,
  type TelemetryMode,
  type TelemetrySourceKind,
} from "../hooks/useTelemetryScoring";
import "../styles/landing.css";
import "../styles/overview.css";
import "../styles/runs.css";
import "../styles/telemetry.css";

interface TelemetryPageProps {
  health: HealthStatusState & {
    baseUrl: string;
    retry: () => void;
  };
}

export function TelemetryPage({ health }: TelemetryPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlRun = searchParams.get("run") ?? "";
  const urlRunB = searchParams.get("runB") ?? "";
  const urlChannel = searchParams.get("channel") ?? "";

  const [mode, setMode] = useState<TelemetryMode>(urlRunB ? "compare" : "single");
  const [activePath, setActivePath] = useState<DataSourcePath>("dataset");
  const telemetrySource: TelemetrySourceKind =
    activePath === "upload" ? "upload" : "dataset";

  const [runFilters, setRunFilters] = useState<RunFilterValues>({
    modelType: "",
    dataset: "",
    query: "",
  });

  const {
    availableRuns,
    runsMetadataStatus,
    runsById,
    modelTypes,
    datasets,
  } = useRunsMetadata(health);

  const filteredRuns = useMemo(
    () => filterRunIds(availableRuns, runsById, runFilters),
    [availableRuns, runsById, runFilters]
  );

  const {
    includedOnly,
    setIncludedOnly,
    channelsState,
    channelsList,
    retryChannels,
  } = useDatasetChannels(false);

  const selectedRunId = useMemo(() => {
    if (urlRun) return urlRun;
    if (filteredRuns.length > 0) return filteredRuns[0];
    return availableRuns.length > 0 ? availableRuns[0] : "";
  }, [urlRun, filteredRuns, availableRuns]);

  const selectedRunBId = useMemo(() => {
    if (urlRunB) return urlRunB;
    if (filteredRuns.length > 1) {
      return filteredRuns.find((r) => r !== selectedRunId) ?? filteredRuns[0];
    }
    if (availableRuns.length > 1) {
      return availableRuns.find((r) => r !== selectedRunId) ?? availableRuns[0];
    }
    return selectedRunId;
  }, [urlRunB, filteredRuns, availableRuns, selectedRunId]);

  const [runMetaState, setRunMetaState] = useState<
    ComparisonLoadState<RunMetadataResponse>
  >({ status: "idle", data: null, error: null });
  const [runBMetaState, setRunBMetaState] = useState<
    ComparisonLoadState<RunMetadataResponse>
  >({ status: "idle", data: null, error: null });

  const [mergeGapSteps, setMergeGapSteps] = useState<number>(0);
  const [minIntervalSteps, setMinIntervalSteps] = useState<number>(1);
  const [selectedFeatures, setSelectedFeatures] = useState<number[]>([0]);
  const [normalizeTelemetry, setNormalizeTelemetry] = useState<boolean>(true);
  const [uploadedTelemetry, setUploadedTelemetry] =
    useState<TelemetryUploadResponse | null>(null);

  const [contextBeforeSteps, setContextBeforeSteps] = useState<number>(50);
  const [contextAfterSteps, setContextAfterSteps] = useState<number>(50);
  const [topKChannels, setTopKChannels] = useState<number>(5);
  const [includeGroundTruthInInvestigation, setIncludeGroundTruthInInvestigation] =
    useState<boolean>(true);

  const investigationPanelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!selectedRunId) {
      setRunMetaState({ status: "idle", data: null, error: null });
      return;
    }
    const controller = new AbortController();
    setRunMetaState({ status: "loading", data: null, error: null });

    apiClient
      .getRunMetadata(selectedRunId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setRunMetaState({ status: "ready", data, error: null });
        }
      })
      .catch((err) => {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        const apiError =
          err instanceof ApiError
            ? err
            : new ApiError("Failed to load run metadata.", "network", {
                cause: err,
              });
        setRunMetaState({ status: "error", data: null, error: apiError });
      });

    return () => controller.abort();
  }, [selectedRunId]);

  useEffect(() => {
    if (mode !== "compare" || !selectedRunBId) {
      setRunBMetaState({ status: "idle", data: null, error: null });
      return;
    }
    const controller = new AbortController();
    setRunBMetaState({ status: "loading", data: null, error: null });

    apiClient
      .getRunMetadata(selectedRunBId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setRunBMetaState({ status: "ready", data, error: null });
        }
      })
      .catch((err) => {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        const apiError =
          err instanceof ApiError
            ? err
            : new ApiError("Failed to load Run B metadata.", "network", {
                cause: err,
              });
        setRunBMetaState({ status: "error", data: null, error: apiError });
      });

    return () => controller.abort();
  }, [mode, selectedRunBId]);

  const selectedChannelId = useMemo(() => {
    if (urlChannel) {
      return urlChannel;
    }
    if (channelsList.length === 0) {
      return "";
    }
    if (runMetaState.status === "ready") {
      const matching = channelsList.find((ch) =>
        runMetaState.data.channel_ids.includes(ch.channel_id)
      );
      if (matching) {
        return matching.channel_id;
      }
    }
    return channelsList[0].channel_id;
  }, [urlChannel, channelsList, runMetaState]);

  const {
    groundTruthState,
    scoreState,
    compareRunAState,
    compareRunBState,
    scoringCancelled,
    isScoringBusy,
    investigationState,
    investigationOrigin,
    investigationFocusNonce,
    replayState,
    activeTelemetryMatrix,
    runScoring,
    cancelScoring,
    runReplay,
    runInvestigation,
    resetScoringResults,
    resetReplay,
    resetInvestigation,
  } = useTelemetryScoring({
    mode,
    telemetrySource,
    selectedRunId,
    selectedRunBId,
    selectedChannelId,
    uploadedTelemetry,
    mergeGapSteps,
    minIntervalSteps,
    contextBeforeSteps,
    contextAfterSteps,
    topKChannels,
    includeGroundTruthInInvestigation,
  });

  useEffect(() => {
    if (investigationFocusNonce === 0) {
      return;
    }
    const el = investigationPanelRef.current;
    if (el) {
      el.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
      el.focus?.({ preventScroll: true });
    }
  }, [investigationFocusNonce]);

  useEffect(() => {
    resetScoringResults();
    setSelectedFeatures([0]);
  }, [
    selectedRunId,
    selectedRunBId,
    selectedChannelId,
    mode,
    telemetrySource,
    resetScoringResults,
  ]);

  useEffect(() => {
    if (
      uploadedTelemetry &&
      (uploadedTelemetry.run_id !== selectedRunId ||
        uploadedTelemetry.channel_id !== selectedChannelId)
    ) {
      setUploadedTelemetry(null);
    }
  }, [uploadedTelemetry, selectedRunId, selectedChannelId]);

  const updateSelection = useCallback(
    (nextRun: string, nextChannel: string, nextRunB?: string) => {
      const next: Record<string, string> = {};
      if (nextRun) next.run = nextRun;
      if (nextChannel) next.channel = nextChannel;
      if (nextRunB) next.runB = nextRunB;
      setSearchParams(next);
    },
    [setSearchParams]
  );

  const channelTrainedInRun =
    runMetaState.status === "ready" && selectedChannelId
      ? runMetaState.data.channel_ids.includes(selectedChannelId)
      : true;

  const channelTrainedInRunB =
    mode === "compare" && runBMetaState.status === "ready" && selectedChannelId
      ? runBMetaState.data.channel_ids.includes(selectedChannelId)
      : true;

  const compareCompatibilityError = useMemo(() => {
    if (
      mode !== "compare" ||
      runMetaState.status !== "ready" ||
      runBMetaState.status !== "ready" ||
      !selectedChannelId
    ) {
      return null;
    }
    const countA =
      runMetaState.data.expected_input_n_features ??
      runMetaState.data.channel_feature_counts[selectedChannelId];
    const countB =
      runBMetaState.data.expected_input_n_features ??
      runBMetaState.data.channel_feature_counts[selectedChannelId];
    if (countA !== undefined && countB !== undefined && countA !== countB) {
      return `Feature count mismatch for ${selectedChannelId}: ${selectedRunId} expects ${countA} features, while ${selectedRunBId} expects ${countB}.`;
    }
    if (telemetrySource === "upload" && uploadedTelemetry) {
      if (countB !== undefined && uploadedTelemetry.n_features !== countB) {
        return `Uploaded telemetry has ${uploadedTelemetry.n_features} features, but Run B (${selectedRunBId}) expects ${countB} features for ${selectedChannelId}.`;
      }
      const winA = runMetaState.data.window_config.window_length;
      const winB = runBMetaState.data.window_config.window_length;
      if (uploadedTelemetry.n_timesteps < winA) {
        return `Uploaded telemetry has ${uploadedTelemetry.n_timesteps} timesteps, which is shorter than Run A (${selectedRunId}) window_length=${winA}.`;
      }
      if (uploadedTelemetry.n_timesteps < winB) {
        return `Uploaded telemetry has ${uploadedTelemetry.n_timesteps} timesteps, which is shorter than Run B (${selectedRunBId}) window_length=${winB}.`;
      }
    }
    return null;
  }, [
    mode,
    runMetaState,
    runBMetaState,
    selectedChannelId,
    selectedRunId,
    selectedRunBId,
    telemetrySource,
    uploadedTelemetry,
  ]);

  const featureCount = activeTelemetryMatrix?.n_features ?? 0;

  useEffect(() => {
    if (featureCount < 1) {
      return;
    }
    setSelectedFeatures((prev) => {
      const valid = prev.filter((idx) => idx >= 0 && idx < featureCount);
      if (valid.length === prev.length && valid.length > 0) {
        return prev;
      }
      return valid.length > 0 ? valid : [0];
    });
  }, [featureCount]);

  const telemetrySeriesList = useMemo<TelemetrySeriesItem[]>(() => {
    if (!activeTelemetryMatrix || activeTelemetryMatrix.n_features < 1) {
      return [];
    }
    const maxIdx = activeTelemetryMatrix.n_features - 1;
    const validIndices = selectedFeatures.filter(
      (idx) => idx >= 0 && idx <= maxIdx
    );
    const indicesToPlot = validIndices.length > 0 ? validIndices : [0];

    return indicesToPlot.map((idx, paletteIdx) => ({
      index: idx,
      label:
        activeTelemetryMatrix.feature_names?.[idx] ?? `Feature ${idx}`,
      values: activeTelemetryMatrix.telemetry.map((row) => row[idx] ?? 0),
      color: FEATURE_PALETTE[paletteIdx % FEATURE_PALETTE.length],
    }));
  }, [activeTelemetryMatrix, selectedFeatures]);

  const toggleFeature = useCallback((idx: number) => {
    setSelectedFeatures((prev) => {
      if (prev.includes(idx)) {
        if (prev.length === 1) {
          return prev;
        }
        return prev.filter((item) => item !== idx);
      }
      return [...prev, idx].sort((a, b) => a - b);
    });
  }, []);

  const uploadValidForSelection =
    Boolean(uploadedTelemetry) &&
    uploadedTelemetry?.run_id === selectedRunId &&
    uploadedTelemetry?.channel_id === selectedChannelId;

  const canScore =
    Boolean(selectedRunId) &&
    Boolean(selectedChannelId) &&
    (mode === "single" || Boolean(selectedRunBId)) &&
    (telemetrySource === "dataset" || uploadValidForSelection) &&
    !compareCompatibilityError &&
    !isScoringBusy;

  const hasResults =
    (mode === "single" && scoreState.status === "ready") ||
    (mode === "compare" &&
      (compareRunAState.status === "ready" ||
        compareRunBState.status === "ready"));

  const hasDataSelected =
    activePath === "upload"
      ? Boolean(uploadedTelemetry)
      : Boolean(selectedChannelId) && channelsState.status !== "error";

  const hasModelSelected =
    hasDataSelected &&
    Boolean(selectedRunId) &&
    runMetaState.status === "ready" &&
    (mode === "single" ||
      (Boolean(selectedRunBId) && !compareCompatibilityError));

  return (
    <>
      <header className="ov-page-header">
        <div className="ov-page-header-row">
          <div>
            <h1 className="ov-page-title">Analyze Telemetry</h1>
            <p className="ov-page-description">
              Select spacecraft telemetry, choose a trained detector, and run
              anomaly detection to inspect unusual intervals.
            </p>
          </div>
          <ol className="wf-step-rail mono" aria-label="Workflow progress">
            <li
              className={`wf-step-pill${hasDataSelected ? " wf-step-pill--done" : " wf-step-pill--active"}`}
            >
              1. Choose Data
            </li>
            <li
              className={`wf-step-pill${
                hasModelSelected
                  ? " wf-step-pill--done"
                  : hasDataSelected
                    ? " wf-step-pill--active"
                    : ""
              }`}
            >
              2. Select Model
            </li>
            <li
              className={`wf-step-pill${
                hasResults
                  ? " wf-step-pill--done"
                  : canScore || isScoringBusy
                    ? " wf-step-pill--active"
                    : ""
              }`}
            >
              3. Run Analysis
            </li>
          </ol>
        </div>
      </header>

      <div className="runs-stack">
        <DataSourceSelector
          activePath={activePath}
          onSelectPath={setActivePath}
          telemetrySource={telemetrySource}
          mode={mode}
          channelsState={channelsState}
          channelsList={channelsList}
          selectedChannelId={selectedChannelId}
          includedOnly={includedOnly}
          onChangeIncludedOnly={setIncludedOnly}
          onSelectChannel={(nextChannel) =>
            updateSelection(
              selectedRunId,
              nextChannel,
              mode === "compare" ? selectedRunBId : undefined
            )
          }
          onRetryChannels={retryChannels}
          availableRuns={availableRuns}
          filteredRuns={filteredRuns}
          runsMetadataStatus={runsMetadataStatus}
          runFilters={runFilters}
          onChangeFilters={setRunFilters}
          modelTypes={modelTypes}
          datasets={datasets}
          selectedRunId={selectedRunId}
          selectedRunBId={selectedRunBId}
          runMetaState={runMetaState}
          runBMetaState={runBMetaState}
          onSelectRunA={(nextRun) =>
            updateSelection(
              nextRun,
              selectedChannelId,
              mode === "compare" ? selectedRunBId : undefined
            )
          }
          onSelectRunB={(nextRunB) =>
            updateSelection(selectedRunId, selectedChannelId, nextRunB)
          }
          uploadedTelemetry={uploadedTelemetry}
          onUploaded={(data) => {
            resetScoringResults();
            setSelectedFeatures([0]);
            setUploadedTelemetry(data);
          }}
          onClearUpload={() => {
            resetScoringResults();
            setSelectedFeatures([0]);
            setUploadedTelemetry(null);
          }}
        />

        <AnalysisConfiguration
          health={health}
          mode={mode}
          onChangeMode={setMode}
          telemetrySource={telemetrySource}
          selectedRunId={selectedRunId}
          selectedRunBId={selectedRunBId}
          selectedChannelId={selectedChannelId}
          availableRunsCount={availableRuns.length}
          runMetaState={runMetaState}
          runBMetaState={runBMetaState}
          uploadedTelemetry={uploadedTelemetry}
          compareCompatibilityError={compareCompatibilityError}
          channelTrainedInRun={channelTrainedInRun}
          channelTrainedInRunB={channelTrainedInRunB}
          mergeGapSteps={mergeGapSteps}
          onChangeMergeGap={setMergeGapSteps}
          minIntervalSteps={minIntervalSteps}
          onChangeMinInterval={setMinIntervalSteps}
          contextBeforeSteps={contextBeforeSteps}
          onChangeContextBefore={setContextBeforeSteps}
          contextAfterSteps={contextAfterSteps}
          onChangeContextAfter={setContextAfterSteps}
          topKChannels={topKChannels}
          onChangeTopK={setTopKChannels}
          includeGroundTruth={includeGroundTruthInInvestigation}
          onChangeIncludeGroundTruth={setIncludeGroundTruthInInvestigation}
          isScoringBusy={isScoringBusy}
          isReplayBusy={replayState.status === "loading"}
          scoringCancelled={scoringCancelled}
          canScore={canScore}
          onRunScoring={() => void runScoring()}
          onCancelScoring={cancelScoring}
          onRunReplay={() => void runReplay()}
        />

        {featureCount > 1 &&
        ((mode === "single" &&
          (scoreState.status === "ready" || replayState.status === "ready")) ||
          (mode === "compare" &&
            (compareRunAState.status === "ready" ||
              compareRunBState.status === "ready"))) ? (
          <FeatureSelector
            featureCount={featureCount}
            selectedFeatures={selectedFeatures}
            featureNames={activeTelemetryMatrix?.feature_names}
            normalizeTelemetry={normalizeTelemetry}
            onChangeNormalize={setNormalizeTelemetry}
            onToggleFeature={toggleFeature}
            onSelectFirstN={(count) =>
              setSelectedFeatures(Array.from({ length: count }, (_, i) => i))
            }
            onResetFeatures={() => setSelectedFeatures([0])}
          />
        ) : null}

        {mode === "compare" ? (
          <RunComparisonView
            runAId={selectedRunId}
            runBId={selectedRunBId}
            runAState={compareRunAState}
            runBState={compareRunBState}
            groundTruthState={groundTruthState}
            telemetrySeriesList={telemetrySeriesList}
            normalizeTelemetry={normalizeTelemetry}
            featureNames={activeTelemetryMatrix?.feature_names}
          />
        ) : null}

        {mode === "single" && replayState.status !== "idle" ? (
          <StreamReplayPlayer
            state={replayState}
            telemetrySeriesList={telemetrySeriesList}
            normalizeTelemetry={normalizeTelemetry}
            selectedIntervalIndex={
              investigationOrigin === "replay"
                ? investigationState.intervalIndex
                : null
            }
            isInvestigating={
              investigationOrigin === "replay" &&
              investigationState.status === "loading"
            }
            onInvestigateInterval={(idx) => void runInvestigation(idx, "replay")}
            onRetry={() => void runReplay()}
            onClose={() => {
              resetReplay();
              if (investigationOrigin === "replay") {
                resetInvestigation();
              }
            }}
          />
        ) : null}

        {mode === "single" && scoreState.status === "loading" ? (
          <section className="card" role="status">
            <div className="alert">
              <div className="alert-title">Running inference...</div>
              <p className="alert-body">
                Scoring <code className="mono">{selectedChannelId}</code> with{" "}
                <code className="mono">{selectedRunId}</code>.
              </p>
            </div>
          </section>
        ) : null}

        {mode === "single" && scoreState.status === "error" ? (
          <section className="card" role="alert">
            <div className="alert alert--error">
              <div className="alert-title">Scoring failed</div>
              <p className="alert-body">{scoreState.error.message}</p>
              <div>
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => void runScoring()}
                >
                  Retry
                </button>
              </div>
            </div>
          </section>
        ) : null}

        {mode === "single" && scoreState.status === "ready" ? (
          <>
            <AnalysisSummary
              score={scoreState.data}
              telemetrySource={telemetrySource}
              datasetLabel={
                channelsList.find((ch) => ch.channel_id === selectedChannelId)
                  ?.spacecraft ?? null
              }
              groundTruthAvailable={
                telemetrySource === "dataset" &&
                groundTruthState.status === "ready" &&
                groundTruthState.data.available
              }
              groundTruthIntervals={
                telemetrySource === "dataset" &&
                groundTruthState.status === "ready" &&
                groundTruthState.data.available
                  ? groundTruthState.data.intervals
                  : []
              }
              groundTruthUnavailableReason={
                telemetrySource === "dataset" &&
                groundTruthState.status === "ready" &&
                !groundTruthState.data.available
                  ? groundTruthState.data.reason
                  : null
              }
              runMetadata={
                runMetaState.status === "ready" ? runMetaState.data : null
              }
            />

            <section className="card" aria-labelledby="timeline-heading">
              <div className="card-header">
                <div>
                  <h2 id="timeline-heading" className="card-title">
                    Telemetry &amp; Anomaly Score Timeline
                  </h2>
                  <p className="card-subtitle">
                    Model detections and reference ground-truth intervals are
                    rendered on separate visual layers.
                  </p>
                </div>
              </div>

              {groundTruthState.status === "ready" &&
              !groundTruthState.data.available ? (
                <div className="alert alert--warn">
                  <div className="alert-title">Ground truth unavailable</div>
                  <p className="alert-body">
                    {groundTruthState.data.reason ??
                      "No unambiguous ground-truth intervals are available for this channel."}
                  </p>
                </div>
              ) : null}

              <ScoreTimelineChart
                timestepScores={scoreState.data.timestep_scores}
                threshold={scoreState.data.threshold}
                modelIntervals={scoreState.data.intervals}
                groundTruthIntervals={
                  groundTruthState.status === "ready" &&
                  groundTruthState.data.available
                    ? groundTruthState.data.intervals
                    : []
                }
                groundTruthAvailable={
                  groundTruthState.status === "ready" &&
                  groundTruthState.data.available
                }
                telemetrySeriesList={telemetrySeriesList}
                normalizeTelemetry={normalizeTelemetry}
                selectedIntervalIndex={
                  investigationOrigin === "score"
                    ? investigationState.intervalIndex
                    : null
                }
                onSelectInterval={(idx) => void runInvestigation(idx, "score")}
              />
            </section>

            <div className="ov-bottom-grid">
              <IntervalsTableCard
                score={scoreState.data}
                title={`Model-Detected Intervals (${scoreState.data.intervals.length})`}
                featureNames={activeTelemetryMatrix?.feature_names}
                groundTruthIntervals={
                  telemetrySource === "dataset" &&
                  groundTruthState.status === "ready" &&
                  groundTruthState.data.available
                    ? groundTruthState.data.intervals
                    : []
                }
                groundTruthAvailable={
                  telemetrySource === "dataset"
                    ? groundTruthState.status === "ready" &&
                      groundTruthState.data.available
                    : undefined
                }
                selectedIntervalIndex={
                  investigationOrigin === "score"
                    ? investigationState.intervalIndex
                    : null
                }
                isInvestigating={
                  investigationOrigin === "score" &&
                  investigationState.status === "loading"
                }
                onInvestigateInterval={(idx) =>
                  void runInvestigation(idx, "score")
                }
              />

              <section className="card" aria-labelledby="gt-intervals-heading">
                <div className="card-header">
                  <div>
                    <h2 id="gt-intervals-heading" className="card-title">
                      Ground-Truth Intervals (Reference Labels)
                    </h2>
                    <p className="card-subtitle">
                      Reference benchmark labels compared against model
                      detections (kept separate from model predictions).
                    </p>
                  </div>
                </div>
                {groundTruthState.status === "error" ? (
                  <div className="alert alert--error">
                    <div className="alert-title">Ground truth request failed</div>
                    <p className="alert-body">{groundTruthState.error.message}</p>
                  </div>
                ) : groundTruthState.status === "ready" &&
                  !groundTruthState.data.available ? (
                  <p className="muted-note">
                    Unavailable:{" "}
                    {groundTruthState.data.reason ??
                      "No unambiguous labels for this channel."}
                  </p>
                ) : groundTruthState.status === "ready" &&
                  groundTruthState.data.intervals.length === 0 ? (
                  <p className="muted-note">
                    No labeled anomaly intervals for this channel.
                  </p>
                ) : groundTruthState.status === "ready" ? (
                  <>
                    <div className="gt-summary-counts mono">
                      <span>
                        Detected by model:{" "}
                        <strong>{scoreState.data.intervals.length}</strong>
                      </span>
                      <span>
                        Overlapping reference:{" "}
                        <strong>
                          {
                            groundTruthState.data.intervals.filter((gt) =>
                              scoreState.data.intervals.some(
                                (iv) =>
                                  iv.start_idx <= gt.end_idx &&
                                  iv.end_idx >= gt.start_idx
                              )
                            ).length
                          }
                        </strong>
                      </span>
                      <span>
                        Reference without detection:{" "}
                        <strong>
                          {
                            groundTruthState.data.intervals.filter(
                              (gt) =>
                                !scoreState.data.intervals.some(
                                  (iv) =>
                                    iv.start_idx <= gt.end_idx &&
                                    iv.end_idx >= gt.start_idx
                                )
                            ).length
                          }
                        </strong>
                      </span>
                    </div>

                    <div className="interval-cards-list" role="list">
                      {groundTruthState.data.intervals.map((gt, idx) => {
                        const hasDetectionOverlap =
                          scoreState.data.intervals.some(
                            (iv) =>
                              iv.start_idx <= gt.end_idx &&
                              iv.end_idx >= gt.start_idx
                          );
                        return (
                          <article
                            key={`${gt.start_idx}-${gt.end_idx}-${idx}`}
                            role="listitem"
                            className="interval-card"
                          >
                            <div className="interval-card-head">
                              <div className="interval-card-title-group">
                                <span className="interval-card-index mono">
                                  Reference #{idx + 1}
                                </span>
                                <span className="interval-card-range mono">
                                  [{gt.start_idx}, {gt.end_idx}]
                                </span>
                                <span className="interval-card-duration mono">
                                  {gt.end_idx - gt.start_idx + 1} steps
                                </span>
                              </div>
                              <span
                                className={`badge mono ${
                                  hasDetectionOverlap
                                    ? "badge--gt"
                                    : "badge--warning"
                                }`}
                              >
                                {hasDetectionOverlap
                                  ? "Overlapped"
                                  : "Missed"}
                              </span>
                            </div>
                            {gt.anomaly_class ? (
                              <p className="muted-note mono">
                                Class: {gt.anomaly_class}
                              </p>
                            ) : null}
                          </article>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <p className="muted-note">No ground truth loaded.</p>
                )}
              </section>
            </div>
          </>
        ) : null}

        {mode === "single" && investigationState.status !== "idle" ? (
          <IntervalInvestigationPanel
            panelRef={investigationPanelRef}
            state={investigationState}
            totalIntervals={
              investigationOrigin === "replay"
                ? replayState.status === "ready"
                  ? replayState.data.finalized_intervals.length
                  : undefined
                : scoreState.status === "ready"
                  ? scoreState.data.intervals.length
                  : undefined
            }
            channelGroundTruthIntervals={
              telemetrySource === "dataset" &&
              groundTruthState.status === "ready" &&
              groundTruthState.data.available
                ? groundTruthState.data.intervals
                : undefined
            }
            contextBeforeSteps={contextBeforeSteps}
            contextAfterSteps={contextAfterSteps}
            topKChannels={topKChannels}
            includeGroundTruth={
              telemetrySource === "dataset" &&
              includeGroundTruthInInvestigation
            }
            selectedFeatures={selectedFeatures}
            onToggleFeatureIndex={toggleFeature}
            onSelectInterval={(idx) =>
              void runInvestigation(idx, investigationOrigin ?? "score")
            }
            onChangeContextBefore={setContextBeforeSteps}
            onChangeContextAfter={setContextAfterSteps}
            onChangeTopK={setTopKChannels}
            onChangeIncludeGroundTruth={setIncludeGroundTruthInInvestigation}
            onRefresh={() => {
              if (investigationState.intervalIndex !== null) {
                void runInvestigation(
                  investigationState.intervalIndex,
                  investigationOrigin ?? "score"
                );
              }
            }}
            onClose={resetInvestigation}
          />
        ) : null}
      </div>
    </>
  );
}
