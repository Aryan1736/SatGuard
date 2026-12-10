import { useMemo, useState } from "react";
import type {
  AblationVariantSchema,
  MultichannelAblationSectionSchema,
} from "../../api/types";
import { formatResearchMetric } from "../../utils/researchCatalog";
import { Button, Panel, StateNotice, StatusBadge } from "../ui";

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

  const rowH = 26;
  const topPad = 20;
  const leftPad = 165;
  const rightPad = 56;
  const chartW = 340;
  const svgW = leftPad + chartW + rightPad;
  const svgH = topPad + valid.length * rowH + 24;
  const maxF1 = Math.max(0.5, ...valid.map((v) => v.micro_f1 ?? 0));

  return (
    <div className="research-chart-card" style={{ marginTop: "var(--space-4)" }}>
      <h3 className="research-chart-title">
        M1 vs. M2 Ablation Micro F1 ({subset})
      </h3>
      <p className="research-chart-caption">
        Comparing feature_0-only (M1, vermilion) against channel_agg=max over
        all features (M2, grey). Source: multichannel_ablation summaries.
      </p>
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="research-svg"
        role="img"
        aria-label={`M1 and M2 ablation Micro F1 comparison for ${subset}`}
      >
        {valid.map((v, idx) => {
          const y = topPad + idx * rowH;
          const val = v.micro_f1 ?? 0;
          const w = (val / maxF1) * chartW;
          const isM1 = v.ablation_type === "m1_feature_subset";
          return (
            <g key={v.name}>
              <text
                x={leftPad - 8}
                y={y + 13}
                textAnchor="end"
                fill="#F4F4F6"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {v.name}
              </text>
              <rect
                x={leftPad}
                y={y + 3}
                width={w}
                height={13}
                fill={isM1 ? "#F25C38" : "#A1A1AA"}
                rx="1"
              />
              <text
                x={leftPad + w + 6}
                y={y + 13}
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

  return (
    <Panel
      title="Ablation Studies (M1 & M2)"
      subtitle="Controlled feature-subset (M1: feature_0 only) and channel-aggregation (M2: channel_agg=max) experiments."
      ariaLabelledBy="ablation-studies-heading"
    >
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
        <>
          <div className="research-tab-row" role="tablist" aria-label="Ablation dataset">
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

          <AblationComparisonSvg
            variants={activeVariants}
            subset={activeSubset}
          />

          <div style={{ marginTop: "var(--space-3)" }}>
            <StateNotice
              tone="neutral"
              title="Scope Note: E2 Excluded from M2 & M3 Deferred"
              message="IsolationForestBaseline (E2) is excluded from M2 because it scores concatenated window summary features without per-feature channel_scores. M3 cross-feature residual modeling and Transformer/attention architectures remain explicitly deferred."
            />
          </div>
        </>
      )}
    </Panel>
  );
}
