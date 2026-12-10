import { useMemo } from "react";
import type { ApiError } from "../../api/client";
import type {
  DatasetGroundTruthResponse,
  ScoreResponse,
} from "../../api/types";
import {
  computeChannelGroundTruthBreakdown,
  computeScoreSummaryStats,
} from "../../utils/intervalOverlap";
import { IntervalsTableCard } from "./IntervalsTableCard";
import {
  ScoreTimelineChart,
  type TelemetrySeriesItem,
} from "./ScoreTimelineChart";

export type ComparisonLoadState<T> =
  | { status: "idle"; data: null; error: null }
  | { status: "loading"; data: null; error: null }
  | { status: "ready"; data: T; error: null }
  | { status: "error"; data: null; error: ApiError };

interface RunComparisonViewProps {
  runAId: string;
  runBId: string;
  runAState: ComparisonLoadState<ScoreResponse>;
  runBState: ComparisonLoadState<ScoreResponse>;
  groundTruthState: ComparisonLoadState<DatasetGroundTruthResponse>;
  telemetrySeriesList: TelemetrySeriesItem[];
  normalizeTelemetry: boolean;
  featureNames?: string[] | null;
}

function formatScore(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }
  const abs = Math.abs(value);
  if (abs >= 1e5 || (value !== 0 && abs < 1e-3)) {
    return value.toExponential(2);
  }
  return value.toFixed(4);
}

function RunPanelStatus({
  label,
  runId,
  state,
}: {
  label: string;
  runId: string;
  state: ComparisonLoadState<ScoreResponse>;
}) {
  if (state.status === "loading") {
    return (
      <section className="card" role="status">
        <div className="alert">
          <div className="alert-title">
            {label}: Scoring <code className="mono">{runId}</code>...
          </div>
        </div>
      </section>
    );
  }
  if (state.status === "error") {
    return (
      <section className="card" role="alert">
        <div className="alert alert--error">
          <div className="alert-title">
            {label} (<code className="mono">{runId}</code>) failed
          </div>
          <p className="alert-body">{state.error.message}</p>
        </div>
      </section>
    );
  }
  return null;
}

export function RunComparisonView({
  runAId,
  runBId,
  runAState,
  runBState,
  groundTruthState,
  telemetrySeriesList,
  normalizeTelemetry,
  featureNames = null,
}: RunComparisonViewProps) {
  const gtAvailable =
    groundTruthState.status === "ready" && groundTruthState.data.available;
  const gtIntervals = gtAvailable ? groundTruthState.data.intervals : [];

  const alignment = useMemo(() => {
    if (runAState.status !== "ready" || runBState.status !== "ready") {
      return null;
    }
    const a = runAState.data;
    const b = runBState.data;
    if (a.n_timesteps !== b.n_timesteps || a.channel_id !== b.channel_id) {
      return {
        compatible: false as const,
        reason: `Incompatible scoring outputs: ${a.run_id} (${a.channel_id}, ${a.n_timesteps} steps) vs ${b.run_id} (${b.channel_id}, ${b.n_timesteps} steps).`,
      };
    }

    let agreed = 0;
    let bothAnomalous = 0;
    let onlyA = 0;
    let onlyB = 0;
    for (let i = 0; i < a.n_timesteps; i += 1) {
      const pa = Boolean(a.timestep_predictions[i]);
      const pb = Boolean(b.timestep_predictions[i]);
      if (pa === pb) agreed += 1;
      if (pa && pb) bothAnomalous += 1;
      else if (pa && !pb) onlyA += 1;
      else if (!pa && pb) onlyB += 1;
    }
    const agreementPct =
      a.n_timesteps > 0 ? (agreed / a.n_timesteps) * 100 : 100;

    const statsA = computeScoreSummaryStats(
      a.timestep_scores,
      a.timestep_predictions
    );
    const statsB = computeScoreSummaryStats(
      b.timestep_scores,
      b.timestep_predictions
    );

    const gtA = gtAvailable
      ? computeChannelGroundTruthBreakdown(a.intervals, gtIntervals)
      : null;
    const gtB = gtAvailable
      ? computeChannelGroundTruthBreakdown(b.intervals, gtIntervals)
      : null;

    return {
      compatible: true as const,
      nTimesteps: a.n_timesteps,
      agreementPct,
      bothAnomalous,
      onlyA,
      onlyB,
      statsA,
      statsB,
      gtA,
      gtB,
      intervalDelta: a.intervals.length - b.intervals.length,
    };
  }, [runAState, runBState, gtAvailable, gtIntervals]);

  if (runAState.status === "idle" && runBState.status === "idle") {
    return null;
  }

  return (
    <div className="runs-stack">
      {alignment && !alignment.compatible ? (
        <div className="alert alert--error" role="alert">
          <div className="alert-title">Incompatible Comparison</div>
          <p className="alert-body">{alignment.reason}</p>
        </div>
      ) : null}

      {alignment && alignment.compatible && runAState.data && runBState.data ? (
        <section className="card" aria-label="Aligned run comparison summary">
          <div className="card-header">
            <div>
              <p className="wf-step-kicker">MODEL COMPARISON SUMMARY</p>
              <h2 className="card-title">
                {runAState.data.run_id} vs. {runBState.data.run_id}
              </h2>
              <p className="card-subtitle">
                Side-by-side comparison on{" "}
                <code className="mono">{runAState.data.channel_id}</code> (
                {alignment.nTimesteps.toLocaleString()} timesteps). Model
                agreement does not establish correctness or confirm a fault.
              </p>
            </div>
          </div>

          <section
            className="ov-summary-grid"
            aria-label="Comparison agreement metrics"
          >
            <div className="ov-summary-cell">
              <span className="ov-kv-label">Run A Intervals</span>
              <span className="ov-summary-value mono">
                {runAState.data.intervals.length}
              </span>
              <span className="ov-summary-meta mono">
                {runAId} ({runAState.data.model_type})
              </span>
            </div>
            <div className="ov-summary-cell">
              <span className="ov-kv-label">Run B Intervals</span>
              <span className="ov-summary-value mono">
                {runBState.data.intervals.length}
              </span>
              <span className="ov-summary-meta mono">
                {runBId} ({runBState.data.model_type})
              </span>
            </div>
            <div className="ov-summary-cell">
              <span className="ov-kv-label">Timestep Agreement</span>
              <span className="ov-summary-value mono">
                {alignment.agreementPct.toFixed(1)}%
              </span>
              <span className="ov-summary-meta mono">
                Aligned over {alignment.nTimesteps} steps (Δ intervals:{" "}
                {alignment.intervalDelta > 0
                  ? `+${alignment.intervalDelta}`
                  : alignment.intervalDelta}
                )
              </span>
            </div>
            <div className="ov-summary-cell">
              <span className="ov-kv-label">Anomalous Overlap</span>
              <span className="ov-summary-value mono">
                {alignment.bothAnomalous} steps
              </span>
              <span className="ov-summary-meta mono">
                A-only: {alignment.onlyA} · B-only: {alignment.onlyB}
              </span>
            </div>
          </section>

          <div className="table-wrap" style={{ marginTop: "14px" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Metric</th>
                  <th>Run A ({runAState.data.run_id})</th>
                  <th>Run B ({runBState.data.run_id})</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Model Type</td>
                  <td className="mono">{runAState.data.model_type}</td>
                  <td className="mono">{runBState.data.model_type}</td>
                </tr>
                <tr>
                  <td>Threshold (Method)</td>
                  <td className="mono">
                    {runAState.data.threshold.toFixed(4)} (
                    {runAState.data.threshold_method})
                  </td>
                  <td className="mono">
                    {runBState.data.threshold.toFixed(4)} (
                    {runBState.data.threshold_method})
                  </td>
                </tr>
                <tr>
                  <td>Peak / Mean Score</td>
                  <td className="mono">
                    {formatScore(alignment.statsA.peakScore)} /{" "}
                    {formatScore(alignment.statsA.meanScore)}
                  </td>
                  <td className="mono">
                    {formatScore(alignment.statsB.peakScore)} /{" "}
                    {formatScore(alignment.statsB.meanScore)}
                  </td>
                </tr>
                <tr>
                  <td>Anomalous Steps</td>
                  <td className="mono">
                    {alignment.statsA.anomalousSteps} (
                    {alignment.statsA.anomalousPct.toFixed(1)}%)
                  </td>
                  <td className="mono">
                    {alignment.statsB.anomalousSteps} (
                    {alignment.statsB.anomalousPct.toFixed(1)}%)
                  </td>
                </tr>
                <tr>
                  <td>Ground-Truth Reference</td>
                  <td className="mono">
                    {alignment.gtA
                      ? `${alignment.gtA.matchedDetectedCount} overlap · ${alignment.gtA.unmatchedDetectedCount} no overlap · ${alignment.gtA.missedGroundTruthIntervals.length} missed`
                      : "Unavailable"}
                  </td>
                  <td className="mono">
                    {alignment.gtB
                      ? `${alignment.gtB.matchedDetectedCount} overlap · ${alignment.gtB.unmatchedDetectedCount} no overlap · ${alignment.gtB.missedGroundTruthIntervals.length} missed`
                      : "Unavailable"}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <div className="compare-grid">
        <div className="compare-column">
          <RunPanelStatus label="Run A" runId={runAId} state={runAState} />
          {runAState.status === "ready" ? (
            <>
              <section className="card" aria-label={`Run A timeline: ${runAId}`}>
                <div className="card-header">
                  <div>
                    <h3 className="card-title">
                      Run A · <code className="mono">{runAState.data.run_id}</code>
                    </h3>
                    <p className="card-subtitle mono">
                      {runAState.data.model_type} · threshold{" "}
                      {runAState.data.threshold.toFixed(4)} (
                      {runAState.data.threshold_method})
                    </p>
                  </div>
                </div>
                <ScoreTimelineChart
                  timestepScores={runAState.data.timestep_scores}
                  threshold={runAState.data.threshold}
                  modelIntervals={runAState.data.intervals}
                  groundTruthIntervals={gtIntervals}
                  groundTruthAvailable={gtAvailable}
                  telemetrySeriesList={telemetrySeriesList}
                  normalizeTelemetry={normalizeTelemetry}
                />
              </section>
              <IntervalsTableCard
                score={runAState.data}
                title={`Run A Intervals (${runAState.data.intervals.length})`}
                headingId="run-a-intervals-heading"
                featureNames={featureNames}
                groundTruthIntervals={gtIntervals}
                groundTruthAvailable={gtAvailable}
              />
            </>
          ) : null}
        </div>

        <div className="compare-column">
          <RunPanelStatus label="Run B" runId={runBId} state={runBState} />
          {runBState.status === "ready" ? (
            <>
              <section className="card" aria-label={`Run B timeline: ${runBId}`}>
                <div className="card-header">
                  <div>
                    <h3 className="card-title">
                      Run B · <code className="mono">{runBState.data.run_id}</code>
                    </h3>
                    <p className="card-subtitle mono">
                      {runBState.data.model_type} · threshold{" "}
                      {runBState.data.threshold.toFixed(4)} (
                      {runBState.data.threshold_method})
                    </p>
                  </div>
                </div>
                <ScoreTimelineChart
                  timestepScores={runBState.data.timestep_scores}
                  threshold={runBState.data.threshold}
                  modelIntervals={runBState.data.intervals}
                  groundTruthIntervals={gtIntervals}
                  groundTruthAvailable={gtAvailable}
                  telemetrySeriesList={telemetrySeriesList}
                  normalizeTelemetry={normalizeTelemetry}
                />
              </section>
              <IntervalsTableCard
                score={runBState.data}
                title={`Run B Intervals (${runBState.data.intervals.length})`}
                headingId="run-b-intervals-heading"
                featureNames={featureNames}
                groundTruthIntervals={gtIntervals}
                groundTruthAvailable={gtAvailable}
              />
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
