import type { ScoreResponse } from "../api/types";

export const INTERVAL_CSV_COLUMNS = [
  "run_id",
  "channel_id",
  "model_type",
  "interval_index",
  "start_idx",
  "end_idx",
  "duration_steps",
  "start_timestamp",
  "end_timestamp",
  "max_score",
  "mean_score",
  "threshold",
  "threshold_method",
  "n_anomalous_windows",
  "top_features",
] as const;

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  const text = String(value);
  if (
    text.includes(",") ||
    text.includes('"') ||
    text.includes("\n") ||
    text.includes("\r")
  ) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function formatTopFeaturesCsv(channelScores: number[] | null | undefined): string {
  if (!channelScores || channelScores.length === 0) {
    return "";
  }
  return channelScores
    .map((score, idx) => ({ idx, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((item) => `f${item.idx}:${item.score.toFixed(6)}`)
    .join("; ");
}

export function sanitizeFilenameToken(value: string): string {
  return value.replace(/[^A-Za-z0-9_.-]+/g, "_");
}

export function buildIntervalsCsv(score: ScoreResponse): string {
  const header = INTERVAL_CSV_COLUMNS.join(",");
  const rows = score.intervals.map((iv, idx) =>
    [
      score.run_id,
      iv.channel_id,
      score.model_type,
      idx,
      iv.start_idx,
      iv.end_idx,
      iv.duration_steps,
      iv.start_timestamp ?? "",
      iv.end_timestamp ?? "",
      iv.max_score,
      iv.mean_score,
      iv.threshold,
      score.threshold_method,
      iv.n_anomalous_windows,
      formatTopFeaturesCsv(iv.channel_scores),
    ]
      .map(escapeCsvCell)
      .join(",")
  );
  return [header, ...rows].join("\n");
}

export interface IntervalsJsonExportPayload {
  schema_version: "1.0";
  exported_at_utc: string;
  run_id: string;
  channel_id: string;
  model_type: string;
  n_timesteps: number;
  n_features: number;
  n_windows: number;
  threshold: number;
  threshold_method: string;
  interval_config: ScoreResponse["interval_config"];
  interval_count: number;
  intervals: ScoreResponse["intervals"];
}

export function buildIntervalsJson(
  score: ScoreResponse,
  exportedAtUtc = new Date().toISOString()
): string {
  const payload: IntervalsJsonExportPayload = {
    schema_version: "1.0",
    exported_at_utc: exportedAtUtc,
    run_id: score.run_id,
    channel_id: score.channel_id,
    model_type: score.model_type,
    n_timesteps: score.n_timesteps,
    n_features: score.n_features,
    n_windows: score.n_windows,
    threshold: score.threshold,
    threshold_method: score.threshold_method,
    interval_config: score.interval_config,
    interval_count: score.intervals.length,
    intervals: score.intervals,
  };
  return JSON.stringify(payload, null, 2);
}

export function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string
): boolean {
  if (
    typeof document === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function"
  ) {
    return false;
  }
  let objectUrl: string | null = null;
  try {
    const blob = new Blob([content], { type: mimeType });
    objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  } catch {
    return false;
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
