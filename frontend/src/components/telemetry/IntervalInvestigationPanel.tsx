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
  totalIntervals?: number;
  channelGroundTruthIntervals?: GroundTruthIntervalSchema[];
  contextBeforeSteps: number;
  contextAfterSteps: number;
  topKChannels: number;
  includeGroundTruth: boolean;
  selectedFeatures?: number[];
  onToggleFeatureIndex?: (featureIndex: number) => void;
  onSelectInterval?: (intervalIndex: number) => void;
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
      return "No GT Overlap (Eval Ref)";
    case "unavailable":
      return "Ground Truth Unavailable";
    default:
      return classification;
  }
}

export function IntervalInvestigationPanel({
  panelRef,
  state,
  totalIntervals,
  channelGroundTruthIntervals,
  contextBeforeSteps,
  contextAfterSteps,
  topKChannels,
  includeGroundTruth,
  selectedFeatures,
  onToggleFeatureIndex,
  onSelectInterval,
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
    const defaultTopIndices =
      ranked.length > 0
        ? ranked
            .slice(0, 3)
            .map((item) => item.feature_index)
            .filter((idx) => idx >= 0 && idx < nFeatures)
        : nFeatures > 0
          ? [0]
          : [];

    const mergedSet = new Set<number>(defaultTopIndices);
    if (selectedFeatures && selectedFeatures.length > 0) {
      for (const idx of selectedFeatures) {
        if (idx >= 0 && idx < nFeatures) {
          mergedSet.add(idx);
        }
      }
    }
    const candidateIndices = Array.from(mergedSet).slice(0, 6);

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

    const beforeStepsCount = Math.max(0, ctx.interval_start_idx - ctx.context_start_idx);
    const afterStepsCount = Math.max(0, ctx.context_end_idx - ctx.interval_end_idx);

    return {
      localModelInterval,
      localGtIntervals,
      seriesList,
      beforeStepsCount,
      afterStepsCount,
    };
  }, [report, selectedFeatures]);

  if (state.status === "idle") {
    return null;
  }

  const currentIdx = state.intervalIndex;
  const canNavigate =
    typeof totalIntervals === "number" &&
    totalIntervals > 1 &&
    Boolean(onSelectInterval);
  const hasPrev = canNavigate && currentIdx > 0;
  const hasNext =
    canNavigate && totalIntervals !== undefined && currentIdx < totalIntervals - 1;

  const renderNavHeaderActions = () => (
    <div className="export-actions">
      {canNavigate ? (
        <div
          className="inv-nav-group"
          role="group"
          aria-label="Interval navigation"
        >
          <button
            type="button"
            className="btn btn--sm"
            disabled={!hasPrev}
            onClick={() => onSelectInterval?.(currentIdx - 1)}
          >
            Previous Interval
          </button>
          <span className="inv-nav-counter mono">
            Interval {currentIdx + 1} of {totalIntervals}
          </span>
          <button
            type="button"
            className="btn btn--sm"
            disabled={!hasNext}
            onClick={() => onSelectInterval?.(currentIdx + 1)}
          >
            Next Interval
          </button>
        </div>
      ) : null}
      <button type="button" className="btn btn--sm" onClick={onClose}>
        Close
      </button>
    </div>
  );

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
            <p className="wf-step-kicker">INTERVAL INVESTIGATION</p>
            <h2 className="card-title">
              Interval Investigation (Interval #{state.intervalIndex + 1})
            </h2>
            <p className="card-subtitle mono">POST /investigate</p>
          </div>
          {renderNavHeaderActions()}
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
            <p className="wf-step-kicker">INTERVAL INVESTIGATION</p>
            <h2 className="card-title">
              Interval Investigation (Interval #{state.intervalIndex + 1})
            </h2>
            <p className="card-subtitle mono">POST /investigate</p>
          </div>
          {renderNavHeaderActions()}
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

  const thresholdRatio =
    provenance.threshold > 0
      ? interval.max_score / provenance.threshold
      : null;

  return (
    <section
      ref={panelRef}
      tabIndex={-1}
      className="card"
      aria-labelledby="investigation-heading"
    >
      <div className="card-header">
        <div>
          <p className="wf-step-kicker">
            INTERVAL INVESTIGATION · #{currentIdx + 1}
          </p>
          <h2 id="investigation-heading" className="card-title">
            Interval Investigation: [{interval.start_idx}, {interval.end_idx}] (
            {interval.duration_steps} steps)
          </h2>
          <p className="card-subtitle mono">
            {provenance.run_id} · {provenance.channel_id} ·{" "}
            {provenance.model_type}
            {provenance.spacecraft ? ` · ${provenance.spacecraft}` : ""}
          </p>
        </div>
        {renderNavHeaderActions()}
      </div>

      {/* A. Interval Overview */}
      <section
        className="ov-summary-grid"
        aria-label="Interval overview and model provenance"
        style={{ marginBottom: "16px" }}
      >
        <div className="ov-summary-cell">
          <span className="ov-kv-label">Interval Boundaries</span>
          <span className="ov-summary-value mono">
            [{interval.start_idx}, {interval.end_idx}]
          </span>
          <span className="ov-summary-meta mono">
            {interval.duration_steps} steps · {interval.n_anomalous_windows}{" "}
            anomalous {interval.n_anomalous_windows === 1 ? "window" : "windows"}
          </span>
        </div>
        <div className="ov-summary-cell">
          <span className="ov-kv-label">Peak &amp; Mean Score</span>
          <span className="ov-summary-value mono">
            {formatScore(interval.max_score)}
          </span>
          <span className="ov-summary-meta mono">
            Mean {formatScore(interval.mean_score)} · Thr{" "}
            {provenance.threshold.toFixed(4)}
            {thresholdRatio !== null ? ` (${thresholdRatio.toFixed(2)}×)` : ""}
          </span>
        </div>
        <div className="ov-summary-cell">
          <span className="ov-kv-label">Detection &amp; GT Status</span>
          <span className="ov-summary-value mono">Detected Anomaly</span>
          <span className="ov-summary-meta">
            {gtOverlap.classification === "true_positive_overlap"
              ? "Overlaps reference GT"
              : gtOverlap.classification === "false_positive_no_overlap"
                ? "No reference GT overlap"
                : "Reference GT unavailable"}
          </span>
        </div>
        <div className="ov-summary-cell">
          <span className="ov-kv-label">Model &amp; Feature Scope</span>
          <span className="ov-summary-value mono">
            W={provenance.window_config.window_length}, S=
            {provenance.window_config.stride} · {provenance.n_features}f
          </span>
          <span className="ov-summary-meta mono">
            {provenance.feature_indices && provenance.feature_indices.length > 0
              ? `Subset indices: [${provenance.feature_indices.join(", ")}] (feature_indices)`
              : "All input features"}
          </span>
        </div>
      </section>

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

      {/* B. Channel Evidence */}
      <div className="investigation-section">
        <div className="card-header">
          <div>
            <h3 className="card-title">Ranked Channel Evidence</h3>
            <p className="card-subtitle">
              Per-feature model score contributions. Evidence reflects model
              influence only, not confirmed physical root cause.
            </p>
          </div>
          {evidence.evidence_type ? (
            <span className="badge mono">{evidence.evidence_type}</span>
          ) : null}
        </div>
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
                  <th>Relative Influence</th>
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

      {/* C. Context Window */}
      {contextChartData ? (
        <div className="investigation-section">
          <div className="card-header">
            <div>
              <h3 className="card-title">Bounded Telemetry Context Window</h3>
              <p className="card-subtitle mono">
                Context [{ctx.context_start_idx}, {ctx.context_end_idx}] (
                {contextChartData.beforeStepsCount} pre-interval ·{" "}
                {interval.duration_steps} anomalous ·{" "}
                {contextChartData.afterStepsCount} post-interval)
              </p>
            </div>
            <span className="badge mono">
              Anomalous [{ctx.interval_start_idx}, {ctx.interval_end_idx}]
            </span>
          </div>
          <ScoreTimelineChart
            timestepScores={ctx.timestep_scores}
            threshold={ctx.threshold}
            modelIntervals={[contextChartData.localModelInterval]}
            groundTruthIntervals={contextChartData.localGtIntervals}
            groundTruthAvailable={gtOverlap.available}
            telemetrySeriesList={contextChartData.seriesList}
            normalizeTelemetry={true}
            selectedIntervalIndex={0}
            indexOffset={ctx.context_start_idx}
          />
        </div>
      ) : null}

      {/* D. Ground Truth */}
      <div className="investigation-section">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              Ground-Truth Overlap (Evaluation Reference Only)
            </h3>
            <p className="card-subtitle">
              Reference labels are distinct from model detections and were never
              visible to the detector during inference.
            </p>
          </div>
          <span
            className={`badge mono ${
              gtOverlap.classification === "true_positive_overlap"
                ? "badge--gt"
                : gtOverlap.available
                  ? "badge--warning"
                  : ""
            }`}
          >
            {formatClassification(gtOverlap.classification)}
          </span>
        </div>

        {!gtOverlap.available ? (
          <div className="alert alert--warn">
            <div className="alert-title">Ground truth unavailable</div>
            <p className="alert-body">
              {gtOverlap.unavailable_reason ??
                "Ground-truth labels were not included or are unavailable for this channel. Missing labels do not mean normal telemetry."}
            </p>
          </div>
        ) : gtOverlap.matched_ground_truth.length === 0 ? (
          <p className="muted-note">
            No ground-truth interval overlapped this detected anomaly (
            <code className="mono">total_overlap_steps = 0</code>).
            {channelGroundTruthIntervals &&
            channelGroundTruthIntervals.length > 0
              ? ` This channel has ${channelGroundTruthIntervals.length} reference ground-truth interval(s) elsewhere in the sequence.`
              : ""}
          </p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>GT Range (Ref)</th>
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
