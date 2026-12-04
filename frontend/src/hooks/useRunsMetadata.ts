import { useEffect, useMemo, useState } from "react";
import { ApiError, apiClient } from "../api/client";
import type { RunMetadataResponse } from "../api/types";
import type { HealthStatusState } from "./useHealthStatus";

export interface RunFilterValues {
  modelType: string;
  dataset: string;
  query: string;
}

export function getRunDatasetLabel(run: RunMetadataResponse): string {
  return run.dataset.subset ?? run.dataset.dataset_name ?? "";
}

export function useRunsMetadata(health: HealthStatusState) {
  const [state, setState] = useState<{
    status: "idle" | "loading" | "ready" | "error";
    runs: RunMetadataResponse[];
    error: ApiError | null;
  }>({ status: "idle", runs: [], error: null });

  const availableRuns = useMemo(
    () => (health.status === "ready" ? health.data.available_runs : []),
    [health]
  );

  useEffect(() => {
    if (health.status !== "ready") {
      setState({ status: "idle", runs: [], error: null });
      return;
    }
    if (availableRuns.length === 0) {
      setState({ status: "ready", runs: [], error: null });
      return;
    }

    const controller = new AbortController();
    setState((prev) => ({ ...prev, status: "loading", error: null }));

    apiClient
      .listRuns(undefined, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setState({ status: "ready", runs: res.runs, error: null });
        }
      })
      .catch((err) => {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        const apiError =
          err instanceof ApiError
            ? err
            : new ApiError("Failed to load run summaries.", "network", {
                cause: err,
              });
        setState({ status: "error", runs: [], error: apiError });
      });

    return () => controller.abort();
  }, [health.status, availableRuns]);

  const runsById = useMemo(() => {
    const map = new Map<string, RunMetadataResponse>();
    for (const run of state.runs) {
      map.set(run.run_id, run);
    }
    return map;
  }, [state.runs]);

  const modelTypes = useMemo(() => {
    const set = new Set<string>();
    for (const run of state.runs) {
      if (run.model_type) {
        set.add(run.model_type);
      }
    }
    return Array.from(set).sort();
  }, [state.runs]);

  const datasets = useMemo(() => {
    const set = new Set<string>();
    for (const run of state.runs) {
      const label = getRunDatasetLabel(run);
      if (label) {
        set.add(label);
      }
    }
    return Array.from(set).sort();
  }, [state.runs]);

  return {
    availableRuns,
    runsMetadataStatus: state.status,
    runsMetadata: state.runs,
    runsById,
    modelTypes,
    datasets,
    runsMetadataError: state.error,
  };
}

export function filterRunIds(
  availableRuns: string[],
  runsById: Map<string, RunMetadataResponse>,
  filters: RunFilterValues
): string[] {
  const q = filters.query.trim().toLowerCase();
  const modelFilter = filters.modelType.trim();
  const datasetFilter = filters.dataset.trim();

  return availableRuns.filter((runId) => {
    const meta = runsById.get(runId);

    if (modelFilter) {
      if (!meta || meta.model_type !== modelFilter) {
        return false;
      }
    }

    if (datasetFilter) {
      if (!meta || getRunDatasetLabel(meta) !== datasetFilter) {
        return false;
      }
    }

    if (q) {
      const haystack = [
        runId,
        meta?.model_type ?? "",
        meta?.dataset.dataset_name ?? "",
        meta?.dataset.subset ?? "",
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) {
        return false;
      }
    }

    return true;
  });
}
