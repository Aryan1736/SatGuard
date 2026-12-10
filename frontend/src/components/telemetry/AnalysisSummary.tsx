import { useMemo } from "react";
import type {
  GroundTruthIntervalSchema,
  RunMetadataResponse,
  ScoreResponse,
} from "../../api/types";
import {
  computeChannelGroundTruthBreakdown,
  computeScoreSummaryStats,
} from "../../utils/intervalOverlap";

interface AnalysisSummaryProps {
  score: ScoreResponse;
  telemetrySource: "dataset" | "upload";
  datasetLabel?: string | null;
  groundTruthAvailable?: boolean;
  groundTruthIntervals?: GroundTruthIntervalSchema[];
  groundTruthUnavailableReason?: string | null;
  runMetadata?: RunMetadataResponse | null;
}

function formatScoreValue(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }
  const abs = Math.abs(value);
  if (abs >= 1e5 || (value !== 0 && abs < 1e-3)) {
    return value.toExponential(2);
  }
  return value.toFixed(4);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatEvalMetric(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }
  return value.toFixed(4);
}

export function AnalysisSummary({
  score,
  telemetrySource,
  datasetLabel = null,
  groundTruthAvailable = false,
  groundTruthIntervals = [],
  groundTruthUnavailableReason = null,
  runMetadata = null,
}: AnalysisSummaryProps) {
  const intervalCount = score.intervals.length;

  const scoreStats = useMemo(
    () =>
      computeScoreSummaryStats(
        score.timestep_scores,
        score.timestep_predictions
      ),
    [score.timestep_scores, score.timestep_predictions]
  );

  const gtBreakdown = useMemo(() => {
    if (telemetrySource !== "dataset" || !groundTruthAvailable) {
      return null;
    }
    return computeChannelGroundTruthBreakdown(
      score.intervals,
      groundTruthIntervals
    );
  }, [
    telemetrySource,
    groundTruthAvailable,
    score.intervals,
    groundTruthIntervals,
  ]);

  const evalMicroMetrics = useMemo(() => {
    const summary = runMetadata?.evaluation_summary;
    if (!summary || !isPlainObject(summary.micro)) {
      return null;
    }
    const micro = summary.micro;
    const items: Array<{ label: string; value: string }> = [];
    const candidates: Array<[string, string]> = [
      ["f1", "Run F1"],
      ["precision", "Run Precision"],
      ["recall", "Run Recall"],
      ["event_recall", "Event Recall"],
      ["false_alarm_rate", "False Alarm Rate"],
      ["mean_detection_delay", "Mean Delay"],
    ];
    for (const [key, label] of candidates) {
      const formatted = formatEvalMetric(micro[key]);
      if (formatted !== null) {
        items.push({ label, value: formatted });
      }
    }
    return items.length > 0 ? items : null;
  }, [runMetadata]);

  const datasetDisplay =
    telemetrySource === "upload"
      ? "Custom Upload"
      : datasetLabel ||
        runMetadata?.dataset.subset ||
        runMetadata?.dataset.dataset_name ||
        "SMAP/MSL";

  return (
    <section
      className={`card wf-results-overview${intervalCount === 0 ? " wf-results-overview--clear" : ""}`}
      role="status"
      aria-label="Analysis complete"
    >
      <div className="wf-results-banner">
        <div>
          <p className="wf-step-kicker">
            STEP 5 · ANALYSIS COMPLETE ·{" "}
            {intervalCount === 0
              ? "NO THRESHOLD EXCEEDANCES"
              : `${intervalCount} DETECTED ${intervalCount === 1 ? "INTERVAL" : "INTERVALS"}`}
          </p>
          <h2 className="card-title">
            {intervalCount === 0
              ? "No anomalous intervals detected"
              : `${intervalCount} anomalous ${intervalCount === 1 ? "interval" : "intervals"} detected`}
          </h2>
          <p className="alert-body" style={{ marginTop: "6px" }}>
            Scored <code className="mono">{score.n_timesteps}</code> timesteps on{" "}
            <code className="mono">{score.channel_id}</code> ({datasetDisplay}) using{" "}
            <code className="mono">{score.run_id}</code> (threshold{" "}
            <code className="mono">{score.threshold.toFixed(4)}</code>).{" "}
            {intervalCount > 0
              ? "Review the score timeline below, select any interval to inspect channel evidence, or export intervals as CSV/JSON."
              : "Zero detections is a valid outcome: all windows remained below the saved validation threshold. This does not confirm physical fault absence."}
            {telemetrySource === "upload"
              ? " Ground-truth reference labels are not applicable to custom uploaded telemetry."
              : ""}
          </p>
        </div>
        <span
          className={`badge mono ${
            intervalCount === 0 ? "badge--ok" : "badge--anomaly"
          }`}
        >
          {intervalCount === 0
            ? "Within Threshold"
            : `${intervalCount} Flagged`}
        </span>
      </div>

      <dl className="wf-summary-strip" aria-label="Results overview metrics">
        <div>
          <dt>Dataset &amp; Channel</dt>
          <dd className="mono">
            {datasetDisplay} · {score.channel_id}
          </dd>
          <dd className="wf-helper-text mono">
            {score.n_timesteps.toLocaleString()} steps ·{" "}
            {score.n_windows.toLocaleString()} windows
          </dd>
        </div>
        <div>
          <dt>Model &amp; Run</dt>
          <dd className="mono">{score.run_id}</dd>
          <dd className="wf-helper-text mono">{score.model_type}</dd>
        </div>
        <div>
          <dt>Detected Intervals</dt>
          <dd className="mono">{intervalCount}</dd>
          <dd className="wf-helper-text mono">
            {scoreStats.anomalousSteps.toLocaleString()} steps (
            {scoreStats.anomalousPct.toFixed(1)}%) above threshold
          </dd>
        </div>
        <div>
          <dt>Score vs. Threshold</dt>
          <dd className="mono">
            Peak {formatScoreValue(scoreStats.peakScore)} · Mean{" "}
            {formatScoreValue(scoreStats.meanScore)}
          </dd>
          <dd className="wf-helper-text mono">
            Threshold {score.threshold.toFixed(4)} ({score.threshold_method})
          </dd>
        </div>
        <div>
          <dt>Ground Truth (Eval Ref)</dt>
          <dd className="mono">
            {telemetrySource === "upload"
              ? "Not applicable"
              : groundTruthAvailable
                ? `${groundTruthIntervals.length} labeled ${groundTruthIntervals.length === 1 ? "interval" : "intervals"}`
                : "Unavailable"}
          </dd>
          <dd className="wf-helper-text">
            {telemetrySource === "upload"
              ? "Custom uploads have no benchmark labels"
              : gtBreakdown
                ? `${gtBreakdown.matchedDetectedCount} overlapping · ${gtBreakdown.missedGroundTruthIntervals.length} missed`
                : (groundTruthUnavailableReason ??
                  "Missing labels are never treated as normal telemetry")}
          </dd>
        </div>
      </dl>

      {evalMicroMetrics ? (
        <div
          className="wf-eval-context"
          aria-label="Run-level held-out evaluation benchmark"
        >
          <span className="ov-kv-label">
            Saved Run Benchmark (run_summary.json · held-out split, not
            single-channel)
          </span>
          <div className="wf-eval-chips">
            {evalMicroMetrics.map((m) => (
              <span key={m.label} className="wf-eval-chip mono">
                {m.label}: <strong>{m.value}</strong>
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <p className="wf-helper-text" style={{ marginTop: "10px" }}>
        Research note: Anomaly scores indicate unusual temporal patterns relative
        to training data. They are not failure probabilities and do not establish
        physical fault root causes.
      </p>
    </section>
  );
}
