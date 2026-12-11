import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api/client";
import type {
  GroundTruthIntervalSchema,
  InvestigateResponse,
  RunMetadataResponse,
  ScoreResponse,
  StreamReplayResponse,
} from "./api/types";
import { App } from "./App";
import { AnalysisSummary } from "./components/telemetry/AnalysisSummary";
import { IntervalInvestigationPanel } from "./components/telemetry/IntervalInvestigationPanel";
import { IntervalsTableCard } from "./components/telemetry/IntervalsTableCard";
import { RunComparisonView } from "./components/telemetry/RunComparisonView";
import { ScoreTimelineChart } from "./components/telemetry/ScoreTimelineChart";
import { StreamReplayPlayer } from "./components/telemetry/StreamReplayPlayer";

function jsonResponse(payload: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(payload), {
      status,
      headers: { "Content-Type": "application/json" },
    })
  );
}

const SAMPLE_RUN_META: RunMetadataResponse = {
  run_id: "e4_forecasting_cnn_smap52",
  model_type: "forecasting_cnn",
  timestamp_utc: "2026-12-10T00:00:00Z",
  dataset: {
    dataset_name: "smap_msl",
    subset: "SMAP",
    is_synthetic: false,
    n_channels: 52,
  },
  channel_ids: ["P-1"],
  n_features: 25,
  channel_feature_counts: { "P-1": 25 },
  feature_indices: null,
  expected_input_n_features: 25,
  window_config: { window_length: 100, stride: 10, label_rule: "overlap_any" },
  threshold_config: null,
  evaluation_summary: {
    micro: {
      f1: 0.7123,
      precision: 0.68,
      recall: 0.75,
      event_recall: 0.85,
      false_alarm_rate: 0.0123,
      mean_detection_delay: 14.5,
    },
  },
};

const SAMPLE_SCORE: ScoreResponse = {
  run_id: "e4_forecasting_cnn_smap52",
  channel_id: "P-1",
  model_type: "forecasting_cnn",
  n_timesteps: 10,
  n_features: 2,
  n_windows: 4,
  threshold: 2.0,
  threshold_method: "quantile",
  window_config: { window_length: 4, stride: 2, label_rule: "overlap_any" },
  interval_config: { merge_gap_steps: 0, min_interval_steps: 1 },
  window_start_indices: [0, 2, 4, 6],
  window_end_indices: [3, 5, 7, 9],
  window_scores: [0.5, 3.2, 0.8, 2.9],
  window_predictions: [false, true, false, true],
  window_channel_scores: [
    [0.3, 0.2],
    [2.6, 0.6],
    [0.5, 0.3],
    [2.2, 0.7],
  ],
  timestep_scores: [0.4, 0.5, 3.2, 3.1, 0.8, 0.7, 2.9, 2.5, 0.6, 0.4],
  timestep_predictions: [
    false,
    false,
    true,
    true,
    false,
    false,
    true,
    true,
    false,
    false,
  ],
  intervals: [
    {
      channel_id: "P-1",
      start_idx: 2,
      end_idx: 3,
      duration_steps: 2,
      max_score: 3.2,
      mean_score: 3.15,
      threshold: 2.0,
      n_anomalous_windows: 1,
      channel_scores: [2.6, 0.6],
    },
    {
      channel_id: "P-1",
      start_idx: 6,
      end_idx: 7,
      duration_steps: 2,
      max_score: 2.9,
      mean_score: 2.7,
      threshold: 2.0,
      n_anomalous_windows: 1,
      channel_scores: [2.2, 0.7],
    },
  ],
};

const SAMPLE_GT: GroundTruthIntervalSchema[] = [
  { start_idx: 1, end_idx: 4, anomaly_class: "contextual" },
  { start_idx: 8, end_idx: 9, anomaly_class: "point" },
];

const SAMPLE_INVESTIGATION_REPORT: InvestigateResponse["reports"][0] = {
  interval: SAMPLE_SCORE.intervals[0],
  provenance: {
    run_id: "e4_forecasting_cnn_smap52",
    channel_id: "P-1",
    model_type: "forecasting_cnn",
    spacecraft: "SMAP",
    n_features: 2,
    threshold: 2.0,
    threshold_method: "quantile",
    window_config: { window_length: 4, stride: 2, label_rule: "overlap_any" },
    interval_config: { merge_gap_steps: 0, min_interval_steps: 1 },
    run_config: {},
  },
  channel_evidence: {
    available: true,
    evidence_type: "forecasting_squared_error",
    unavailable_reason: null,
    ranked_channels: [
      {
        feature_index: 0,
        feature_name: "telemetry_0",
        contribution_score: 2.6,
        rank: 1,
        relative_share: 0.8125,
      },
      {
        feature_index: 1,
        feature_name: "cmd_flag_1",
        contribution_score: 0.6,
        rank: 2,
        relative_share: 0.1875,
      },
    ],
    disclaimer:
      "Channel contributions reflect model score attribution only and do not establish physical root cause.",
  },
  context_window: {
    context_start_idx: 10,
    context_end_idx: 15,
    interval_start_idx: 12,
    interval_end_idx: 13,
    sample_indices: [10, 11, 12, 13, 14, 15],
    telemetry: [
      [0.1, 0.0],
      [0.2, 0.0],
      [3.5, 1.0],
      [3.1, 1.0],
      [0.2, 0.0],
      [0.1, 0.0],
    ],
    timestep_scores: [0.5, 0.8, 3.2, 3.1, 0.7, 0.4],
    timestep_predictions: [false, false, true, true, false, false],
    threshold: 2.0,
  },
  ground_truth_overlap: {
    available: true,
    unavailable_reason: null,
    matched_ground_truth: [
      {
        gt_start_idx: 11,
        gt_end_idx: 14,
        overlap_start_idx: 12,
        overlap_end_idx: 13,
        overlap_steps: 2,
        iou: 0.5,
        detection_delay_steps: 1,
      },
    ],
    total_overlap_steps: 2,
    classification: "true_positive_overlap",
  },
};

describe("Results & Anomaly Investigation (Phase 5)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders analysis summary with score metrics, ground truth breakdown, and benchmark context", () => {
    render(
      <AnalysisSummary
        score={SAMPLE_SCORE}
        telemetrySource="dataset"
        datasetLabel="SMAP"
        groundTruthAvailable={true}
        groundTruthIntervals={SAMPLE_GT}
        runMetadata={SAMPLE_RUN_META}
      />
    );

    expect(
      screen.getByText(/2 anomalous intervals detected/i)
    ).toBeInTheDocument();
    expect(screen.getByText("P-1")).toBeInTheDocument();
    expect(screen.getByText(/\(SMAP\)/i)).toBeInTheDocument();
    expect(screen.getByText(/3\.2000/i)).toBeInTheDocument();
    expect(screen.getByText(/1 overlapping reference · 1 reference missed/i)).toBeInTheDocument();
    expect(screen.getByText(/Run F1:/i)).toBeInTheDocument();
    expect(
      screen.getByText(/not failure probabilities/i)
    ).toBeInTheDocument();
  });

  it("renders zero-detection state as a valid result rather than an error", () => {
    const zeroScore: ScoreResponse = {
      ...SAMPLE_SCORE,
      timestep_scores: [0.2, 0.3, 0.4, 0.2, 0.1, 0.3, 0.4, 0.2, 0.3, 0.1],
      timestep_predictions: new Array(10).fill(false),
      intervals: [],
    };

    render(
      <AnalysisSummary
        score={zeroScore}
        telemetrySource="dataset"
        datasetLabel="SMAP"
        groundTruthAvailable={false}
        groundTruthUnavailableReason="Excluded channel"
      />
    );

    expect(
      screen.getByText("No anomalous intervals detected")
    ).toBeInTheDocument();
    expect(screen.getByText("Within Threshold")).toBeInTheDocument();
    expect(
      screen.getByText(/below the detection threshold/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Excluded channel/i)).toBeInTheDocument();
  });

  it("renders ScoreTimelineChart with interactive interval selection", () => {
    const onSelectInterval = vi.fn();

    render(
      <ScoreTimelineChart
        timestepScores={SAMPLE_SCORE.timestep_scores}
        threshold={SAMPLE_SCORE.threshold}
        modelIntervals={SAMPLE_SCORE.intervals}
        groundTruthIntervals={SAMPLE_GT}
        groundTruthAvailable={true}
        selectedIntervalIndex={0}
        onSelectInterval={onSelectInterval}
      />
    );

    expect(screen.getByText(/Threshold \(2\.0000\)/i)).toBeInTheDocument();
    const bandBtn = screen.getByRole("button", {
      name: /Investigate detected interval #2 \[6, 7\]/i,
    });
    fireEvent.click(bandBtn);
    expect(onSelectInterval).toHaveBeenCalledWith(1);
  });

  it("renders IntervalsTableCard with GT overlap, detection delay, and CSV/JSON export", () => {
    render(
      <IntervalsTableCard
        score={SAMPLE_SCORE}
        groundTruthIntervals={SAMPLE_GT}
        groundTruthAvailable={true}
        selectedIntervalIndex={0}
        onInvestigateInterval={vi.fn()}
      />
    );

    expect(screen.getByText(/Overlap \(2 steps, \+1d\)/i)).toBeInTheDocument();
    expect(screen.getByText("No Ref Overlap")).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "Export CSV" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export JSON" })).toBeInTheDocument();
  });

  it("renders IntervalInvestigationPanel with aligned context indices, channel evidence, GT state, and interval navigation", () => {
    const onSelectInterval = vi.fn();

    render(
      <IntervalInvestigationPanel
        state={{
          status: "ready",
          intervalIndex: 0,
          data: SAMPLE_INVESTIGATION_REPORT,
          error: null,
        }}
        totalIntervals={2}
        channelGroundTruthIntervals={SAMPLE_GT}
        contextBeforeSteps={2}
        contextAfterSteps={2}
        topKChannels={5}
        includeGroundTruth={true}
        onSelectInterval={onSelectInterval}
        onChangeContextBefore={vi.fn()}
        onChangeContextAfter={vi.fn()}
        onChangeTopK={vi.fn()}
        onChangeIncludeGroundTruth={vi.fn()}
        onRefresh={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText("Interval 1 of 2")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Previous Interval" })
    ).toBeDisabled();
    const nextBtn = screen.getByRole("button", { name: "Next Interval" });
    expect(nextBtn).toBeEnabled();
    fireEvent.click(nextBtn);
    expect(onSelectInterval).toHaveBeenCalledWith(1);

    // Channel evidence & research integrity disclaimer
    expect(screen.getByText("telemetry_0")).toBeInTheDocument();
    expect(screen.getByText("81.3%")).toBeInTheDocument();
    expect(
      screen.getByText(/not confirmed physical root cause/i)
    ).toBeInTheDocument();

    // Context window alignment: indexOffset=10 -> starts at 10, ends at 15
    expect(screen.getAllByText("10").length).toBeGreaterThan(0);
    expect(screen.getAllByText("15").length).toBeGreaterThan(0);

    // Ground truth overlap details
    expect(screen.getByText("[11, 14]")).toBeInTheDocument();
    expect(screen.getByText("0.5000")).toBeInTheDocument();
    expect(screen.getByText("1 steps")).toBeInTheDocument();
  });

  it("renders StreamReplayPlayer loading, error, and completion states with scrubber", () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <StreamReplayPlayer
        state={{ status: "loading", data: null, error: null }}
        telemetrySeriesList={[]}
        normalizeTelemetry={false}
        onRetry={onRetry}
        onClose={vi.fn()}
      />
    );
    expect(
      screen.getByText(/Preparing chronological replay/i)
    ).toBeInTheDocument();

    rerender(
      <StreamReplayPlayer
        state={{
          status: "error",
          data: null,
          error: new ApiError("Replay failed", "http", { status: 500 }),
        }}
        telemetrySeriesList={[]}
        normalizeTelemetry={false}
        onRetry={onRetry}
        onClose={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    const replayReady: StreamReplayResponse = {
      ...SAMPLE_SCORE,
      include_ground_truth: false,
      window_scores: SAMPLE_SCORE.window_scores,
      finalized_intervals: SAMPLE_SCORE.intervals,
      emitted_window_steps: [
        {
          sample_idx: 3,
          window_start_idx: 0,
          window_end_idx: 4,
          window_score: 0.5,
          window_prediction: false,
          n_provisional_intervals: 0,
          n_finalized_intervals: 0,
        },
        {
          sample_idx: 9,
          window_start_idx: 6,
          window_end_idx: 10,
          window_score: 2.9,
          window_prediction: true,
          n_provisional_intervals: 0,
          n_finalized_intervals: 2,
        },
      ],
      ground_truth_comparison: null,
    };

    rerender(
      <StreamReplayPlayer
        state={{ status: "ready", data: replayReady, error: null }}
        telemetrySeriesList={[]}
        normalizeTelemetry={false}
        onRetry={onRetry}
        onClose={vi.fn()}
      />
    );

    const scrubber = screen.getByRole("slider", {
      name: "Replay step scrubber",
    });
    fireEvent.change(scrubber, { target: { value: "1" } });
    expect(
      screen.getByText(/Replay complete — 2 finalized intervals/i)
    ).toBeInTheDocument();
  });

  it("renders RunComparisonView with agreement/disagreement, thresholds, and research disclaimer", () => {
    const scoreB: ScoreResponse = {
      ...SAMPLE_SCORE,
      run_id: "e1_robust_zscore_smap52",
      model_type: "robust_zscore",
      threshold: 3.0,
      timestep_predictions: [
        false,
        false,
        true,
        false,
        false,
        false,
        false,
        false,
        false,
        false,
      ],
      intervals: [
        {
          channel_id: "P-1",
          start_idx: 2,
          end_idx: 2,
          duration_steps: 1,
          max_score: 3.2,
          mean_score: 3.2,
          threshold: 3.0,
          n_anomalous_windows: 1,
          channel_scores: [2.6, 0.6],
        },
      ],
    };

    render(
      <RunComparisonView
        runAId={SAMPLE_SCORE.run_id}
        runBId={scoreB.run_id}
        runAState={{ status: "ready", data: SAMPLE_SCORE, error: null }}
        runBState={{ status: "ready", data: scoreB, error: null }}
        groundTruthState={{
          status: "ready",
          data: {
            channel_id: "P-1",
            spacecraft: "SMAP",
            available: true,
            num_values: 10,
            intervals: SAMPLE_GT,
            reason: null,
          },
          error: null,
        }}
        telemetrySeriesList={[]}
        normalizeTelemetry={false}
      />
    );

    expect(
      screen.getByText(/Model agreement does not establish correctness/i)
    ).toBeInTheDocument();
    expect(screen.getByText("70.0%")).toBeInTheDocument();
    expect(screen.getAllByText("1 steps").length).toBeGreaterThan(0);
    expect(screen.getByText(/A-only: 3 · B-only: 0/i)).toBeInTheDocument();
  });

  it("synchronizes interval selection from timeline and investigation navigation in /telemetry", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/health")) {
        return jsonResponse({
          status: "ok",
          service: "satguard-inference-api",
          version: "0.1.0",
          runs_root: "artifacts/runs",
          runs_root_exists: true,
          available_runs: ["e4_forecasting_cnn_smap52"],
        });
      }
      if (url.endsWith("/runs")) {
        return jsonResponse({ total_runs: 1, runs: [SAMPLE_RUN_META] });
      }
      if (url.endsWith("/runs/e4_forecasting_cnn_smap52")) {
        return jsonResponse(SAMPLE_RUN_META);
      }
      if (url.includes("/datasets/smap-msl/channels?")) {
        return jsonResponse({
          dataset: "smap_msl",
          subset_policy: "smap_53",
          total_channels: 1,
          channels: [
            {
              channel_id: "P-1",
              spacecraft: "SMAP",
              included: true,
              sample_count: 10,
              has_test_data: true,
              has_ground_truth: true,
              notes: null,
            },
          ],
        });
      }
      if (url.endsWith("/telemetry")) {
        return jsonResponse({
          channel_id: "P-1",
          spacecraft: "SMAP",
          split: "test",
          n_timesteps: 10,
          n_features: 2,
          telemetry: new Array(10).fill([0.1, 0.0]),
        });
      }
      if (url.endsWith("/ground-truth")) {
        return jsonResponse({
          channel_id: "P-1",
          spacecraft: "SMAP",
          available: true,
          num_values: 10,
          intervals: SAMPLE_GT,
          reason: null,
        });
      }
      if (url.endsWith("/score")) {
        return jsonResponse(SAMPLE_SCORE);
      }
      if (url.endsWith("/investigate")) {
        const body = JSON.parse(String(init?.body ?? "{}"));
        const idx = body.interval_index ?? 0;
        return jsonResponse({
          run_id: SAMPLE_SCORE.run_id,
          channel_id: "P-1",
          model_type: "forecasting_cnn",
          n_timesteps: 10,
          n_features: 2,
          n_intervals: 2,
          include_ground_truth: true,
          investigation_config: {
            context_before_steps: 2,
            context_after_steps: 2,
            top_k_channels: 5,
          },
          reports: [
            {
              ...SAMPLE_INVESTIGATION_REPORT,
              interval: SAMPLE_SCORE.intervals[idx],
            },
          ],
        });
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/telemetry"]}>
        <App />
      </MemoryRouter>
    );

    const scoreBtn = await screen.findByRole("button", {
      name: "RUN ANOMALY DETECTION",
    });
    await waitFor(() => expect(scoreBtn).toBeEnabled());
    fireEvent.click(scoreBtn);

    const bandBtn = await screen.findByRole("button", {
      name: /Investigate detected interval #1 \[2, 3\]/i,
    });
    fireEvent.click(bandBtn);

    expect(await screen.findByText("Interval 1 of 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next Interval" }));
    expect(await screen.findByText("Interval 2 of 2")).toBeInTheDocument();
  });
});
