import { useMemo, useState } from "react";
import type {
  ThresholdSensitivityEntrySchema,
  ThresholdSensitivitySectionSchema,
} from "../../api/types";
import {
  formatResearchInt,
  formatResearchMetric,
} from "../../utils/researchCatalog";
import { Button, StateNotice } from "../ui";

interface ThresholdSensitivitySectionProps {
  sensitivity: ThresholdSensitivitySectionSchema | null;
  loading: boolean;
  errorMessage: string | null;
}

function SensitivityTradeoffSvg({
  entries,
  runName,
}: {
  entries: ThresholdSensitivityEntrySchema[];
  runName: string;
}) {
  const valid = entries.filter(
    (e) =>
      typeof e.micro_f1 === "number" &&
      typeof e.micro_event_recall === "number" &&
      typeof e.micro_fa_events_per_1k_steps === "number"
  );

  if (valid.length === 0) {
    return null;
  }

  const leftPad = 56;
  const rightPad = 28;
  const topPad = 20;
  const bottomPad = 48;
  const plotW = 436;
  const plotH = 162;
  const svgW = leftPad + plotW + rightPad;
  const svgH = topPad + plotH + bottomPad;

  const stepX = valid.length > 1 ? plotW / (valid.length - 1) : plotW / 2;

  const f1Points = valid
    .map((e, i) => {
      const x = leftPad + (valid.length > 1 ? i * stepX : plotW / 2);
      const y = topPad + plotH - (e.micro_f1 ?? 0) * plotH;
      return `${x},${y}`;
    })
    .join(" ");

  const erPoints = valid
    .map((e, i) => {
      const x = leftPad + (valid.length > 1 ? i * stepX : plotW / 2);
      const y = topPad + plotH - (e.micro_event_recall ?? 0) * plotH;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <div className="research-chart-card">
      <div className="research-chart-head">
        <div>
          <h3 className="research-chart-title">
            Threshold Sensitivity Curve — {runName} (SMAP 52 Channels)
          </h3>
          <p className="research-chart-caption">
            Validation-selected threshold rule vs. held-out test Micro F1 and
            Event Recall without retraining.
          </p>
        </div>
        <div className="research-chart-legend" aria-label="Chart legend">
          <span className="research-legend-item">
            <span
              className="research-legend-swatch"
              style={{ backgroundColor: "#94A3B8" }}
            />
            Micro F1
          </span>
          <span className="research-legend-item">
            <span
              className="research-legend-swatch"
              style={{ backgroundColor: "#F25C38" }}
            />
            Event Recall
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="research-svg"
        role="img"
        aria-label={`Threshold sensitivity chart for ${runName}`}
      >
        <line
          x1={leftPad}
          y1={topPad}
          x2={leftPad}
          y2={topPad + plotH}
          stroke="#3A3A46"
          strokeWidth="1"
        />
        <line
          x1={leftPad}
          y1={topPad + plotH}
          x2={leftPad + plotW}
          y2={topPad + plotH}
          stroke="#3A3A46"
          strokeWidth="1"
        />

        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const y = topPad + plotH - tick * plotH;
          return (
            <g key={tick}>
              <line
                x1={leftPad}
                y1={y}
                x2={leftPad + plotW}
                y2={y}
                stroke="#1E1E24"
                strokeWidth="1"
              />
              <text
                x={leftPad - 8}
                y={y + 3}
                textAnchor="end"
                fill="#8A8A96"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {tick.toFixed(2)}
              </text>
            </g>
          );
        })}

        <text
          x={14}
          y={topPad + plotH / 2}
          textAnchor="middle"
          fill="#8A8A96"
          fontSize="10"
          fontFamily="var(--font-mono)"
          transform={`rotate(-90 14 ${topPad + plotH / 2})`}
        >
          Score (0–1)
        </text>

        <polyline
          fill="none"
          stroke="#94A3B8"
          strokeWidth="2"
          points={f1Points}
        />
        <polyline
          fill="none"
          stroke="#F25C38"
          strokeWidth="2"
          points={erPoints}
        />

        {valid.map((entry, idx) => {
          const x = leftPad + (valid.length > 1 ? idx * stepX : plotW / 2);
          const yF1 = topPad + plotH - (entry.micro_f1 ?? 0) * plotH;
          const yEr = topPad + plotH - (entry.micro_event_recall ?? 0) * plotH;
          return (
            <g key={entry.threshold_label}>
              <title>
                {`${entry.threshold_label} — Micro F1: ${formatResearchMetric(entry.micro_f1)}, Event Recall: ${formatResearchMetric(entry.micro_event_recall)}, FA/1k: ${formatResearchMetric(entry.micro_fa_events_per_1k_steps)}`}
              </title>
              <circle cx={x} cy={yF1} r={4} fill="#94A3B8" />
              <circle cx={x} cy={yEr} r={4} fill="#F25C38" />
              <text
                x={x}
                y={topPad + plotH + 16}
                textAnchor="middle"
                fill="#8A8A96"
                fontSize="9.5"
                fontFamily="var(--font-mono)"
              >
                {entry.threshold_label}
              </text>
            </g>
          );
        })}

        <text
          x={leftPad + plotW / 2}
          y={svgH - 4}
          textAnchor="middle"
          fill="#8A8A96"
          fontSize="10"
          fontFamily="var(--font-mono)"
        >
          Validation Threshold Rule
        </text>
      </svg>
    </div>
  );
}

export function ThresholdSensitivitySection({
  sensitivity,
  loading,
  errorMessage,
}: ThresholdSensitivitySectionProps) {
  const runNames = useMemo(() => {
    if (!sensitivity?.entries.length) return [];
    return Array.from(new Set(sensitivity.entries.map((e) => e.run_name)));
  }, [sensitivity]);

  const [selectedRun, setSelectedRun] = useState<string>("E1");
  const activeRun = runNames.includes(selectedRun)
    ? selectedRun
    : (runNames[0] ?? "E1");

  const activeEntries = useMemo(() => {
    if (!sensitivity?.entries.length) return [];
    return sensitivity.entries.filter((e) => e.run_name === activeRun);
  }, [sensitivity, activeRun]);

  const summary = useMemo(() => {
    const withF1 = activeEntries.filter(
      (e): e is ThresholdSensitivityEntrySchema & { micro_f1: number } =>
        typeof e.micro_f1 === "number"
    );
    const withEr = activeEntries.filter(
      (
        e
      ): e is ThresholdSensitivityEntrySchema & { micro_event_recall: number } =>
        typeof e.micro_event_recall === "number"
    );
    const withFa = activeEntries.filter(
      (
        e
      ): e is ThresholdSensitivityEntrySchema & {
        micro_fa_events_per_1k_steps: number;
      } => typeof e.micro_fa_events_per_1k_steps === "number"
    );

    const bestF1 =
      withF1.length > 0
        ? withF1.reduce((a, b) => (b.micro_f1 > a.micro_f1 ? b : a))
        : null;
    const bestEr =
      withEr.length > 0
        ? withEr.reduce((a, b) =>
            b.micro_event_recall > a.micro_event_recall ? b : a
          )
        : null;
    const lowestFa =
      withFa.length > 0
        ? withFa.reduce((a, b) =>
            b.micro_fa_events_per_1k_steps < a.micro_fa_events_per_1k_steps
              ? b
              : a
          )
        : null;

    return { bestF1, bestEr, lowestFa };
  }, [activeEntries]);

  return (
    <section
      className="research-section"
      aria-labelledby="threshold-sensitivity-heading"
    >
      <div className="research-section-header">
        <h2
          id="threshold-sensitivity-heading"
          className="research-section-title"
        >
          Threshold Sensitivity
        </h2>
        <p className="research-section-subtitle">
          How changing the validation-selected threshold rule (quantile vs.
          mean + k·std) shifts precision, recall, and false alarms on held-out
          SMAP telemetry without retraining the model.
        </p>
      </div>

      {errorMessage ? (
        <StateNotice
          tone="error"
          title="Threshold Sensitivity Unavailable"
          message={errorMessage}
        />
      ) : loading ? (
        <StateNotice
          tone="neutral"
          title="Loading Threshold Sensitivity"
          message="Reading threshold sensitivity sweep results..."
        />
      ) : !sensitivity || !sensitivity.available ? (
        <StateNotice
          tone="warn"
          title="No Threshold-Sensitivity Artifact Found"
          message={
            sensitivity?.unavailable_reason ??
            "Threshold-sensitivity experiments have not been recorded. Run python -m satguard.training.sensitivity --config configs/threshold_sensitivity.yaml to generate them."
          }
        />
      ) : (
        <div className="research-eval-stack">
          <div className="research-eval-toolbar">
            <div
              className="research-tab-row"
              role="tablist"
              aria-label="Sensitivity run"
            >
              {runNames.map((name) => (
                <Button
                  key={name}
                  size="sm"
                  variant={name === activeRun ? "primary" : "default"}
                  role="tab"
                  aria-selected={name === activeRun}
                  onClick={() => setSelectedRun(name)}
                >
                  {name}
                </Button>
              ))}
            </div>
            <span className="research-eval-count mono">
              {activeEntries.length} threshold rules
            </span>
          </div>

          <div className="research-metric-trio">
            <div className="research-metric-card">
              <span className="research-kpi-label">Peak Micro F1</span>
              <span className="research-kpi-value mono">
                {summary.bestF1
                  ? formatResearchMetric(summary.bestF1.micro_f1)
                  : "Unavailable"}
              </span>
              <span className="research-kpi-meta mono">
                {summary.bestF1 ? summary.bestF1.threshold_label : "—"}
              </span>
            </div>

            <div className="research-metric-card">
              <span className="research-kpi-label">Peak Event Recall</span>
              <span className="research-kpi-value mono">
                {summary.bestEr
                  ? formatResearchMetric(summary.bestEr.micro_event_recall)
                  : "Unavailable"}
              </span>
              <span className="research-kpi-meta mono">
                {summary.bestEr ? summary.bestEr.threshold_label : "—"}
              </span>
            </div>

            <div className="research-metric-card">
              <span className="research-kpi-label">Lowest FA / 1k Steps</span>
              <span className="research-kpi-value mono">
                {summary.lowestFa
                  ? formatResearchMetric(
                      summary.lowestFa.micro_fa_events_per_1k_steps
                    )
                  : "Unavailable"}
              </span>
              <span className="research-kpi-meta mono">
                {summary.lowestFa ? summary.lowestFa.threshold_label : "—"}
              </span>
            </div>
          </div>

          <SensitivityTradeoffSvg
            entries={activeEntries}
            runName={activeRun}
          />

          <details className="research-disclosure">
            <summary className="research-disclosure-summary">
              <span>Detailed Threshold Results ({activeRun})</span>
              <span className="research-disclosure-meta mono">
                {activeEntries.length} rules
              </span>
            </summary>
            <div className="research-disclosure-body research-disclosure-body--flush">
              <div className="research-table-wrap">
                <table className="research-table">
                  <thead>
                    <tr>
                      <th>Threshold Rule</th>
                      <th>Method</th>
                      <th className="num">Micro P</th>
                      <th className="num">Micro R</th>
                      <th className="num">Micro F1</th>
                      <th className="num">FAR</th>
                      <th className="num">Event Recall</th>
                      <th className="num">FA Ev / 1k</th>
                      <th className="num">Mean Delay</th>
                      <th className="num">Zero-Det</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeEntries.map((entry) => (
                      <tr key={`${entry.run_name}-${entry.threshold_label}`}>
                        <td className="mono">{entry.threshold_label}</td>
                        <td className="mono">{entry.threshold_method}</td>
                        <td className="num mono">
                          {formatResearchMetric(entry.micro_precision)}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(entry.micro_recall)}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(entry.micro_f1)}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(entry.micro_far)}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(entry.micro_event_recall)} (
                          {formatResearchInt(entry.detected_events)}/
                          {formatResearchInt(entry.total_events)})
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(
                            entry.micro_fa_events_per_1k_steps
                          )}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(entry.mean_detection_delay, 1)}
                        </td>
                        <td className="num mono">
                          {entry.zero_detection_channel_count !== null &&
                          entry.zero_detection_channel_count !== undefined
                            ? `${entry.zero_detection_channel_count}/${entry.n_channels}`
                            : "Unavailable"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </details>
        </div>
      )}
    </section>
  );
}
