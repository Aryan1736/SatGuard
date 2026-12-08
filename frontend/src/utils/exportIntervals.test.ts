import { describe, expect, it, vi } from "vitest";
import type { ScoreResponse } from "../api/types";
import {
  buildIntervalsCsv,
  buildIntervalsJson,
  INTERVAL_CSV_COLUMNS,
  sanitizeFilenameToken,
  triggerFileDownload,
} from "./exportIntervals";

function makeScoreResponse(
  overrides: Partial<ScoreResponse> = {}
): ScoreResponse {
  return {
    run_id: "e1_robust_zscore_smap52",
    channel_id: "A-1",
    model_type: "robust_zscore",
    n_timesteps: 100,
    n_features: 2,
    n_windows: 10,
    threshold: 1.5,
    threshold_method: "quantile",
    window_config: {
      window_length: 10,
      stride: 10,
      label_rule: "overlap_any",
    },
    interval_config: { merge_gap_steps: 2, min_interval_steps: 1 },
    window_start_indices: [0],
    window_end_indices: [9],
    window_scores: [2.5],
    window_predictions: [true],
    window_channel_scores: [[2.5, 0.5]],
    timestep_scores: [2.5],
    timestep_predictions: [true],
    intervals: [
      {
        channel_id: "A-1",
        start_idx: 10,
        end_idx: 25,
        duration_steps: 16,
        start_timestamp: "2026-01-01T00:00:10Z",
        end_timestamp: "2026-01-01T00:00:25Z",
        max_score: 3.25,
        mean_score: 2.1,
        threshold: 1.5,
        n_anomalous_windows: 2,
        channel_scores: [3.25, 0.95],
      },
    ],
    timestamps: null,
    ...overrides,
  };
}

describe("exportIntervals utilities", () => {
  it("builds RFC-4180 CSV with stable header and interval rows", () => {
    const csv = buildIntervalsCsv(makeScoreResponse());
    const lines = csv.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe(INTERVAL_CSV_COLUMNS.join(","));
    expect(lines[1]).toContain("e1_robust_zscore_smap52,A-1,robust_zscore,0,10,25,16");
    expect(lines[1]).toContain("2026-01-01T00:00:10Z,2026-01-01T00:00:25Z");
    expect(lines[1]).toContain("f0:3.250000; f1:0.950000");
  });

  it("handles empty intervals gracefully in CSV and JSON", () => {
    const emptyScore = makeScoreResponse({ intervals: [] });
    const csv = buildIntervalsCsv(emptyScore);
    expect(csv.split("\n")).toHaveLength(1);
    expect(csv).toBe(INTERVAL_CSV_COLUMNS.join(","));

    const jsonText = buildIntervalsJson(emptyScore, "2026-12-04T00:00:00Z");
    const parsed = JSON.parse(jsonText);
    expect(parsed.schema_version).toBe("1.0");
    expect(parsed.exported_at_utc).toBe("2026-12-04T00:00:00Z");
    expect(parsed.interval_count).toBe(0);
    expect(parsed.intervals).toEqual([]);
    expect(parsed.run_id).toBe("e1_robust_zscore_smap52");
  });

  it("escapes CSV cells containing commas or quotes", () => {
    const weirdScore = makeScoreResponse({
      run_id: 'run,"special"',
    });
    const csv = buildIntervalsCsv(weirdScore);
    expect(csv).toContain('"run,""special"""');
  });

  it("sanitizes filename tokens and returns false when download API is unavailable", () => {
    expect(sanitizeFilenameToken("run/with spaces:1")).toBe("run_with_spaces_1");

    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    Object.defineProperty(URL, "createObjectURL", {
      value: undefined,
      configurable: true,
    });
    expect(triggerFileDownload("a,b", "test.csv", "text/csv")).toBe(false);

    const createMock = vi.fn().mockReturnValue("blob:mock-url");
    const revokeMock = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      value: createMock,
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: revokeMock,
      configurable: true,
    });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    expect(triggerFileDownload("a,b", "test.csv", "text/csv")).toBe(true);
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeMock).toHaveBeenCalledWith("blob:mock-url");

    Object.defineProperty(URL, "createObjectURL", {
      value: origCreateObjectURL,
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: origRevokeObjectURL,
      configurable: true,
    });
    vi.restoreAllMocks();
  });
});
