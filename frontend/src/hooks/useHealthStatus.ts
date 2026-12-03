import { useCallback, useEffect, useState } from "react";
import { ApiError, apiClient, SatGuardApiClient } from "../api/client";
import type { HealthResponse } from "../api/types";

export type HealthStatusState =
  | { status: "loading"; data: HealthResponse | null; error: null; checkedAt: Date | null }
  | { status: "ready"; data: HealthResponse; error: null; checkedAt: Date }
  | { status: "error"; data: null; error: ApiError; checkedAt: Date };

export function useHealthStatus(client: SatGuardApiClient = apiClient) {
  const [state, setState] = useState<HealthStatusState>({
    status: "loading",
    data: null,
    error: null,
    checkedAt: null,
  });

  const checkHealth = useCallback(
    async (signal?: AbortSignal) => {
      setState((prev) => ({
        status: "loading",
        data: prev.status === "ready" ? prev.data : null,
        error: null,
        checkedAt: prev.checkedAt,
      }));

      try {
        const data = await client.getHealth(signal);
        if (signal?.aborted) {
          return;
        }
        setState({
          status: "ready",
          data,
          error: null,
          checkedAt: new Date(),
        });
      } catch (err) {
        if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
          return;
        }
        const apiError =
          err instanceof ApiError
            ? err
            : new ApiError("Unexpected error checking API health.", "network", { cause: err });
        setState({
          status: "error",
          data: null,
          error: apiError,
          checkedAt: new Date(),
        });
      }
    },
    [client]
  );

  useEffect(() => {
    const controller = new AbortController();
    void checkHealth(controller.signal);
    return () => controller.abort();
  }, [checkHealth]);

  const retry = useCallback(() => {
    void checkHealth();
  }, [checkHealth]);

  return {
    ...state,
    baseUrl: client.baseUrl,
    retry,
  };
}
