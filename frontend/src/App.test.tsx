import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

function mockFetchJson(payload: unknown, status = 200) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify(payload), {
      status,
      headers: { "Content-Type": "application/json" },
    })
  );
}

describe("App foundation", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders landing page at / with CTAs and research disclaimer", async () => {
    mockFetchJson({
      status: "ok",
      service: "satguard-inference-api",
      version: "0.1.0",
      runs_root: "artifacts/runs",
      runs_root_exists: true,
      available_runs: [],
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", {
        name: /detecting unusual behavior in spacecraft telemetry/i,
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /enter mission control/i })
    ).toHaveAttribute("href", "/overview");
    expect(
      screen.queryByRole("link", { name: /explore experiments/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /^experiments$/i })
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByText(/not flight-qualified/i).length
    ).toBeGreaterThan(0);

    const menuBtn = screen.getByLabelText(/open navigation menu/i);
    expect(menuBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(menuBtn);
    expect(menuBtn).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("navigation", { name: /mobile landing navigation/i })
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(menuBtn).toHaveAttribute("aria-expanded", "false");
  });

  it("renders loading state and then connected health details on /overview", async () => {
    mockFetchJson({
      status: "ok",
      service: "satguard-inference-api",
      version: "0.1.0",
      runs_root: "artifacts/runs",
      runs_root_exists: true,
      available_runs: ["e1_robust_zscore", "e3_autoencoder"],
    });

    render(
      <MemoryRouter initialEntries={["/overview"]}>
        <App />
      </MemoryRouter>
    );

    expect(
      screen.getByText(/checking backend availability/i)
    ).toBeInTheDocument();

    expect(await screen.findByText("satguard-inference-api")).toBeInTheDocument();
    expect(screen.getByText("Connected")).toBeInTheDocument();
    expect(screen.getAllByText("e1_robust_zscore").length).toBeGreaterThan(0);
    expect(screen.getAllByText("e3_autoencoder").length).toBeGreaterThan(0);

    const filterInput = screen.getByLabelText("Filter discovered runs");
    fireEvent.change(filterInput, { target: { value: "e3" } });
    expect(screen.queryAllByText("e1_robust_zscore")).toHaveLength(0);
    expect(screen.getAllByText("e3_autoencoder").length).toBeGreaterThan(0);
  });

  it("renders backend-unavailable state and supports retry", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "ok",
            service: "satguard-inference-api",
            version: "0.1.0",
            runs_root: "artifacts/runs",
            runs_root_exists: false,
            available_runs: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

    render(
      <MemoryRouter initialEntries={["/overview"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText("Backend unavailable")).toBeInTheDocument();
    expect(screen.getByText("Unavailable")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

    await waitFor(() => {
      expect(screen.getByText("Connected")).toBeInTheDocument();
      expect(screen.getByText("Missing")).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("loads run metadata on /runs and handles 404 not-found", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/health")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "ok",
              service: "satguard-inference-api",
              version: "0.1.0",
              runs_root: "artifacts/runs",
              runs_root_exists: true,
              available_runs: ["e1_robust_zscore"],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/runs")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              total_runs: 1,
              runs: [
                {
                  run_id: "e1_robust_zscore",
                  model_type: "robust_zscore",
                  timestamp_utc: "2026-12-03T00:00:00Z",
                  dataset: {
                    dataset_name: null,
                    subset: "SMAP",
                    is_synthetic: false,
                    n_channels: 1,
                  },
                  channel_ids: ["A-1"],
                  n_features: 25,
                  channel_feature_counts: { "A-1": 25 },
                  window_config: {
                    window_length: 100,
                    stride: 10,
                    label_rule: "overlap_any",
                  },
                  threshold_config: { method: "quantile", quantile: 0.99 },
                  evaluation_summary: null,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/runs/e1_robust_zscore")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              run_id: "e1_robust_zscore",
              model_type: "robust_zscore",
              timestamp_utc: "2026-12-03T00:00:00Z",
              dataset: {
                dataset_name: null,
                subset: "SMAP",
                is_synthetic: false,
                n_channels: 1,
              },
              channel_ids: ["A-1"],
              n_features: 25,
              channel_feature_counts: { "A-1": 25 },
              window_config: {
                window_length: 100,
                stride: 10,
                label_rule: "overlap_any",
              },
              threshold_config: { method: "quantile", quantile: 0.99 },
              evaluation_summary: {
                n_channels: 1,
                total_timesteps: 1000,
                micro: { precision: 0.25, f1: 0.4, tp: 10 },
                macro: { precision: 0.3, f1: 0.42 },
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/runs/missing_run")) {
        return Promise.resolve(
          new Response(JSON.stringify({ detail: "Run not found" }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/runs"]}>
        <App />
      </MemoryRouter>
    );

    expect((await screen.findAllByText("robust_zscore")).length).toBeGreaterThan(0);
    expect(screen.getByText("overlap_any")).toBeInTheDocument();
    expect(screen.getByText("A-1")).toBeInTheDocument();
    expect(screen.getByText("Precision")).toBeInTheDocument();
    expect(screen.getByText("0.2500")).toBeInTheDocument();
    expect(screen.getByText("0.3000")).toBeInTheDocument();

    render(
      <MemoryRouter initialEntries={["/runs?run=missing_run"]}>
        <App />
      </MemoryRouter>
    );

    expect(
      await screen.findByText('Run "missing_run" not found')
    ).toBeInTheDocument();
  });

  it("loads channels and scores telemetry on /telemetry with distinct ground truth", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/health")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "ok",
              service: "satguard-inference-api",
              version: "0.1.0",
              runs_root: "artifacts/runs",
              runs_root_exists: true,
              available_runs: ["e1_robust_zscore"],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.includes("/runs/e1_robust_zscore")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              run_id: "e1_robust_zscore",
              model_type: "robust_zscore",
              timestamp_utc: null,
              dataset: {
                dataset_name: null,
                subset: "SMAP",
                is_synthetic: false,
                n_channels: 1,
              },
              channel_ids: ["A-1"],
              n_features: 1,
              channel_feature_counts: { "A-1": 1 },
              window_config: {
                window_length: 2,
                stride: 1,
                label_rule: "overlap_any",
              },
              threshold_config: null,
              evaluation_summary: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.includes("/datasets/smap-msl/channels?")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              dataset: "smap_msl",
              subset_policy: "smap_53",
              total_channels: 1,
              channels: [
                {
                  channel_id: "A-1",
                  spacecraft: "SMAP",
                  included: true,
                  sample_count: 100,
                  has_test_data: true,
                  has_ground_truth: true,
                  notes: null,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/telemetry")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              channel_id: "A-1",
              spacecraft: "SMAP",
              split: "test",
              n_timesteps: 3,
              n_features: 1,
              telemetry: [[0.1], [2.5], [0.2]],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/ground-truth")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              channel_id: "A-1",
              spacecraft: "SMAP",
              available: true,
              num_values: 3,
              intervals: [
                { start_idx: 1, end_idx: 2, anomaly_class: "contextual" },
              ],
              reason: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/score")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              run_id: "e1_robust_zscore",
              channel_id: "A-1",
              model_type: "robust_zscore",
              n_timesteps: 3,
              n_features: 1,
              n_windows: 2,
              threshold: 1.5,
              threshold_method: "quantile",
              window_config: {
                window_length: 2,
                stride: 1,
                label_rule: "overlap_any",
              },
              interval_config: { merge_gap_steps: 0, min_interval_steps: 1 },
              window_start_indices: [0, 1],
              window_end_indices: [1, 2],
              window_scores: [2.0, 2.0],
              window_predictions: [true, true],
              window_channel_scores: [[2.0], [2.0]],
              timestep_scores: [2.0, 2.0, 2.0],
              timestep_predictions: [true, true, true],
              intervals: [
                {
                  channel_id: "A-1",
                  start_idx: 0,
                  end_idx: 2,
                  duration_steps: 3,
                  max_score: 2.0,
                  mean_score: 2.0,
                  threshold: 1.5,
                  n_anomalous_windows: 2,
                  channel_scores: [2.0],
                },
              ],
              timestamps: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/telemetry"]}>
        <App />
      </MemoryRouter>
    );

    const scoreBtn = await screen.findByRole("button", {
      name: "Score Channel",
    });
    await waitFor(() => expect(scoreBtn).not.toBeDisabled());
    fireEvent.click(scoreBtn);

    expect(
      await screen.findByText("Model-Detected Intervals (1)")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Ground-Truth Intervals (Reference Labels)")
    ).toBeInTheDocument();
    expect(screen.getByText("[0, 2]")).toBeInTheDocument();
    expect(screen.getByText("[1, 2]")).toBeInTheDocument();
    expect(screen.getByText("contextual")).toBeInTheDocument();
  });

  it("filters discovered runs by model type, dataset, and search query on /overview", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/health")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "ok",
              service: "satguard-inference-api",
              version: "0.1.0",
              runs_root: "artifacts/runs",
              runs_root_exists: true,
              available_runs: ["e1_ewma_msl26", "e3_autoencoder_smap52"],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/runs")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              total_runs: 2,
              runs: [
                {
                  run_id: "e1_ewma_msl26",
                  model_type: "ewma",
                  timestamp_utc: null,
                  dataset: {
                    dataset_name: "smap_msl",
                    subset: "MSL",
                    is_synthetic: false,
                    n_channels: 26,
                  },
                  channel_ids: ["C-1"],
                  n_features: 55,
                  channel_feature_counts: { "C-1": 55 },
                  window_config: { window_length: 100, stride: 10, label_rule: "overlap_any" },
                  threshold_config: null,
                  evaluation_summary: null,
                },
                {
                  run_id: "e3_autoencoder_smap52",
                  model_type: "reconstruction_autoencoder",
                  timestamp_utc: null,
                  dataset: {
                    dataset_name: "smap_msl",
                    subset: "SMAP",
                    is_synthetic: false,
                    n_channels: 52,
                  },
                  channel_ids: ["A-1"],
                  n_features: 25,
                  channel_feature_counts: { "A-1": 25 },
                  window_config: { window_length: 100, stride: 10, label_rule: "overlap_any" },
                  threshold_config: null,
                  evaluation_summary: null,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/overview"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText("e1_ewma_msl26")).toBeInTheDocument();
    expect(screen.getByText("e3_autoencoder_smap52")).toBeInTheDocument();

    const modelSelect = await screen.findByLabelText("Model Type");
    await waitFor(() =>
      expect(
        screen.getByRole("option", { name: "ewma" })
      ).toBeInTheDocument()
    );
    fireEvent.change(modelSelect, { target: { value: "ewma" } });
    expect(screen.getByText("e1_ewma_msl26")).toBeInTheDocument();
    expect(screen.queryByText("e3_autoencoder_smap52")).not.toBeInTheDocument();

    const datasetSelect = screen.getByLabelText("Dataset");
    fireEvent.change(datasetSelect, { target: { value: "SMAP" } });
    expect(screen.getByText("No matching runs")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Clear Filters" })[0]);
    expect(screen.getByText("e1_ewma_msl26")).toBeInTheDocument();
    expect(screen.getByText("e3_autoencoder_smap52")).toBeInTheDocument();
  });

  it("supports multi-feature plotting, interval export, two-run comparison, and custom upload on /telemetry", async () => {
    Object.defineProperty(URL, "createObjectURL", {
      value: vi.fn().mockReturnValue("blob:mock"),
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: vi.fn(),
      configurable: true,
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/health")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "ok",
              service: "satguard-inference-api",
              version: "0.1.0",
              runs_root: "artifacts/runs",
              runs_root_exists: true,
              available_runs: ["run_a", "run_b"],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/runs")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              total_runs: 2,
              runs: [
                {
                  run_id: "run_a",
                  model_type: "robust_zscore",
                  timestamp_utc: null,
                  dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
                  channel_ids: ["A-1"],
                  n_features: 2,
                  channel_feature_counts: { "A-1": 2 },
                  window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
                  threshold_config: null,
                  evaluation_summary: null,
                },
                {
                  run_id: "run_b",
                  model_type: "ewma",
                  timestamp_utc: null,
                  dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
                  channel_ids: ["A-1"],
                  n_features: 2,
                  channel_feature_counts: { "A-1": 2 },
                  window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
                  threshold_config: null,
                  evaluation_summary: null,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/runs/run_a") || url.endsWith("/runs/run_b")) {
        const runId = url.endsWith("/runs/run_a") ? "run_a" : "run_b";
        return Promise.resolve(
          new Response(
            JSON.stringify({
              run_id: runId,
              model_type: runId === "run_a" ? "robust_zscore" : "ewma",
              timestamp_utc: null,
              dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
              channel_ids: ["A-1"],
              n_features: 2,
              channel_feature_counts: { "A-1": 2 },
              window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
              threshold_config: null,
              evaluation_summary: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.includes("/datasets/smap-msl/channels?")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              dataset: "smap_msl",
              subset_policy: "smap_53",
              total_channels: 1,
              channels: [
                {
                  channel_id: "A-1",
                  spacecraft: "SMAP",
                  included: true,
                  sample_count: 3,
                  has_test_data: true,
                  has_ground_truth: true,
                  notes: null,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/telemetry")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              channel_id: "A-1",
              spacecraft: "SMAP",
              split: "test",
              n_timesteps: 3,
              n_features: 2,
              telemetry: [[0.1, 10.0], [2.5, 20.0], [0.2, 12.0]],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/ground-truth")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              channel_id: "A-1",
              spacecraft: "SMAP",
              available: true,
              num_values: 3,
              intervals: [{ start_idx: 1, end_idx: 2, anomaly_class: "contextual" }],
              reason: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/telemetry/upload")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              filename: "custom.csv",
              file_format: "csv",
              run_id: "run_a",
              channel_id: "A-1",
              n_timesteps: 3,
              n_features: 2,
              feature_names: ["temp", "volt"],
              timestamps: ["t0", "t1", "t2"],
              telemetry: [[1.0, 2.0], [3.0, 4.0], [1.5, 2.5]],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/score")) {
        const body = JSON.parse(String(init?.body ?? "{}"));
        const runId = body.run_id ?? "run_a";
        return Promise.resolve(
          new Response(
            JSON.stringify({
              run_id: runId,
              channel_id: "A-1",
              model_type: runId === "run_a" ? "robust_zscore" : "ewma",
              n_timesteps: 3,
              n_features: 2,
              n_windows: 2,
              threshold: 1.5,
              threshold_method: "quantile",
              window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
              interval_config: { merge_gap_steps: 0, min_interval_steps: 1 },
              window_start_indices: [0, 1],
              window_end_indices: [1, 2],
              window_scores: [2.0, 2.0],
              window_predictions: [true, true],
              window_channel_scores: [[2.0, 1.0], [2.0, 1.0]],
              timestep_scores: [2.0, 2.0, 2.0],
              timestep_predictions: [true, true, true],
              intervals: [
                {
                  channel_id: "A-1",
                  start_idx: 0,
                  end_idx: 2,
                  duration_steps: 3,
                  max_score: 2.0,
                  mean_score: 2.0,
                  threshold: 1.5,
                  n_anomalous_windows: 2,
                  channel_scores: [2.0, 1.0],
                },
              ],
              timestamps: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/telemetry"]}>
        <App />
      </MemoryRouter>
    );

    const scoreBtn = await screen.findByRole("button", { name: "Score Channel" });
    await waitFor(() => expect(scoreBtn).not.toBeDisabled());
    fireEvent.click(scoreBtn);

    expect(await screen.findByText("Model-Detected Intervals (1)")).toBeInTheDocument();

    // Multi-feature toggle does not trigger additional network calls
    const callsBeforeFeatureToggle = fetchSpy.mock.calls.length;
    const f1Chip = screen.getByRole("button", { name: "F1" });
    fireEvent.click(f1Chip);
    expect(screen.getByText(/Observed Telemetry — 2 Features/)).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(callsBeforeFeatureToggle);

    // Export CSV & JSON
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(
      screen.getByText(/Exported 1 interval to satguard_intervals_run_a_A-1\.csv/)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Export JSON" }));
    expect(
      screen.getByText(/Exported 1 interval to satguard_intervals_run_a_A-1\.json/)
    ).toBeInTheDocument();

    // Custom upload flow
    fireEvent.click(screen.getByRole("button", { name: /Custom Upload/i }));
    const fileInput = screen.getByLabelText(/Upload Custom Telemetry/i);
    const csvFile = new File(["timestamp,temp,volt\nt0,1,2\nt1,3,4\nt2,1.5,2.5\n"], "custom.csv", {
      type: "text/csv",
    });
    fireEvent.change(fileInput, { target: { files: [csvFile] } });
    expect(await screen.findByText(/Loaded custom CSV telemetry/i)).toBeInTheDocument();

    // Compare two runs mode
    fireEvent.click(screen.getByRole("button", { name: "Compare Two Runs" }));
    const compareBtn = await screen.findByRole("button", { name: "Compare Runs" });
    fireEvent.click(compareBtn);

    expect(await screen.findByText("Timestep Agreement")).toBeInTheDocument();
    expect(screen.getByText("100.0%")).toBeInTheDocument();
    expect(screen.getByText("Run A Intervals (1)")).toBeInTheDocument();
    expect(screen.getByText("Run B Intervals (1)")).toBeInTheDocument();
  });

  it("clears stale results, ignores out-of-order async responses, and invalidates uploads on selection change", async () => {
    let resolveSlowScore: ((res: Response) => void) | null = null;
    let scoreCallCount = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/health")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "ok",
              service: "satguard-inference-api",
              version: "0.1.0",
              runs_root: "artifacts/runs",
              runs_root_exists: true,
              available_runs: ["run_a", "run_b"],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/runs")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              total_runs: 2,
              runs: [
                {
                  run_id: "run_a",
                  model_type: "robust_zscore",
                  timestamp_utc: null,
                  dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
                  channel_ids: ["A-1"],
                  n_features: 2,
                  channel_feature_counts: { "A-1": 2 },
                  window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
                  threshold_config: null,
                  evaluation_summary: null,
                },
                {
                  run_id: "run_b",
                  model_type: "ewma",
                  timestamp_utc: null,
                  dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
                  channel_ids: ["A-1"],
                  n_features: 2,
                  channel_feature_counts: { "A-1": 2 },
                  window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
                  threshold_config: null,
                  evaluation_summary: null,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/runs/run_a") || url.endsWith("/runs/run_b")) {
        const runId = url.endsWith("/runs/run_a") ? "run_a" : "run_b";
        return Promise.resolve(
          new Response(
            JSON.stringify({
              run_id: runId,
              model_type: runId === "run_a" ? "robust_zscore" : "ewma",
              timestamp_utc: null,
              dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
              channel_ids: ["A-1"],
              n_features: 2,
              channel_feature_counts: { "A-1": 2 },
              window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
              threshold_config: null,
              evaluation_summary: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.includes("/datasets/smap-msl/channels?")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              dataset: "smap_msl",
              subset_policy: "smap_53",
              total_channels: 2,
              channels: [
                { channel_id: "A-1", spacecraft: "SMAP", included: true, sample_count: 3, has_test_data: true, has_ground_truth: true, notes: null },
                { channel_id: "A-2", spacecraft: "SMAP", included: true, sample_count: 3, has_test_data: true, has_ground_truth: true, notes: null },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/telemetry")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              channel_id: "A-1",
              spacecraft: "SMAP",
              split: "test",
              n_timesteps: 3,
              n_features: 2,
              telemetry: [[0.1, 0.2], [2.5, 2.6], [0.2, 0.3]],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/ground-truth")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              channel_id: "A-1",
              spacecraft: "SMAP",
              available: true,
              num_values: 3,
              intervals: [],
              reason: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/telemetry/upload")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              filename: "custom.csv",
              file_format: "csv",
              run_id: "run_a",
              channel_id: "A-1",
              n_timesteps: 3,
              n_features: 2,
              feature_names: ["f0", "f1"],
              timestamps: null,
              telemetry: [[1, 2], [3, 4], [1, 2]],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/score")) {
        scoreCallCount += 1;
        if (scoreCallCount === 2) {
          return new Promise<Response>((resolve) => {
            resolveSlowScore = resolve;
          });
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              run_id: "run_a",
              channel_id: "A-1",
              model_type: "robust_zscore",
              n_timesteps: 3,
              n_features: 2,
              n_windows: 2,
              threshold: 1.5,
              threshold_method: "quantile",
              window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
              interval_config: { merge_gap_steps: 0, min_interval_steps: 1 },
              window_start_indices: [0, 1],
              window_end_indices: [1, 2],
              window_scores: [2.0, 2.0],
              window_predictions: [true, true],
              window_channel_scores: [[2.0, 1.0], [2.0, 1.0]],
              timestep_scores: [2.0, 2.0, 2.0],
              timestep_predictions: [true, true, true],
              intervals: [
                {
                  channel_id: "A-1",
                  start_idx: 0,
                  end_idx: 2,
                  duration_steps: 3,
                  max_score: 2.0,
                  mean_score: 2.0,
                  threshold: 1.5,
                  n_anomalous_windows: 2,
                  channel_scores: [2.0, 1.0],
                },
              ],
              timestamps: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(
      <MemoryRouter initialEntries={["/telemetry"]}>
        <App />
      </MemoryRouter>
    );

    const scoreBtn = await screen.findByRole("button", { name: "Score Channel" });
    await waitFor(() => expect(scoreBtn).not.toBeDisabled());
    fireEvent.click(scoreBtn);
    expect(await screen.findByText("Model-Detected Intervals (1)")).toBeInTheDocument();

    // Switching telemetry source clears stale score results
    fireEvent.click(screen.getByRole("button", { name: /Custom Upload/i }));
    expect(screen.queryByText("Model-Detected Intervals (1)")).not.toBeInTheDocument();

    // Upload for (run_a, A-1), then switch channel -> upload must be invalidated
    const fileInput = screen.getByLabelText(/Upload Custom Telemetry/i);
    fireEvent.change(fileInput, {
      target: { files: [new File(["1,2\n3,4\n1,2\n"], "custom.csv", { type: "text/csv" })] },
    });
    expect(await screen.findByText(/Loaded custom CSV telemetry/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Dataset Channel"), {
      target: { value: "A-2" },
    });
    await waitFor(() => {
      expect(screen.queryByText(/Loaded custom CSV telemetry/i)).not.toBeInTheDocument();
    });

    // Switch back to Bundled SMAP/MSL, start slow score, then change run before it resolves
    fireEvent.click(screen.getByRole("button", { name: /Bundled SMAP\/MSL/i }));
    fireEvent.click(await screen.findByRole("button", { name: "Score Channel" }));
    await waitFor(() => expect(resolveSlowScore).not.toBeNull());

    fireEvent.change(screen.getByLabelText("Experiment Run"), {
      target: { value: "run_b" },
    });

    resolveSlowScore!(
      new Response(
        JSON.stringify({
          run_id: "run_a",
          channel_id: "A-2",
          model_type: "robust_zscore",
          n_timesteps: 3,
          n_features: 2,
          n_windows: 2,
          threshold: 1.5,
          threshold_method: "quantile",
          window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
          interval_config: { merge_gap_steps: 0, min_interval_steps: 1 },
          window_start_indices: [0, 1],
          window_end_indices: [1, 2],
          window_scores: [2.0, 2.0],
          window_predictions: [true, true],
          window_channel_scores: [[2.0, 1.0], [2.0, 1.0]],
          timestep_scores: [2.0, 2.0, 2.0],
          timestep_predictions: [true, true, true],
          intervals: [
            {
              channel_id: "A-2",
              start_idx: 0,
              end_idx: 2,
              duration_steps: 3,
              max_score: 2.0,
              mean_score: 2.0,
              threshold: 1.5,
              n_anomalous_windows: 2,
              channel_scores: [2.0, 1.0],
            },
          ],
          timestamps: null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    await waitFor(() => {
      expect(screen.queryByText("Model-Detected Intervals (1)")).not.toBeInTheDocument();
    });
  });

  it("blocks incompatible compare-mode runs, handles invalid uploads, and hides unrelated metadata on empty /runs filter", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/health")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "ok",
              service: "satguard-inference-api",
              version: "0.1.0",
              runs_root: "artifacts/runs",
              runs_root_exists: true,
              available_runs: ["run_5feat", "run_3feat"],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/runs")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              total_runs: 2,
              runs: [
                {
                  run_id: "run_5feat",
                  model_type: "robust_zscore",
                  timestamp_utc: null,
                  dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
                  channel_ids: ["A-1"],
                  n_features: 5,
                  channel_feature_counts: { "A-1": 5 },
                  window_config: { window_length: 10, stride: 1, label_rule: "overlap_any" },
                  threshold_config: null,
                  evaluation_summary: null,
                },
                {
                  run_id: "run_3feat",
                  model_type: "ewma",
                  timestamp_utc: null,
                  dataset: { dataset_name: "smap_msl", subset: "MSL", is_synthetic: false, n_channels: 1 },
                  channel_ids: ["A-1"],
                  n_features: 3,
                  channel_feature_counts: { "A-1": 3 },
                  window_config: { window_length: 10, stride: 1, label_rule: "overlap_any" },
                  threshold_config: null,
                  evaluation_summary: null,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/runs/run_5feat") || url.endsWith("/runs/run_3feat")) {
        const is5 = url.endsWith("/runs/run_5feat");
        return Promise.resolve(
          new Response(
            JSON.stringify({
              run_id: is5 ? "run_5feat" : "run_3feat",
              model_type: is5 ? "robust_zscore" : "ewma",
              timestamp_utc: null,
              dataset: { dataset_name: "smap_msl", subset: is5 ? "SMAP" : "MSL", is_synthetic: false, n_channels: 1 },
              channel_ids: ["A-1"],
              n_features: is5 ? 5 : 3,
              channel_feature_counts: { "A-1": is5 ? 5 : 3 },
              window_config: { window_length: 10, stride: 1, label_rule: "overlap_any" },
              threshold_config: null,
              evaluation_summary: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.includes("/datasets/smap-msl/channels?")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              dataset: "smap_msl",
              subset_policy: "smap_53",
              total_channels: 1,
              channels: [
                { channel_id: "A-1", spacecraft: "SMAP", included: true, sample_count: 20, has_test_data: true, has_ground_truth: false, notes: null },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    // 1. RunsPage empty-filter regression: zero matches must not show unrelated run metadata
    const runsView = render(
      <MemoryRouter initialEntries={["/runs"]}>
        <App />
      </MemoryRouter>
    );
    expect(await screen.findByText("Run Metadata")).toBeInTheDocument();
    const searchInput = screen.getByLabelText("Filter discovered runs");
    fireEvent.change(searchInput, { target: { value: "does-not-exist" } });
    expect((await screen.findAllByText("No matching runs")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Run Metadata")).not.toBeInTheDocument();
    runsView.unmount();

    // 2. TelemetryPage compare incompatibility & invalid upload extension
    render(
      <MemoryRouter initialEntries={["/telemetry"]}>
        <App />
      </MemoryRouter>
    );
    fireEvent.click(await screen.findByRole("button", { name: "Compare Two Runs" }));
    expect(
      await screen.findByText(/Feature count mismatch for A-1: run_5feat expects 5 features, while run_3feat expects 3/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compare Runs" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Custom Upload/i }));
    const fileInput = screen.getByLabelText(/Upload Custom Telemetry/i);
    fireEvent.change(fileInput, {
      target: { files: [new File(["bad"], "notes.txt", { type: "text/plain" })] },
    });
    expect(await screen.findByText(/Unsupported file "notes.txt"/i)).toBeInTheDocument();
  });
});
