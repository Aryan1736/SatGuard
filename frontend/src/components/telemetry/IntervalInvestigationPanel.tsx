import { useMemo, type RefObject } from "react";
import type { ApiError } from "../../api/client";
import type {
  GroundTruthIntervalSchema,
  IntervalInvestigationReportSchema,
} from "../../api/types";
import {
  FEATURE_PALETTE,
  ScoreTimelineChart,
  type TelemetrySeriesItem,
} from "./ScoreTimelineChart";

export type InvestigationLoadState =
  | { status: "idle"; intervalIndex: null; data: null; error: null }
  | { status: "loading"; intervalIndex: number; data: null; error: null }
  | {
      status: "ready";
      intervalIndex: number;
      data: IntervalInvestigationReportSchema;
      error: null;
    }
  | { status: "error"; intervalIndex: number; data: null; error: ApiError };

interface IntervalInvestigationPanelProps {
  panelRef?: RefObject<HTMLElement | null>;
  state: InvestigationLoadState;
  contextBeforeSteps: number;
  contextAfterSteps: number;
  topKChannels: number;
  includeGroundTruth: boolean;
  selectedFeatures?: number[];
  onToggleFeatureIndex?: (featureIndex: number) => void;
  onChangeContextBefore: (value: number) => void;
  onChangeContextAfter: (value: number) => void;
  onChangeTopK: (value: number) => void;
  onChangeIncludeGroundTruth: (value: boolean) => void;
  onRefresh: () => void;
  onClose: () => void;
}

function formatScore(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e5 || (value !== 0 && abs < 1e-3)) {
    return value.toExponential(2);
  }
  return value.toFixed(4);
}

function formatShare(share: number | null | undefined): string {
  if (share === null || share === undefined || !Number.isFinite(share)) {
    return "—";
  }
  return `${(share * 100).toFixed(1)}%`;
}

function formatClassification(classification: string): string {
  switch (classification) {
    case "true_positive_overlap":
      return "True Positive Overlap (Eval Ref)";
    case "false_positive_no_overlap":
      return "False Positive / No GT Overlap (Eval Ref)";
    case "unavailable":
      return "Ground Truth Unavailable";
    default:
      return classification;
  }
}

export function IntervalInvestigationPanel({
  panelRef,
  state,
  contextBeforeSteps,
  contextAfterSteps,
  topKChannels,
  includeGroundTruth,
  selectedFeatures,
  onToggleFeatureIndex,
  onChangeContextBefore,
  onChangeContextAfter,
  onChangeTopK,
  onChangeIncludeGroundTruth,
  onRefresh,
  onClose,
}: IntervalInvestigationPanelProps) {
  const report = state.status === "ready" ? state.data : null;

  const contextChartData = useMemo(() => {
    if (!report) {
      return null;
    }
    const ctx = report.context_window;
    const totalCtxSteps = ctx.sample_indices.length;
    const offset = ctx.context_start_idx;

    const localModelInterval = {
      ...report.interval,
      start_idx: Math.max(0, ctx.interval_start_idx - offset),
      end_idx: Math.min(
        Math.max(0, totalCtxSteps - 1),
        ctx.interval_end_idx - offset
      ),
    };

    const localGtIntervals: GroundTruthIntervalSchema[] =
      report.ground_truth_overlap.available
        ? report.ground_truth_overlap.matched_ground_truth
            .map((item) => ({
              start_idx: Math.max(0, item.gt_start_idx - offset),
              end_idx: Math.min(
                Math.max(0, totalCtxSteps - 1),
                item.gt_end_idx - offset
              ),
              anomaly_class: null,
            }))
            .filter((item) => item.start_idx <= item.end_idx)
        : [];

    const nFeatures = ctx.telemetry[0]?.length ?? 0;
    const ranked = report.channel_evidence.available
      ? report.channel_evidence.ranked_channels
      : [];
    const candidateIndices =
      ranked.length > 0
        ? ranked
            .slice(0, 3)
            .map((item) => item.feature_index)
            .filter((idx) => idx >= 0 && idx < nFeatures)
        : nFeatures > 0
          ? [0]
          : [];

    const seriesList: TelemetrySeriesItem[] = candidateIndices.map(
      (featIdx, paletteIdx) => {
        const matchedEvidence = ranked.find(
          (item) => item.feature_index === featIdx
        );
        return {
          index: featIdx,
          label: matchedEvidence?.feature_name ?? `Feature ${featIdx}`,
          values: ctx.telemetry.map((row) => row[featIdx] ?? 0),
          color: FEATURE_PALETTE[paletteIdx % FEATURE_PALETTE.length],
        };
      }
    );

    return {
      localModelInterval,
      localGtIntervals,
      seriesList,
    };
  }, [report]);

  if (state.status === "idle") {
    return null;
  }

  if (state.status === "loading") {
    return (
      <section
        ref={panelRef}
        tabIndex={-1}
        className="card"
        aria-label="Interval investigation loading"
        role="status"
      >
        <div className="card-header">
          <div>
            <h2 className="card-title">
              Interval Investigation (Interval #{state.intervalIndex + 1})
            </h2>
            <p className="card-subtitle mono">POST /investigate</p>
          </div>
          <button type="button" className="btn btn--sm" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="alert">
          <div className="alert-title">Investigating interval...</div>
          <p className="alert-body">
            Loading channel evidence, bounded telemetry context, and model
            provenance.
          </p>
        </div>
      </section>
    );
  }

  if (state.status === "error") {
    return (
      <section
        ref={panelRef}
        tabIndex={-1}
        className="card"
        aria-label="Interval investigation error"
        role="alert"
      >
        <div className="card-header">
          <div>
            <h2 className="card-title">
              Interval Investigation (Interval #{state.intervalIndex + 1})
            </h2>
            <p className="card-subtitle mono">POST /investigate</p>
          </div>
          <button type="button" className="btn btn--sm" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="alert alert--error">
          <div className="alert-title">Investigation failed</div>
          <p className="alert-body">{state.error.message}</p>
          <div className="export-actions">
            <button type="button" className="btn btn--sm" onClick={onRefresh}>
              Retry
            </button>
          </div>
        </div>
      </section>
    );
  }

  const {
    interval,
    provenance,
    channel_evidence: evidence,
    context_window: ctx,
    ground_truth_overlap: gtOverlap,
  } = report!;

  const maxContribution = evidence.ranked_channels.reduce(
    (max, item) => Math.max(max, Math.abs(item.contribution_score)),
    0
  );

  return (
    <section
      ref={panelRef}
      tabIndex={-1}
      className="card"
      aria-labelledby="investigation-heading"
    >
      <div className="card-header">
        <div>
          <h2 id="investigation-heading" className="card-title">
            Interval Investigation: [{interval.start_idx}, {interval.end_idx}] (
            {interval.duration_steps} steps)
          </h2>
          <p className="card-subtitle mono">
            {provenance.run_id} · {provenance.channel_id} ·{" "}
            {provenance.model_type}
          </p>
        </div>
        <button type="button" className="btn btn--sm" onClick={onClose}>
          Close
        </button>
      </div>

      <div className="investigation-controls">
        <div className="field">
          <label htmlFor="inv-ctx-before" className="field-label">
            Context Before
          </label>
          <input
            id="inv-ctx-before"
            type="number"
            min={0}
            className="field-input mono"
            value={contextBeforeSteps}
            onChange={(event) =>
              onChangeContextBefore(Math.max(0, Number(event.target.value) || 0))
            }
          />
        </div>
        <div className="field">
          <label htmlFor="inv-ctx-after" className="field-label">
            Context After
          </label>
          <input
            id="inv-ctx-after"
            type="number"
            min={0}
            className="field-input mono"
            value={contextAfterSteps}
            onChange={(event) =>
              onChangeContextAfter(Math.max(0, Number(event.target.value) || 0))
            }
          />
        </div>
        <div className="field">
          <label htmlFor="inv-top-k" className="field-label">
            Top K Channels
          </label>
          <input
            id="inv-top-k"
            type="number"
            min={1}
            className="field-input mono"
            value={topKChannels}
            onChange={(event) =>
              onChangeTopK(Math.max(1, Number(event.target.value) || 1))
            }
          />
        </div>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={includeGroundTruth}
            onChange={(event) =>
              onChangeIncludeGroundTruth(event.target.checked)
            }
          />
          Include ground truth (evaluation only)
        </label>
        <button type="button" className="btn btn--sm" onClick={onRefresh}>
          Update Investigation
        </button>
      </div>

      <section
        className="ov-summary-grid"
        aria-label="Model provenance"
        style={{ marginTop: "14px", marginBottom: "16px" }}
      >
        <div className="ov-summary-cell">
          <span className="ov-kv-label">Model &amp; Run Provenance</span>
          <span className="ov-summary-value mono">{provenance.model_type}</span>
          <span className="ov-summary-meta mono">
            {provenance.run_id}
            {provenance.spacecraft ? ` · ${provenance.spacecraft}` : ""}
          </span>
        </div>
        <div className="ov-summary-cell">
          <span className="ov-kv-label">Threshold</span>
          <span className="ov-summary-value mono">
            {provenance.threshold.toFixed(4)}
          </span>
          <span className="ov-summary-meta mono">
            {provenance.threshold_method} · max {formatScore(interval.max_score)}
          </span>
        </div>
        <div className="ov-summary-cell">
          <span className="ov-kv-label">Feature Scope</span>
          <span className="ov-summary-value mono">
            {provenance.n_features} scored feature
            {provenance.n_features === 1 ? "" : "s"}
          </span>
          <span className="ov-summary-meta mono">
            {provenance.feature_indices && provenance.feature_indices.length > 0
              ? `Subset indices: [${provenance.feature_indices.join(", ")}] (feature_indices)`
              : "All input features"}
          </span>
        </div>
        <div className="ov-summary-cell">
          <span className="ov-kv-label">Window &amp; Grouping</span>
          <span className="ov-summary-value mono">
            W={provenance.window_config.window_length}, S=
            {provenance.window_config.stride}
          </span>
          <span className="ov-summary-meta mono">
            gap={provenance.interval_config.merge_gap_steps}, min=
            {provenance.interval_config.min_interval_steps}
          </span>
        </div>
      </section>

      <div className="investigation-section">
        <h3 className="card-title">Ranked Channel Evidence</h3>
        <p className="muted-note" style={{ marginBottom: "10px" }}>
          {evidence.disclaimer}
        </p>

        {!evidence.available ? (
          <div className="alert alert--warn">
            <div className="alert-title">Channel evidence unavailable</div>
            <p className="alert-body">
              {evidence.unavailable_reason ??
                "This model does not provide per-channel anomaly score contributions."}
            </p>
          </div>
        ) : evidence.ranked_channels.length === 0 ? (
          <p className="muted-note">
            No ranked channel contributions were returned for this interval.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Channel / Feature</th>
                  <th>Contribution Score</th>
                  <th>Relative Share</th>
                  <th>Magnitude</th>
                  {onToggleFeatureIndex ? <th>Chart</th> : null}
                </tr>
              </thead>
              <tbody>
                {evidence.ranked_channels.map((item) => {
                  const widthPct =
                    item.relative_share !== null &&
                    item.relative_share !== undefined
                      ? Math.max(0, Math.min(100, item.relative_share * 100))
                      : maxContribution > 0
                        ? (Math.abs(item.contribution_score) / maxContribution) *
                          100
                        : 0;
                  const isPlotted =
                    selectedFeatures?.includes(item.feature_index) ?? false;
                  const canPlot =
                    item.feature_index >= 0 &&
                    item.feature_index < (ctx.telemetry[0]?.length ?? 0);
                  return (
                    <tr key={`${item.rank}-${item.feature_index}`}>
                      <td className="mono">#{item.rank}</td>
                      <td className="mono">
                        {item.feature_name}{" "}
                        <span className="muted-note">
                          (idx {item.feature_index})
                        </span>
                      </td>
                      <td className="mono">
                        {formatScore(item.contribution_score)}
                      </td>
                      <td className="mono">
                        {formatShare(item.relative_share)}
                      </td>
                      <td>
                        <div className="evidence-bar-track" aria-hidden="true">
                          <div
                            className="evidence-bar-fill"
                            style={{ width: `${widthPct.toFixed(1)}%` }}
                          />
                        </div>
                      </td>
                      {onToggleFeatureIndex ? (
                        <td>
                          <button
                            type="button"
                            className={`btn btn--sm${isPlotted ? " btn--active" : ""}`}
                            aria-pressed={isPlotted}
                            disabled={!canPlot}
                            onClick={() =>
                              onToggleFeatureIndex(item.feature_index)
                            }
                          >
                            {isPlotted ? "Plotted" : "Plot"}
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {contextChartData ? (
        <div className="investigation-section">
          <div className="card-header">
            <div>
              <h3 className="card-title">Bounded Telemetry Context Window</h3>
              <p className="card-subtitle mono">
                Samples [{ctx.context_start_idx}, {ctx.context_end_idx}] around
                detected interval [{ctx.interval_start_idx},{" "}
                {ctx.interval_end_idx}]
              </p>
            </div>
          </div>
          <ScoreTimelineChart
            timestepScores={ctx.timestep_scores}
            threshold={ctx.threshold}
            modelIntervals={[contextChartData.localModelInterval]}
            groundTruthIntervals={contextChartData.localGtIntervals}
            groundTruthAvailable={gtOverlap.available}
            telemetrySeriesList={contextChartData.seriesList}
            normalizeTelemetry={true}
          />
        </div>
      ) : null}

      <div className="investigation-section">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              Ground-Truth Overlap (Evaluation Reference Only)
            </h3>
            <p className="card-subtitle">
              Post-hoc evaluation reference only — never available to the
              detector during inference.
            </p>
          </div>
          <span className="badge mono">
            {formatClassification(gtOverlap.classification)}
          </span>
        </div>

        {!gtOverlap.available ? (
          <p className="muted-note">
            {gtOverlap.unavailable_reason ??
              "Ground-truth labels were not included or are unavailable for this channel."}
          </p>
        ) : gtOverlap.matched_ground_truth.length === 0 ? (
          <p className="muted-note">
            No ground-truth interval overlapped this detection (
            <code className="mono">total_overlap_steps = 0</code>).
          </p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>GT Range</th>
                  <th>Overlap Range</th>
                  <th>Overlap Steps</th>
                  <th>IoU</th>
                  <th>Detection Delay</th>
                </tr>
              </thead>
              <tbody>
                {gtOverlap.matched_ground_truth.map((gt, idx) => (
                  <tr key={`${gt.gt_start_idx}-${gt.gt_end_idx}-${idx}`}>
                    <td className="mono">
                      [{gt.gt_start_idx}, {gt.gt_end_idx}]
                    </td>
                    <td className="mono">
                      [{gt.overlap_start_idx}, {gt.overlap_end_idx}]
                    </td>
                    <td className="mono">{gt.overlap_steps}</td>
                    <td className="mono">{gt.iou.toFixed(4)}</td>
                    <td className="mono">{gt.detection_delay_steps} steps</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
