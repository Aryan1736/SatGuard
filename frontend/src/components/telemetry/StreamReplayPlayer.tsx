import { useEffect, useMemo, useState } from "react";
import type { ApiError } from "../../api/client";
import type {
  GroundTruthIntervalSchema,
  StreamReplayResponse,
} from "../../api/types";
import {
  ScoreTimelineChart,
  type TelemetrySeriesItem,
} from "./ScoreTimelineChart";

export type ReplayLoadState =
  | { status: "idle"; data: null; error: null }
  | { status: "loading"; data: null; error: null }
  | { status: "ready"; data: StreamReplayResponse; error: null }
  | { status: "error"; data: null; error: ApiError };

interface StreamReplayPlayerProps {
  state: ReplayLoadState;
  telemetrySeriesList: TelemetrySeriesItem[];
  normalizeTelemetry: boolean;
  selectedIntervalIndex?: number | null;
  isInvestigating?: boolean;
  onInvestigateInterval?: (intervalIndex: number) => void;
  onRetry: () => void;
  onClose: () => void;
}

type PlaybackSpeed = 1 | 2 | 5 | 10;

const SPEED_INTERVAL_MS: Record<PlaybackSpeed, number> = {
  1: 500,
  2: 250,
  5: 100,
  10: 50,
};

function formatScore(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e5 || (value !== 0 && abs < 1e-3)) {
    return value.toExponential(2);
  }
  return value.toFixed(4);
}

export function StreamReplayPlayer({
  state,
  telemetrySeriesList,
  normalizeTelemetry,
  selectedIntervalIndex = null,
  isInvestigating = false,
  onInvestigateInterval,
  onRetry,
  onClose,
}: StreamReplayPlayerProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);

  const replayData = state.status === "ready" ? state.data : null;
  const steps = replayData?.emitted_window_steps ?? [];

  useEffect(() => {
    setStepIndex(0);
    setIsPlaying(false);
  }, [replayData]);

  useEffect(() => {
    if (!isPlaying || steps.length === 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setStepIndex((prev) => {
        if (prev >= steps.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        const next = prev + 1;
        if (next >= steps.length - 1) {
          setIsPlaying(false);
        }
        return next;
      });
    }, SPEED_INTERVAL_MS[speed]);

    return () => window.clearInterval(timer);
  }, [isPlaying, speed, steps.length]);

  const safeStepIndex =
    steps.length === 0 ? 0 : Math.min(Math.max(0, stepIndex), steps.length - 1);
  const currentStep = steps[safeStepIndex] ?? null;
  const isAtEnd = steps.length > 0 && safeStepIndex >= steps.length - 1;

  const visibleTimesteps = useMemo(() => {
    if (!replayData || !currentStep) {
      return 0;
    }
    if (isAtEnd) {
      return replayData.n_timesteps;
    }
    return Math.min(
      replayData.n_timesteps,
      Math.max(1, currentStep.window_end_idx)
    );
  }, [currentStep, isAtEnd, replayData]);

  const progressiveScores = useMemo(() => {
    if (!replayData || visibleTimesteps === 0) {
      return [];
    }
    return replayData.timestep_scores.slice(0, visibleTimesteps);
  }, [replayData, visibleTimesteps]);

  const progressiveTelemetry = useMemo<TelemetrySeriesItem[]>(() => {
    if (visibleTimesteps === 0) {
      return [];
    }
    return telemetrySeriesList.map((series) => ({
      ...series,
      values: series.values.slice(0, visibleTimesteps),
    }));
  }, [telemetrySeriesList, visibleTimesteps]);

  const groundTruthIntervals = useMemo<GroundTruthIntervalSchema[]>(() => {
    if (!replayData?.ground_truth_comparison) {
      return [];
    }
    return replayData.ground_truth_comparison.ground_truth_intervals
      .filter((pair) => pair.length >= 2)
      .map(([start_idx, end_idx]) => ({
        start_idx,
        end_idx,
        anomaly_class: null,
      }));
  }, [replayData]);

  if (state.status === "idle") {
    return null;
  }

  if (state.status === "loading") {
    return (
      <section className="card" aria-label="Streaming replay loading" role="status">
        <div className="card-header">
          <div>
            <p className="wf-step-kicker">TELEMETRY REPLAY</p>
            <h2 className="card-title">Chronological Streaming Replay</h2>
            <p className="card-subtitle">
              Chronological playback over stored or uploaded telemetry.
            </p>
          </div>
          <button type="button" className="btn btn--sm" onClick={onClose}>
            Cancel
          </button>
        </div>
        <div className="alert">
          <div className="alert-title">Preparing chronological replay...</div>
          <p className="alert-body">
            Evaluating sliding windows in strict chronological order.
          </p>
        </div>
      </section>
    );
  }

  if (state.status === "error") {
    return (
      <section className="card" aria-label="Streaming replay error" role="alert">
        <div className="card-header">
          <div>
            <p className="wf-step-kicker">TELEMETRY REPLAY</p>
            <h2 className="card-title">Chronological Streaming Replay</h2>
            <p className="card-subtitle">
              Chronological playback over stored or uploaded telemetry.
            </p>
          </div>
          <button type="button" className="btn btn--sm" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="alert alert--error">
          <div className="alert-title">Streaming replay failed</div>
          <p className="alert-body">{state.error.message}</p>
          <div className="export-actions">
            <button type="button" className="btn btn--sm" onClick={onRetry}>
              Retry
            </button>
          </div>
        </div>
      </section>
    );
  }

  const data = replayData!;
  const progressPct =
    steps.length > 0 ? ((safeStepIndex + 1) / steps.length) * 100 : 0;
  const statusLabel = isPlaying
    ? "Playing"
    : isAtEnd
      ? "Completed"
      : "Paused";

  const handlePlayPause = () => {
    if (steps.length === 0) {
      return;
    }
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (isAtEnd) {
      setStepIndex(0);
    }
    setIsPlaying(true);
  };

  return (
    <section className="card" aria-labelledby="stream-replay-heading">
      <div className="card-header">
        <div>
          <p className="wf-step-kicker">
            TELEMETRY REPLAY · {data.channel_id} · {data.run_id}
          </p>
          <h2 id="stream-replay-heading" className="card-title">
            Chronological Streaming Replay
          </h2>
          <p className="card-subtitle">
            Simulated chronological playback over stored/uploaded telemetry via{" "}
            <code className="mono">POST /stream/replay</code> (not a live
            spacecraft connection).
          </p>
        </div>
        <div className="export-actions">
          <span
            className={`badge mono ${
              isAtEnd ? "badge--ok" : isPlaying ? "badge--anomaly" : ""
            }`}
          >
            {statusLabel}
          </span>
          <button type="button" className="btn btn--sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>

      {steps.length === 0 || !currentStep ? (
        <p className="muted-note">
          No window steps were emitted during replay (sequence length{" "}
          <code className="mono">{data.n_timesteps}</code>, window length{" "}
          <code className="mono">{data.window_config.window_length}</code>).
        </p>
      ) : (
        <>
          <div className="replay-toolbar">
            <div className="export-actions" role="group" aria-label="Replay controls">
              <button
                type="button"
                className="btn btn--sm btn--primary"
                onClick={handlePlayPause}
              >
                {isPlaying ? "Pause" : isAtEnd ? "Replay" : "Play"}
              </button>
              <button
                type="button"
                className="btn btn--sm"
                disabled={safeStepIndex <= 0}
                onClick={() => {
                  setIsPlaying(false);
                  setStepIndex((prev) => Math.max(0, prev - 1));
                }}
              >
                Step Back
              </button>
              <button
                type="button"
                className="btn btn--sm"
                disabled={isAtEnd}
                onClick={() => {
                  setIsPlaying(false);
                  setStepIndex((prev) => Math.min(steps.length - 1, prev + 1));
                }}
              >
                Step Forward
              </button>
              <button
                type="button"
                className="btn btn--sm"
                disabled={safeStepIndex === 0 && !isPlaying}
                onClick={() => {
                  setIsPlaying(false);
                  setStepIndex(0);
                }}
              >
                Reset
              </button>
              <button
                type="button"
                className="btn btn--sm"
                disabled={isAtEnd}
                onClick={() => {
                  setIsPlaying(false);
                  setStepIndex(steps.length - 1);
                }}
              >
                Jump to End
              </button>
            </div>

            <div className="field" style={{ minWidth: "110px" }}>
              <label htmlFor="replay-speed-select" className="field-label">
                Speed
              </label>
              <select
                id="replay-speed-select"
                className="field-select mono"
                value={speed}
                onChange={(event) =>
                  setSpeed(Number(event.target.value) as PlaybackSpeed)
                }
              >
                <option value={1}>1x</option>
                <option value={2}>2x</option>
                <option value={5}>5x</option>
                <option value={10}>10x</option>
              </select>
            </div>
          </div>

          <div className="replay-progress-wrap">
            <div className="replay-progress-meta mono">
              <span>
                Step {safeStepIndex + 1} / {steps.length} · Sample{" "}
                {currentStep.sample_idx + 1} / {data.n_timesteps} (
                {progressPct.toFixed(0)}%)
              </span>
              <span>
                Window [{currentStep.window_start_idx},{" "}
                {currentStep.window_end_idx}) · {data.model_type}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={steps.length - 1}
              value={safeStepIndex}
              aria-label="Replay step scrubber"
              className="replay-scrubber"
              onChange={(event) => {
                setIsPlaying(false);
                setStepIndex(Number(event.target.value));
              }}
            />
            <div className="replay-progress-track" aria-hidden="true">
              <div
                className="replay-progress-fill"
                style={{ width: `${progressPct.toFixed(1)}%` }}
              />
            </div>
          </div>

          {isAtEnd ? (
            <div className="alert" role="status" style={{ marginBottom: "14px" }}>
              <div className="alert-title">
                Replay complete — {data.finalized_intervals.length} finalized{" "}
                {data.finalized_intervals.length === 1 ? "interval" : "intervals"}
              </div>
              <p className="alert-body">
                End-of-stream finalized intervals match batch scoring for{" "}
                <code className="mono">{data.channel_id}</code>.
              </p>
            </div>
          ) : null}

          <section
            className="ov-summary-grid"
            aria-label="Replay step summary"
            style={{ marginBottom: "16px" }}
          >
            <div className="ov-summary-cell">
              <span className="ov-kv-label">Current Window Score</span>
              <span className="ov-summary-value mono">
                {formatScore(currentStep.window_score)}
              </span>
              <span className="ov-summary-meta mono">
                {currentStep.window_prediction
                  ? "Anomalous (> threshold)"
                  : "Within threshold"}{" "}
                · thr {data.threshold.toFixed(4)}
              </span>
            </div>
            <div className="ov-summary-cell">
              <span className="ov-kv-label">Provisional Intervals (Step)</span>
              <span className="ov-summary-value mono">
                {currentStep.n_provisional_intervals}
              </span>
              <span className="ov-summary-meta">
                Open / unfinalized count at this step
              </span>
            </div>
            <div className="ov-summary-cell">
              <span className="ov-kv-label">Finalized Intervals (Step)</span>
              <span className="ov-summary-value mono">
                {currentStep.n_finalized_intervals}
              </span>
              <span className="ov-summary-meta mono">
                End-of-stream total: {data.finalized_intervals.length}
              </span>
            </div>
            <div className="ov-summary-cell">
              <span className="ov-kv-label">
                Ground-Truth Comparison (Eval Ref)
              </span>
              <span className="ov-summary-value mono">
                {data.ground_truth_comparison
                  ? `${data.ground_truth_comparison.finalized_interval_gt_overlaps} TP / ${data.ground_truth_comparison.finalized_interval_false_alarms} FA`
                  : "Not included"}
              </span>
              <span className="ov-summary-meta">
                {data.ground_truth_comparison
                  ? `${data.ground_truth_comparison.n_timesteps_evaluated} steps (evaluation only)`
                  : "No reference labels attached"}
              </span>
            </div>
          </section>

          <ScoreTimelineChart
            timestepScores={progressiveScores}
            threshold={data.threshold}
            modelIntervals={isAtEnd ? data.finalized_intervals : []}
            groundTruthIntervals={groundTruthIntervals}
            groundTruthAvailable={Boolean(data.ground_truth_comparison)}
            telemetrySeriesList={progressiveTelemetry}
            normalizeTelemetry={normalizeTelemetry}
            selectedIntervalIndex={isAtEnd ? selectedIntervalIndex : null}
            onSelectInterval={isAtEnd ? onInvestigateInterval : undefined}
          />

          <div className="investigation-section">
            <h3 className="card-title">
              Finalized Intervals (
              {isAtEnd ? data.finalized_intervals.length : "Pending end-of-stream"}
              )
            </h3>
            {!isAtEnd ? (
              <p className="muted-note">
                Advance to the final replay step (or click Jump to End) to
                inspect end-of-stream finalized interval details.
              </p>
            ) : data.finalized_intervals.length === 0 ? (
              <p className="muted-note">
                No finalized intervals exceeded threshold{" "}
                <code className="mono">{data.threshold.toFixed(4)}</code>.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Range</th>
                      <th>Steps</th>
                      <th>Max Score</th>
                      <th>Mean Score</th>
                      {onInvestigateInterval ? <th>Action</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {data.finalized_intervals.map((iv, idx) => {
                      const isSelected = selectedIntervalIndex === idx;
                      return (
                        <tr
                          key={`${iv.start_idx}-${iv.end_idx}-${idx}`}
                          className={
                            isSelected ? "table-row--selected" : undefined
                          }
                        >
                          <td className="mono">
                            [{iv.start_idx}, {iv.end_idx}]
                          </td>
                          <td className="mono">{iv.duration_steps}</td>
                          <td className="mono">{formatScore(iv.max_score)}</td>
                          <td className="mono">{formatScore(iv.mean_score)}</td>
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
          </div>
        </>
      )}
    </section>
  );
}
