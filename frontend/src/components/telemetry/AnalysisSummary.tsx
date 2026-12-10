import type { ScoreResponse } from "../../api/types";

interface AnalysisSummaryProps {
  score: ScoreResponse;
  telemetrySource: "dataset" | "upload";
}

export function AnalysisSummary({ score, telemetrySource }: AnalysisSummaryProps) {
  const intervalCount = score.intervals.length;

  return (
    <section
      className="alert wf-completion-banner"
      role="status"
      aria-label="Analysis complete"
    >
      <div className="alert-title">
        STEP 5 · ANALYSIS COMPLETE —{" "}
        {intervalCount === 0
          ? "No anomalous intervals detected"
          : `${intervalCount} anomalous ${intervalCount === 1 ? "interval" : "intervals"} detected`}
      </div>
      <p className="alert-body">
        Scored <code className="mono">{score.n_timesteps}</code> timesteps on{" "}
        <code className="mono">{score.channel_id}</code> using{" "}
        <code className="mono">{score.run_id}</code> (threshold{" "}
        <code className="mono">{score.threshold.toFixed(4)}</code>).{" "}
        {intervalCount > 0
          ? "Inspect the timeline below, click Investigate on any interval for channel evidence, or export intervals as CSV/JSON."
          : "All windows remained below the saved validation threshold. Note that anomaly scores do not prove physical fault absence or presence."}
        {telemetrySource === "upload"
          ? " Ground-truth reference labels are not applicable to custom uploaded telemetry."
          : ""}
      </p>
    </section>
  );
}
