import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ApiError, apiClient } from "../api/client";
import type { RunMetadataResponse } from "../api/types";
import { LandingNavbar } from "../components/landing/LandingNavbar";
import { SiteFooter } from "../components/landing/SiteFooter";
import { StarfieldCanvas } from "../components/landing/StarfieldCanvas";
import { EvaluationSummaryCard } from "../components/runs/EvaluationSummaryCard";
import { RunFilterControls } from "../components/runs/RunFilterControls";
import type { HealthStatusState } from "../hooks/useHealthStatus";
import {
  filterRunIds,
  useRunsMetadata,
  type RunFilterValues,
} from "../hooks/useRunsMetadata";
import "../styles/landing.css";
import "../styles/overview.css";
import "../styles/runs.css";

interface RunsPageProps {
  health: HealthStatusState & {
    baseUrl: string;
    retry: () => void;
  };
}

type RunLoadState =
  | { status: "idle"; data: null; error: null }
  | { status: "loading"; data: null; error: null }
  | { status: "ready"; data: RunMetadataResponse; error: null }
  | { status: "error"; data: null; error: ApiError };

function formatScalar(value: unknown): string {
  if (value === null || value === undefined) {
    return "—";
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value);
}

export function RunsPage({ health }: RunsPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlRunId = searchParams.get("run");

  const [filters, setFilters] = useState<RunFilterValues>({
    modelType: "",
    dataset: "",
    query: "",
  });

  const {
    availableRuns,
    runsById,
    modelTypes,
    datasets,
  } = useRunsMetadata(health);

  const filteredRuns = useMemo(
    () => filterRunIds(availableRuns, runsById, filters),
    [availableRuns, runsById, filters]
  );

  const activeRunId = useMemo(() => {
    if (urlRunId) {
      return urlRunId;
    }
    if (filteredRuns.length > 0) {
      return filteredRuns[0];
    }
    return null;
  }, [urlRunId, filteredRuns]);

  const [runState, setRunState] = useState<RunLoadState>({
    status: "idle",
    data: null,
    error: null,
  });
  const [channelFilter, setChannelFilter] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (!activeRunId) {
      setRunState({ status: "idle", data: null, error: null });
      return;
    }

    const controller = new AbortController();
    setRunState({ status: "loading", data: null, error: null });

    apiClient
      .getRunMetadata(activeRunId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setRunState({ status: "ready", data, error: null });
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
            : new ApiError("Failed to load run metadata.", "network", {
                cause: err,
              });
        setRunState({ status: "error", data: null, error: apiError });
      });

    return () => controller.abort();
  }, [activeRunId, reloadNonce]);

  const selectRun = useCallback(
    (runId: string) => {
      setSearchParams(runId ? { run: runId } : {});
    },
    [setSearchParams]
  );

  const filteredChannels = useMemo(() => {
    if (runState.status !== "ready") {
      return [];
    }
    const q = channelFilter.trim().toLowerCase();
    if (!q) {
      return runState.data.channel_ids;
    }
    return runState.data.channel_ids.filter((ch) =>
      ch.toLowerCase().includes(q)
    );
  }, [runState, channelFilter]);

  return (
    <div className="ts-landing-root">
      <StarfieldCanvas />
      <div className="ts-landing-content">
        <LandingNavbar mode="workspace" />

        <main className="ts-overview-main">
          <div className="ts-container">
            <header className="ov-page-header">
              <div className="ov-page-header-row">
                <div>
                  <p className="ts-kicker">CONSOLE · EXPERIMENT ARTIFACTS</p>
                  <h1 className="ov-page-title">Experiment Runs</h1>
                  <p className="ov-page-description">
                    Inspect saved experiment run configurations,
                    window/threshold settings, and evaluation summaries from{" "}
                    <code className="mono">GET /runs/&#123;run_id&#125;</code>.
                  </p>
                </div>
                {activeRunId ? (
                  <Link
                    to={`/telemetry?run=${encodeURIComponent(activeRunId)}`}
                    className="ts-split-btn ts-split-btn--accent"
                  >
                    <span className="ts-split-label">
                      Score Telemetry with Run
                    </span>
                    <span
                      className="ts-split-arrow ts-split-arrow--dark"
                      aria-hidden="true"
                    >
                      →
                    </span>
                  </Link>
                ) : null}
              </div>
            </header>

            <div className="runs-stack">
              <section className="card" aria-labelledby="run-selector-heading">
        <div className="card-header">
          <div>
            <h2 id="run-selector-heading" className="card-title">
              Select Experiment Run
            </h2>
            <p className="card-subtitle">
              Discovered runs reported by <code className="mono">GET /health</code>.
            </p>
          </div>
          {availableRuns.length > 0 ? (
            <div className="field" style={{ minWidth: "240px" }}>
              <label htmlFor="run-select" className="field-label">
                Run ID
              </label>
              <select
                id="run-select"
                className="field-select mono"
                value={activeRunId ?? ""}
                disabled={filteredRuns.length === 0 && !urlRunId}
                onChange={(event) => selectRun(event.target.value)}
              >
                {urlRunId && !filteredRuns.includes(urlRunId) ? (
                  <option value={urlRunId}>{urlRunId} (selected)</option>
                ) : null}
                {filteredRuns.length === 0 && !urlRunId ? (
                  <option value="">No matching runs</option>
                ) : null}
                {filteredRuns.map((runId) => (
                  <option key={runId} value={runId}>
                    {runId}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        {availableRuns.length > 0 ? (
          <RunFilterControls
            filters={filters}
            onChange={setFilters}
            modelTypes={modelTypes}
            datasets={datasets}
            totalCount={availableRuns.length}
            filteredCount={filteredRuns.length}
            idPrefix="runs-page-filter"
          />
        ) : null}

        {availableRuns.length > 0 && filteredRuns.length === 0 ? (
          <div className="alert">
            <div className="alert-title">No matching runs</div>
            <p className="alert-body">
              No runs match the active model type, dataset, or search filters.
            </p>
            <div>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() =>
                  setFilters({ modelType: "", dataset: "", query: "" })
                }
              >
                Clear Filters
              </button>
            </div>
          </div>
        ) : null}

        {health.status === "loading" ? (
          <div className="alert" role="status">
            <div className="alert-title">Loading available runs...</div>
            <p className="alert-body">
              Checking <code className="mono">{health.baseUrl}/health</code>.
            </p>
          </div>
        ) : null}

        {health.status === "error" ? (
          <div className="alert alert--error" role="alert">
            <div className="alert-title">Backend unavailable</div>
            <p className="alert-body">{health.error.message}</p>
            <div>
              <button type="button" className="btn btn--sm" onClick={health.retry}>
                Retry
              </button>
            </div>
          </div>
        ) : null}

        {health.status === "ready" && availableRuns.length === 0 && !urlRunId ? (
          <div className="alert">
            <div className="alert-title">No experiment runs available</div>
            <p className="alert-body">
              No saved run directories were found under{" "}
              <code className="mono">{health.data.runs_root}</code>.
            </p>
          </div>
        ) : null}
      </section>

      {runState.status === "loading" ? (
        <section className="card" role="status">
          <div className="alert">
            <div className="alert-title">Loading run metadata...</div>
            <p className="alert-body">
              Fetching <code className="mono">GET /runs/{activeRunId}</code>.
            </p>
          </div>
        </section>
      ) : null}

      {runState.status === "error" ? (
        <section className="card" role="alert">
          <div className="alert alert--error">
            <div className="alert-title">
              {runState.error.status === 404
                ? `Run "${activeRunId}" not found`
                : "Failed to load run metadata"}
            </div>
            <p className="alert-body">{runState.error.message}</p>
            <div>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => setReloadNonce((n) => n + 1)}
              >
                Retry
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {runState.status === "ready" ? (
        <>
          <section className="card" aria-labelledby="run-overview-heading">
            <h2 id="run-overview-heading" className="card-title">
              Run Metadata
            </h2>
            <div className="kv-grid">
              <div className="kv-item">
                <span className="kv-label">Run ID</span>
                <span className="kv-value mono">{runState.data.run_id}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Model Type</span>
                <span className="kv-value mono">{runState.data.model_type}</span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Timestamp (UTC)</span>
                <span className="kv-value mono">
                  {runState.data.timestamp_utc ?? "—"}
                </span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Dataset / Subset</span>
                <span className="kv-value mono">
                  {runState.data.dataset.subset ??
                    runState.data.dataset.dataset_name ??
                    "—"}
                </span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Synthetic Data</span>
                <span className="kv-value mono">
                  {runState.data.dataset.is_synthetic ? "true" : "false"}
                </span>
              </div>
              <div className="kv-item">
                <span className="kv-label">Channels / Features</span>
                <span className="kv-value mono">
                  {runState.data.dataset.n_channels} channels ·{" "}
                  {runState.data.n_features ?? "varies"} features
                </span>
              </div>
            </div>
          </section>

          <div className="ov-bottom-grid">
            <section className="card">
              <h2 className="card-title">Window Configuration</h2>
              <div className="kv-grid">
                <div className="kv-item">
                  <span className="kv-label">Window Length</span>
                  <span className="kv-value mono">
                    {runState.data.window_config.window_length}
                  </span>
                </div>
                <div className="kv-item">
                  <span className="kv-label">Stride</span>
                  <span className="kv-value mono">
                    {runState.data.window_config.stride}
                  </span>
                </div>
                <div className="kv-item">
                  <span className="kv-label">Label Rule</span>
                  <span className="kv-value mono">
                    {runState.data.window_config.label_rule}
                  </span>
                </div>
              </div>
            </section>

            <section className="card">
              <h2 className="card-title">Threshold Configuration</h2>
              {runState.data.threshold_config ? (
                <div className="kv-grid">
                  {Object.entries(runState.data.threshold_config).map(
                    ([key, val]) => (
                      <div key={key} className="kv-item">
                        <span className="kv-label">{key}</span>
                        <span className="kv-value mono">{formatScalar(val)}</span>
                      </div>
                    )
                  )}
                </div>
              ) : (
                <p className="muted-note">
                  No threshold configuration recorded in run metadata.
                </p>
              )}
            </section>
          </div>

          <EvaluationSummaryCard summary={runState.data.evaluation_summary} />

          <section className="card" aria-labelledby="run-channels-heading">
            <div className="card-header">
              <div>
                <h2 id="run-channels-heading" className="card-title">
                  Included Channels ({runState.data.channel_ids.length})
                </h2>
                <p className="card-subtitle">
                  Select a channel to inspect held-out telemetry and run{" "}
                  <code className="mono">POST /score</code>.
                </p>
              </div>
              {runState.data.channel_ids.length > 0 ? (
                <input
                  type="search"
                  className="filter-input"
                  value={channelFilter}
                  onChange={(event) => setChannelFilter(event.target.value)}
                  placeholder="Filter channels..."
                  aria-label="Filter run channels"
                />
              ) : null}
            </div>

            {filteredChannels.length === 0 ? (
              <p className="muted-note">No channels match the current filter.</p>
            ) : (
              <ul className="runs-list">
                {filteredChannels.map((channelId) => {
                  const featCount =
                    runState.data.channel_feature_counts[channelId];
                  return (
                    <li key={channelId}>
                      <Link
                        to={`/telemetry?run=${encodeURIComponent(runState.data.run_id)}&channel=${encodeURIComponent(channelId)}`}
                        className="run-chip-link"
                      >
                        <span>{channelId}</span>
                        {featCount !== undefined ? (
                          <span className="muted-note">({featCount}f)</span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            </section>
          </>
        ) : null}
            </div>
          </div>
        </main>

        <SiteFooter />
      </div>
    </div>
  );
}
