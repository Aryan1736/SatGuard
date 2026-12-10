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

const METRIC_EXPLANATIONS: Record<string, string> = {
  f1: "Harmonic mean of precision and recall across timesteps.",
  precision: "Share of flagged timesteps that fall inside labeled anomalies.",
  recall: "Share of labeled anomalous timesteps detected by the model.",
  false_alarm_rate: "Fraction of normal timesteps flagged above threshold.",
  false_alarm_events_per_1k_steps:
    "False-alarm events per 1,000 normal timesteps.",
  mean_detection_delay:
    "Average timesteps elapsed between anomaly onset and first detection.",
  event_recall:
    "Fraction of distinct labeled anomaly events caught as whole intervals.",
};

const EVENT_METRIC_KEYS = new Set([
  "event_recall",
  "event_precision",
  "false_alarm_events_per_1k_steps",
  "mean_detection_delay",
  "total_events",
  "detected_events",
  "pred_events",
  "false_alarm_events",
]);

const CONFUSION_MATRIX_KEYS = new Set(["tp", "fp", "tn", "fn"]);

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

function renderMetricTable(
  keys: string[],
  micro: Record<string, unknown> | null,
  macro: Record<string, unknown> | null
) {
  if (keys.length === 0) return null;
  return (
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
          {keys.map((key) => (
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
  );
}

export function EvaluationSummaryCard({ summary }: EvaluationSummaryCardProps) {
  if (!summary) {
    return (
      <section className="card" aria-labelledby="eval-summary-heading">
        <h2 id="eval-summary-heading" className="card-title">
          Evaluation Summary
        </h2>
        <p className="muted-note">
          No evaluation summary recorded for this experiment run.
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
      if (!metricKeys.includes(key)) metricKeys.push(key);
    }
  }
  if (macro) {
    for (const key of Object.keys(macro)) {
      if (!metricKeys.includes(key)) metricKeys.push(key);
    }
  }

  const primaryKeys = ["f1", "precision", "recall"].filter((k) =>
    metricKeys.includes(k)
  );
  const operationalKeys = [
    metricKeys.includes("false_alarm_events_per_1k_steps")
      ? "false_alarm_events_per_1k_steps"
      : "false_alarm_rate",
    "mean_detection_delay",
    "event_recall",
  ].filter((k) => metricKeys.includes(k));

  const detailedPerformanceKeys = metricKeys.filter(
    (k) => !EVENT_METRIC_KEYS.has(k) && !CONFUSION_MATRIX_KEYS.has(k)
  );
  const eventKeys = metricKeys.filter((k) => EVENT_METRIC_KEYS.has(k));
  const confusionKeys = metricKeys.filter((k) => CONFUSION_MATRIX_KEYS.has(k));

  const renderHighlightCard = (key: string) => {
    const microVal = micro ? micro[key] : undefined;
    const macroVal = macro ? macro[key] : undefined;
    const hasMicro = microVal !== undefined && microVal !== null;
    const hasMacro = macroVal !== undefined && macroVal !== null;
    const mainVal = hasMicro ? microVal : macroVal;
    const explanation = METRIC_EXPLANATIONS[key];

    return (
      <div
        key={key}
        className="eval-metric-card"
        title={explanation}
      >
        <div className="eval-metric-head">
          <span className="kv-label">{formatLabel(key)}</span>
          {hasMicro ? (
            <span className="eval-scope-tag mono">
              {hasMacro ? "Micro" : "Micro"}
            </span>
          ) : hasMacro ? (
            <span className="eval-scope-tag mono">Macro</span>
          ) : null}
        </div>
        <div className="eval-metric-value mono">
          {formatMetricValue(mainVal)}
        </div>
        {hasMicro && hasMacro ? (
          <div className="eval-metric-sub mono">
            Macro: {formatMetricValue(macroVal)}
          </div>
        ) : null}
        {explanation ? (
          <p className="eval-metric-desc">{explanation}</p>
        ) : null}
      </div>
    );
  };

  return (
    <section className="card" aria-labelledby="eval-summary-heading">
      <div className="card-header">
        <div>
          <h2 id="eval-summary-heading" className="card-title">
            Evaluation Summary
          </h2>
          <p className="card-subtitle">
            Held-out benchmark performance recorded for this experiment.
          </p>
        </div>
      </div>

      {primaryKeys.length > 0 ? (
        <div className="eval-group">
          <div className="eval-group-label mono">Primary Performance</div>
          <div className="eval-cards-grid">
            {primaryKeys.map(renderHighlightCard)}
          </div>
        </div>
      ) : null}

      {operationalKeys.length > 0 ? (
        <div className="eval-group">
          <div className="eval-group-label mono">Operational Performance</div>
          <div className="eval-cards-grid">
            {operationalKeys.map(renderHighlightCard)}
          </div>
        </div>
      ) : null}

      <div className="eval-disclosures">
        {detailedPerformanceKeys.length > 0 ||
        scalarEntries.length > 0 ||
        extraObjectEntries.length > 0 ? (
          <details className="wf-details-disclosure">
            <summary>Detailed Performance Metrics</summary>
            <div className="eval-disclosure-body">
              {scalarEntries.length > 0 ? (
                <div className="kv-grid">
                  {scalarEntries.map(([key, val]) => (
                    <div key={key} className="kv-item">
                      <span className="kv-label">{formatLabel(key)}</span>
                      <span className="kv-value mono">
                        {formatMetricValue(val)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
              {renderMetricTable(detailedPerformanceKeys, micro, macro)}
              {extraObjectEntries.map(([sectionKey, sectionVal]) => (
                <div key={sectionKey}>
                  <div className="kv-label" style={{ marginBottom: "8px" }}>
                    {sectionKey}
                  </div>
                  <div className="kv-grid">
                    {Object.entries(
                      sectionVal as Record<string, unknown>
                    ).map(([k, v]) => (
                      <div key={k} className="kv-item">
                        <span className="kv-label">{formatLabel(k)}</span>
                        <span className="kv-value mono">
                          {formatMetricValue(v)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </details>
        ) : null}

        {eventKeys.length > 0 ? (
          <details className="wf-details-disclosure">
            <summary>Event Detection Metrics</summary>
            <div className="eval-disclosure-body">
              {renderMetricTable(eventKeys, micro, macro)}
            </div>
          </details>
        ) : null}

        {confusionKeys.length > 0 ? (
          <details className="wf-details-disclosure">
            <summary>Confusion Matrix (TP, FP, TN, FN)</summary>
            <div className="eval-disclosure-body">
              {renderMetricTable(confusionKeys, micro, macro)}
            </div>
          </details>
        ) : null}

        <details className="raw-details">
          <summary className="muted-note">
            Technical Data · Raw evaluation_summary JSON
          </summary>
          <pre className="raw-json">{JSON.stringify(summary, null, 2)}</pre>
        </details>
      </div>
    </section>
  );
}
