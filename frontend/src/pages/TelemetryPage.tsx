import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ApiError, apiClient } from "../api/client";
import type {
  DatasetChannelsResponse,
  DatasetGroundTruthResponse,
  DatasetTelemetryResponse,
  RunMetadataResponse,
  ScoreResponse,
} from "../api/types";
import { LandingNavbar } from "../components/landing/LandingNavbar";
import { SiteFooter } from "../components/landing/SiteFooter";
import { StarfieldCanvas } from "../components/landing/StarfieldCanvas";
import { ScoreTimelineChart } from "../components/telemetry/ScoreTimelineChart";
import type { HealthStatusState } from "../hooks/useHealthStatus";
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

type LoadState<T> =
  | { status: "idle"; data: null; error: null }
  | { status: "loading"; data: null; error: null }
  | { status: "ready"; data: T; error: null }
  | { status: "error"; data: null; error: ApiError };

function formatScore(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e5 || (value !== 0 && abs < 1e-3)) {
    return value.toExponential(2);
  }
  return value.toFixed(4);
}

function formatTopFeatures(channelScores: number[] | null | undefined): string {
  if (!channelScores || channelScores.length === 0) {
    return "Unavailable for this model";
  }
  return channelScores
    .map((score, idx) => ({ idx, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((item) => `f${item.idx}: ${formatScore(item.score)}`)
    .join(", ");
}

export function TelemetryPage({ health }: TelemetryPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlRun = searchParams.get("run") ?? "";
  const urlChannel = searchParams.get("channel") ?? "";

  const availableRuns =
    health.status === "ready" ? health.data.available_runs : [];

  const [includedOnly, setIncludedOnly] = useState(false);
  const [channelsState, setChannelsState] = useState<
    LoadState<DatasetChannelsResponse>
  >({ status: "loading", data: null, error: null });
  const [channelsNonce, setChannelsNonce] = useState(0);

  const selectedRunId =
    urlRun || (availableRuns.length > 0 ? availableRuns[0] : "");

  const [runMetaState, setRunMetaState] = useState<
    LoadState<RunMetadataResponse>
  >({ status: "idle", data: null, error: null });

  const [mergeGapSteps, setMergeGapSteps] = useState<number>(0);
  const [minIntervalSteps, setMinIntervalSteps] = useState<number>(1);
  const [featureIndex, setFeatureIndex] = useState<number>(0);

  const [telemetryState, setTelemetryState] = useState<
    LoadState<DatasetTelemetryResponse>
  >({ status: "idle", data: null, error: null });
  const [groundTruthState, setGroundTruthState] = useState<
    LoadState<DatasetGroundTruthResponse>
  >({ status: "idle", data: null, error: null });
  const [scoreState, setScoreState] = useState<LoadState<ScoreResponse>>({
    status: "idle",
    data: null,
    error: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    setChannelsState({ status: "loading", data: null, error: null });

    apiClient
      .getDatasetChannels({ includedOnly }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setChannelsState({ status: "ready", data, error: null });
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
            : new ApiError("Failed to load dataset channels.", "network", {
                cause: err,
              });
        setChannelsState({ status: "error", data: null, error: apiError });
      });

    return () => controller.abort();
  }, [includedOnly, channelsNonce]);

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

  const channelsList =
    channelsState.status === "ready" ? channelsState.data.channels : [];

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

  const updateSelection = useCallback(
    (nextRun: string, nextChannel: string) => {
      const next: Record<string, string> = {};
      if (nextRun) next.run = nextRun;
      if (nextChannel) next.channel = nextChannel;
      setSearchParams(next);
    },
    [setSearchParams]
  );

  const runScoring = useCallback(async () => {
    if (!selectedRunId || !selectedChannelId) {
      return;
    }

    setTelemetryState({ status: "loading", data: null, error: null });
    setGroundTruthState({ status: "loading", data: null, error: null });
    setScoreState({ status: "loading", data: null, error: null });
    setFeatureIndex(0);

    try {
      const [telemetryRes, groundTruthRes] = await Promise.all([
        apiClient.getChannelTelemetry(selectedChannelId),
        apiClient
          .getChannelGroundTruth(selectedChannelId)
          .catch((err) => err as unknown),
      ]);

      setTelemetryState({ status: "ready", data: telemetryRes, error: null });

      if (groundTruthRes instanceof Error) {
        const gtError =
          groundTruthRes instanceof ApiError
            ? groundTruthRes
            : new ApiError("Failed to load ground truth.", "network", {
                cause: groundTruthRes,
              });
        setGroundTruthState({ status: "error", data: null, error: gtError });
      } else {
        setGroundTruthState({
          status: "ready",
          data: groundTruthRes as DatasetGroundTruthResponse,
          error: null,
        });
      }

      const scored = await apiClient.scoreChannel({
        run_id: selectedRunId,
        channel_id: selectedChannelId,
        telemetry: telemetryRes.telemetry,
        merge_gap_steps: Math.max(0, Math.floor(mergeGapSteps)),
        min_interval_steps: Math.max(1, Math.floor(minIntervalSteps)),
      });

      setScoreState({ status: "ready", data: scored, error: null });
    } catch (err) {
      const apiError =
        err instanceof ApiError
          ? err
          : new ApiError("Scoring request failed.", "network", { cause: err });
      if (telemetryState.status !== "ready") {
        setTelemetryState((prev) =>
          prev.status === "ready"
            ? prev
            : { status: "error", data: null, error: apiError }
        );
      }
      setScoreState({ status: "error", data: null, error: apiError });
    }
  }, [
    selectedRunId,
    selectedChannelId,
    mergeGapSteps,
    minIntervalSteps,
    telemetryState.status,
  ]);

  const featureSeries = useMemo(() => {
    if (telemetryState.status !== "ready") {
      return undefined;
    }
    const safeIdx = Math.min(
      Math.max(0, featureIndex),
      telemetryState.data.n_features - 1
    );
    return telemetryState.data.telemetry.map((row) => row[safeIdx] ?? 0);
  }, [telemetryState, featureIndex]);

  const channelTrainedInRun =
    runMetaState.status === "ready" && selectedChannelId
      ? runMetaState.data.channel_ids.includes(selectedChannelId)
      : true;

  return (
    <div className="ts-landing-root">
      <StarfieldCanvas />
      <div className="ts-landing-content">
        <LandingNavbar mode="workspace" />

        <main className="ts-overview-main">
          <div className="ts-container">
            <header className="ov-page-header">
              <p className="ts-kicker">CONSOLE · HELD-OUT TELEMETRY SCORING</p>
              <h1 className="ov-page-title">Telemetry &amp; Scoring</h1>
              <p className="ov-page-description">
                Load held-out SMAP/MSL channel telemetry, run{" "}
                <code className="mono">POST /score</code> against a saved
                experiment artifact, and compare model detections with reference
                ground truth.
              </p>
            </header>

            <div className="runs-stack">
              <section className="card" aria-labelledby="scoring-controls-heading">
        <div className="card-header">
          <div>
            <h2 id="scoring-controls-heading" className="card-title">
              Scoring Configuration
            </h2>
            <p className="card-subtitle">
              Thresholds are fixed to each run&apos;s saved validation threshold
              and cannot be overridden via <code className="mono">POST /score</code>.
            </p>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={includedOnly}
              onChange={(event) => setIncludedOnly(event.target.checked)}
            />
            Included channels only
          </label>
        </div>

        {channelsState.status === "error" ? (
          <div className="alert alert--error" role="alert">
            <div className="alert-title">Unable to load dataset channels</div>
            <p className="alert-body">{channelsState.error.message}</p>
            <div>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => setChannelsNonce((n) => n + 1)}
              >
                Retry
              </button>
            </div>
          </div>
        ) : null}

        <div className="controls-grid">
          <div className="field">
            <label htmlFor="telemetry-run-select" className="field-label">
              Experiment Run
            </label>
            <select
              id="telemetry-run-select"
              className="field-select mono"
              value={selectedRunId}
              disabled={availableRuns.length === 0}
              onChange={(event) =>
                updateSelection(event.target.value, selectedChannelId)
              }
            >
              {availableRuns.length === 0 ? (
                <option value="">No runs available</option>
              ) : null}
              {availableRuns.map((runId) => (
                <option key={runId} value={runId}>
                  {runId}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="telemetry-channel-select" className="field-label">
              Dataset Channel
            </label>
            <select
              id="telemetry-channel-select"
              className="field-select mono"
              value={selectedChannelId}
              disabled={channelsList.length === 0}
              onChange={(event) =>
                updateSelection(selectedRunId, event.target.value)
              }
            >
              {channelsList.length === 0 ? (
                <option value="">
                  {channelsState.status === "loading"
                    ? "Loading channels..."
                    : "No channels available"}
                </option>
              ) : null}
              {channelsList.map((ch) => (
                <option key={ch.channel_id} value={ch.channel_id}>
                  {ch.channel_id}
                  {ch.spacecraft ? ` (${ch.spacecraft})` : ""}
                  {!ch.included ? " [excluded]" : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="merge-gap-input" className="field-label">
              Merge Gap Steps (&ge; 0)
            </label>
            <input
              id="merge-gap-input"
              type="number"
              min={0}
              step={1}
              className="field-input mono"
              value={mergeGapSteps}
              onChange={(event) =>
                setMergeGapSteps(Math.max(0, Number(event.target.value) || 0))
              }
            />
          </div>

          <div className="field">
            <label htmlFor="min-interval-input" className="field-label">
              Min Interval Steps (&ge; 1)
            </label>
            <input
              id="min-interval-input"
              type="number"
              min={1}
              step={1}
              className="field-input mono"
              value={minIntervalSteps}
              onChange={(event) =>
                setMinIntervalSteps(Math.max(1, Number(event.target.value) || 1))
              }
            />
          </div>

          <div className="field">
            <button
              type="button"
              className="btn btn--primary"
              disabled={
                !selectedRunId ||
                !selectedChannelId ||
                scoreState.status === "loading"
              }
              onClick={() => void runScoring()}
            >
              {scoreState.status === "loading"
                ? "Scoring..."
                : "Score Channel"}
            </button>
          </div>
        </div>

        {!channelTrainedInRun ? (
          <div className="alert alert--warn">
            <div className="alert-title">Channel not in selected run</div>
            <p className="alert-body">
              Channel <code className="mono">{selectedChannelId}</code> is not
              listed in <code className="mono">{selectedRunId}</code>&apos;s{" "}
              <code className="mono">channel_ids</code>. Scoring this
              combination may fail if the selected run has no saved artifact for
              this channel.
            </p>
          </div>
        ) : null}
      </section>

      {scoreState.status === "loading" ? (
        <section className="card" role="status">
          <div className="alert">
            <div className="alert-title">Running inference...</div>
            <p className="alert-body">
              Fetching telemetry for <code className="mono">{selectedChannelId}</code>{" "}
              and scoring with <code className="mono">{selectedRunId}</code>.
            </p>
          </div>
        </section>
      ) : null}

      {scoreState.status === "error" ? (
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

      {scoreState.status === "ready" ? (
        <>
          <section className="ov-summary-grid" aria-label="Scoring summary">
            <div className="ov-summary-cell">
              <span className="ov-kv-label">Model Type</span>
              <span className="ov-summary-value mono">
                {scoreState.data.model_type}
              </span>
              <span className="ov-summary-meta mono">
                {scoreState.data.run_id} / {scoreState.data.channel_id}
              </span>
            </div>
            <div className="ov-summary-cell">
              <span className="ov-kv-label">Saved Threshold</span>
              <span className="ov-summary-value mono">
                {scoreState.data.threshold.toFixed(4)}
              </span>
              <span className="ov-summary-meta mono">
                Method: {scoreState.data.threshold_method}
              </span>
            </div>
            <div className="ov-summary-cell">
              <span className="ov-kv-label">Model-Detected Intervals</span>
              <span className="ov-summary-value mono">
                {scoreState.data.intervals.length}
              </span>
              <span className="ov-summary-meta mono">
                {scoreState.data.n_timesteps} steps · {scoreState.data.n_windows}{" "}
                windows
              </span>
            </div>
            <div className="ov-summary-cell">
              <span className="ov-kv-label">Ground-Truth Intervals</span>
              <span className="ov-summary-value mono">
                {groundTruthState.status === "ready"
                  ? groundTruthState.data.available
                    ? groundTruthState.data.intervals.length
                    : "Unavailable"
                  : "—"}
              </span>
              <span className="ov-summary-meta">
                Reference labels only (not model detections)
              </span>
            </div>
          </section>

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
              {telemetryState.status === "ready" &&
              telemetryState.data.n_features > 1 ? (
                <div className="field" style={{ minWidth: "150px" }}>
                  <label htmlFor="feature-select" className="field-label">
                    Telemetry Feature
                  </label>
                  <select
                    id="feature-select"
                    className="field-select mono"
                    value={featureIndex}
                    onChange={(event) =>
                      setFeatureIndex(Number(event.target.value) || 0)
                    }
                  >
                    {Array.from(
                      { length: telemetryState.data.n_features },
                      (_, idx) => (
                        <option key={idx} value={idx}>
                          Feature {idx}
                        </option>
                      )
                    )}
                  </select>
                </div>
              ) : null}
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
              telemetryFeatureSeries={featureSeries}
              featureIndex={featureIndex}
            />
          </section>

          <div className="ov-bottom-grid">
            <section className="card" aria-labelledby="model-intervals-heading">
              <h2 id="model-intervals-heading" className="card-title">
                Model-Detected Intervals ({scoreState.data.intervals.length})
              </h2>
              {scoreState.data.intervals.length === 0 ? (
                <p className="muted-note">
                  No intervals exceeded threshold{" "}
                  <code className="mono">
                    {scoreState.data.threshold.toFixed(4)}
                  </code>
                  .
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Range</th>
                        <th>Steps</th>
                        <th>Max Score</th>
                        <th>Mean Score</th>
                        <th>Top Features</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scoreState.data.intervals.map((iv, idx) => (
                        <tr key={`${iv.start_idx}-${iv.end_idx}-${idx}`}>
                          <td className="mono">
                            [{iv.start_idx}, {iv.end_idx}]
                          </td>
                          <td className="mono">{iv.duration_steps}</td>
                          <td className="mono">{formatScore(iv.max_score)}</td>
                          <td className="mono">{formatScore(iv.mean_score)}</td>
                          <td className="mono">
                            {formatTopFeatures(iv.channel_scores)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="card" aria-labelledby="gt-intervals-heading">
              <h2 id="gt-intervals-heading" className="card-title">
                Ground-Truth Intervals (Reference Labels)
              </h2>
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
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Range</th>
                        <th>Steps</th>
                        <th>Anomaly Class</th>
                      </tr>
                    </thead>
                    <tbody>
                      {groundTruthState.data.intervals.map((gt, idx) => (
                        <tr key={`${gt.start_idx}-${gt.end_idx}-${idx}`}>
                          <td className="mono">
                            [{gt.start_idx}, {gt.end_idx}]
                          </td>
                          <td className="mono">
                            {gt.end_idx - gt.start_idx + 1}
                          </td>
                          <td className="mono">{gt.anomaly_class ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted-note">No ground truth loaded.</p>
              )}
            </section>
          </div>
        </>
      ) : null}
            </div>
          </div>
        </main>

        <SiteFooter />
      </div>
    </div>
  );
}
