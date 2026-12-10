import { describe, expect, it, vi } from "vitest";
import { normalizeApiBaseUrl } from "../config/env";
import { ApiError, SatGuardApiClient } from "./client";

describe("normalizeApiBaseUrl", () => {
  it("falls back to /api when undefined or blank", () => {
    expect(normalizeApiBaseUrl(undefined)).toBe("/api");
    expect(normalizeApiBaseUrl("   ")).toBe("/api");
  });

  it("trims whitespace and trailing slashes", () => {
    expect(normalizeApiBaseUrl(" http://localhost:8000/ ")).toBe(
      "http://localhost:8000"
    );
    expect(normalizeApiBaseUrl("/api///")).toBe("/api");
  });
});

describe("SatGuardApiClient.getHealth", () => {
  it("returns validated health payload on 200 OK", async () => {
    const payload = {
      status: "ok",
      service: "satguard-inference-api",
      version: "0.1.0",
      runs_root: "artifacts/runs",
      runs_root_exists: true,
      available_runs: ["e1_robust_zscore_smap"],
    };
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
    });
    const result = await client.getHealth();

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/health",
      expect.objectContaining({ method: "GET" })
    );
    expect(result).toEqual(payload);
  });

  it("throws an ApiError with http kind and detail on non-2xx responses", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: "Service unavailable" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "/api",
      fetchImpl: fetchMock,
    });

    await expect(client.getHealth()).rejects.toMatchObject({
      name: "ApiError",
      kind: "http",
      status: 503,
      detail: "Service unavailable",
    } satisfies Partial<ApiError>);
  });

  it("throws an ApiError with network kind when fetch rejects", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const client = new SatGuardApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
    });

    await expect(client.getHealth()).rejects.toMatchObject({
      name: "ApiError",
      kind: "network",
    } satisfies Partial<ApiError>);
  });

  it("throws an ApiError with invalid_response when schema does not match", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: "ok" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "/api",
      fetchImpl: fetchMock,
    });

    await expect(client.getHealth()).rejects.toMatchObject({
      name: "ApiError",
      kind: "invalid_response",
    } satisfies Partial<ApiError>);
  });
});

describe("SatGuardApiClient.scoreChannel", () => {
  it("posts telemetry payload and returns validated ScoreResponse", async () => {
    const responsePayload = {
      run_id: "synth_run",
      channel_id: "SYN-1",
      model_type: "robust_zscore",
      n_timesteps: 2,
      n_features: 1,
      n_windows: 1,
      threshold: 1.5,
      threshold_method: "quantile",
      window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
      interval_config: { merge_gap_steps: 0, min_interval_steps: 1 },
      window_start_indices: [0],
      window_end_indices: [1],
      window_scores: [0.4],
      window_predictions: [false],
      window_channel_scores: null,
      timestep_scores: [0.4, 0.4],
      timestep_predictions: [false, false],
      intervals: [],
      timestamps: null,
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(responsePayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
    });

    const result = await client.scoreChannel({
      run_id: "synth_run",
      channel_id: "SYN-1",
      telemetry: [[0.1], [0.2]],
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/score",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "Content-Type": "application/json" }),
      })
    );
    expect(result).toEqual(responsePayload);
  });

  it("throws an ApiError with detail on HTTP 422", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: "Invalid telemetry shape" }), {
        status: 422,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "/api",
      fetchImpl: fetchMock,
    });

    await expect(
      client.scoreChannel({
        run_id: "synth_run",
        channel_id: "SYN-1",
        telemetry: [[0.1]],
      })
    ).rejects.toMatchObject({
      name: "ApiError",
      kind: "http",
      status: 422,
      detail: "Invalid telemetry shape",
    } satisfies Partial<ApiError>);
  });

  it("throws invalid_response when /score payload omits required fields", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ run_id: "synth_run" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "/api",
      fetchImpl: fetchMock,
    });

    await expect(
      client.scoreChannel({
        run_id: "synth_run",
        channel_id: "SYN-1",
        telemetry: [[0.1]],
      })
    ).rejects.toMatchObject({
      name: "ApiError",
      kind: "invalid_response",
    } satisfies Partial<ApiError>);
  });
});

describe("SatGuardApiClient API-readiness routes", () => {
  it("fetches run metadata from GET /runs/{run_id}", async () => {
    const payload = {
      run_id: "e1_robust_zscore_smap52",
      model_type: "robust_zscore",
      timestamp_utc: "2026-12-02T16:43:37.647030+00:00",
      dataset: {
        dataset_name: null,
        subset: "SMAP",
        is_synthetic: false,
        n_channels: 52,
      },
      channel_ids: ["A-1", "A-2"],
      n_features: 25,
      channel_feature_counts: { "A-1": 25, "A-2": 25 },
      window_config: { window_length: 100, stride: 10, label_rule: "overlap_any" },
      threshold_config: { method: "quantile", quantile: 0.99 },
      evaluation_summary: { n_channels: 52 },
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
    });

    const result = await client.getRunMetadata("e1_robust_zscore_smap52");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/runs/e1_robust_zscore_smap52",
      expect.objectContaining({ method: "GET" })
    );
    expect(result).toEqual(payload);
  });

  it("fetches dataset channels with optional includedOnly query param", async () => {
    const payload = {
      dataset: "smap_msl",
      subset_policy: "smap_53",
      total_channels: 1,
      channels: [
        {
          channel_id: "A-1",
          spacecraft: "SMAP",
          included: true,
          sample_count: 11520,
          has_test_data: true,
          has_ground_truth: true,
          notes: null,
        },
      ],
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "/api",
      fetchImpl: fetchMock,
    });

    const result = await client.getDatasetChannels({ includedOnly: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/datasets/smap-msl/channels?included_only=true",
      expect.objectContaining({ method: "GET" })
    );
    expect(result).toEqual(payload);
  });

  it("fetches channel telemetry and ground truth", async () => {
    const telemetryPayload = {
      channel_id: "A-1",
      spacecraft: "SMAP",
      split: "test",
      n_timesteps: 2,
      n_features: 1,
      telemetry: [[0.1], [0.2]],
    };
    const groundTruthPayload = {
      channel_id: "A-1",
      spacecraft: "SMAP",
      available: true,
      num_values: 2,
      intervals: [{ start_idx: 0, end_idx: 1, anomaly_class: "contextual" }],
      reason: null,
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(telemetryPayload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(groundTruthPayload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

    const client = new SatGuardApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
    });

    const telemetry = await client.getChannelTelemetry("A-1");
    const groundTruth = await client.getChannelGroundTruth("A-1");

    expect(telemetry).toEqual(telemetryPayload);
    expect(groundTruth).toEqual(groundTruthPayload);
  });

  it("lists runs with optional filter query params", async () => {
    const payload = {
      total_runs: 1,
      runs: [
        {
          run_id: "e1_ewma_smap52",
          model_type: "ewma",
          timestamp_utc: "2026-12-03T00:00:00Z",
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
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "/api",
      fetchImpl: fetchMock,
    });

    const result = await client.listRuns({
      modelType: "ewma",
      dataset: "SMAP",
      q: "smap",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/runs?model_type=ewma&dataset=SMAP&q=smap",
      expect.objectContaining({ method: "GET" })
    );
    expect(result).toEqual(payload);
  });

  it("uploads custom telemetry via multipart FormData", async () => {
    const payload = {
      filename: "custom.csv",
      file_format: "csv",
      run_id: "e1_robust_zscore",
      channel_id: "A-1",
      n_timesteps: 2,
      n_features: 1,
      feature_names: ["f0"],
      timestamps: null,
      telemetry: [[0.1], [0.2]],
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "/api",
      fetchImpl: fetchMock,
    });

    const file = new File(["f0\n0.1\n0.2\n"], "custom.csv", { type: "text/csv" });
    const result = await client.uploadTelemetry(file, {
      runId: "e1_robust_zscore",
      channelId: "A-1",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/telemetry/upload",
      expect.objectContaining({
        method: "POST",
        body: expect.any(FormData),
      })
    );
    expect(result).toEqual(payload);
  });
});

describe("SatGuardApiClient.investigateChannel", () => {
  it("posts investigate payload and returns validated InvestigateResponse with evidence and ground truth", async () => {
    const responsePayload = {
      run_id: "e1_robust_zscore_f0",
      channel_id: "A-1",
      model_type: "robust_zscore",
      n_timesteps: 4,
      n_features: 2,
      n_intervals: 1,
      include_ground_truth: true,
      investigation_config: {
        context_before_steps: 2,
        context_after_steps: 2,
        top_k_channels: 5,
      },
      reports: [
        {
          interval: {
            channel_id: "A-1",
            start_idx: 1,
            end_idx: 2,
            duration_steps: 2,
            start_timestamp: null,
            end_timestamp: null,
            max_score: 4.2,
            mean_score: 3.9,
            threshold: 3.0,
            n_anomalous_windows: 1,
            channel_scores: [4.2, 0.5],
          },
          provenance: {
            run_id: "e1_robust_zscore_f0",
            channel_id: "A-1",
            model_type: "robust_zscore",
            spacecraft: "SMAP",
            n_features: 1,
            feature_indices: [0],
            threshold: 3.0,
            threshold_method: "quantile",
            threshold_config: { method: "quantile", quantile: 0.99 },
            window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
            interval_config: { merge_gap_steps: 0, min_interval_steps: 1 },
            run_config: { seed: 42 },
            timestamp_utc: "2026-12-08T00:00:00Z",
          },
          channel_evidence: {
            available: true,
            evidence_type: "per_feature_score",
            unavailable_reason: null,
            ranked_channels: [
              {
                feature_index: 0,
                feature_name: "voltage",
                contribution_score: 4.2,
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
            telemetry: [
              [0.1, 0.2],
              [4.0, 0.2],
              [4.2, 0.3],
              [0.2, 0.2],
            ],
            timestep_scores: [0.5, 4.2, 3.6, 0.4],
            timestep_predictions: [false, true, true, false],
            threshold: 3.0,
          },
          ground_truth_overlap: {
            available: true,
            unavailable_reason: null,
            matched_ground_truth: [
              {
                gt_start_idx: 1,
                gt_end_idx: 3,
                overlap_start_idx: 1,
                overlap_end_idx: 2,
                overlap_steps: 2,
                iou: 0.6667,
                detection_delay_steps: 0,
              },
            ],
            total_overlap_steps: 2,
            classification: "true_positive_overlap",
          },
        },
      ],
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(responsePayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
    });

    const result = await client.investigateChannel({
      run_id: "e1_robust_zscore_f0",
      channel_id: "A-1",
      telemetry: [
        [0.1, 0.2],
        [4.0, 0.2],
        [4.2, 0.3],
        [0.2, 0.2],
      ],
      interval_index: 0,
      context_before_steps: 2,
      context_after_steps: 2,
      top_k_channels: 5,
      feature_names: ["voltage", "current"],
      include_ground_truth: true,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/investigate",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "Content-Type": "application/json" }),
      })
    );
    expect(result).toEqual(responsePayload);
  });

  it("accepts unavailable channel evidence for isolation_forest when ground truth is disabled", async () => {
    const responsePayload = {
      run_id: "e2_isolation_forest",
      channel_id: "SYN-1",
      model_type: "isolation_forest",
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
            channel_id: "SYN-1",
            start_idx: 1,
            end_idx: 1,
            duration_steps: 1,
            max_score: 0.9,
            mean_score: 0.9,
            threshold: 0.5,
            n_anomalous_windows: 1,
            channel_scores: null,
          },
          provenance: {
            run_id: "e2_isolation_forest",
            channel_id: "SYN-1",
            model_type: "isolation_forest",
            n_features: 2,
            threshold: 0.5,
            threshold_method: "quantile",
            window_config: { window_length: 2, stride: 1, label_rule: "overlap_any" },
            interval_config: { merge_gap_steps: 0, min_interval_steps: 1 },
            run_config: {},
          },
          channel_evidence: {
            available: false,
            evidence_type: null,
            unavailable_reason: "Model type 'isolation_forest' does not emit per-feature scores.",
            ranked_channels: [],
            disclaimer:
              "Channel scores reflect model anomaly contributions only and do not diagnose physical root causes.",
          },
          context_window: {
            context_start_idx: 0,
            context_end_idx: 2,
            interval_start_idx: 1,
            interval_end_idx: 1,
            sample_indices: [0, 1, 2],
            telemetry: [
              [0.1, 0.2],
              [2.0, 2.0],
              [0.1, 0.2],
            ],
            timestep_scores: [0.1, 0.9, 0.1],
            timestep_predictions: [false, true, false],
            threshold: 0.5,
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
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(responsePayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "/api",
      fetchImpl: fetchMock,
    });

    const result = await client.investigateChannel({
      run_id: "e2_isolation_forest",
      channel_id: "SYN-1",
      telemetry: [
        [0.1, 0.2],
        [2.0, 2.0],
        [0.1, 0.2],
      ],
    });

    expect(result.reports[0].channel_evidence.available).toBe(false);
    expect(result.reports[0].ground_truth_overlap.classification).toBe("unavailable");
  });

  it("throws invalid_response when /investigate payload omits required fields", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ run_id: "e1", reports: [{}] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "/api",
      fetchImpl: fetchMock,
    });

    await expect(
      client.investigateChannel({
        run_id: "e1",
        channel_id: "A-1",
        telemetry: [[0.1]],
      })
    ).rejects.toMatchObject({
      name: "ApiError",
      kind: "invalid_response",
    } satisfies Partial<ApiError>);
  });

  it("throws an ApiError with detail on HTTP 422", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: "interval_index out of range" }), {
        status: 422,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "/api",
      fetchImpl: fetchMock,
    });

    await expect(
      client.investigateChannel({
        run_id: "e1",
        channel_id: "A-1",
        telemetry: [[0.1]],
        interval_index: 99,
      })
    ).rejects.toMatchObject({
      name: "ApiError",
      kind: "http",
      status: 422,
      detail: "interval_index out of range",
    } satisfies Partial<ApiError>);
  });
});

describe("SatGuardApiClient.streamReplayChannel", () => {
  it("posts stream replay payload and returns validated StreamReplayResponse", async () => {
    const responsePayload = {
      run_id: "e1_robust_zscore",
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
      window_scores: [0.4, 3.1, 0.5],
      timestep_scores: [0.4, 3.1, 3.1, 0.5],
      timestep_predictions: [false, true, true, false],
      finalized_intervals: [
        {
          channel_id: "A-1",
          start_idx: 1,
          end_idx: 2,
          duration_steps: 2,
          max_score: 3.1,
          mean_score: 3.1,
          threshold: 2.0,
          n_anomalous_windows: 1,
          channel_scores: [3.1],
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
          window_score: 3.1,
          window_prediction: true,
          window_channel_scores: [3.1],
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
        channel_evaluation: { f1: 1.0, precision: 1.0, recall: 1.0 },
        finalized_interval_gt_overlaps: 1,
        finalized_interval_false_alarms: 0,
      },
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(responsePayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "http://localhost:8000",
      fetchImpl: fetchMock,
    });

    const result = await client.streamReplayChannel({
      run_id: "e1_robust_zscore",
      channel_id: "A-1",
      telemetry: [[0.1], [3.1], [3.0], [0.2]],
      include_ground_truth: true,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/stream/replay",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "Content-Type": "application/json" }),
      })
    );
    expect(result).toEqual(responsePayload);
  });

  it("throws invalid_response when /stream/replay payload omits required arrays", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ run_id: "e1_robust_zscore" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "/api",
      fetchImpl: fetchMock,
    });

    await expect(
      client.streamReplayChannel({
        run_id: "e1_robust_zscore",
        channel_id: "A-1",
        telemetry: [[0.1], [0.2]],
      })
    ).rejects.toMatchObject({
      name: "ApiError",
      kind: "invalid_response",
    } satisfies Partial<ApiError>);
  });

  it("throws an ApiError with detail on HTTP 422", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ detail: "telemetry shorter than required window_length" }),
        {
          status: 422,
          headers: { "Content-Type": "application/json" },
        }
      )
    );

    const client = new SatGuardApiClient({
      baseUrl: "/api",
      fetchImpl: fetchMock,
    });

    await expect(
      client.streamReplayChannel({
        run_id: "e1_robust_zscore",
        channel_id: "A-1",
        telemetry: [[0.1]],
      })
    ).rejects.toMatchObject({
      name: "ApiError",
      kind: "http",
      status: 422,
      detail: "telemetry shorter than required window_length",
    } satisfies Partial<ApiError>);
  });

  it("fetches and validates demo scenario payload from GET /demo/scenario", async () => {
    const payload = {
      available: true,
      scenario_id: "smap-p1-e4",
      title: "NASA SMAP Telemetry — Channel P-1",
      description: "Held-out SMAP telemetry.",
      provenance: "nasa_smap_benchmark",
      provenance_label: "NASA SMAP Public Benchmark",
      is_synthetic: false,
      run_id: "e4_forecasting_cnn_smap52",
      channel_id: "P-1",
      model_type: "forecasting_cnn",
      model_label: "Causal 1D CNN Forecaster (E4)",
      spacecraft: "SMAP",
      n_timesteps: 2,
      n_features: 2,
      telemetry: [
        [0.1, 0.0],
        [0.2, 1.0],
      ],
      ground_truth_available: true,
      ground_truth_intervals: [
        { start_idx: 0, end_idx: 1, anomaly_class: "contextual" },
      ],
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const client = new SatGuardApiClient({
      baseUrl: "/api",
      fetchImpl: fetchMock,
    });
    const result = await client.getDemoScenario();

    expect(result.available).toBe(true);
    expect(result.run_id).toBe("e4_forecasting_cnn_smap52");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/demo/scenario",
      expect.objectContaining({ method: "GET" })
    );
  });

  it("rejects malformed GET /demo/scenario responses with invalid_response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ available: "yes" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    const client = new SatGuardApiClient({
      baseUrl: "/api",
      fetchImpl: fetchMock,
    });

    await expect(client.getDemoScenario()).rejects.toMatchObject({
      name: "ApiError",
      kind: "invalid_response",
    } satisfies Partial<ApiError>);
  });
});
