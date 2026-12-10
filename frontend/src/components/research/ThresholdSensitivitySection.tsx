import { useMemo, useState } from "react";
import type {
  ThresholdSensitivityEntrySchema,
  ThresholdSensitivitySectionSchema,
} from "../../api/types";
import {
  formatResearchInt,
  formatResearchMetric,
} from "../../utils/researchCatalog";
import { Button, Panel, StateNotice } from "../ui";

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

  const leftPad = 50;
  const rightPad = 44;
  const topPad = 24;
  const bottomPad = 48;
  const plotW = 376;
  const plotH = 160;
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
    <div className="research-chart-card" style={{ marginTop: "var(--space-4)" }}>
      <h3 className="research-chart-title">
        Threshold Sensitivity Curve — {runName} (SMAP 52 Channels)
      </h3>
      <p className="research-chart-caption">
        Validation-selected threshold rule vs. held-out test Micro F1 (grey) and
        Event Recall (vermilion). No retraining was performed; thresholds were
        computed on validation scores only.
      </p>
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="research-svg"
        role="img"
        aria-label={`Threshold sensitivity chart for ${runName}`}
      >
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
                x={leftPad - 6}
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

        <polyline
          fill="none"
          stroke="#A1A1AA"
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
              <circle cx={x} cy={yF1} r={3.5} fill="#A1A1AA" />
              <circle cx={x} cy={yEr} r={3.5} fill="#F25C38" />
              <text
                x={x}
                y={topPad + plotH + 16}
                textAnchor="middle"
                fill="#8A8A96"
                fontSize="9"
                fontFamily="var(--font-mono)"
              >
                {entry.threshold_label}
              </text>
            </g>
          );
        })}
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

  return (
    <Panel
      title="Threshold Sensitivity"
      subtitle="Validation-selected threshold sweep (quantile vs. mean_std) evaluated on held-out SMAP test telemetry without retraining."
      ariaLabelledBy="threshold-sensitivity-heading"
    >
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
          message="Reading sensitivity_aggregate.csv..."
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
        <>
          <div className="research-tab-row" role="tablist" aria-label="Sensitivity run">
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
                      {formatResearchMetric(entry.micro_fa_events_per_1k_steps)}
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

          <SensitivityTradeoffSvg entries={activeEntries} runName={activeRun} />
        </>
      )}
    </Panel>
  );
}
