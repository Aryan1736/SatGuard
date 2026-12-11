import { useMemo, useState } from "react";
import type {
  AblationVariantSchema,
  MultichannelAblationSectionSchema,
} from "../../api/types";
import { formatResearchMetric } from "../../utils/researchCatalog";
import { Button, StateNotice, StatusBadge } from "../ui";

interface AblationStudiesSectionProps {
  ablation: MultichannelAblationSectionSchema | null;
  loading: boolean;
  errorMessage: string | null;
}

function AblationComparisonSvg({
  variants,
  subset,
}: {
  variants: AblationVariantSchema[];
  subset: string;
}) {
  const valid = variants.filter((v) => typeof v.micro_f1 === "number");
  if (valid.length === 0) return null;

  const rowH = 28;
  const topPad = 16;
  const leftPad = 172;
  const rightPad = 56;
  const chartW = 300;
  const svgW = leftPad + chartW + rightPad;
  const svgH = Math.max(170, topPad + valid.length * rowH + 28);
  const maxF1 = Math.max(0.5, ...valid.map((v) => v.micro_f1 ?? 0));

  return (
    <div className="research-chart-card">
      <div className="research-chart-head">
        <div>
          <h3 className="research-chart-title">
            M1 vs. M2 Ablation Micro F1 ({subset})
          </h3>
          <p className="research-chart-caption">
            Comparing continuous-only feature_0 (M1) against max-aggregation
            across all features (M2).
          </p>
        </div>
        <div className="research-chart-legend" aria-label="Chart legend">
          <span className="research-legend-item">
            <span
              className="research-legend-swatch"
              style={{ backgroundColor: "#F25C38" }}
            />
            M1 (feature_0 only)
          </span>
          <span className="research-legend-item">
            <span
              className="research-legend-swatch"
              style={{ backgroundColor: "#94A3B8" }}
            />
            M2 (channel_agg=max)
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="research-svg"
        role="img"
        aria-label={`M1 and M2 ablation Micro F1 comparison for ${subset}`}
      >
        {[0, 0.25, 0.5].map((tick) => {
          if (tick > maxF1) return null;
          const x = leftPad + (tick / maxF1) * chartW;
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

        {valid.map((v, idx) => {
          const y = topPad + idx * rowH;
          const val = v.micro_f1 ?? 0;
          const w = (val / maxF1) * chartW;
          const isM1 = v.ablation_type === "m1_feature_subset";
          return (
            <g key={v.name} className="research-svg-row">
              <title>
                {`${v.name} (${v.model_type}) — Micro F1: ${val.toFixed(3)}, Event Recall: ${formatResearchMetric(v.micro_event_recall)}`}
              </title>
              <text
                x={leftPad - 8}
                y={y + 14}
                textAnchor="end"
                fill="#F4F4F6"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {v.name}
              </text>
              <rect
                x={leftPad}
                y={y + 4}
                width={w}
                height={14}
                fill={isM1 ? "#F25C38" : "#94A3B8"}
                rx="2"
              />
              <text
                x={leftPad + w + 6}
                y={y + 14}
                fill="#F4F4F6"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {val.toFixed(3)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function AblationStudiesSection({
  ablation,
  loading,
  errorMessage,
}: AblationStudiesSectionProps) {
  const subsets = useMemo(() => {
    if (!ablation?.variants.length) return [];
    return Array.from(new Set(ablation.variants.map((v) => v.subset)));
  }, [ablation]);

  const [selectedSubset, setSelectedSubset] = useState<string>("SMAP");
  const activeSubset = subsets.includes(selectedSubset)
    ? selectedSubset
    : (subsets[0] ?? "SMAP");

  const activeVariants = useMemo(() => {
    if (!ablation?.variants.length) return [];
    return ablation.variants.filter((v) => v.subset === activeSubset);
  }, [ablation, activeSubset]);

  const summary = useMemo(() => {
    const withF1 = activeVariants.filter(
      (v): v is AblationVariantSchema & { micro_f1: number } =>
        typeof v.micro_f1 === "number"
    );
    const withEr = activeVariants.filter(
      (v): v is AblationVariantSchema & { micro_event_recall: number } =>
        typeof v.micro_event_recall === "number"
    );
    const withFa = activeVariants.filter(
      (v): v is AblationVariantSchema & { micro_fa_events_per_1k: number } =>
        typeof v.micro_fa_events_per_1k === "number"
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
            b.micro_fa_events_per_1k < a.micro_fa_events_per_1k ? b : a
          )
        : null;

    return { bestF1, bestEr, lowestFa };
  }, [activeVariants]);

  return (
    <section
      className="research-section"
      aria-labelledby="ablation-studies-heading"
    >
      <div className="research-section-header">
        <h2 id="ablation-studies-heading" className="research-section-title">
          Ablation Studies (M1 &amp; M2)
        </h2>
        <p className="research-section-subtitle">
          Controlled experiments isolating how input feature selection and
          cross-feature aggregation affect anomaly detection performance.
        </p>
      </div>

      <div className="research-ablation-explainers">
        <div className="research-explainer-card">
          <span className="research-kpi-label">M1 · Feature-Subset Experiment</span>
          <p className="research-model-desc">
            Restricts models to the continuous sensor reading (
            <code className="mono">feature_0</code> only), removing binary
            command/status flags to test whether flag noise dilutes anomaly
            scores.
          </p>
        </div>
        <div className="research-explainer-card">
          <span className="research-kpi-label">
            M2 · Channel-Aggregation Experiment
          </span>
          <p className="research-model-desc">
            Keeps all features and replaces mean aggregation with{" "}
            <code className="mono">channel_agg=max</code> so a single anomalous
            sensor feature is not averaged out across dozens of quiet flags.
          </p>
        </div>
      </div>

      {errorMessage ? (
        <StateNotice
          tone="error"
          title="Ablation Artifacts Unavailable"
          message={errorMessage}
        />
      ) : loading ? (
        <StateNotice
          tone="neutral"
          title="Loading Ablation Studies"
          message="Reading multichannel ablation summaries..."
        />
      ) : !ablation || !ablation.available ? (
        <StateNotice
          tone="warn"
          title="No Recorded Ablation Evidence Available"
          message={
            ablation?.unavailable_reason ??
            "No multichannel ablation summary was found. Run python -m satguard.training.ablation --config configs/multichannel_ablation.yaml to generate it."
          }
        />
      ) : (
        <div className="research-eval-stack">
          <div className="research-eval-toolbar">
            <div
              className="research-tab-row"
              role="tablist"
              aria-label="Ablation dataset"
            >
              {subsets.map((sub) => (
                <Button
                  key={sub}
                  size="sm"
                  variant={sub === activeSubset ? "primary" : "default"}
                  role="tab"
                  aria-selected={sub === activeSubset}
                  onClick={() => setSelectedSubset(sub)}
                >
                  {sub}
                </Button>
              ))}
            </div>
            <span className="research-eval-count mono">
              {activeVariants.length} variants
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
                {summary.bestF1 ? summary.bestF1.name : "—"}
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
                {summary.bestEr ? summary.bestEr.name : "—"}
              </span>
            </div>

            <div className="research-metric-card">
              <span className="research-kpi-label">Lowest FA / 1k Steps</span>
              <span className="research-kpi-value mono">
                {summary.lowestFa
                  ? formatResearchMetric(summary.lowestFa.micro_fa_events_per_1k)
                  : "Unavailable"}
              </span>
              <span className="research-kpi-meta mono">
                {summary.lowestFa ? summary.lowestFa.name : "—"}
              </span>
            </div>
          </div>

          <AblationComparisonSvg
            variants={activeVariants}
            subset={activeSubset}
          />

          <details className="research-disclosure">
            <summary className="research-disclosure-summary">
              <span>Detailed Ablation Results ({activeSubset})</span>
              <span className="research-disclosure-meta mono">
                {activeVariants.length} variants
              </span>
            </summary>
            <div className="research-disclosure-body research-disclosure-body--flush">
              <div className="research-table-wrap">
                <table className="research-table">
                  <thead>
                    <tr>
                      <th>Variant</th>
                      <th>Ablation</th>
                      <th>Model</th>
                      <th>Features</th>
                      <th>Agg</th>
                      <th className="num">Micro P</th>
                      <th className="num">Micro R</th>
                      <th className="num">Micro F1</th>
                      <th className="num">FAR</th>
                      <th className="num">Event Recall</th>
                      <th className="num">FA Ev / 1k</th>
                      <th className="num">Mean Delay</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeVariants.map((v) => (
                      <tr key={v.name}>
                        <td className="mono">{v.name}</td>
                        <td>
                          <StatusBadge
                            tone={
                              v.ablation_type === "m1_feature_subset"
                                ? "ok"
                                : "neutral"
                            }
                          >
                            {v.ablation_type}
                          </StatusBadge>
                        </td>
                        <td className="mono">{v.model_type}</td>
                        <td className="mono">
                          {v.feature_selection} ({v.n_selected_features})
                        </td>
                        <td className="mono">{v.channel_agg}</td>
                        <td className="num mono">
                          {formatResearchMetric(v.micro_precision)}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(v.micro_recall)}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(v.micro_f1)}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(v.micro_far)}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(v.micro_event_recall)}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(v.micro_fa_events_per_1k)}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(v.micro_mean_delay, 1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </details>

          <StateNotice
            tone="neutral"
            title="Scope Note: E2 Excluded from M2 & M3 Deferred"
            message="IsolationForestBaseline (E2) is excluded from M2 because it scores concatenated window summary features without per-feature channel_scores. M3 cross-feature residual modeling and Transformer/attention architectures remain explicitly deferred."
          />
        </div>
      )}
    </section>
  );
}
