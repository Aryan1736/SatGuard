import { describe, expect, it } from "vitest";
import {
  computeChannelGroundTruthBreakdown,
  computeIntervalGroundTruthSummary,
  computeScoreSummaryStats,
} from "./intervalOverlap";

describe("intervalOverlap utilities", () => {
  it("computes score summary stats from timestep arrays", () => {
    const stats = computeScoreSummaryStats(
      [0.5, 1.0, 3.0, 1.5],
      [false, false, true, false]
    );
    expect(stats.peakScore).toBe(3.0);
    expect(stats.meanScore).toBeCloseTo(1.5, 6);
    expect(stats.anomalousSteps).toBe(1);
    expect(stats.anomalousPct).toBeCloseTo(25.0, 6);
  });

  it("handles empty score arrays cleanly", () => {
    const stats = computeScoreSummaryStats([], []);
    expect(stats.peakScore).toBeNull();
    expect(stats.meanScore).toBeNull();
    expect(stats.anomalousSteps).toBe(0);
    expect(stats.anomalousPct).toBe(0);
  });

  it("computes overlap, IoU, and detection delay matching backend semantics", () => {
    const summary = computeIntervalGroundTruthSummary(
      { start_idx: 12, end_idx: 18 },
      [
        { start_idx: 10, end_idx: 15, anomaly_class: "point" },
        { start_idx: 30, end_idx: 35, anomaly_class: "contextual" },
      ]
    );
    expect(summary.overlaps).toBe(true);
    expect(summary.matches).toHaveLength(1);
    expect(summary.matches[0]).toEqual({
      gtStartIdx: 10,
      gtEndIdx: 15,
      overlapStartIdx: 12,
      overlapEndIdx: 15,
      overlapSteps: 4,
      iou: 4 / 9,
      detectionDelaySteps: 2,
    });
    expect(summary.totalOverlapSteps).toBe(4);
    expect(summary.minDetectionDelaySteps).toBe(2);
  });

  it("identifies matched, unmatched, and missed ground-truth intervals", () => {
    const breakdown = computeChannelGroundTruthBreakdown(
      [
        { start_idx: 10, end_idx: 14 },
        { start_idx: 50, end_idx: 52 },
      ],
      [
        { start_idx: 8, end_idx: 12, anomaly_class: "point" },
        { start_idx: 80, end_idx: 85, anomaly_class: "contextual" },
      ]
    );
    expect(breakdown.matchedDetectedCount).toBe(1);
    expect(breakdown.unmatchedDetectedCount).toBe(1);
    expect(breakdown.matchedGroundTruthCount).toBe(1);
    expect(breakdown.missedGroundTruthIntervals).toEqual([
      { start_idx: 80, end_idx: 85, anomaly_class: "contextual" },
    ]);
  });
});
