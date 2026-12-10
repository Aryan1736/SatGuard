import type {
  AnomalyIntervalSchema,
  GroundTruthIntervalSchema,
} from "../api/types";

export interface IntervalOverlapMatch {
  gtStartIdx: number;
  gtEndIdx: number;
  overlapStartIdx: number;
  overlapEndIdx: number;
  overlapSteps: number;
  iou: number;
  detectionDelaySteps: number;
}

export interface IntervalGroundTruthSummary {
  overlaps: boolean;
  matches: IntervalOverlapMatch[];
  totalOverlapSteps: number;
  minDetectionDelaySteps: number | null;
}

export interface ChannelGroundTruthBreakdown {
  matchedDetectedCount: number;
  unmatchedDetectedCount: number;
  matchedGroundTruthCount: number;
  missedGroundTruthIntervals: GroundTruthIntervalSchema[];
}

export interface ScoreSummaryStats {
  peakScore: number | null;
  meanScore: number | null;
  anomalousSteps: number;
  anomalousPct: number;
}

/**
 * Compute timestep score summary statistics directly from backend ScoreResponse arrays.
 */
export function computeScoreSummaryStats(
  timestepScores: number[],
  timestepPredictions: boolean[]
): ScoreSummaryStats {
  if (timestepScores.length === 0) {
    return {
      peakScore: null,
      meanScore: null,
      anomalousSteps: 0,
      anomalousPct: 0,
    };
  }

  let peak = timestepScores[0];
  let sum = 0;
  let anomalousSteps = 0;

  for (let i = 0; i < timestepScores.length; i += 1) {
    const val = timestepScores[i];
    if (val > peak) peak = val;
    sum += val;
    if (timestepPredictions[i]) {
      anomalousSteps += 1;
    }
  }

  return {
    peakScore: peak,
    meanScore: sum / timestepScores.length,
    anomalousSteps,
    anomalousPct: (anomalousSteps / timestepScores.length) * 100,
  };
}

/**
 * Compute overlap and detection delay between a single model-detected interval
 * and available ground-truth intervals, matching backend investigation semantics.
 */
export function computeIntervalGroundTruthSummary(
  interval: Pick<AnomalyIntervalSchema, "start_idx" | "end_idx">,
  groundTruthIntervals: GroundTruthIntervalSchema[]
): IntervalGroundTruthSummary {
  const matches: IntervalOverlapMatch[] = [];
  let totalOverlapSteps = 0;
  let minDelay: number | null = null;
  const detLen = interval.end_idx - interval.start_idx + 1;

  for (const gt of groundTruthIntervals) {
    if (interval.start_idx <= gt.end_idx && interval.end_idx >= gt.start_idx) {
      const ovStart = Math.max(interval.start_idx, gt.start_idx);
      const ovEnd = Math.min(interval.end_idx, gt.end_idx);
      const ovSteps = ovEnd - ovStart + 1;
      const gtLen = gt.end_idx - gt.start_idx + 1;
      const unionSteps = detLen + gtLen - ovSteps;
      const iou = unionSteps > 0 ? ovSteps / unionSteps : 0;
      const delay = Math.max(0, interval.start_idx - gt.start_idx);

      totalOverlapSteps += ovSteps;
      if (minDelay === null || delay < minDelay) {
        minDelay = delay;
      }

      matches.push({
        gtStartIdx: gt.start_idx,
        gtEndIdx: gt.end_idx,
        overlapStartIdx: ovStart,
        overlapEndIdx: ovEnd,
        overlapSteps: ovSteps,
        iou,
        detectionDelaySteps: delay,
      });
    }
  }

  return {
    overlaps: matches.length > 0,
    matches,
    totalOverlapSteps,
    minDetectionDelaySteps: minDelay,
  };
}

/**
 * Compute channel-level detection vs. ground-truth breakdown (overlapping detections,
 * non-overlapping detections, and missed ground-truth intervals).
 */
export function computeChannelGroundTruthBreakdown(
  modelIntervals: Pick<AnomalyIntervalSchema, "start_idx" | "end_idx">[],
  groundTruthIntervals: GroundTruthIntervalSchema[]
): ChannelGroundTruthBreakdown {
  let matchedDetectedCount = 0;
  let unmatchedDetectedCount = 0;

  for (const iv of modelIntervals) {
    const hasOverlap = groundTruthIntervals.some(
      (gt) => iv.start_idx <= gt.end_idx && iv.end_idx >= gt.start_idx
    );
    if (hasOverlap) {
      matchedDetectedCount += 1;
    } else {
      unmatchedDetectedCount += 1;
    }
  }

  const missedGroundTruthIntervals: GroundTruthIntervalSchema[] = [];
  let matchedGroundTruthCount = 0;

  for (const gt of groundTruthIntervals) {
    const hasMatch = modelIntervals.some(
      (iv) => iv.start_idx <= gt.end_idx && iv.end_idx >= gt.start_idx
    );
    if (hasMatch) {
      matchedGroundTruthCount += 1;
    } else {
      missedGroundTruthIntervals.push(gt);
    }
  }

  return {
    matchedDetectedCount,
    unmatchedDetectedCount,
    matchedGroundTruthCount,
    missedGroundTruthIntervals,
  };
}
