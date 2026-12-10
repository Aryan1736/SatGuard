import { useMemo, useState } from "react";
import type {
  LeaderboardEntrySchema,
  LeaderboardSectionSchema,
} from "../../api/types";
import {
  formatResearchInt,
  formatResearchMetric,
} from "../../utils/researchCatalog";
import { Button, Panel, StateNotice, StatusBadge } from "../ui";

interface EvaluationComparisonSectionProps {
  leaderboard: LeaderboardSectionSchema | null;
  loading: boolean;
  errorMessage: string | null;
}

function MetricComparisonSvg({
  entries,
  benchmark,
}: {
  entries: LeaderboardEntrySchema[];
  benchmark: string;
}) {
  const validEntries = entries.filter(
    (e) =>
      typeof e.micro_f1 === "number" || typeof e.micro_event_recall === "number"
  );

  if (validEntries.length === 0) {
    return (
      <StateNotice
        tone="neutral"
        title="No Metric Chart Data"
        message="No finite Micro F1 or Event Recall values are recorded for this benchmark."
      />
    );
  }

  const rowHeight = 36;
  const topPad = 24;
  const leftPad = 112;
  const rightPad = 52;
  const chartW = 360;
  const svgW = leftPad + chartW + rightPad;
  const svgH = topPad + validEntries.length * rowHeight + 28;

  return (
    <div className="research-chart-card">
      <h3 className="research-chart-title">
        Micro F1 vs. Event Recall ({benchmark})
      </h3>
      <p className="research-chart-caption">
        Pointwise Micro F1 (grey, 0–1) compared with Event Recall (vermilion,
        0–1). Source: <code className="mono">leaderboard.json</code>.
      </p>
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="research-svg"
        role="img"
        aria-label={`Micro F1 and Event Recall comparison chart for ${benchmark}`}
      >
        {/* Grid ticks */}
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const x = leftPad + tick * chartW;
          return (
            <g key={tick}>
              <line
                x1={x}
                y1={topPad - 4}
                x2={x}
                y2={svgH - 22}
                stroke="#27272F"
                strokeWidth="1"
              />
              <text
                x={x}
                y={svgH - 6}
                textAnchor="middle"
                fill="#8A8A96"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {tick.toFixed(2)}
              </text>
            </g>
          );
        })}

        {validEntries.map((entry, idx) => {
          const y = topPad + idx * rowHeight;
          const f1 = entry.micro_f1;
          const er = entry.micro_event_recall;
          const f1W = typeof f1 === "number" ? Math.max(0, Math.min(1, f1)) * chartW : 0;
          const erW = typeof er === "number" ? Math.max(0, Math.min(1, er)) * chartW : 0;

          return (
            <g key={entry.name}>
              <text
                x={leftPad - 8}
                y={y + 15}
                textAnchor="end"
                fill="#F4F4F6"
                fontSize="11"
                fontFamily="var(--font-mono)"
              >
                {entry.name}
              </text>

              {/* Micro F1 bar */}
              <rect
                x={leftPad}
                y={y + 3}
                width={f1W}
                height={10}
                fill="#A1A1AA"
                rx="1"
              />
              <text
                x={leftPad + f1W + 5}
                y={y + 11}
                fill="#A1A1AA"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {typeof f1 === "number" ? f1.toFixed(3) : "Unavailable"}
              </text>

              {/* Event Recall bar */}
              <rect
                x={leftPad}
                y={y + 16}
                width={erW}
                height={10}
                fill="#F25C38"
                rx="1"
              />
              <text
                x={leftPad + erW + 5}
                y={y + 24}
                fill="#F25C38"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {typeof er === "number" ? er.toFixed(3) : "Unavailable"}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function FalseAlarmDelaySvg({
  entries,
  benchmark,
}: {
  entries: LeaderboardEntrySchema[];
  benchmark: string;
}) {
  const validEntries = entries.filter(
    (e) =>
      typeof e.micro_fa_events_per_1k_steps === "number" &&
      typeof e.micro_mean_detection_delay === "number"
  );

  if (validEntries.length === 0) {
    return (
      <StateNotice
        tone="neutral"
        title="No Delay / False-Alarm Chart Data"
        message="False-alarm event rate or mean detection delay is unavailable for this benchmark."
      />
    );
  }

  const maxFa = Math.max(
    0.5,
    ...validEntries.map((e) => e.micro_fa_events_per_1k_steps ?? 0)
  );
  const maxDelay = Math.max(
    20,
    ...validEntries.map((e) => e.micro_mean_detection_delay ?? 0)
  );

  const leftPad = 54;
  const rightPad = 24;
  const topPad = 20;
  const bottomPad = 38;
  const plotW = 380;
  const plotH = 190;
  const svgW = leftPad + plotW + rightPad;
  const svgH = topPad + plotH + bottomPad;

  return (
    <div className="research-chart-card">
      <h3 className="research-chart-title">
        False-Alarm Events vs. Mean Detection Delay ({benchmark})
      </h3>
      <p className="research-chart-caption">
        Lower-left is lower false-alarm burden and faster detection. X: FA
        events / 1k steps; Y: mean detection delay (steps).
      </p>
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="research-svg"
        role="img"
        aria-label={`False alarm events per 1k steps versus mean detection delay for ${benchmark}`}
      >
        {/* Axes */}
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

        {/* Y axis labels */}
        {[0, 0.5, 1].map((frac) => {
          const val = maxDelay * frac;
          const y = topPad + plotH - frac * plotH;
          return (
            <g key={`y-${frac}`}>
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
                {Math.round(val)}
              </text>
            </g>
          );
        })}

        {/* X axis labels */}
        {[0, 0.5, 1].map((frac) => {
          const val = maxFa * frac;
          const x = leftPad + frac * plotW;
          return (
            <text
              key={`x-${frac}`}
              x={x}
              y={topPad + plotH + 14}
              textAnchor="middle"
              fill="#8A8A96"
              fontSize="10"
              fontFamily="var(--font-mono)"
            >
              {val.toFixed(2)}
            </text>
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
          FA Events / 1k Steps
        </text>

        {validEntries.map((entry) => {
          const fa = entry.micro_fa_events_per_1k_steps ?? 0;
          const delay = entry.micro_mean_detection_delay ?? 0;
          const cx = leftPad + (fa / maxFa) * plotW;
          const cy = topPad + plotH - (delay / maxDelay) * plotH;
          const isMismatch = entry.protocol_compatible === false;

          return (
            <g key={entry.name}>
              <circle
                cx={cx}
                cy={cy}
                r={5}
                fill={isMismatch ? "#F59E0B" : "#F25C38"}
                stroke="#050506"
                strokeWidth="1.5"
              />
              <text
                x={Math.min(cx + 8, leftPad + plotW - 45)}
                y={Math.max(cy - 6, topPad + 10)}
                fill="#F4F4F6"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {entry.name}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function EvaluationComparisonSection({
  leaderboard,
  loading,
  errorMessage,
}: EvaluationComparisonSectionProps) {
  const benchmarks = useMemo(() => {
    if (!leaderboard?.entries.length) return [];
    return Array.from(new Set(leaderboard.entries.map((e) => e.benchmark)));
  }, [leaderboard]);

  const [selectedBenchmark, setSelectedBenchmark] = useState<string>("SMAP");

  const activeBenchmark = benchmarks.includes(selectedBenchmark)
    ? selectedBenchmark
    : (benchmarks[0] ?? "SMAP");

  const activeEntries = useMemo(() => {
    if (!leaderboard?.entries.length) return [];
    return leaderboard.entries.filter((e) => e.benchmark === activeBenchmark);
  }, [leaderboard, activeBenchmark]);

  const protocolMismatches = useMemo(
    () =>
      activeEntries.filter(
        (e) =>
          e.protocol_compatible === false || e.protocol_mismatches.length > 0
      ),
    [activeEntries]
  );

  return (
    <Panel
      title="Evaluation & Model Comparison"
      subtitle="Held-out benchmark results grouped by dataset. Pointwise and event-level metrics are reported separately; incompatible benchmarks are never pooled."
      ariaLabelledBy="evaluation-comparison-heading"
    >
      {errorMessage ? (
        <StateNotice
          tone="error"
          title="Evaluation Artifacts Unavailable"
          message={errorMessage}
        />
      ) : loading ? (
        <StateNotice
          tone="neutral"
          title="Loading Evaluation Artifacts"
          message="Reading recorded leaderboard and evaluation metrics..."
        />
      ) : !leaderboard || !leaderboard.available ? (
        <StateNotice
          tone="warn"
          title="Recorded Leaderboard Unavailable"
          message={
            leaderboard?.unavailable_reason ??
            "No leaderboard artifact was found on the backend."
          }
        />
      ) : (
        <>
          <div className="research-tab-row" role="tablist" aria-label="Benchmark dataset">
            {benchmarks.map((bm) => (
              <Button
                key={bm}
                size="sm"
                variant={bm === activeBenchmark ? "primary" : "default"}
                role="tab"
                aria-selected={bm === activeBenchmark}
                onClick={() => setSelectedBenchmark(bm)}
              >
                {bm} Benchmark
              </Button>
            ))}
          </div>

          {protocolMismatches.length > 0 ? (
            <div style={{ marginBottom: "var(--space-3)" }}>
              <StateNotice
                tone="warn"
                title="Protocol Compatibility Notice"
                message={`Some ${activeBenchmark} runs differ in time_agg (e.g. mean vs. max) or excluded_channels metadata. Compare metrics alongside protocol notes rather than treating this table as a single unqualified winner ranking.`}
              />
            </div>
          ) : null}

          <div className="research-table-wrap">
            <table className="research-table">
              <thead>
                <tr>
                  <th>Run</th>
                  <th>Model</th>
                  <th>Agg</th>
                  <th className="num">Channels</th>
                  <th className="num">Micro P</th>
                  <th className="num">Micro R</th>
                  <th className="num">Micro F1</th>
                  <th className="num">FAR</th>
                  <th className="num">Event Recall</th>
                  <th className="num">Event Prec.</th>
                  <th className="num">FA Ev / 1k</th>
                  <th className="num">Mean Delay</th>
                  <th className="num">Zero-Det</th>
                  <th>Protocol</th>
                </tr>
              </thead>
              <tbody>
                {activeEntries.map((entry) => (
                  <tr key={`${entry.benchmark}-${entry.name}`}>
                    <td className="mono">{entry.name}</td>
                    <td className="mono">{entry.model_type}</td>
                    <td className="mono">{entry.time_agg ?? "Unavailable"}</td>
                    <td className="num mono">
                      {formatResearchInt(entry.n_channels)}
                    </td>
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
                      {formatResearchMetric(entry.micro_event_recall)}
                      {entry.detected_events !== null &&
                      entry.detected_events !== undefined &&
                      entry.total_events !== null &&
                      entry.total_events !== undefined
                        ? ` (${entry.detected_events}/${entry.total_events})`
                        : ""}
                    </td>
                    <td className="num mono">
                      {formatResearchMetric(entry.micro_event_precision)}
                    </td>
                    <td className="num mono">
                      {formatResearchMetric(entry.micro_fa_events_per_1k_steps)}
                    </td>
                    <td className="num mono">
                      {formatResearchMetric(entry.micro_mean_detection_delay, 1)}
                    </td>
                    <td className="num mono">
                      {entry.zero_detection_channels !== null &&
                      entry.zero_detection_channels !== undefined
                        ? `${entry.zero_detection_channels}/${entry.n_channels}`
                        : "Unavailable"}
                    </td>
                    <td>
                      {entry.protocol_compatible === false ? (
                        <StatusBadge tone="warn">
                          {entry.protocol_mismatches.join("; ") || "Mismatch"}
                        </StatusBadge>
                      ) : entry.protocol_compatible === true ? (
                        <StatusBadge tone="ok">Compatible</StatusBadge>
                      ) : (
                        <StatusBadge tone="neutral">Unknown</StatusBadge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="research-charts-grid">
            <MetricComparisonSvg
              entries={activeEntries}
              benchmark={activeBenchmark}
            />
            <FalseAlarmDelaySvg
              entries={activeEntries}
              benchmark={activeBenchmark}
            />
          </div>

          <div style={{ marginTop: "var(--space-4)" }}>
            <StateNotice
              tone="neutral"
              title="Metrics Not Computed in Current Pipeline"
              message="Point-adjusted metrics (PA-F1) and threshold-free ranking curves (ROC-AUC / PR-AUC) are not calculated or stored in src/satguard/evaluation/metrics.py or run artifacts. They are intentionally shown as unavailable rather than estimated."
            />
          </div>
        </>
      )}
    </Panel>
  );
}
