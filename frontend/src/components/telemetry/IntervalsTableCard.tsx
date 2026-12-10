import { useState } from "react";
import type {
  GroundTruthIntervalSchema,
  ScoreResponse,
} from "../../api/types";
import {
  buildIntervalsCsv,
  buildIntervalsJson,
  sanitizeFilenameToken,
  triggerFileDownload,
} from "../../utils/exportIntervals";
import { computeIntervalGroundTruthSummary } from "../../utils/intervalOverlap";

interface IntervalsTableCardProps {
  score: ScoreResponse;
  title?: string;
  headingId?: string;
  featureNames?: string[] | null;
  groundTruthIntervals?: GroundTruthIntervalSchema[];
  groundTruthAvailable?: boolean;
  selectedIntervalIndex?: number | null;
  isInvestigating?: boolean;
  onInvestigateInterval?: (intervalIndex: number) => void;
}

function formatScore(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e5 || (value !== 0 && abs < 1e-3)) {
    return value.toExponential(2);
  }
  return value.toFixed(4);
}

function formatTopFeatures(
  channelScores: number[] | null | undefined,
  featureNames?: string[] | null
): string {
  if (!channelScores || channelScores.length === 0) {
    return "Unavailable for this model";
  }
  return channelScores
    .map((score, idx) => ({ idx, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((item) => {
      const customName = featureNames?.[item.idx];
      const label =
        customName && customName.trim().length > 0
          ? `${customName} (f${item.idx})`
          : `f${item.idx}`;
      return `${label}: ${formatScore(item.score)}`;
    })
    .join(", ");
}

export function IntervalsTableCard({
  score,
  title,
  headingId,
  featureNames = null,
  groundTruthIntervals = [],
  groundTruthAvailable,
  selectedIntervalIndex = null,
  isInvestigating = false,
  onInvestigateInterval,
}: IntervalsTableCardProps) {
  const resolvedHeadingId = headingId ?? `intervals-heading-${score.run_id}`;
  const [exportStatus, setExportStatus] = useState<{
    kind: "ok" | "error";
    message: string;
  } | null>(null);

  const showGroundTruthColumns = groundTruthAvailable !== undefined;

  const handleExport = (format: "csv" | "json") => {
    const safeRun = sanitizeFilenameToken(score.run_id);
    const safeChannel = sanitizeFilenameToken(score.channel_id);
    const filename = `satguard_intervals_${safeRun}_${safeChannel}.${format}`;

    try {
      const content =
        format === "csv"
          ? buildIntervalsCsv(score)
          : buildIntervalsJson(score);
      const mimeType =
        format === "csv"
          ? "text/csv;charset=utf-8"
          : "application/json;charset=utf-8";
      const ok = triggerFileDownload(content, filename, mimeType);
      if (!ok) {
        setExportStatus({
          kind: "error",
          message: `Export failed: browser download API is unavailable for ${filename}.`,
        });
        return;
      }
      setExportStatus({
        kind: "ok",
        message: `Exported ${score.intervals.length} interval${score.intervals.length === 1 ? "" : "s"} to ${filename}.`,
      });
    } catch (err) {
      setExportStatus({
        kind: "error",
        message:
          err instanceof Error
            ? `Export failed: ${err.message}`
            : "Export failed due to an unexpected error.",
      });
    }
  };

  return (
    <section className="card" aria-labelledby={resolvedHeadingId}>
      <div className="card-header">
        <div>
          <h2 id={resolvedHeadingId} className="card-title">
            {title ?? `Model-Detected Intervals (${score.intervals.length})`}
          </h2>
          <p className="card-subtitle mono">
            {score.run_id} · {score.channel_id} · threshold{" "}
            {score.threshold.toFixed(4)}
          </p>
        </div>
        <div className="export-actions">
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => handleExport("csv")}
          >
            Export CSV
          </button>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => handleExport("json")}
          >
            Export JSON
          </button>
        </div>
      </div>

      {exportStatus ? (
        <div
          className={`alert ${exportStatus.kind === "error" ? "alert--error" : ""}`}
          role="status"
          style={{ marginBottom: "12px" }}
        >
          <p className="alert-body mono">{exportStatus.message}</p>
        </div>
      ) : null}

      {score.intervals.length === 0 ? (
        <p className="muted-note">
          No intervals exceeded threshold{" "}
          <code className="mono">{score.threshold.toFixed(4)}</code>.
        </p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Range</th>
                <th>Duration</th>
                <th>Peak Score</th>
                <th>Mean Score</th>
                {showGroundTruthColumns ? (
                  <>
                    <th>GT Overlap (Ref)</th>
                    <th>Detection Delay</th>
                  </>
                ) : null}
                <th>Top Contributing Channels</th>
                {onInvestigateInterval ? <th>Action</th> : null}
              </tr>
            </thead>
            <tbody>
              {score.intervals.map((iv, idx) => {
                const isSelected = selectedIntervalIndex === idx;
                const gtSummary =
                  showGroundTruthColumns && groundTruthAvailable
                    ? computeIntervalGroundTruthSummary(iv, groundTruthIntervals)
                    : null;

                return (
                  <tr
                    key={`${iv.start_idx}-${iv.end_idx}-${idx}`}
                    className={isSelected ? "table-row--selected" : undefined}
                  >
                    <td className="mono">
                      [{iv.start_idx}, {iv.end_idx}]
                    </td>
                    <td className="mono">{iv.duration_steps} steps</td>
                    <td className="mono">{formatScore(iv.max_score)}</td>
                    <td className="mono">{formatScore(iv.mean_score)}</td>
                    {showGroundTruthColumns ? (
                      <>
                        <td className="mono">
                          {!groundTruthAvailable ? (
                            <span className="muted-note">Unavailable</span>
                          ) : gtSummary?.overlaps ? (
                            <span className="badge badge--gt mono">
                              Overlap ({gtSummary.totalOverlapSteps} steps)
                            </span>
                          ) : (
                            <span className="badge mono">No GT Overlap</span>
                          )}
                        </td>
                        <td className="mono">
                          {!groundTruthAvailable ||
                          gtSummary?.minDetectionDelaySteps === null ||
                          gtSummary?.minDetectionDelaySteps === undefined
                            ? "—"
                            : `+${gtSummary.minDetectionDelaySteps} steps`}
                        </td>
                      </>
                    ) : null}
                    <td className="mono">
                      {formatTopFeatures(iv.channel_scores, featureNames)}
                    </td>
                    {onInvestigateInterval ? (
                      <td>
                        <button
                          type="button"
                          className={`btn btn--sm${isSelected ? " btn--active" : ""}`}
                          aria-pressed={isSelected}
                          disabled={isSelected && isInvestigating}
                          onClick={() => onInvestigateInterval(idx)}
                        >
                          {isSelected
                            ? isInvestigating
                              ? "Investigating..."
                              : "Inspecting"
                            : "Investigate"}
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
    </section>
  );
}
