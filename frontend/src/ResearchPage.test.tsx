import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import type {
  ResearchArtifactsResponse,
  RunChannelEvaluationResponse,
  RunMetadataResponse,
} from "./api/types";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const MOCK_RUNS: Record<string, RunMetadataResponse> = {
  e1_robust_zscore_smap52: {
    run_id: "e1_robust_zscore_smap52",
    model_type: "robust_zscore",
    timestamp_utc: "2026-12-02T16:43:37Z",
    dataset: {
      dataset_name: "smap_msl",
      subset: "SMAP",
      is_synthetic: false,
      n_channels: 52,
    },
    channel_ids: ["A-1", "P-1"],
    n_features: 25,
    channel_feature_counts: { "A-1": 25, "P-1": 25 },
    window_config: {
      window_length: 100,
      stride: 10,
      label_rule: "overlap_any",
    },
    threshold_config: { method: "quantile", quantile: 0.99 },
    evaluation_summary: { n_channels: 52, micro: { f1: 0.2688 } },
  },
  e4_forecasting_cnn_msl26: {
    run_id: "e4_forecasting_cnn_msl26",
    model_type: "forecasting_cnn",
    timestamp_utc: "2026-12-03T10:00:00Z",
    dataset: {
      dataset_name: "smap_msl",
      subset: "MSL",
      is_synthetic: false,
      n_channels: 26,
    },
    channel_ids: ["M-1"],
    n_features: 55,
    channel_feature_counts: { "M-1": 55 },
    window_config: {
      window_length: 100,
      stride: 10,
      label_rule: "overlap_any",
    },
    threshold_config: { method: "quantile", quantile: 0.99 },
    evaluation_summary: { n_channels: 26, micro: { f1: 0.218 } },
  },
};

const MOCK_ARTIFACTS: ResearchArtifactsResponse = {
  leaderboard: {
    available: true,
    source_artifact: "artifacts/runs/leaderboard/leaderboard.json",
    sort_by: "micro_f1",
    strict_protocol: false,
    entries: [
      {
        name: "E1",
        benchmark: "SMAP",
        subset: "SMAP",
        dataset_name: "smap_msl",
        model_type: "robust_zscore",
        n_channels: 52,
        total_events: 66,
        detected_events: 39,
        time_agg: "max",
        micro_precision: 0.194,
        micro_recall: 0.436,
        micro_f1: 0.269,
        micro_far: 0.256,
        micro_event_recall: 0.591,
        micro_event_precision: 0.172,
        micro_fa_events_per_1k_steps: 0.801,
        micro_mean_detection_delay: 69.8,
        zero_detection_channels: 16,
        protocol_compatible: true,
        protocol_mismatches: [],
        protocol_warnings: [],
      },
      {
        name: "E4",
        benchmark: "SMAP",
        subset: "SMAP",
        dataset_name: "smap_msl",
        model_type: "forecasting_cnn",
        n_channels: 52,
        total_events: 66,
        detected_events: 43,
        time_agg: "mean",
        micro_precision: null,
        micro_recall: 0.365,
        micro_f1: 0.234,
        micro_far: 0.248,
        micro_event_recall: 0.652,
        micro_event_precision: 0.133,
        micro_fa_events_per_1k_steps: 0.898,
        micro_mean_detection_delay: 185.8,
        zero_detection_channels: 15,
        protocol_compatible: false,
        protocol_mismatches: ["time_agg=mean != max (E1)"],
        protocol_warnings: [],
      },
      {
        name: "E4-MSL",
        benchmark: "MSL",
        subset: "MSL",
        dataset_name: "smap_msl",
        model_type: "forecasting_cnn",
        n_channels: 26,
        total_events: 34,
        detected_events: 24,
        time_agg: "mean",
        micro_precision: 0.135,
        micro_recall: 0.562,
        micro_f1: 0.218,
        micro_far: 0.424,
        micro_event_recall: 0.706,
        micro_event_precision: 0.238,
        micro_fa_events_per_1k_steps: 1.501,
        micro_mean_detection_delay: 27.9,
        zero_detection_channels: 6,
        protocol_compatible: false,
        protocol_mismatches: ["time_agg=mean != max (E1-MSL)"],
        protocol_warnings: [],
      },
    ],
  },
  threshold_sensitivity: {
    available: true,
    source_artifact:
      "artifacts/runs/threshold_sensitivity/sensitivity_aggregate.csv",
    entries: [
      {
        run_name: "E1",
        threshold_label: "quantile_0.99",
        threshold_method: "quantile",
        quantile: 0.99,
        n_channels: 52,
        micro_precision: 0.194,
        micro_recall: 0.436,
        micro_f1: 0.269,
        micro_far: 0.256,
        micro_event_recall: 0.591,
        detected_events: 39,
        total_events: 66,
        micro_fa_events_per_1k_steps: 0.801,
        mean_detection_delay: 69.8,
        zero_detection_channel_count: 16,
      },
    ],
  },
  multichannel_ablation: {
    available: true,
    source_artifacts: [
      "artifacts/runs/multichannel_ablation/ablation_summary_stage1.json",
    ],
    variants: [
      {
        name: "e1_smap52_f0_mean",
        ablation_type: "m1_feature_subset",
        model_type: "robust_zscore",
        subset: "SMAP",
        feature_selection: "indices:[0]",
        n_selected_features: 1,
        channel_agg: "mean",
        n_channels: 52,
        micro_precision: 0.272,
        micro_recall: 0.578,
        micro_f1: 0.37,
        micro_far: 0.219,
        micro_event_recall: 0.667,
        micro_fa_events_per_1k: 0.326,
        micro_mean_delay: 148.6,
      },
    ],
  },
};

const MOCK_CHANNEL_EVAL: RunChannelEvaluationResponse = {
  run_id: "e1_robust_zscore_smap52",
  model_type: "robust_zscore",
  dataset: MOCK_RUNS.e1_robust_zscore_smap52.dataset,
  window_config: MOCK_RUNS.e1_robust_zscore_smap52.window_config,
  threshold_config: { method: "quantile", quantile: 0.99 },
  aggregate_metrics: null,
  channels: [
    {
      channel_id: "A-1",
      spacecraft: "SMAP",
      test_length: 8640,
      threshold: 1.365,
      precision: 0.01,
      recall: 1.0,
      f1: 0.019,
      false_alarm_rate: 1.0,
      total_events: 1,
      detected_events: 1,
      event_recall: 1.0,
      mean_detection_delay: 0.0,
    },
    {
      channel_id: "P-1",
      spacecraft: "SMAP",
      test_length: 8505,
      threshold: 2.1,
      precision: 0.0,
      recall: 0.0,
      f1: 0.0,
      false_alarm_rate: 0.05,
      total_events: 3,
      detected_events: 0,
      event_recall: 0.0,
      mean_detection_delay: null,
    },
  ],
};

describe("Research & Models Dashboard (Phase 6)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("navigates to /research and renders model catalog, dataset catalog, runs, comparison, sensitivity, ablation, per-channel, and research mode", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/health")) {
          return jsonResponse({
            status: "ok",
            service: "satguard-inference-api",
            version: "0.1.0",
            runs_root: "artifacts/runs",
            runs_root_exists: true,
            available_runs: Object.keys(MOCK_RUNS),
          });
        }
        if (url.endsWith("/research/artifacts")) {
          return jsonResponse(MOCK_ARTIFACTS);
        }
        if (url.endsWith("/runs")) {
          return jsonResponse({
            total_runs: Object.keys(MOCK_RUNS).length,
            runs: Object.values(MOCK_RUNS),
          });
        }
        if (url.endsWith("/runs/e1_robust_zscore_smap52")) {
          return jsonResponse(MOCK_RUNS.e1_robust_zscore_smap52);
        }
        if (url.endsWith("/runs/e4_forecasting_cnn_msl26")) {
          return jsonResponse(MOCK_RUNS.e4_forecasting_cnn_msl26);
        }
        if (url.endsWith("/runs/e1_robust_zscore_smap52/evaluation")) {
          return jsonResponse(MOCK_CHANNEL_EVAL);
        }
        return jsonResponse({ detail: "Not found" }, 404);
      })
    );

    render(
      <MemoryRouter initialEntries={["/overview"]}>
        <App />
      </MemoryRouter>
    );

    const navLink = await screen.findByRole("link", {
      name: "Research & Models",
    });
    fireEvent.click(navLink);

    expect(
      await screen.findByRole("heading", { name: "Research & Models" })
    ).toBeInTheDocument();

    // Model catalog (5 implemented models)
    expect(screen.getByText("Robust Z-Score Baseline")).toBeInTheDocument();
    expect(screen.getByText("Causal EWMA Residual Baseline")).toBeInTheDocument();
    expect(screen.getByText("Isolation Forest Baseline")).toBeInTheDocument();
    expect(screen.getByText("Reconstruction Autoencoder")).toBeInTheDocument();
    expect(screen.getByText("Causal 1D CNN Forecaster")).toBeInTheDocument();

    // Dataset catalog
    expect(screen.getByText("NASA SMAP Telemetry")).toBeInTheDocument();
    expect(screen.getByText("NASA MSL Telemetry")).toBeInTheDocument();
    expect(screen.getByText("Synthetic Demo Fixture")).toBeInTheDocument();

    // Evaluation comparison + missing metric rendered as Unavailable (never 0)
    expect(await screen.findByText("Protocol Compatibility Notice")).toBeInTheDocument();
    expect(
      screen.getByText("Metrics Not Computed in Current Pipeline")
    ).toBeInTheDocument();
    expect(screen.getAllByText("Unavailable").length).toBeGreaterThan(0);

    // Switch benchmark tab from SMAP to MSL
    const mslTab = screen.getByRole("tab", { name: "MSL Benchmark" });
    fireEvent.click(mslTab);
    expect(screen.getAllByText("E4-MSL").length).toBeGreaterThanOrEqual(1);

    // Experiment runs filtering & links to /runs and /telemetry
    const modelFilter = screen.getByLabelText("Filter runs by model");
    fireEvent.change(modelFilter, { target: { value: "forecasting_cnn" } });
    expect(
      screen.getAllByText("e4_forecasting_cnn_msl26").length
    ).toBeGreaterThanOrEqual(1);
    expect(
      screen.queryByRole("link", { name: "Analyze (P-1)" })
    ).not.toBeInTheDocument();
    fireEvent.change(modelFilter, { target: { value: "" } });
    expect(
      screen.getByRole("link", { name: "Analyze (A-1)" })
    ).toHaveAttribute(
      "href",
      "/telemetry?run=e1_robust_zscore_smap52&channel=A-1"
    );

    // Threshold sensitivity & Ablation sections
    expect(screen.getAllByText("quantile_0.99").length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getAllByText("e1_smap52_f0_mean").length
    ).toBeGreaterThanOrEqual(1);

    // Per-channel evaluation & zero-detection filter
    await waitFor(() => {
      expect(screen.getByText("Zero-detection channels: 1/2")).toBeInTheDocument();
    });
    const zeroDetCheckbox = screen.getByLabelText("Only 0-detection channels");
    fireEvent.click(zeroDetCheckbox);
    expect(screen.getByRole("link", { name: "Telemetry" })).toHaveAttribute(
      "href",
      "/telemetry?run=e1_robust_zscore_smap52&channel=P-1"
    );

    // Research Mode progressive disclosure
    expect(
      screen.queryByText("1. Train / Validation / Test Split Policy")
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Show Technical Methodology" })
    );
    expect(
      screen.getByText("1. Train / Validation / Test Split Policy")
    ).toBeInTheDocument();
  });

  it("shows honest unavailable states when optional research artifacts are missing or backend is offline", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/health")) {
          return jsonResponse({
            status: "ok",
            service: "satguard-inference-api",
            version: "0.1.0",
            runs_root: "artifacts/runs",
            runs_root_exists: true,
            available_runs: [],
          });
        }
        if (url.endsWith("/research/artifacts")) {
          return jsonResponse({
            leaderboard: {
              available: false,
              entries: [],
              unavailable_reason: "Leaderboard JSON not generated.",
            },
            threshold_sensitivity: {
              available: false,
              entries: [],
              unavailable_reason: "Sensitivity CSV not generated.",
            },
            multichannel_ablation: {
              available: false,
              source_artifacts: [],
              variants: [],
              unavailable_reason: "Ablation summary not generated.",
            },
          });
        }
        return jsonResponse({ detail: "Not found" }, 404);
      })
    );

    render(
      <MemoryRouter initialEntries={["/research"]}>
        <App />
      </MemoryRouter>
    );

    expect(
      await screen.findByText("Recorded Leaderboard Unavailable")
    ).toBeInTheDocument();
    expect(
      screen.getByText("No Threshold-Sensitivity Artifact Found")
    ).toBeInTheDocument();
    expect(
      screen.getByText("No Recorded Ablation Evidence Available")
    ).toBeInTheDocument();
    expect(
      await screen.findByText("No Experiment Runs Found")
    ).toBeInTheDocument();
  });

  it("handles offline backend gracefully without crashing static catalogs", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      })
    );

    render(
      <MemoryRouter initialEntries={["/research"]}>
        <App />
      </MemoryRouter>
    );

    expect(
      await screen.findByText("Backend Run Catalog Unavailable")
    ).toBeInTheDocument();
    expect(screen.getByText("Robust Z-Score Baseline")).toBeInTheDocument();
    expect(screen.getByText("NASA SMAP Telemetry")).toBeInTheDocument();
  });
});
