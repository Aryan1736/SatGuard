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
