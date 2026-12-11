import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { ApiError, apiClient } from "./api/client";
import type {
  DemoScenarioResponse,
  InvestigateResponse,
  ScoreResponse,
} from "./api/types";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );
}

const SAMPLE_SCENARIO: DemoScenarioResponse = {
  available: true,
  scenario_id: "smap-p1-e4_forecasting_cnn_smap52",
  title: "NASA SMAP Telemetry — Channel P-1",
  description:
    "Held-out spacecraft telemetry from NASA's SMAP mission (channel P-1).",
  provenance: "nasa_smap_benchmark",
  provenance_label: "NASA SMAP Public Benchmark (Held-Out Test Split)",
  is_synthetic: false,
  run_id: "e4_forecasting_cnn_smap52",
  channel_id: "P-1",
  model_type: "forecasting_cnn",
  model_label: "Causal 1D CNN Forecaster (E4)",
  spacecraft: "SMAP",
  n_timesteps: 4,
  n_features: 2,
  feature_note: "Feature 0 is continuous telemetry; feature 1 is a command flag.",
  telemetry: [
    [0.1, 0.0],
    [0.2, 0.0],
    [3.5, 1.0],
    [0.1, 0.0],
  ],
  ground_truth_available: true,
  ground_truth_intervals: [
    { start_idx: 2, end_idx: 3, anomaly_class: "contextual" },
  ],
};

const SAMPLE_SCORE: ScoreResponse = {
  run_id: "e4_forecasting_cnn_smap52",
  channel_id: "P-1",
  model_type: "forecasting_cnn",
  n_timesteps: 4,
  n_features: 2,
  n_windows: 1,
  threshold: 2.0,
  threshold_method: "quantile",
  window_config: { window_length: 100, stride: 10, label_rule: "overlap_any" },
  interval_config: { merge_gap_steps: 0, min_interval_steps: 1 },
  window_start_indices: [0],
  window_end_indices: [3],
  window_scores: [3.2],
  window_predictions: [true],
  window_channel_scores: [[2.8, 0.4]],
  timestep_scores: [0.5, 0.8, 3.2, 1.1],
  timestep_predictions: [false, false, true, false],
  intervals: [
    {
      channel_id: "P-1",
      start_idx: 2,
      end_idx: 2,
      duration_steps: 1,
      max_score: 3.2,
      mean_score: 3.2,
      threshold: 2.0,
      n_anomalous_windows: 1,
      channel_scores: [2.8, 0.4],
    },
  ],
};

const SAMPLE_INVESTIGATION: InvestigateResponse = {
  run_id: "e4_forecasting_cnn_smap52",
  channel_id: "P-1",
  model_type: "forecasting_cnn",
  n_timesteps: 4,
  n_features: 2,
  n_intervals: 1,
  include_ground_truth: true,
  investigation_config: {
    context_before_steps: 50,
    context_after_steps: 50,
    top_k_channels: 5,
  },
  reports: [
    {
      interval: SAMPLE_SCORE.intervals[0],
      provenance: {
        run_id: "e4_forecasting_cnn_smap52",
        channel_id: "P-1",
        model_type: "forecasting_cnn",
        spacecraft: "SMAP",
        n_features: 2,
        threshold: 2.0,
        threshold_method: "quantile",
        window_config: {
          window_length: 100,
          stride: 10,
          label_rule: "overlap_any",
        },
        interval_config: { merge_gap_steps: 0, min_interval_steps: 1 },
        run_config: {},
      },
      channel_evidence: {
        available: true,
        evidence_type: "feature_error_contribution",
        unavailable_reason: null,
        ranked_channels: [
          {
            feature_index: 0,
            feature_name: "f0",
            contribution_score: 2.8,
            rank: 1,
            relative_share: 0.875,
          },
        ],
        disclaimer:
          "Channel contributions show model error attribution, not confirmed physical fault root causes.",
      },
      context_window: {
        context_start_idx: 0,
        context_end_idx: 3,
        interval_start_idx: 2,
        interval_end_idx: 2,
        sample_indices: [0, 1, 2, 3],
        telemetry: SAMPLE_SCENARIO.telemetry!,
        timestep_scores: SAMPLE_SCORE.timestep_scores,
        timestep_predictions: SAMPLE_SCORE.timestep_predictions,
        threshold: 2.0,
      },
      ground_truth_overlap: {
        available: true,
        unavailable_reason: null,
        matched_ground_truth: [
          {
            gt_start_idx: 2,
            gt_end_idx: 3,
            overlap_start_idx: 2,
            overlap_end_idx: 2,
            overlap_steps: 1,
            iou: 0.5,
            detection_delay_steps: 0,
          },
        ],
        total_overlap_steps: 1,
        classification: "true_positive_overlap",
      },
    },
  ],
};

describe("Demo Mode & First-Time Onboarding", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.spyOn(apiClient, "getHealth").mockResolvedValue({
      status: "ok",
      service: "satguard-inference-api",
      version: "0.1.0",
      runs_root: "artifacts/runs",
      runs_root_exists: true,
      available_runs: ["e4_forecasting_cnn_smap52"],
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("exposes prominent Try Demo entry point on landing page while preserving Mission Control", () => {
    renderAt("/");
    const tryDemoLink = screen.getByRole("link", {
      name: /(try interactive demo|try demo)/i,
    });
    expect(tryDemoLink).toHaveAttribute("href", "/demo");

    const missionControlLink = screen.getByRole("link", {
      name: /(explore the platform|enter mission control)/i,
    });
    expect(missionControlLink).toHaveAttribute("href", "/overview");
  });

  it("guides the user through Stage 1 Introduction to Stage 2 Analysis without redundant guide UI", async () => {
    vi.spyOn(apiClient, "getDemoScenario").mockResolvedValue(SAMPLE_SCENARIO);
    renderAt("/demo");

    expect(
      await screen.findByRole("heading", {
        name: /Can AI detect unusual behaviour in a spacecraft\?/i,
      })
    ).toBeInTheDocument();

    expect(
      screen.queryByRole("button", { name: /Show Guide \(5 Concepts\)/i })
    ).not.toBeInTheDocument();

    // Results, Investigation, and Technical Details are locked until analysis runs
    expect(
      screen.getByRole("button", { name: /03 Results/i })
    ).toBeDisabled();

    fireEvent.click(
      screen.getByRole("button", { name: /START DEMONSTRATION/i })
    );

    expect(
      screen.getByRole("heading", {
        name: /How SatGuard analyzes spacecraft telemetry/i,
      })
    ).toBeInTheDocument();
  });

  it("runs real inference across all 5 guided stages and supports restarting", async () => {
    let resolveScenario: (value: DemoScenarioResponse) => void = () => {};
    vi.spyOn(apiClient, "getDemoScenario").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveScenario = resolve;
        })
    );
    const scoreSpy = vi
      .spyOn(apiClient, "scoreChannel")
      .mockResolvedValue(SAMPLE_SCORE);
    const invSpy = vi
      .spyOn(apiClient, "investigateChannel")
      .mockResolvedValue(SAMPLE_INVESTIGATION);

    renderAt("/demo");

    // Stage 1 -> Stage 2 while scenario is loading
    fireEvent.click(
      screen.getByRole("button", { name: /START DEMONSTRATION/i })
    );
    expect(
      screen.getByText(
        /Checking available spacecraft telemetry and model artifacts/i
      )
    ).toBeInTheDocument();

    resolveScenario(SAMPLE_SCENARIO);

    const runBtn = await screen.findByRole("button", { name: /RUN ANALYSIS/i });
    fireEvent.click(runBtn);

    await waitFor(() => expect(scoreSpy).toHaveBeenCalledTimes(1));

    // Auto-advances to Stage 3 (Results)
    expect(
      await screen.findByText(
        "SatGuard identified 1 unusual time interval in the spacecraft telemetry."
      )
    ).toBeInTheDocument();
    await waitFor(() => expect(invSpy).toHaveBeenCalledTimes(1));

    // Stage 3 -> Stage 4 (Investigation)
    fireEvent.click(
      screen.getByRole("button", { name: /Continue to Investigation/i })
    );
    expect(
      screen.getByRole("heading", {
        name: /Let's investigate what the AI found\./i,
      })
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /EXPLORE THIS ANOMALY/i })
    );
    expect(
      screen.getByRole("button", { name: /Hide Investigation Evidence/i })
    ).toBeInTheDocument();

    // Stage 4 -> Stage 5 (Technical Details)
    fireEvent.click(
      screen.getByRole("button", { name: /Continue to Technical Details/i })
    );
    expect(
      screen.getByRole("heading", { name: /Explore the Technical Details/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Flagged Anomaly Intervals/i)).toBeInTheDocument();

    // Restart Demonstration returns to Stage 1 and locks results again
    fireEvent.click(
      screen.getAllByRole("button", { name: /Restart Demonstration/i })[0]
    );
    expect(
      screen.getByRole("heading", {
        name: /Can AI detect unusual behaviour in a spacecraft\?/i,
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /03 Results/i })
    ).toBeDisabled();
  });

  it("renders dedicated empty-intervals state when zero intervals are detected", async () => {
    vi.spyOn(apiClient, "getDemoScenario").mockResolvedValue({
      ...SAMPLE_SCENARIO,
      is_synthetic: true,
      provenance: "synthetic_demo",
      provenance_label: "Synthetic / Simulated Demo Data (Not NASA Benchmark)",
    });
    vi.spyOn(apiClient, "scoreChannel").mockResolvedValue({
      ...SAMPLE_SCORE,
      timestep_scores: [0.2, 0.3, 0.4, 0.1],
      timestep_predictions: [false, false, false, false],
      intervals: [],
    });

    renderAt("/demo");
    await screen.findByText(
      "Synthetic / Simulated Demo Data (Not NASA Benchmark)"
    );

    fireEvent.click(
      screen.getByRole("button", { name: /START DEMONSTRATION/i })
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /RUN ANALYSIS/i })
    );

    expect(
      await screen.findByText(
        "No unusual intervals exceeded the detection threshold"
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Zero intervals crossed the threshold/i)
    ).toBeInTheDocument();
  });

  it("renders demo prerequisites unavailable state when available=false", async () => {
    vi.spyOn(apiClient, "getDemoScenario").mockResolvedValue({
      available: false,
      is_synthetic: false,
      ground_truth_available: false,
      ground_truth_intervals: [],
      unavailable_reason: "No artifacts found.",
      recovery_hint: "python -m satguard.training.experiment --synthetic",
    });

    renderAt("/demo");
    expect(
      await screen.findByText(
        "No demo model artifact is ready on the backend yet"
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText("python -m satguard.training.experiment --synthetic")
    ).toBeInTheDocument();
  });

  it("renders backend unavailable state on network error", async () => {
    vi.spyOn(apiClient, "getDemoScenario").mockRejectedValue(
      new ApiError("Unable to reach API", "network")
    );

    renderAt("/demo");
    expect(
      await screen.findByText("Backend inference service is unavailable")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("renders artifact unavailable (404), invalid data (422), and server error (500) states", async () => {
    vi.spyOn(apiClient, "getDemoScenario").mockResolvedValue(SAMPLE_SCENARIO);
    const scoreSpy = vi.spyOn(apiClient, "scoreChannel");

    renderAt("/demo");
    await screen.findByText("NASA SMAP Public Benchmark (Held-Out Test Split)");
    fireEvent.click(
      screen.getByRole("button", { name: /START DEMONSTRATION/i })
    );
    const runBtn = await screen.findByRole("button", { name: /RUN ANALYSIS/i });

    scoreSpy.mockRejectedValueOnce(
      new ApiError("Not found", "http", { status: 404 })
    );
    fireEvent.click(runBtn);
    expect(
      await screen.findByText("Required model artifact is unavailable")
    ).toBeInTheDocument();

    scoreSpy.mockRejectedValueOnce(
      new ApiError("Unprocessable", "http", { status: 422 })
    );
    fireEvent.click(runBtn);
    expect(
      await screen.findByText(
        "Demo telemetry is incompatible with the selected model"
      )
    ).toBeInTheDocument();

    scoreSpy.mockRejectedValueOnce(
      new ApiError("Internal error", "http", { status: 500 })
    );
    fireEvent.click(runBtn);
    expect(
      await screen.findByText("Unexpected server error during demo execution")
    ).toBeInTheDocument();
  });
});
