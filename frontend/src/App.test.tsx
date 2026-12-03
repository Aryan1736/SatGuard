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
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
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
      )
      .mockResolvedValueOnce(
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
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ detail: "Run not found" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        })
      );

    render(
      <MemoryRouter initialEntries={["/runs"]}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText("robust_zscore")).toBeInTheDocument();
    expect(screen.getByText("overlap_any")).toBeInTheDocument();
    expect(screen.getByText("A-1")).toBeInTheDocument();
    expect(screen.getByText("Precision")).toBeInTheDocument();
    expect(screen.getByText("0.2500")).toBeInTheDocument();
    expect(screen.getByText("0.3000")).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    render(
      <MemoryRouter initialEntries={["/runs?run=missing_run"]}>
        <App />
      </MemoryRouter>
    );

    // Health + missing_run 404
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
});
