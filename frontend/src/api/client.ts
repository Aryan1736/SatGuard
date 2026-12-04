import { API_BASE_URL } from "../config/env";
import type {
  DatasetChannelsResponse,
  DatasetGroundTruthResponse,
  DatasetTelemetryResponse,
  HealthResponse,
  RunMetadataResponse,
  RunsListResponse,
  ScoreRequest,
  ScoreResponse,
  TelemetryUploadResponse,
} from "./types";

export type ApiErrorKind = "network" | "timeout" | "http" | "invalid_response";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status?: number;
  readonly detail?: string;

  constructor(
    message: string,
    kind: ApiErrorKind,
    options?: { status?: number; detail?: string; cause?: unknown }
  ) {
    super(message, { cause: options?.cause });
    this.name = "ApiError";
    this.kind = kind;
    this.status = options?.status;
    this.detail = options?.detail;
  }
}

export interface ApiClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = 20000;

function joinUrl(baseUrl: string, path: string): string {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  if (baseUrl === "/") {
    return cleanPath;
  }
  return `${baseUrl}${cleanPath}`;
}

function isHealthResponse(data: unknown): data is HealthResponse {
  if (typeof data !== "object" || data === null) {
    return false;
  }
  const record = data as Record<string, unknown>;
  return (
    typeof record.status === "string" &&
    typeof record.service === "string" &&
    typeof record.version === "string" &&
    typeof record.runs_root === "string" &&
    typeof record.runs_root_exists === "boolean" &&
    Array.isArray(record.available_runs) &&
    record.available_runs.every((item) => typeof item === "string")
  );
}

function isScoreResponse(data: unknown): data is ScoreResponse {
  if (typeof data !== "object" || data === null) {
    return false;
  }
  const record = data as Record<string, unknown>;
  return (
    typeof record.run_id === "string" &&
    typeof record.channel_id === "string" &&
    typeof record.model_type === "string" &&
    typeof record.n_timesteps === "number" &&
    typeof record.n_features === "number" &&
    typeof record.n_windows === "number" &&
    typeof record.threshold === "number" &&
    typeof record.threshold_method === "string" &&
    typeof record.window_config === "object" &&
    record.window_config !== null &&
    typeof record.interval_config === "object" &&
    record.interval_config !== null &&
    Array.isArray(record.timestep_scores) &&
    Array.isArray(record.timestep_predictions) &&
    Array.isArray(record.intervals)
  );
}

function isRunMetadataResponse(data: unknown): data is RunMetadataResponse {
  if (typeof data !== "object" || data === null) {
    return false;
  }
  const record = data as Record<string, unknown>;
  return (
    typeof record.run_id === "string" &&
    typeof record.model_type === "string" &&
    typeof record.dataset === "object" &&
    record.dataset !== null &&
    Array.isArray(record.channel_ids) &&
    typeof record.window_config === "object" &&
    record.window_config !== null
  );
}

function isDatasetChannelsResponse(
  data: unknown
): data is DatasetChannelsResponse {
  if (typeof data !== "object" || data === null) {
    return false;
  }
  const record = data as Record<string, unknown>;
  return (
    typeof record.dataset === "string" &&
    typeof record.total_channels === "number" &&
    Array.isArray(record.channels)
  );
}

function isDatasetTelemetryResponse(
  data: unknown
): data is DatasetTelemetryResponse {
  if (typeof data !== "object" || data === null) {
    return false;
  }
  const record = data as Record<string, unknown>;
  return (
    typeof record.channel_id === "string" &&
    typeof record.split === "string" &&
    typeof record.n_timesteps === "number" &&
    typeof record.n_features === "number" &&
    Array.isArray(record.telemetry)
  );
}

function isDatasetGroundTruthResponse(
  data: unknown
): data is DatasetGroundTruthResponse {
  if (typeof data !== "object" || data === null) {
    return false;
  }
  const record = data as Record<string, unknown>;
  return (
    typeof record.channel_id === "string" &&
    typeof record.available === "boolean" &&
    Array.isArray(record.intervals)
  );
}

function isRunsListResponse(data: unknown): data is RunsListResponse {
  if (typeof data !== "object" || data === null) {
    return false;
  }
  const record = data as Record<string, unknown>;
  return (
    typeof record.total_runs === "number" &&
    Array.isArray(record.runs) &&
    record.runs.every((item) => isRunMetadataResponse(item))
  );
}

function isTelemetryUploadResponse(
  data: unknown
): data is TelemetryUploadResponse {
  if (typeof data !== "object" || data === null) {
    return false;
  }
  const record = data as Record<string, unknown>;
  return (
    typeof record.filename === "string" &&
    typeof record.file_format === "string" &&
    typeof record.n_timesteps === "number" &&
    typeof record.n_features === "number" &&
    Array.isArray(record.telemetry)
  );
}

async function extractErrorDetail(response: Response): Promise<string | undefined> {
  try {
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const payload = (await response.json()) as Record<string, unknown>;
      if (typeof payload.detail === "string") {
        return payload.detail;
      }
    }
    const text = (await response.text()).trim();
    return text || undefined;
  } catch {
    return undefined;
  }
}

export class SatGuardApiClient {
  readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ApiClientOptions = {}) {
    this.baseUrl = options.baseUrl ?? API_BASE_URL;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
  }

  async getHealth(signal?: AbortSignal): Promise<HealthResponse> {
    const data = await this.requestJson("/health", { method: "GET", signal });
    if (!isHealthResponse(data)) {
      throw new ApiError(
        "Backend /health response did not match the expected schema.",
        "invalid_response"
      );
    }
    return data;
  }

  async scoreChannel(
    payload: ScoreRequest,
    signal?: AbortSignal
  ): Promise<ScoreResponse> {
    const data = await this.requestJson("/score", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal,
    });
    if (!isScoreResponse(data)) {
      throw new ApiError(
        "Backend /score response did not match the expected schema.",
        "invalid_response"
      );
    }
    return data;
  }

  async getRunMetadata(
    runId: string,
    signal?: AbortSignal
  ): Promise<RunMetadataResponse> {
    const path = `/runs/${encodeURIComponent(runId)}`;
    const data = await this.requestJson(path, { method: "GET", signal });
    if (!isRunMetadataResponse(data)) {
      throw new ApiError(
        `Backend ${path} response did not match the expected schema.`,
        "invalid_response"
      );
    }
    return data;
  }

  async getDatasetChannels(
    options?: { includedOnly?: boolean },
    signal?: AbortSignal
  ): Promise<DatasetChannelsResponse> {
    const query =
      options?.includedOnly !== undefined
        ? `?included_only=${String(options.includedOnly)}`
        : "";
    const path = `/datasets/smap-msl/channels${query}`;
    const data = await this.requestJson(path, { method: "GET", signal });
    if (!isDatasetChannelsResponse(data)) {
      throw new ApiError(
        "Backend /datasets/smap-msl/channels response did not match the expected schema.",
        "invalid_response"
      );
    }
    return data;
  }

  async getChannelTelemetry(
    channelId: string,
    signal?: AbortSignal
  ): Promise<DatasetTelemetryResponse> {
    const path = `/datasets/smap-msl/channels/${encodeURIComponent(channelId)}/telemetry`;
    const data = await this.requestJson(path, { method: "GET", signal });
    if (!isDatasetTelemetryResponse(data)) {
      throw new ApiError(
        `Backend ${path} response did not match the expected schema.`,
        "invalid_response"
      );
    }
    return data;
  }

  async getChannelGroundTruth(
    channelId: string,
    signal?: AbortSignal
  ): Promise<DatasetGroundTruthResponse> {
    const path = `/datasets/smap-msl/channels/${encodeURIComponent(channelId)}/ground-truth`;
    const data = await this.requestJson(path, { method: "GET", signal });
    if (!isDatasetGroundTruthResponse(data)) {
      throw new ApiError(
        `Backend ${path} response did not match the expected schema.`,
        "invalid_response"
      );
    }
    return data;
  }

  async listRuns(
    filters?: { modelType?: string; dataset?: string; q?: string },
    signal?: AbortSignal
  ): Promise<RunsListResponse> {
    const params = new URLSearchParams();
    if (filters?.modelType) params.set("model_type", filters.modelType);
    if (filters?.dataset) params.set("dataset", filters.dataset);
    if (filters?.q) params.set("q", filters.q);
    const qs = params.toString();
    const path = qs ? `/runs?${qs}` : "/runs";
    const data = await this.requestJson(path, { method: "GET", signal });
    if (!isRunsListResponse(data)) {
      throw new ApiError(
        "Backend /runs response did not match the expected schema.",
        "invalid_response"
      );
    }
    return data;
  }

  async uploadTelemetry(
    file: File,
    options?: { runId?: string; channelId?: string },
    signal?: AbortSignal
  ): Promise<TelemetryUploadResponse> {
    const formData = new FormData();
    formData.append("file", file);
    if (options?.runId) {
      formData.append("run_id", options.runId);
    }
    if (options?.channelId) {
      formData.append("channel_id", options.channelId);
    }
    const data = await this.requestJson("/telemetry/upload", {
      method: "POST",
      body: formData,
      signal,
    });
    if (!isTelemetryUploadResponse(data)) {
      throw new ApiError(
        "Backend /telemetry/upload response did not match the expected schema.",
        "invalid_response"
      );
    }
    return data;
  }

  private async requestJson(
    path: string,
    init: RequestInit & { signal?: AbortSignal }
  ): Promise<unknown> {
    const controller = new AbortController();
    let timedOut = false;

    const onExternalAbort = () => controller.abort();
    if (init.signal) {
      if (init.signal.aborted) {
        controller.abort();
      } else {
        init.signal.addEventListener("abort", onExternalAbort, { once: true });
      }
    }

    const timerId = globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);

    try {
      const response = await this.fetchImpl(joinUrl(this.baseUrl, path), {
        ...init,
        headers: {
          Accept: "application/json",
          ...(init.headers ?? {}),
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = await extractErrorDetail(response);
        const detailSuffix = detail ? `: ${detail}` : "";
        throw new ApiError(
          `Request to ${path} failed with HTTP ${response.status}${detailSuffix}`,
          "http",
          { status: response.status, detail }
        );
      }

      try {
        return await response.json();
      } catch (err) {
        if (
          timedOut ||
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          throw err;
        }
        throw new ApiError(
          `Backend returned invalid JSON from ${path}.`,
          "invalid_response",
          { cause: err }
        );
      }
    } catch (err) {
      if (err instanceof ApiError) {
        throw err;
      }
      if (timedOut) {
        throw new ApiError(
          `Request to ${path} timed out after ${this.timeoutMs} ms.`,
          "timeout",
          { cause: err }
        );
      }
      if (err instanceof DOMException && err.name === "AbortError") {
        throw err;
      }
      throw new ApiError(
        `Unable to reach the SatGuard API at "${this.baseUrl}".`,
        "network",
        { cause: err }
      );
    } finally {
      globalThis.clearTimeout(timerId);
      init.signal?.removeEventListener("abort", onExternalAbort);
    }
  }
}

export const apiClient = new SatGuardApiClient();
