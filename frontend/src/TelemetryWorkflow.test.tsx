import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

function jsonResponse(payload: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(payload), {
      status,
      headers: { "Content-Type": "application/json" },
    })
  );
}

const HEALTH_READY = {
  status: "ok",
  service: "satguard-inference-api",
  version: "0.1.0",
  runs_root: "artifacts/runs",
  runs_root_exists: true,
  available_runs: ["run_smap_zscore", "run_smap_ae"],
};

const RUN_META_ZSCORE = {
  run_id: "run_smap_zscore",
  model_type: "robust_zscore",
  timestamp_utc: "2026-12-10T00:00:00Z",
  dataset: {
    dataset_name: "smap_msl",
    subset: "SMAP",
    is_synthetic: false,
    n_channels: 2,
  },
  channel_ids: ["P-1", "A-1"],
  n_features: 25,
  channel_feature_counts: { "P-1": 25, "A-1": 25 },
  feature_indices: null,
  expected_input_n_features: 25,
  window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
  threshold_config: null,
  evaluation_summary: null,
};

const RUN_META_AE = {
  ...RUN_META_ZSCORE,
  run_id: "run_smap_ae",
  model_type: "autoencoder",
};

const CHANNELS_READY = {
  dataset: "smap_msl",
  subset_policy: "smap_53",
  total_channels: 2,
  channels: [
    {
      channel_id: "P-1",
      spacecraft: "SMAP",
      included: true,
      sample_count: 100,
      has_test_data: true,
      has_ground_truth: true,
      notes: null,
    },
    {
      channel_id: "A-1",
      spacecraft: "SMAP",
      included: true,
      sample_count: 80,
      has_test_data: true,
      has_ground_truth: false,
      notes: null,
    },
  ],
};

describe("Analyze Telemetry Guided Workflow (Phase 4)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("supports switching between all three data source paths and preselected URL params", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/health")) return jsonResponse(HEALTH_READY);
      if (url.endsWith("/runs")) {
        return jsonResponse({ total_runs: 2, runs: [RUN_META_ZSCORE, RUN_META_AE] });
      }
      if (url.endsWith("/runs/run_smap_zscore")) return jsonResponse(RUN_META_ZSCORE);
      if (url.endsWith("/runs/run_smap_ae")) return jsonResponse(RUN_META_AE);
      if (url.includes("/datasets/smap-msl/channels?")) return jsonResponse(CHANNELS_READY);
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/telemetry?run=run_smap_ae&channel=A-1"]}>
        <App />
      </MemoryRouter>
    );

    const runSelect = (await screen.findByLabelText("Experiment Run")) as HTMLSelectElement;
    const channelSelect = (await screen.findByLabelText("Dataset Channel")) as HTMLSelectElement;

    await waitFor(() => {
      expect(runSelect.value).toBe("run_smap_ae");
      expect(channelSelect.value).toBe("A-1");
    });

    // Path C: Existing Model Run
    fireEvent.click(screen.getByRole("button", { name: /Existing Experiment/i }));
    expect(screen.getByText(/Expected Input Features/i)).toBeInTheDocument();

    // Path B: Custom Upload
    fireEvent.click(screen.getByRole("button", { name: /Upload Telemetry/i }));
    expect(
      screen.getByText(/Action needed before running analysis/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Upload a valid \.csv or \.npy telemetry file/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "RUN ANOMALY DETECTION" })).toBeDisabled();
  });

  it("hides advanced options by default and forwards modified advanced parameters to POST /score", async () => {
    let capturedScoreBody: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/health")) return jsonResponse(HEALTH_READY);
      if (url.endsWith("/runs")) {
        return jsonResponse({ total_runs: 1, runs: [RUN_META_ZSCORE] });
      }
      if (url.endsWith("/runs/run_smap_zscore")) return jsonResponse(RUN_META_ZSCORE);
      if (url.includes("/datasets/smap-msl/channels?")) return jsonResponse(CHANNELS_READY);
      if (url.endsWith("/telemetry")) {
        return jsonResponse({
          channel_id: "P-1",
          spacecraft: "SMAP",
          split: "test",
          n_timesteps: 3,
          n_features: 1,
          telemetry: [[0.1], [0.2], [0.1]],
        });
      }
      if (url.endsWith("/ground-truth")) {
        return jsonResponse({
          channel_id: "P-1",
          spacecraft: "SMAP",
          available: true,
          num_values: 3,
          intervals: [],
          reason: null,
        });
      }
      if (url.endsWith("/score")) {
        capturedScoreBody = JSON.parse(String(init?.body ?? "{}"));
        return jsonResponse({
          run_id: "run_smap_zscore",
          channel_id: "P-1",
          model_type: "robust_zscore",
          n_timesteps: 3,
          n_features: 1,
          n_windows: 2,
          threshold: 2.0,
          threshold_method: "quantile",
          window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
          interval_config: { merge_gap_steps: 3, min_interval_steps: 2 },
          window_start_indices: [0, 1],
          window_end_indices: [1, 2],
          window_scores: [0.2, 0.3],
          window_predictions: [false, false],
          window_channel_scores: null,
          timestep_scores: [0.2, 0.3, 0.3],
          timestep_predictions: [false, false, false],
          intervals: [],
          timestamps: null,
        });
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/telemetry"]}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "RUN ANOMALY DETECTION" })).not.toBeDisabled()
    );

    // Advanced inputs hidden initially
    expect(screen.queryByLabelText(/Merge Gap Steps/i)).not.toBeInTheDocument();

    // Disclose Advanced Options
    fireEvent.click(screen.getByRole("button", { name: "Advanced Options" }));
    const mergeInput = screen.getByLabelText(/Merge Gap Steps/i);
    const minIntervalInput = screen.getByLabelText(/Min Interval Steps/i);
    fireEvent.change(mergeInput, { target: { value: "3" } });
    fireEvent.change(minIntervalInput, { target: { value: "2" } });

    fireEvent.click(screen.getByRole("button", { name: "RUN ANOMALY DETECTION" }));

    expect(
      await screen.findByText(/No anomalous intervals detected/i)
    ).toBeInTheDocument();
    expect(capturedScoreBody).toMatchObject({
      run_id: "run_smap_zscore",
      channel_id: "P-1",
      merge_gap_steps: 3,
      min_interval_steps: 2,
    });
  });

  it("validates upload extension and oversized files client-side before calling backend", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/health")) return jsonResponse(HEALTH_READY);
      if (url.endsWith("/runs")) {
        return jsonResponse({ total_runs: 1, runs: [RUN_META_ZSCORE] });
      }
      if (url.endsWith("/runs/run_smap_zscore")) return jsonResponse(RUN_META_ZSCORE);
      if (url.includes("/datasets/smap-msl/channels?")) return jsonResponse(CHANNELS_READY);
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/telemetry"]}>
        <App />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole("button", { name: /Upload Telemetry/i }));
    const fileInput = screen.getByLabelText(/Upload Custom Telemetry/i);

    // Unsupported extension
    const badFile = new File(["abc"], "notes.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(await screen.findByText(/Unsupported file "notes\.txt"/i)).toBeInTheDocument();

    // Oversized file (> 10 MiB)
    const bigFile = new File(["x"], "huge.csv", { type: "text/csv" });
    Object.defineProperty(bigFile, "size", { value: 11 * 1024 * 1024 });
    fireEvent.change(fileInput, { target: { files: [bigFile] } });
    expect(
      await screen.findByText(/exceeds the 10 MiB upload limit/i)
    ).toBeInTheDocument();

    expect(
      fetchSpy.mock.calls.some(([u]) => String(u).includes("/telemetry/upload"))
    ).toBe(false);
  });

  it("supports cancelling an in-flight scoring request and retrying channel manifest load", async () => {
    let channelAttempts = 0;
    let resolveScore!: (res: Response) => void;

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/health")) return jsonResponse(HEALTH_READY);
      if (url.endsWith("/runs")) {
        return jsonResponse({ total_runs: 1, runs: [RUN_META_ZSCORE] });
      }
      if (url.endsWith("/runs/run_smap_zscore")) return jsonResponse(RUN_META_ZSCORE);
      if (url.includes("/datasets/smap-msl/channels?")) {
        channelAttempts += 1;
        if (channelAttempts === 1) {
          return jsonResponse({ detail: "Manifest unavailable" }, 503);
        }
        return jsonResponse(CHANNELS_READY);
      }
      if (url.endsWith("/telemetry")) {
        return jsonResponse({
          channel_id: "P-1",
          spacecraft: "SMAP",
          split: "test",
          n_timesteps: 3,
          n_features: 1,
          telemetry: [[0.1], [0.2], [0.1]],
        });
      }
      if (url.endsWith("/ground-truth")) {
        return jsonResponse({
          channel_id: "P-1",
          spacecraft: "SMAP",
          available: false,
          num_values: null,
          intervals: [],
          reason: "Unavailable",
        });
      }
      if (url.endsWith("/score")) {
        return new Promise<Response>((resolve) => {
          resolveScore = resolve;
        });
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/telemetry"]}>
        <App />
      </MemoryRouter>
    );

    expect(
      await screen.findByText("Unable to load dataset channels")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    const scoreBtn = await screen.findByRole("button", { name: "RUN ANOMALY DETECTION" });
    await waitFor(() => expect(scoreBtn).not.toBeDisabled());

    fireEvent.click(scoreBtn);
    const cancelBtn = await screen.findByRole("button", { name: "Cancel" });
    fireEvent.click(cancelBtn);

    expect(await screen.findByText("Analysis cancelled")).toBeInTheDocument();

    // Even if the aborted promise resolves later, stale result must not appear
    resolveScore?.(
      new Response(
        JSON.stringify({
          run_id: "run_smap_zscore",
          channel_id: "P-1",
          model_type: "robust_zscore",
          n_timesteps: 3,
          n_features: 1,
          n_windows: 2,
          threshold: 2.0,
          threshold_method: "quantile",
          window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
          interval_config: { merge_gap_steps: 0, min_interval_steps: 1 },
          window_start_indices: [0, 1],
          window_end_indices: [1, 2],
          window_scores: [3.0, 3.0],
          window_predictions: [true, true],
          timestep_scores: [3.0, 3.0, 3.0],
          timestep_predictions: [true, true, true],
          intervals: [],
          timestamps: null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    expect(screen.queryByText(/STEP 5 · ANALYSIS COMPLETE/i)).not.toBeInTheDocument();
  });
});
