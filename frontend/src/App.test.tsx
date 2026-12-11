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
        name: /making spacecraft data easier to understand/i,
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /explore the platform/i })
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

    // Technical pipeline disclosure (collapsed by default)
    const pipelineBtn = screen.getByRole("button", {
      name: /technical pipeline/i,
    });
    expect(pipelineBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(pipelineBtn);
    expect(pipelineBtn).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(pipelineBtn);
    expect(pipelineBtn).toHaveAttribute("aria-expanded", "false");

    // Independent model card disclosures (E1..E4)
    const detailButtons = screen.getAllByRole("button", {
      name: /technical details/i,
    });
    expect(detailButtons).toHaveLength(4);
    expect(detailButtons[0]).toHaveAttribute("aria-expanded", "false");
    expect(detailButtons[1]).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(detailButtons[0]);
    expect(detailButtons[0]).toHaveAttribute("aria-expanded", "true");
    expect(detailButtons[1]).toHaveAttribute("aria-expanded", "false");

    // Pre-footer GET STARTED CTA section removed
    expect(
      screen.queryByText(/explore what spacecraft telemetry can reveal/i)
    ).not.toBeInTheDocument();
  });

  it("renders loading state, primary actions, stats, and recent runs on /overview", async () => {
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
              available_runs: ["e1_robust_zscore", "e3_autoencoder"],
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
                  run_id: "e1_robust_zscore",
                  model_type: "robust_zscore",
                  timestamp_utc: "2026-12-01T00:00:00Z",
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
                  evaluation_summary: { micro: { f1: 0.215 } },
                },
                {
                  run_id: "e3_autoencoder",
                  model_type: "reconstruction_autoencoder",
                  timestamp_utc: "2026-12-03T00:00:00Z",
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
                  evaluation_summary: { micro: { f1: 0.223 } },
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

    expect(
      screen.getByText(/loading recent experiment runs/i)
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", { name: "Mission Overview" })
    ).toBeInTheDocument();

    // Primary action cards
    expect(
      screen.getByRole("link", { name: /analyze telemetry.*open telemetry workspace/i })
    ).toHaveAttribute("href", "/telemetry");
    expect(
      screen.getByRole("link", { name: /try demo.*launch interactive demo/i })
    ).toHaveAttribute("href", "/demo");

    // Recent runs and metadata
    expect(await screen.findByText("MSL · SMAP")).toBeInTheDocument();
    expect(screen.getByText("Implemented Detectors")).toBeInTheDocument();
    expect(screen.getByText(/3 families across E1–E4 stages/i)).toBeInTheDocument();
    expect(screen.getByText("e1_robust_zscore")).toBeInTheDocument();
    expect(screen.getByText("e3_autoencoder")).toBeInTheDocument();
    expect(screen.getByText(/Eval F1 0\.223/)).toBeInTheDocument();

    const inspectLinks = screen.getAllByRole("link", { name: /inspect/i });
    expect(inspectLinks[0]).toHaveAttribute(
      "href",
      "/runs?run=e3_autoencoder"
    );
    expect(inspectLinks[0]).toHaveClass("ov-run-row");
    expect(
      screen.getByRole("link", { name: /view all experiments/i })
    ).toHaveAttribute("href", "/runs");
    expect(
      screen.getByRole("link", { name: /explore research & models/i })
    ).toHaveAttribute("href", "/research");

    // Developer-facing details removed
    expect(screen.queryByText("satguard-inference-api")).not.toBeInTheDocument();
    expect(screen.queryByText("artifacts/runs")).not.toBeInTheDocument();
    expect(screen.queryByText(/Active Backend Endpoints/i)).not.toBeInTheDocument();
  });

  it("renders error and empty states with retry on /overview", async () => {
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
            runs_root_exists: true,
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

    expect(
      await screen.findByText("Unable to load experiment runs")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByText(/No experiment runs are available in this workspace yet/i)
    ).toBeInTheDocument();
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

    expect(
      (await screen.findAllByText("robust_zscore", {}, { timeout: 5000 })).length
    ).toBeGreaterThan(0);
    expect(screen.getByText("overlap_any")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /A-1/i })).toHaveAttribute(
      "href",
      "/telemetry?run=e1_robust_zscore&channel=A-1"
    );
    expect(screen.getAllByText("Precision").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/0\.2500/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/0\.3000/).length).toBeGreaterThan(0);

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
      name: "RUN ANOMALY DETECTION",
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
    expect(screen.getByText(/contextual/i)).toBeInTheDocument();
  });

  it("caps Recent Experiment Runs at 6 entries on /overview", async () => {
    const eightIds = Array.from({ length: 8 }, (_, i) => `run_0${i + 1}`);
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
              available_runs: eightIds,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/runs")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              total_runs: 8,
              runs: eightIds.map((id, idx) => ({
                run_id: id,
                model_type: "ewma",
                timestamp_utc: `2026-12-0${idx + 1}T00:00:00Z`,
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
              })),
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

    expect(await screen.findByText("run_08")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /inspect/i })).toHaveLength(6);
    expect(screen.queryByText("run_01")).not.toBeInTheDocument();
    expect(screen.queryByText("run_02")).not.toBeInTheDocument();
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

    const scoreBtn = await screen.findByRole("button", { name: "RUN ANOMALY DETECTION" });
    await waitFor(() => expect(scoreBtn).not.toBeDisabled());
    fireEvent.click(scoreBtn);

    expect(await screen.findByText("Model-Detected Intervals (1)")).toBeInTheDocument();

    // Multi-feature toggle does not trigger additional network calls
    const callsBeforeFeatureToggle = fetchSpy.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Select Features" }));
    const f1Chip = screen.getByRole("button", { name: "F1" });
    fireEvent.click(f1Chip);
    expect(screen.getByText(/2 Features/)).toBeInTheDocument();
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
    fireEvent.click(screen.getByRole("button", { name: /Upload Telemetry/i }));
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

    const scoreBtn = await screen.findByRole("button", { name: "RUN ANOMALY DETECTION" });
    await waitFor(() => expect(scoreBtn).not.toBeDisabled());
    fireEvent.click(scoreBtn);
    expect(await screen.findByText("Model-Detected Intervals (1)")).toBeInTheDocument();

    // Switching telemetry source clears stale score results
    fireEvent.click(screen.getByRole("button", { name: /Upload Telemetry/i }));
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
    fireEvent.click(screen.getByRole("button", { name: /NASA Benchmark/i }));
    fireEvent.click(await screen.findByRole("button", { name: "RUN ANOMALY DETECTION" }));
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
    expect(await screen.findByText("Experiment Overview")).toBeInTheDocument();
    const searchInput = screen.getByLabelText("Filter discovered runs");
    fireEvent.change(searchInput, { target: { value: "does-not-exist" } });
    expect((await screen.findAllByText("No matching runs")).length).toBeGreaterThan(0);
    expect(screen.queryByText("Experiment Overview")).not.toBeInTheDocument();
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

    fireEvent.click(screen.getByRole("button", { name: /Upload Telemetry/i }));
    const fileInput = screen.getByLabelText(/Upload Custom Telemetry/i);
    fireEvent.change(fileInput, {
      target: { files: [new File(["bad"], "notes.txt", { type: "text/plain" })] },
    });
    expect(await screen.findByText(/Unsupported file "notes.txt"/i)).toBeInTheDocument();
  });

  it("investigates a selected interval on /telemetry and handles errors, retry, and unavailable evidence", async () => {
    let investigateCalls = 0;

    globalThis.fetch = vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/health")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "ok",
              service: "satguard-inference-api",
              version: "0.1.0",
              runs_root: "artifacts/runs",
              runs_root_exists: true,
              available_runs: ["e1_f0_subset"],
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
                  run_id: "e1_f0_subset",
                  model_type: "robust_zscore",
                  timestamp_utc: "2026-12-08T00:00:00Z",
                  dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
                  channel_ids: ["A-1"],
                  n_features: 2,
                  channel_feature_counts: { "A-1": 2 },
                  window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
                  threshold_config: { method: "quantile", quantile: 0.99 },
                  evaluation_summary: null,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/runs/e1_f0_subset")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              run_id: "e1_f0_subset",
              model_type: "robust_zscore",
              timestamp_utc: "2026-12-08T00:00:00Z",
              dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
              channel_ids: ["A-1"],
              n_features: 2,
              channel_feature_counts: { "A-1": 2 },
              window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
              threshold_config: { method: "quantile", quantile: 0.99 },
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
                { channel_id: "A-1", spacecraft: "SMAP", included: true, sample_count: 4, has_test_data: true, has_ground_truth: true, notes: null },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/datasets/smap-msl/channels/A-1/telemetry")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              channel_id: "A-1",
              spacecraft: "SMAP",
              split: "test",
              n_timesteps: 4,
              n_features: 2,
              telemetry: [[0.1, 0.2], [4.5, 0.3], [4.2, 0.2], [0.2, 0.1]],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/datasets/smap-msl/channels/A-1/ground-truth")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              channel_id: "A-1",
              spacecraft: "SMAP",
              available: true,
              num_values: 4,
              intervals: [{ start_idx: 1, end_idx: 2, anomaly_class: "contextual" }],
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
              run_id: "e1_f0_subset",
              channel_id: "A-1",
              model_type: "robust_zscore",
              n_timesteps: 4,
              n_features: 2,
              n_windows: 3,
              threshold: 1.5,
              threshold_method: "quantile",
              window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
              interval_config: { merge_gap_steps: 0, min_interval_steps: 1 },
              window_start_indices: [0, 1, 2],
              window_end_indices: [1, 2, 3],
              window_scores: [0.5, 4.5, 0.6],
              window_predictions: [false, true, false],
              window_channel_scores: [[0.5, 0.1], [4.5, 0.2], [0.6, 0.1]],
              timestep_scores: [0.5, 4.5, 4.5, 0.6],
              timestep_predictions: [false, true, true, false],
              intervals: [
                {
                  channel_id: "A-1",
                  start_idx: 1,
                  end_idx: 2,
                  duration_steps: 2,
                  max_score: 4.5,
                  mean_score: 4.5,
                  threshold: 1.5,
                  n_anomalous_windows: 1,
                  channel_scores: [4.5, 0.2],
                },
              ],
              timestamps: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/investigate")) {
        investigateCalls += 1;
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        expect(body.interval_index).toBe(0);
        expect(body.include_ground_truth).toBe(true);

        if (investigateCalls === 1) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ detail: "Temporary investigation failure" }),
              { status: 500, headers: { "Content-Type": "application/json" } }
            )
          );
        }

        const unavailableEvidence = investigateCalls >= 3;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              run_id: "e1_f0_subset",
              channel_id: "A-1",
              model_type: unavailableEvidence ? "isolation_forest" : "robust_zscore",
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
                  interval: {
                    channel_id: "A-1",
                    start_idx: 1,
                    end_idx: 2,
                    duration_steps: 2,
                    max_score: 4.5,
                    mean_score: 4.5,
                    threshold: 1.5,
                    n_anomalous_windows: 1,
                    channel_scores: unavailableEvidence ? null : [4.5, 0.2],
                  },
                  provenance: {
                    run_id: "e1_f0_subset",
                    channel_id: "A-1",
                    model_type: unavailableEvidence ? "isolation_forest" : "robust_zscore",
                    spacecraft: "SMAP",
                    n_features: 1,
                    feature_indices: [0],
                    threshold: 1.5,
                    threshold_method: "quantile",
                    window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
                    interval_config: { merge_gap_steps: 0, min_interval_steps: 1 },
                    run_config: { seed: 42 },
                  },
                  channel_evidence: unavailableEvidence
                    ? {
                        available: false,
                        evidence_type: null,
                        unavailable_reason:
                          "Model type 'isolation_forest' does not emit per-feature scores.",
                        ranked_channels: [],
                        disclaimer:
                          "Channel scores reflect model anomaly contributions only and do not diagnose physical root causes.",
                      }
                    : {
                        available: true,
                        evidence_type: "per_feature_score",
                        unavailable_reason: null,
                        ranked_channels: [
                          {
                            feature_index: 0,
                            feature_name: "feature_0",
                            contribution_score: 4.5,
                            rank: 1,
                            relative_share: 0.9574,
                          },
                        ],
                        disclaimer:
                          "Channel scores reflect model anomaly contributions only and do not diagnose physical root causes.",
                      },
                  context_window: {
                    context_start_idx: 0,
                    context_end_idx: 3,
                    interval_start_idx: 1,
                    interval_end_idx: 2,
                    sample_indices: [0, 1, 2, 3],
                    timestamps: null,
                    telemetry: [[0.1, 0.2], [4.5, 0.3], [4.2, 0.2], [0.2, 0.1]],
                    timestep_scores: [0.5, 4.5, 4.5, 0.6],
                    timestep_predictions: [false, true, true, false],
                    threshold: 1.5,
                  },
                  ground_truth_overlap: {
                    available: true,
                    unavailable_reason: null,
                    matched_ground_truth: [
                      {
                        gt_start_idx: 1,
                        gt_end_idx: 2,
                        overlap_start_idx: 1,
                        overlap_end_idx: 2,
                        overlap_steps: 2,
                        iou: 1.0,
                        detection_delay_steps: 0,
                      },
                    ],
                    total_overlap_steps: 2,
                    classification: "true_positive_overlap",
                  },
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
      <MemoryRouter initialEntries={["/telemetry"]}>
        <App />
      </MemoryRouter>
    );

    const scoreBtn = await screen.findByRole("button", { name: "RUN ANOMALY DETECTION" });
    await waitFor(() => expect(scoreBtn).not.toBeDisabled());
    fireEvent.click(scoreBtn);

    const investigateBtn = await screen.findByRole("button", { name: "Investigate" });
    fireEvent.click(investigateBtn);

    // 1. Error state and Retry
    expect(await screen.findByText("Investigation failed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    // 2. Ranked evidence, provenance (feature_indices), and eval-only ground truth
    expect(
      await screen.findByText(/Interval Investigation: \[1, 2\]/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Inspecting" })).toBeInTheDocument();
    expect(screen.getByText(/Subset indices: \[0\]/i)).toBeInTheDocument();
    expect(screen.getByText("feature_0")).toBeInTheDocument();
    expect(
      screen.getByText(/do not diagnose physical root causes/i)
    ).toBeInTheDocument();
    expect(screen.getByText("True Positive Overlap (Eval Ref)")).toBeInTheDocument();

    // 3. Unavailable evidence (e.g., E2 isolation_forest) via Update Investigation
    fireEvent.click(screen.getByRole("button", { name: "Update Investigation" }));
    expect(
      await screen.findByText("Channel evidence unavailable")
    ).toBeInTheDocument();
    expect(
      screen.getByText(/does not emit per-feature scores/i)
    ).toBeInTheDocument();

    // 4. Close investigation panel
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(
      screen.queryByText(/Interval Investigation: \[1, 2\]/i)
    ).not.toBeInTheDocument();
  });

  it("replays telemetry chronologically on /telemetry with step, play/pause, speed, and error/retry controls", async () => {
    let replayCalls = 0;

    globalThis.fetch = vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/health")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "ok",
              service: "satguard-inference-api",
              version: "0.1.0",
              runs_root: "artifacts/runs",
              runs_root_exists: true,
              available_runs: ["e1_replay_run"],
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
                  run_id: "e1_replay_run",
                  model_type: "robust_zscore",
                  timestamp_utc: "2026-12-08T00:00:00Z",
                  dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
                  channel_ids: ["A-1"],
                  n_features: 1,
                  channel_feature_counts: { "A-1": 1 },
                  window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
                  threshold_config: { method: "quantile", quantile: 0.99 },
                  evaluation_summary: null,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/runs/e1_replay_run")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              run_id: "e1_replay_run",
              model_type: "robust_zscore",
              timestamp_utc: "2026-12-08T00:00:00Z",
              dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
              channel_ids: ["A-1"],
              n_features: 1,
              channel_feature_counts: { "A-1": 1 },
              window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
              threshold_config: { method: "quantile", quantile: 0.99 },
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
                { channel_id: "A-1", spacecraft: "SMAP", included: true, sample_count: 4, has_test_data: true, has_ground_truth: true, notes: null },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/datasets/smap-msl/channels/A-1/telemetry")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              channel_id: "A-1",
              spacecraft: "SMAP",
              split: "test",
              n_timesteps: 4,
              n_features: 1,
              telemetry: [[0.1], [3.5], [3.2], [0.2]],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/stream/replay")) {
        replayCalls += 1;
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        expect(body.run_id).toBe("e1_replay_run");
        expect(body.channel_id).toBe("A-1");
        expect(body.include_ground_truth).toBe(true);

        if (replayCalls === 1) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ detail: "Temporary replay error" }),
              { status: 500, headers: { "Content-Type": "application/json" } }
            )
          );
        }

        return Promise.resolve(
          new Response(
            JSON.stringify({
              run_id: "e1_replay_run",
              channel_id: "A-1",
              model_type: "robust_zscore",
              n_timesteps: 4,
              n_features: 1,
              n_windows: 3,
              threshold: 2.0,
              threshold_method: "quantile",
              window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
              interval_config: { merge_gap_steps: 0, min_interval_steps: 1 },
              include_ground_truth: true,
              window_scores: [0.4, 3.5, 0.5],
              timestep_scores: [0.4, 3.5, 3.5, 0.5],
              timestep_predictions: [false, true, true, false],
              finalized_intervals: [
                {
                  channel_id: "A-1",
                  start_idx: 1,
                  end_idx: 2,
                  duration_steps: 2,
                  max_score: 3.5,
                  mean_score: 3.5,
                  threshold: 2.0,
                  n_anomalous_windows: 1,
                  channel_scores: [3.5],
                },
              ],
              emitted_window_steps: [
                {
                  sample_idx: 1,
                  timestamp: null,
                  window_start_idx: 0,
                  window_end_idx: 2,
                  window_score: 0.4,
                  window_prediction: false,
                  window_channel_scores: [0.4],
                  n_provisional_intervals: 0,
                  n_finalized_intervals: 0,
                },
                {
                  sample_idx: 2,
                  timestamp: null,
                  window_start_idx: 1,
                  window_end_idx: 3,
                  window_score: 3.5,
                  window_prediction: true,
                  window_channel_scores: [3.5],
                  n_provisional_intervals: 1,
                  n_finalized_intervals: 0,
                },
                {
                  sample_idx: 3,
                  timestamp: null,
                  window_start_idx: 2,
                  window_end_idx: 4,
                  window_score: 0.5,
                  window_prediction: false,
                  window_channel_scores: [0.5],
                  n_provisional_intervals: 0,
                  n_finalized_intervals: 1,
                },
              ],
              timestamps: null,
              ground_truth_comparison: {
                n_timesteps_evaluated: 4,
                ground_truth_intervals: [[1, 2]],
                channel_evaluation: { f1: 1.0 },
                finalized_interval_gt_overlaps: 1,
                finalized_interval_false_alarms: 0,
              },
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

    const replayBtn = await screen.findByRole("button", { name: "Replay Stream" });
    await waitFor(() => expect(replayBtn).not.toBeDisabled());
    fireEvent.click(replayBtn);

    // 1. Error & Retry
    expect(await screen.findByText("Streaming replay failed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    // 2. Step 1 / 3 initial state
    expect(
      await screen.findByText(/Step 1 \/ 3 · Sample 2 \/ 4/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Window \[0, 2\)/i)).toBeInTheDocument();

    // 3. Step Forward -> provisional count = 1, finalized = 0
    fireEvent.click(screen.getByRole("button", { name: "Step Forward" }));
    expect(screen.getByText(/Step 2 \/ 3 · Sample 3 \/ 4/i)).toBeInTheDocument();
    expect(screen.getByText(/Anomalous \(> threshold\)/i)).toBeInTheDocument();

    // 4. Jump to End -> Completed, finalized intervals table + GT comparison
    fireEvent.click(screen.getByRole("button", { name: "Jump to End" }));
    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(screen.getByText("Finalized Intervals (1)")).toBeInTheDocument();
    expect(screen.getByText("1 TP / 0 FA")).toBeInTheDocument();

    // 5. Step Back & Reset & Speed selector
    fireEvent.click(screen.getByRole("button", { name: "Step Back" }));
    expect(screen.getByText(/Step 2 \/ 3/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Speed"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(screen.getByText(/Step 1 \/ 3/i)).toBeInTheDocument();

    // 6. Close replay player
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(
      screen.queryByText("Chronological Streaming Replay")
    ).not.toBeInTheDocument();
  });

  it("propagates uploaded feature_names across upload summary, intervals, investigation, and chart toggles", async () => {
    globalThis.fetch = vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/health")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: "ok",
              service: "satguard-inference-api",
              version: "0.1.0",
              runs_root: "artifacts/runs",
              runs_root_exists: true,
              available_runs: ["e1_custom"],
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
                  run_id: "e1_custom",
                  model_type: "robust_zscore",
                  timestamp_utc: "2026-12-08T00:00:00Z",
                  dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
                  channel_ids: ["A-1"],
                  n_features: 2,
                  channel_feature_counts: { "A-1": 2 },
                  window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
                  threshold_config: { method: "quantile", quantile: 0.99 },
                  evaluation_summary: null,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/runs/e1_custom")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              run_id: "e1_custom",
              model_type: "robust_zscore",
              timestamp_utc: "2026-12-08T00:00:00Z",
              dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
              channel_ids: ["A-1"],
              n_features: 2,
              channel_feature_counts: { "A-1": 2 },
              window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
              threshold_config: { method: "quantile", quantile: 0.99 },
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
                { channel_id: "A-1", spacecraft: "SMAP", included: true, sample_count: 3, has_test_data: true, has_ground_truth: false, notes: null },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/telemetry/upload")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              filename: "sensors.csv",
              file_format: "csv",
              run_id: "e1_custom",
              channel_id: "A-1",
              n_timesteps: 3,
              n_features: 2,
              feature_names: ["bus_voltage", "bus_current"],
              timestamps: null,
              telemetry: [[0.1, 0.2], [0.2, 4.8], [0.1, 0.3]],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/score")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              run_id: "e1_custom",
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
              window_scores: [4.8, 0.4],
              window_predictions: [true, false],
              window_channel_scores: [[0.2, 4.8], [0.1, 0.4]],
              timestep_scores: [4.8, 4.8, 0.4],
              timestep_predictions: [true, true, false],
              intervals: [
                {
                  channel_id: "A-1",
                  start_idx: 0,
                  end_idx: 1,
                  duration_steps: 2,
                  max_score: 4.8,
                  mean_score: 4.8,
                  threshold: 1.5,
                  n_anomalous_windows: 1,
                  channel_scores: [0.2, 4.8],
                },
              ],
              timestamps: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/investigate")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        expect(body.feature_names).toEqual(["bus_voltage", "bus_current"]);
        expect(body.include_ground_truth).toBe(false);

        return Promise.resolve(
          new Response(
            JSON.stringify({
              run_id: "e1_custom",
              channel_id: "A-1",
              model_type: "robust_zscore",
              n_timesteps: 3,
              n_features: 2,
              n_intervals: 1,
              include_ground_truth: false,
              investigation_config: {
                context_before_steps: 50,
                context_after_steps: 50,
                top_k_channels: 5,
              },
              reports: [
                {
                  interval: {
                    channel_id: "A-1",
                    start_idx: 0,
                    end_idx: 1,
                    duration_steps: 2,
                    max_score: 4.8,
                    mean_score: 4.8,
                    threshold: 1.5,
                    n_anomalous_windows: 1,
                    channel_scores: [0.2, 4.8],
                  },
                  provenance: {
                    run_id: "e1_custom",
                    channel_id: "A-1",
                    model_type: "robust_zscore",
                    n_features: 2,
                    feature_indices: null,
                    threshold: 1.5,
                    threshold_method: "quantile",
                    window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
                    interval_config: { merge_gap_steps: 0, min_interval_steps: 1 },
                    run_config: {},
                  },
                  channel_evidence: {
                    available: true,
                    evidence_type: "per_feature_score",
                    unavailable_reason: null,
                    ranked_channels: [
                      {
                        feature_index: 1,
                        feature_name: "bus_current",
                        contribution_score: 4.8,
                        rank: 1,
                        relative_share: 0.96,
                      },
                    ],
                    disclaimer:
                      "Channel scores reflect model anomaly contributions only and do not diagnose physical root causes.",
                  },
                  context_window: {
                    context_start_idx: 0,
                    context_end_idx: 2,
                    interval_start_idx: 0,
                    interval_end_idx: 1,
                    sample_indices: [0, 1, 2],
                    timestamps: null,
                    telemetry: [[0.1, 0.2], [0.2, 4.8], [0.1, 0.3]],
                    timestep_scores: [4.8, 4.8, 0.4],
                    timestep_predictions: [true, true, false],
                    threshold: 1.5,
                  },
                  ground_truth_overlap: {
                    available: false,
                    unavailable_reason: "Ground-truth intervals were not supplied.",
                    matched_ground_truth: [],
                    total_overlap_steps: 0,
                    classification: "unavailable",
                  },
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
      <MemoryRouter initialEntries={["/telemetry"]}>
        <App />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole("button", { name: /Upload Telemetry/i }));
    const fileInput = screen.getByLabelText(/Upload Custom Telemetry/i);
    fireEvent.change(fileInput, {
      target: {
        files: [
          new File(["bus_voltage,bus_current\n0.1,0.2\n0.2,4.8\n0.1,0.3\n"], "sensors.csv", {
            type: "text/csv",
          }),
        ],
      },
    });

    expect(
      await screen.findByText(/Features: F0: bus_voltage, F1: bus_current/i)
    ).toBeInTheDocument();

    const scoreBtn = screen.getByRole("button", { name: "RUN ANOMALY DETECTION" });
    await waitFor(() => expect(scoreBtn).not.toBeDisabled());
    fireEvent.click(scoreBtn);

    expect(await screen.findByText(/bus_current \(f1\): 4\.8000/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Select Features" }));
    expect(screen.getByRole("button", { name: "bus_voltage (F0)" })).toHaveAttribute("aria-pressed", "true");
    const busCurrentChip = screen.getByRole("button", { name: "bus_current (F1)" });
    expect(busCurrentChip).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(screen.getByRole("button", { name: "Investigate" }));
    expect(await screen.findByText("All input features")).toBeInTheDocument();

    // Clicking "Plot" in ranked channel evidence toggles bus_current (F1) in the chart
    const plotBtn = screen.getByRole("button", { name: "Plot" });
    fireEvent.click(plotBtn);
    expect(busCurrentChip).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Plotted" })).toHaveAttribute("aria-pressed", "true");
  });

  it("preserves selected features on re-score, enables feature selection in replay-only mode, and passes featureNames in compare mode", async () => {
    globalThis.fetch = vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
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
              runs: ["run_a", "run_b"].map((runId) => ({
                run_id: runId,
                model_type: runId === "run_a" ? "robust_zscore" : "ewma",
                timestamp_utc: "2026-12-08T00:00:00Z",
                dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
                channel_ids: ["A-1"],
                n_features: 2,
                channel_feature_counts: { "A-1": 2 },
                window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
                threshold_config: { method: "quantile", quantile: 0.99 },
                evaluation_summary: null,
              })),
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
              timestamp_utc: "2026-12-08T00:00:00Z",
              dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
              channel_ids: ["A-1"],
              n_features: 2,
              channel_feature_counts: { "A-1": 2 },
              window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
              threshold_config: { method: "quantile", quantile: 0.99 },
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
                { channel_id: "A-1", spacecraft: "SMAP", included: true, sample_count: 3, has_test_data: true, has_ground_truth: false, notes: null },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/datasets/smap-msl/channels/A-1/telemetry")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              channel_id: "A-1",
              spacecraft: "SMAP",
              split: "test",
              n_timesteps: 3,
              n_features: 2,
              telemetry: [[0.1, 0.2], [0.2, 4.8], [0.1, 0.3]],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/datasets/smap-msl/channels/A-1/ground-truth")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              channel_id: "A-1",
              spacecraft: "SMAP",
              available: false,
              num_values: 3,
              intervals: [],
              reason: "No labels",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/telemetry/upload")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              filename: "sensors.csv",
              file_format: "csv",
              run_id: "run_a",
              channel_id: "A-1",
              n_timesteps: 3,
              n_features: 2,
              feature_names: ["bus_voltage", "bus_current"],
              timestamps: null,
              telemetry: [[0.1, 0.2], [0.2, 4.8], [0.1, 0.3]],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/stream/replay")) {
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
              include_ground_truth: false,
              window_scores: [4.8, 0.4],
              timestep_scores: [4.8, 4.8, 0.4],
              timestep_predictions: [true, true, false],
              finalized_intervals: [],
              emitted_window_steps: [
                {
                  sample_idx: 1,
                  timestamp: null,
                  window_start_idx: 0,
                  window_end_idx: 2,
                  window_score: 4.8,
                  window_prediction: true,
                  window_channel_scores: [0.2, 4.8],
                  n_provisional_intervals: 1,
                  n_finalized_intervals: 0,
                },
              ],
              timestamps: null,
              ground_truth_comparison: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      if (url.endsWith("/score")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        const runId = String(body.run_id ?? "run_a");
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
              interval_config: { merge_gap_steps: Number(body.merge_gap_steps ?? 0), min_interval_steps: 1 },
              window_start_indices: [0, 1],
              window_end_indices: [1, 2],
              window_scores: [4.8, 0.4],
              window_predictions: [true, false],
              window_channel_scores: [[0.2, 4.8], [0.1, 0.4]],
              timestep_scores: [4.8, 4.8, 0.4],
              timestep_predictions: [true, true, false],
              intervals: [
                {
                  channel_id: "A-1",
                  start_idx: 0,
                  end_idx: 1,
                  duration_steps: 2,
                  max_score: 4.8,
                  mean_score: 4.8,
                  threshold: 1.5,
                  n_anomalous_windows: 1,
                  channel_scores: [0.2, 4.8],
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

    // 1. Replay-only mode enables Telemetry Feature Selection
    const replayBtn = await screen.findByRole("button", { name: "Replay Stream" });
    await waitFor(() => expect(replayBtn).not.toBeDisabled());
    fireEvent.click(replayBtn);

    fireEvent.click(await screen.findByRole("button", { name: "Select Features" }));
    const f1Chip = await screen.findByRole("button", { name: "F1" });
    fireEvent.click(f1Chip);
    expect(f1Chip).toHaveAttribute("aria-pressed", "true");

    // 2. Re-scoring same channel preserves selected features (F1 stays selected)
    fireEvent.click(screen.getByRole("button", { name: "RUN ANOMALY DETECTION" }));
    expect(await screen.findByText("Model-Detected Intervals (1)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove F1" })).toBeInTheDocument();

    // 3. Compare mode with custom CSV upload passes featureNames to both Run A and Run B intervals
    fireEvent.click(screen.getByRole("button", { name: "Compare Two Runs" }));
    fireEvent.click(screen.getByRole("button", { name: /Upload Telemetry/i }));
    const fileInput = screen.getByLabelText(/Upload Custom Telemetry/i);
    fireEvent.change(fileInput, {
      target: {
        files: [
          new File(["bus_voltage,bus_current\n0.1,0.2\n0.2,4.8\n0.1,0.3\n"], "sensors.csv", {
            type: "text/csv",
          }),
        ],
      },
    });
    expect(await screen.findByText(/Features: F0: bus_voltage/i)).toBeInTheDocument();

    const compareBtn = screen.getByRole("button", { name: "Compare Runs" });
    await waitFor(() => expect(compareBtn).not.toBeDisabled());
    fireEvent.click(compareBtn);

    expect(await screen.findByText("Run A Intervals (1)")).toBeInTheDocument();
    expect(screen.getByText("Run B Intervals (1)")).toBeInTheDocument();
    expect(screen.getAllByText(/bus_current \(f1\): 4\.8000/i)).toHaveLength(2);
  });

  it("investigates a finalized replay interval without prior scoring and brings the investigation panel into view", async () => {
    const scrollIntoViewMock = vi.fn();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollIntoViewMock;

    try {
      globalThis.fetch = vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.endsWith("/health")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                status: "ok",
                service: "satguard-inference-api",
                version: "0.1.0",
                runs_root: "artifacts/runs",
                runs_root_exists: true,
                available_runs: ["e1_replay_inv"],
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
                    run_id: "e1_replay_inv",
                    model_type: "robust_zscore",
                    timestamp_utc: "2026-12-08T00:00:00Z",
                    dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
                    channel_ids: ["A-1"],
                    n_features: 1,
                    channel_feature_counts: { "A-1": 1 },
                    window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
                    threshold_config: { method: "quantile", quantile: 0.99 },
                    evaluation_summary: null,
                  },
                ],
              }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            )
          );
        }
        if (url.endsWith("/runs/e1_replay_inv")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                run_id: "e1_replay_inv",
                model_type: "robust_zscore",
                timestamp_utc: "2026-12-08T00:00:00Z",
                dataset: { dataset_name: "smap_msl", subset: "SMAP", is_synthetic: false, n_channels: 1 },
                channel_ids: ["A-1"],
                n_features: 1,
                channel_feature_counts: { "A-1": 1 },
                window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
                threshold_config: { method: "quantile", quantile: 0.99 },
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
                  { channel_id: "A-1", spacecraft: "SMAP", included: true, sample_count: 4, has_test_data: true, has_ground_truth: false, notes: null },
                ],
              }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            )
          );
        }
        if (url.endsWith("/datasets/smap-msl/channels/A-1/telemetry")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                channel_id: "A-1",
                spacecraft: "SMAP",
                split: "test",
                n_timesteps: 4,
                n_features: 1,
                telemetry: [[0.1], [3.5], [3.2], [0.2]],
              }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            )
          );
        }
        if (url.endsWith("/stream/replay")) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                run_id: "e1_replay_inv",
                channel_id: "A-1",
                model_type: "robust_zscore",
                n_timesteps: 4,
                n_features: 1,
                n_windows: 3,
                threshold: 2.0,
                threshold_method: "quantile",
                window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
                interval_config: { merge_gap_steps: 2, min_interval_steps: 1 },
                include_ground_truth: true,
                window_scores: [0.4, 3.5, 0.5],
                timestep_scores: [0.4, 3.5, 3.5, 0.5],
                timestep_predictions: [false, true, true, false],
                finalized_intervals: [
                  {
                    channel_id: "A-1",
                    start_idx: 1,
                    end_idx: 2,
                    duration_steps: 2,
                    max_score: 3.5,
                    mean_score: 3.5,
                    threshold: 2.0,
                    n_anomalous_windows: 1,
                    channel_scores: [3.5],
                  },
                ],
                emitted_window_steps: [
                  {
                    sample_idx: 1,
                    timestamp: null,
                    window_start_idx: 0,
                    window_end_idx: 2,
                    window_score: 0.4,
                    window_prediction: false,
                    window_channel_scores: [0.4],
                    n_provisional_intervals: 0,
                    n_finalized_intervals: 0,
                  },
                  {
                    sample_idx: 3,
                    timestamp: null,
                    window_start_idx: 2,
                    window_end_idx: 4,
                    window_score: 0.5,
                    window_prediction: false,
                    window_channel_scores: [0.5],
                    n_provisional_intervals: 0,
                    n_finalized_intervals: 1,
                  },
                ],
                timestamps: null,
                ground_truth_comparison: null,
              }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            )
          );
        }
        if (url.endsWith("/investigate")) {
          const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
          expect(body.run_id).toBe("e1_replay_inv");
          expect(body.channel_id).toBe("A-1");
          expect(body.merge_gap_steps).toBe(2);
          expect(body.interval_index).toBe(0);

          return Promise.resolve(
            new Response(
              JSON.stringify({
                run_id: "e1_replay_inv",
                channel_id: "A-1",
                model_type: "robust_zscore",
                n_timesteps: 4,
                n_features: 1,
                n_intervals: 1,
                include_ground_truth: true,
                investigation_config: {
                  context_before_steps: 50,
                  context_after_steps: 50,
                  top_k_channels: 5,
                },
                reports: [
                  {
                    interval: {
                      channel_id: "A-1",
                      start_idx: 1,
                      end_idx: 2,
                      duration_steps: 2,
                      max_score: 3.5,
                      mean_score: 3.5,
                      threshold: 2.0,
                      n_anomalous_windows: 1,
                      channel_scores: [3.5],
                    },
                    provenance: {
                      run_id: "e1_replay_inv",
                      channel_id: "A-1",
                      model_type: "robust_zscore",
                      spacecraft: "SMAP",
                      n_features: 1,
                      feature_indices: null,
                      threshold: 2.0,
                      threshold_method: "quantile",
                      window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
                      interval_config: { merge_gap_steps: 2, min_interval_steps: 1 },
                      run_config: {},
                    },
                    channel_evidence: {
                      available: true,
                      evidence_type: "per_feature_score",
                      unavailable_reason: null,
                      ranked_channels: [
                        {
                          feature_index: 0,
                          feature_name: "feature_0",
                          contribution_score: 3.5,
                          rank: 1,
                          relative_share: 1.0,
                        },
                      ],
                      disclaimer:
                        "Channel scores reflect model anomaly contributions only and do not diagnose physical root causes.",
                    },
                    context_window: {
                      context_start_idx: 0,
                      context_end_idx: 3,
                      interval_start_idx: 1,
                      interval_end_idx: 2,
                      sample_indices: [0, 1, 2, 3],
                      timestamps: null,
                      telemetry: [[0.1], [3.5], [3.2], [0.2]],
                      timestep_scores: [0.4, 3.5, 3.5, 0.5],
                      timestep_predictions: [false, true, true, false],
                      threshold: 2.0,
                    },
                    ground_truth_overlap: {
                      available: false,
                      unavailable_reason: "Ground-truth labels unavailable.",
                      matched_ground_truth: [],
                      total_overlap_steps: 0,
                      classification: "unavailable",
                    },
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
        <MemoryRouter initialEntries={["/telemetry"]}>
          <App />
        </MemoryRouter>
      );

      const replayBtn = await screen.findByRole("button", { name: "Replay Stream" });
      await waitFor(() => expect(replayBtn).not.toBeDisabled());
      fireEvent.click(replayBtn);

      expect(await screen.findByText(/Finalized Intervals \(Pending end-of-stream\)/i)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Investigate" })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Jump to End" }));
      expect(screen.getByText("Finalized Intervals (1)")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Investigate" }));
      expect(await screen.findByText(/Interval Investigation: \[1, 2\]/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Inspecting" })).toBeInTheDocument();
      expect(scrollIntoViewMock).toHaveBeenCalled();

      // Closing replay also closes the replay-originated investigation panel
      fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]);
      expect(screen.queryByText(/Interval Investigation: \[1, 2\]/i)).not.toBeInTheDocument();
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });
});
