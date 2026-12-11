import { useMemo, useState } from "react";
import type {
  LeaderboardEntrySchema,
  LeaderboardSectionSchema,
} from "../../api/types";
import {
  formatResearchInt,
  formatResearchMetric,
  getModelColor,
} from "../../utils/researchCatalog";
import { Button, StateNotice, StatusBadge } from "../ui";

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

  const rowHeight = 38;
  const topPad = 16;
  const leftPad = 112;
  const rightPad = 56;
  const chartW = 330;
  const svgW = leftPad + chartW + rightPad;
  const svgH = Math.max(210, topPad + validEntries.length * rowHeight + 30);

  return (
    <div className="research-chart-card">
      <div className="research-chart-head">
        <div>
          <h3 className="research-chart-title">
            Micro F1 vs. Event Recall ({benchmark})
          </h3>
          <p className="research-chart-caption">
            Pointwise Micro F1 compared against event-level recall (0–1 scale).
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
        aria-label={`Micro F1 and Event Recall comparison chart for ${benchmark}`}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const x = leftPad + tick * chartW;
          return (
            <g key={tick}>
              <line
                x1={x}
                y1={topPad - 4}
                x2={x}
                y2={svgH - 22}
                stroke="#1E1E24"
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
          const f1W =
            typeof f1 === "number" ? Math.max(0, Math.min(1, f1)) * chartW : 0;
          const erW =
            typeof er === "number" ? Math.max(0, Math.min(1, er)) * chartW : 0;
          const modelColor = getModelColor(entry.model_type);

          return (
            <g key={entry.name} className="research-svg-row">
              <title>
                {`${entry.name} (${entry.model_type}) — Micro F1: ${formatResearchMetric(f1)}, Event Recall: ${formatResearchMetric(er)}`}
              </title>
              <circle cx={10} cy={y + 13} r={4} fill={modelColor} />
              <text
                x={leftPad - 10}
                y={y + 17}
                textAnchor="end"
                fill="#F4F4F6"
                fontSize="11"
                fontFamily="var(--font-mono)"
              >
                {entry.name}
              </text>

              <rect
                x={leftPad}
                y={y + 3}
                width={f1W}
                height={10}
                fill="#94A3B8"
                rx="2"
              />
              <text
                x={leftPad + f1W + 6}
                y={y + 12}
                fill="#CBD5E1"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {typeof f1 === "number" ? f1.toFixed(3) : "Unavailable"}
              </text>

              <rect
                x={leftPad}
                y={y + 17}
                width={erW}
                height={10}
                fill="#F25C38"
                rx="2"
              />
              <text
                x={leftPad + erW + 6}
                y={y + 26}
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

  const leftPad = 56;
  const rightPad = 24;
  const topPad = 20;
  const bottomPad = 42;
  const plotW = 418;
  const plotH = 168;
  const svgW = leftPad + plotW + rightPad;
  const svgH = topPad + plotH + bottomPad;

  return (
    <div className="research-chart-card">
      <div className="research-chart-head">
        <div>
          <h3 className="research-chart-title">
            False-Alarm Rate vs. Detection Delay ({benchmark})
          </h3>
          <p className="research-chart-caption">
            Lower-left indicates fewer false-alarm events per 1k steps and
            faster detection.
          </p>
        </div>
        <div className="research-chart-legend" aria-label="Model color legend">
          {validEntries.map((entry) => (
            <span key={entry.name} className="research-legend-item">
              <span
                className="research-legend-dot"
                style={{ backgroundColor: getModelColor(entry.model_type) }}
              />
              {entry.name}
            </span>
          ))}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="research-svg"
        role="img"
        aria-label={`False alarm events per 1k steps versus mean detection delay for ${benchmark}`}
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
                x={leftPad - 8}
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

        <text
          x={14}
          y={topPad + plotH / 2}
          textAnchor="middle"
          fill="#8A8A96"
          fontSize="10"
          fontFamily="var(--font-mono)"
          transform={`rotate(-90 14 ${topPad + plotH / 2})`}
        >
          Delay (steps)
        </text>

        {[0, 0.5, 1].map((frac) => {
          const val = maxFa * frac;
          const x = leftPad + frac * plotW;
          return (
            <text
              key={`x-${frac}`}
              x={x}
              y={topPad + plotH + 15}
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
          const color = getModelColor(entry.model_type);

          return (
            <g key={entry.name} className="research-svg-point">
              <title>
                {`${entry.name} — FA/1k: ${fa.toFixed(3)}, Mean Delay: ${delay.toFixed(1)} steps`}
              </title>
              <circle
                cx={cx}
                cy={cy}
                r={5.5}
                fill={color}
                stroke="#050506"
                strokeWidth="1.5"
              />
              <text
                x={Math.min(cx + 9, leftPad + plotW - 44)}
                y={Math.max(cy - 6, topPad + 10)}
                fill="#F4F4F6"
                fontSize="10.5"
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

  const summaryHighlights = useMemo(() => {
    const withF1 = activeEntries.filter(
      (e): e is LeaderboardEntrySchema & { micro_f1: number } =>
        typeof e.micro_f1 === "number"
    );
    const withEr = activeEntries.filter(
      (e): e is LeaderboardEntrySchema & { micro_event_recall: number } =>
        typeof e.micro_event_recall === "number"
    );
    const withFar = activeEntries.filter(
      (e): e is LeaderboardEntrySchema & { micro_far: number } =>
        typeof e.micro_far === "number"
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
    const lowestFar =
      withFar.length > 0
        ? withFar.reduce((a, b) => (b.micro_far < a.micro_far ? b : a))
        : null;

    return { bestF1, bestEr, lowestFar };
  }, [activeEntries]);

  return (
    <section
      className="research-section"
      aria-labelledby="model-performance-heading"
    >
      <div className="research-section-header">
        <h2 id="model-performance-heading" className="research-section-title">
          Model Performance Comparison
        </h2>
        <p className="research-section-subtitle">
          Held-out benchmark evaluation grouped by dataset. Pointwise Micro F1,
          event-level recall, and false-alarm burden capture different
          operational trade-offs—no single metric defines an overall winner.
        </p>
      </div>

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
        <div className="research-eval-stack">
          <div className="research-eval-toolbar">
            <div
              className="research-tab-row"
              role="tablist"
              aria-label="Benchmark dataset"
            >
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
            <span className="research-eval-count mono">
              {activeEntries.length} evaluated run
              {activeEntries.length === 1 ? "" : "s"}
            </span>
          </div>

          {protocolMismatches.length > 0 ? (
            <StateNotice
              tone="warn"
              title="Protocol Compatibility Notice"
              message={`Some ${activeBenchmark} runs differ in time_agg (e.g. mean vs. max) or excluded_channels metadata. Compare metrics alongside protocol notes rather than treating results as a single unqualified ranking.`}
            />
          ) : null}

          <div className="research-metric-trio">
            <div className="research-metric-card">
              <span className="research-kpi-label">Highest Micro F1</span>
              <span className="research-kpi-value mono">
                {summaryHighlights.bestF1
                  ? formatResearchMetric(summaryHighlights.bestF1.micro_f1)
                  : "Unavailable"}
              </span>
              <span className="research-kpi-meta">
                {summaryHighlights.bestF1
                  ? `${summaryHighlights.bestF1.name} (${summaryHighlights.bestF1.model_type})`
                  : "No finite Micro F1 recorded"}
              </span>
            </div>

            <div className="research-metric-card">
              <span className="research-kpi-label">Highest Event Recall</span>
              <span className="research-kpi-value mono">
                {summaryHighlights.bestEr
                  ? formatResearchMetric(
                      summaryHighlights.bestEr.micro_event_recall
                    )
                  : "Unavailable"}
              </span>
              <span className="research-kpi-meta">
                {summaryHighlights.bestEr
                  ? `${summaryHighlights.bestEr.name}${
                      summaryHighlights.bestEr.detected_events !== null &&
                      summaryHighlights.bestEr.total_events !== null
                        ? ` · ${summaryHighlights.bestEr.detected_events}/${summaryHighlights.bestEr.total_events} events`
                        : ""
                    }`
                  : "No finite Event Recall recorded"}
              </span>
            </div>

            <div className="research-metric-card">
              <span className="research-kpi-label">
                Lowest False Alarm Rate
              </span>
              <span className="research-kpi-value mono">
                {summaryHighlights.lowestFar
                  ? formatResearchMetric(summaryHighlights.lowestFar.micro_far)
                  : "Unavailable"}
              </span>
              <span className="research-kpi-meta">
                {summaryHighlights.lowestFar
                  ? `${summaryHighlights.lowestFar.name} · ${formatResearchMetric(summaryHighlights.lowestFar.micro_fa_events_per_1k_steps)} FA/1k`
                  : "No finite FAR recorded"}
              </span>
            </div>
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

          <div className="research-observations-card">
            <h3 className="research-observations-title">
              Research Observations ({activeBenchmark})
            </h3>
            <ul className="research-observations-list">
              {summaryHighlights.bestF1 && summaryHighlights.bestEr ? (
                <li>
                  {summaryHighlights.bestF1.name === summaryHighlights.bestEr.name
                    ? `${summaryHighlights.bestF1.name} leads both pointwise Micro F1 (${formatResearchMetric(summaryHighlights.bestF1.micro_f1)}) and Event Recall (${formatResearchMetric(summaryHighlights.bestEr.micro_event_recall)}) among the recorded ${activeBenchmark} runs.`
                    : `${summaryHighlights.bestF1.name} achieves the highest pointwise Micro F1 (${formatResearchMetric(summaryHighlights.bestF1.micro_f1)}), whereas ${summaryHighlights.bestEr.name} achieves higher Event Recall (${formatResearchMetric(summaryHighlights.bestEr.micro_event_recall)})—illustrating the trade-off between pointwise precision and event coverage.`}
                </li>
              ) : null}
              {summaryHighlights.lowestFar ? (
                <li>
                  {`${summaryHighlights.lowestFar.name} records the lowest timestep False Alarm Rate (${formatResearchMetric(summaryHighlights.lowestFar.micro_far)}) on ${activeBenchmark}.`}
                </li>
              ) : null}
              <li>
                Metrics Not Computed in Current Pipeline: Point-adjusted metrics
                (PA-F1) and threshold-free curves (ROC-AUC / PR-AUC) are not
                calculated in{" "}
                <code className="mono">src/satguard/evaluation/metrics.py</code>{" "}
                and are shown as Unavailable rather than estimated.
              </li>
            </ul>
          </div>

          <details className="research-disclosure">
            <summary className="research-disclosure-summary">
              <span>Detailed Evaluation Table ({activeBenchmark})</span>
              <span className="research-disclosure-meta mono">
                {activeEntries.length} rows · 14 metrics
              </span>
            </summary>
            <div className="research-disclosure-body research-disclosure-body--flush">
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
                        <td className="mono">
                          {entry.time_agg ?? "Unavailable"}
                        </td>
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
                          {formatResearchMetric(
                            entry.micro_fa_events_per_1k_steps
                          )}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(
                            entry.micro_mean_detection_delay,
                            1
                          )}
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
                              {entry.protocol_mismatches.join("; ") ||
                                "Mismatch"}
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
            </div>
          </details>
        </div>
      )}
    </section>
  );
}
