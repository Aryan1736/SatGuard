interface EvaluationSummaryCardProps {
  summary: Record<string, unknown> | null;
}

const METRIC_LABELS: Record<string, string> = {
  precision: "Precision",
  recall: "Recall",
  f1: "F1 Score",
  false_alarm_rate: "False Alarm Rate",
  false_alarms_per_1k_steps: "False Alarms / 1k Steps",
  event_recall: "Event Recall",
  event_precision: "Event Precision",
  false_alarm_events_per_1k_steps: "FA Events / 1k Steps",
  mean_detection_delay: "Mean Detection Delay",
  total_events: "Total Events",
  detected_events: "Detected Events",
  pred_events: "Predicted Events",
  false_alarm_events: "False Alarm Events",
  tp: "True Positives (TP)",
  fp: "False Positives (FP)",
  tn: "True Negatives (TN)",
  fn: "False Negatives (FN)",
  n_channels: "Evaluated Channels",
  total_timesteps: "Total Timesteps",
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatMetricValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "—";
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return String(value);
    }
    if (Number.isInteger(value)) {
      return value.toLocaleString();
    }
    return value.toFixed(4);
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (typeof value === "string") {
    return value;
  }
  return JSON.stringify(value);
}

function formatLabel(key: string): string {
  return METRIC_LABELS[key] ?? key;
}

export function EvaluationSummaryCard({ summary }: EvaluationSummaryCardProps) {
  if (!summary) {
    return (
      <section className="card" aria-labelledby="eval-summary-heading">
        <h2 id="eval-summary-heading" className="card-title">
          Evaluation Summary
        </h2>
        <p className="muted-note">
          No evaluation summary present in{" "}
          <code className="mono">run_summary.json</code>.
        </p>
      </section>
    );
  }

  const micro = isPlainObject(summary.micro) ? summary.micro : null;
  const macro = isPlainObject(summary.macro) ? summary.macro : null;

  const scalarEntries = Object.entries(summary).filter(
    ([key, val]) => key !== "micro" && key !== "macro" && !isPlainObject(val)
  );
  const extraObjectEntries = Object.entries(summary).filter(
    ([key, val]) => key !== "micro" && key !== "macro" && isPlainObject(val)
  );

  const metricKeys: string[] = [];
  if (micro) {
    for (const key of Object.keys(micro)) {
      if (!metricKeys.includes(key)) {
        metricKeys.push(key);
      }
    }
  }
  if (macro) {
    for (const key of Object.keys(macro)) {
      if (!metricKeys.includes(key)) {
        metricKeys.push(key);
      }
    }
  }

  return (
    <section className="card" aria-labelledby="eval-summary-heading">
      <div className="card-header">
        <div>
          <h2 id="eval-summary-heading" className="card-title">
            Evaluation Summary
          </h2>
          <p className="card-subtitle">
            Aggregated held-out metrics recorded in{" "}
            <code className="mono">run_summary.json</code>.
          </p>
        </div>
      </div>

      {scalarEntries.length > 0 ? (
        <div className="kv-grid">
          {scalarEntries.map(([key, val]) => (
            <div key={key} className="kv-item">
              <span className="kv-label">{formatLabel(key)}</span>
              <span className="kv-value mono">{formatMetricValue(val)}</span>
            </div>
          ))}
        </div>
      ) : null}

      {metricKeys.length > 0 ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Metric</th>
                {micro ? <th>Micro</th> : null}
                {macro ? <th>Macro</th> : null}
              </tr>
            </thead>
            <tbody>
              {metricKeys.map((key) => (
                <tr key={key}>
                  <td>{formatLabel(key)}</td>
                  {micro ? (
                    <td className="mono">{formatMetricValue(micro[key])}</td>
                  ) : null}
                  {macro ? (
                    <td className="mono">{formatMetricValue(macro[key])}</td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {extraObjectEntries.map(([sectionKey, sectionVal]) => (
        <div key={sectionKey}>
          <div className="kv-label" style={{ marginBottom: "8px" }}>
            {sectionKey}
          </div>
          <div className="kv-grid">
            {Object.entries(sectionVal as Record<string, unknown>).map(
              ([k, v]) => (
                <div key={k} className="kv-item">
                  <span className="kv-label">{formatLabel(k)}</span>
                  <span className="kv-value mono">{formatMetricValue(v)}</span>
                </div>
              )
            )}
          </div>
        </div>
      ))}

      <details className="raw-details">
        <summary className="muted-note">Raw evaluation_summary JSON</summary>
        <pre className="raw-json">{JSON.stringify(summary, null, 2)}</pre>
      </details>
    </section>
  );
}
