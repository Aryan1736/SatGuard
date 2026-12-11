import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ApiError, apiClient } from "../api/client";
import type { RunMetadataResponse } from "../api/types";
import { EvaluationSummaryCard } from "../components/runs/EvaluationSummaryCard";
import type { HealthStatusState } from "../hooks/useHealthStatus";
import {
  getRunDatasetLabel,
  useRunsMetadata,
} from "../hooks/useRunsMetadata";
import {
  formatDatasetName,
  getModelFamily,
  getModelPresentation,
} from "../utils/modelLabels";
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

type SortOrder = "date_desc" | "date_asc" | "f1_desc" | "f1_asc";

function formatScalar(value: unknown): string {
  if (value === null || value === undefined) {
    return "—";
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value);
}

function formatDateLabel(timestampUtc: string | null): string {
  if (!timestampUtc) return "—";
  const parsed = Date.parse(timestampUtc);
  if (Number.isNaN(parsed)) return timestampUtc;
  return new Date(parsed).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function extractRunF1(run: RunMetadataResponse | undefined): number | null {
  if (!run?.evaluation_summary) return null;
  const micro = run.evaluation_summary.micro as
    | Record<string, unknown>
    | undefined;
  if (micro && typeof micro.f1 === "number" && Number.isFinite(micro.f1)) {
    return micro.f1;
  }
  const macro = run.evaluation_summary.macro as
    | Record<string, unknown>
    | undefined;
  if (macro && typeof macro.f1 === "number" && Number.isFinite(macro.f1)) {
    return macro.f1;
  }
  return null;
}

export function RunsPage({ health }: RunsPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlRunId = searchParams.get("run");

  const [query, setQuery] = useState("");
  const [modelFamilyFilter, setModelFamilyFilter] = useState("");
  const [datasetFilter, setDatasetFilter] = useState("");
  const [sortOrder, setSortOrder] = useState<SortOrder>("date_desc");

  const {
    availableRuns,
    runsById,
    datasets,
  } = useRunsMetadata(health);

  const modelFamilies = useMemo(() => {
    const set = new Set<string>();
    for (const runId of availableRuns) {
      const meta = runsById.get(runId);
      if (meta?.model_type) {
        set.add(getModelFamily(meta.model_type));
      }
    }
    return Array.from(set).sort();
  }, [availableRuns, runsById]);

  const datasetOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const ds of datasets) {
      const label = formatDatasetName(ds);
      if (!seen.has(label)) {
        seen.set(label, label);
      }
    }
    return Array.from(seen.values()).sort();
  }, [datasets]);

  const filteredAndSortedRuns = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = availableRuns.filter((runId) => {
      const meta = runsById.get(runId);

      if (modelFamilyFilter) {
        if (!meta || getModelFamily(meta.model_type) !== modelFamilyFilter) {
          return false;
        }
      }

      if (datasetFilter) {
        const label = meta ? formatDatasetName(getRunDatasetLabel(meta)) : "";
        if (!meta || label !== datasetFilter) {
          return false;
        }
      }

      if (q) {
        const modelInfo = meta ? getModelPresentation(meta.model_type) : null;
        const haystack = [
          runId,
          meta?.model_type ?? "",
          modelInfo?.shortName ?? "",
          modelInfo?.label ?? "",
          meta ? formatDatasetName(getRunDatasetLabel(meta)) : "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) {
          return false;
        }
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      const metaA = runsById.get(a);
      const metaB = runsById.get(b);
      if (sortOrder === "date_desc" || sortOrder === "date_asc") {
        const ta = metaA?.timestamp_utc ? Date.parse(metaA.timestamp_utc) : 0;
        const tb = metaB?.timestamp_utc ? Date.parse(metaB.timestamp_utc) : 0;
        const va = Number.isNaN(ta) ? 0 : ta;
        const vb = Number.isNaN(tb) ? 0 : tb;
        if (va !== vb) {
          return sortOrder === "date_desc" ? vb - va : va - vb;
        }
        return a.localeCompare(b);
      }

      const fa = extractRunF1(metaA);
      const fb = extractRunF1(metaB);
      if (fa === null && fb === null) return a.localeCompare(b);
      if (fa === null) return 1;
      if (fb === null) return -1;
      if (fa !== fb) {
        return sortOrder === "f1_desc" ? fb - fa : fa - fb;
      }
      return a.localeCompare(b);
    });
  }, [
    availableRuns,
    runsById,
    query,
    modelFamilyFilter,
    datasetFilter,
    sortOrder,
  ]);

  const activeRunId = useMemo(() => {
    if (urlRunId) {
      return urlRunId;
    }
    if (filteredAndSortedRuns.length > 0) {
      return filteredAndSortedRuns[0];
    }
    return null;
  }, [urlRunId, filteredAndSortedRuns]);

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

  const hasActiveFilters =
    Boolean(query.trim()) ||
    Boolean(modelFamilyFilter) ||
    Boolean(datasetFilter);

  const thresholdCfg =
    runState.status === "ready" ? runState.data.threshold_config : null;
  const thresholdMethod =
    thresholdCfg && typeof thresholdCfg.method === "string"
      ? thresholdCfg.method
      : "—";
  const thresholdQuantile =
    thresholdCfg && thresholdCfg.quantile !== undefined
      ? formatScalar(thresholdCfg.quantile)
      : null;
  const remainingThresholdEntries = thresholdCfg
    ? Object.entries(thresholdCfg).filter(
        ([k]) => k !== "method" && k !== "quantile"
      )
    : [];

  return (
    <>
      <header className="ov-page-header">
        <div className="ov-page-header-row">
          <div>
            <h1 className="ov-page-title">Experiment Runs</h1>
            <p className="ov-page-description">
              Explore trained models, review evaluation results, and compare
              experiment performance.
            </p>
          </div>
          <Link
            to={
              activeRunId
                ? `/telemetry?run=${encodeURIComponent(activeRunId)}`
                : "/telemetry"
            }
            className="ts-split-btn ts-split-btn--accent"
          >
            <span className="ts-split-label">Analyze Telemetry</span>
            <span
              className="ts-split-arrow ts-split-arrow--dark"
              aria-hidden="true"
            >
              →
            </span>
          </Link>
        </div>
      </header>

      <div className="runs-stack">
        {/* Experiment Library */}
        <section className="card" aria-labelledby="experiment-library-heading">
          <div className="card-header">
            <div>
              <h2 id="experiment-library-heading" className="card-title">
                Experiment Library
              </h2>
              <p className="card-subtitle">
                Select an experiment to inspect its configuration, benchmark
                metrics, and supported channels.
              </p>
            </div>
            {availableRuns.length > 0 ? (
              <span className="muted-note mono" aria-live="polite">
                {filteredAndSortedRuns.length} / {availableRuns.length} experiments
              </span>
            ) : null}
          </div>

          {availableRuns.length > 0 ? (
            <div
              className="run-filter-bar"
              role="search"
              aria-label="Filter experiment runs"
            >
              <div className="run-filter-fields">
                <div className="field run-filter-search-field">
                  <label htmlFor="runs-search-input" className="field-label">
                    Search
                  </label>
                  <input
                    id="runs-search-input"
                    type="search"
                    className="field-input mono"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search by run ID or model..."
                    aria-label="Filter discovered runs"
                  />
                </div>

                <div className="field">
                  <label htmlFor="runs-family-select" className="field-label">
                    Model Family
                  </label>
                  <select
                    id="runs-family-select"
                    className="field-select"
                    value={modelFamilyFilter}
                    disabled={modelFamilies.length === 0}
                    onChange={(event) =>
                      setModelFamilyFilter(event.target.value)
                    }
                  >
                    <option value="">All families</option>
                    {modelFamilies.map((fam) => (
                      <option key={fam} value={fam}>
                        {fam}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="runs-dataset-select" className="field-label">
                    Dataset
                  </label>
                  <select
                    id="runs-dataset-select"
                    className="field-select"
                    value={datasetFilter}
                    disabled={datasetOptions.length === 0}
                    onChange={(event) => setDatasetFilter(event.target.value)}
                  >
                    <option value="">All datasets</option>
                    {datasetOptions.map((ds) => (
                      <option key={ds} value={ds}>
                        {ds}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="runs-sort-select" className="field-label">
                    Sort By
                  </label>
                  <select
                    id="runs-sort-select"
                    className="field-select"
                    value={sortOrder}
                    onChange={(event) =>
                      setSortOrder(event.target.value as SortOrder)
                    }
                  >
                    <option value="date_desc">Date (Newest)</option>
                    <option value="date_asc">Date (Oldest)</option>
                    <option value="f1_desc">F1 Score (Highest)</option>
                    <option value="f1_asc">F1 Score (Lowest)</option>
                  </select>
                </div>

                {hasActiveFilters ? (
                  <div className="run-filter-actions">
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => {
                        setQuery("");
                        setModelFamilyFilter("");
                        setDatasetFilter("");
                      }}
                    >
                      Clear Filters
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {health.status === "loading" ? (
            <div className="alert" role="status">
              <div className="alert-title">Loading experiment runs...</div>
              <p className="alert-body">
                Retrieving available experiments from the workspace.
              </p>
            </div>
          ) : health.status === "error" ? (
            <div className="alert alert--error" role="alert">
              <div className="alert-title">Workspace unavailable</div>
              <p className="alert-body">{health.error.message}</p>
              <div>
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={health.retry}
                >
                  Retry
                </button>
              </div>
            </div>
          ) : availableRuns.length === 0 && !urlRunId ? (
            <div className="alert">
              <div className="alert-title">No experiment runs available</div>
              <p className="alert-body">
                No trained experiment runs were found in this workspace.
              </p>
            </div>
          ) : availableRuns.length > 0 && filteredAndSortedRuns.length === 0 ? (
            <div className="alert">
              <div className="alert-title">No matching runs</div>
              <p className="alert-body">
                No experiments match the active search or filter criteria.
              </p>
              <div>
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => {
                    setQuery("");
                    setModelFamilyFilter("");
                    setDatasetFilter("");
                  }}
                >
                  Clear Filters
                </button>
              </div>
            </div>
          ) : filteredAndSortedRuns.length > 0 ? (
            <div className="table-wrap">
              <table className="data-table runs-library-table">
                <thead>
                  <tr>
                    <th>Experiment ID</th>
                    <th>Model</th>
                    <th>Dataset</th>
                    <th>F1 Score</th>
                    <th>Created</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAndSortedRuns.map((runId) => {
                    const meta = runsById.get(runId);
                    const isSelected = activeRunId === runId;
                    const modelLabel = meta
                      ? getModelPresentation(meta.model_type).shortName
                      : "—";
                    const datasetLabel = meta
                      ? formatDatasetName(getRunDatasetLabel(meta))
                      : "—";
                    const f1 = extractRunF1(meta);
                    const created = meta
                      ? formatDateLabel(meta.timestamp_utc)
                      : "—";

                    return (
                      <tr
                        key={runId}
                        className={`runs-library-row${isSelected ? " runs-library-row--selected" : ""}`}
                        onClick={() => selectRun(runId)}
                      >
                        <td className="mono">{runId}</td>
                        <td>{modelLabel}</td>
                        <td className="mono">{datasetLabel}</td>
                        <td className="mono">
                          {f1 !== null ? f1.toFixed(4) : "—"}
                        </td>
                        <td className="mono">{created}</td>
                        <td>
                          <button
                            type="button"
                            className={`btn btn--sm${isSelected ? " btn--active" : ""}`}
                            aria-pressed={isSelected}
                            onClick={(event) => {
                              event.stopPropagation();
                              selectRun(runId);
                            }}
                          >
                            {isSelected ? "Selected" : "Inspect"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>

        {runState.status === "loading" ? (
          <section className="card" role="status">
            <div className="alert">
              <div className="alert-title">Loading experiment details...</div>
              <p className="alert-body">
                Retrieving metadata and evaluation results for{" "}
                <code className="mono">{activeRunId}</code>.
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
                  : "Failed to load experiment details"}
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
            {/* Selected Experiment Overview */}
            <section
              className="card"
              aria-labelledby="experiment-overview-heading"
            >
              <div className="card-header">
                <div>
                  <h2 id="experiment-overview-heading" className="card-title">
                    Experiment Overview
                  </h2>
                  <p className="card-subtitle">
                    {getModelPresentation(runState.data.model_type).label}
                  </p>
                </div>
                <span className="ov-run-tag mono">
                  {formatDatasetName(
                    runState.data.dataset.subset ??
                      runState.data.dataset.dataset_name
                  )}
                </span>
              </div>

              <div className="kv-grid">
                <div className="kv-item">
                  <span className="kv-label">Experiment ID</span>
                  <span className="kv-value mono">{runState.data.run_id}</span>
                </div>
                <div className="kv-item">
                  <span className="kv-label">Model</span>
                  <span className="kv-value">
                    {getModelPresentation(runState.data.model_type).shortName}
                  </span>
                </div>
                <div className="kv-item">
                  <span className="kv-label">Dataset</span>
                  <span className="kv-value mono">
                    {formatDatasetName(
                      runState.data.dataset.subset ??
                        runState.data.dataset.dataset_name
                    )}
                  </span>
                </div>
                <div className="kv-item">
                  <span className="kv-label">Created</span>
                  <span className="kv-value mono">
                    {formatDateLabel(runState.data.timestamp_utc)}
                  </span>
                </div>
                <div className="kv-item">
                  <span className="kv-label">Channels</span>
                  <span className="kv-value mono">
                    {runState.data.dataset.n_channels}
                  </span>
                </div>
                <div className="kv-item">
                  <span className="kv-label">Features</span>
                  <span className="kv-value mono">
                    {runState.data.n_features ?? "Varies"}
                  </span>
                </div>
                <div className="kv-item">
                  <span className="kv-label">Window Length</span>
                  <span className="kv-value mono">
                    {runState.data.window_config.window_length}
                  </span>
                </div>
              </div>

              <details className="wf-details-disclosure">
                <summary>Technical Details</summary>
                <dl className="wf-details-grid">
                  <div>
                    <dt>Model Identifier</dt>
                    <dd className="mono">{runState.data.model_type}</dd>
                  </div>
                  <div>
                    <dt>Timestamp (UTC)</dt>
                    <dd className="mono">
                      {runState.data.timestamp_utc ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>Dataset Manifest Name</dt>
                    <dd className="mono">
                      {runState.data.dataset.dataset_name ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt>Synthetic Data</dt>
                    <dd className="mono">
                      {runState.data.dataset.is_synthetic ? "true" : "false"}
                    </dd>
                  </div>
                  {runState.data.expected_input_n_features !== undefined &&
                  runState.data.expected_input_n_features !== null ? (
                    <div>
                      <dt>Expected Input Features</dt>
                      <dd className="mono">
                        {runState.data.expected_input_n_features}
                      </dd>
                    </div>
                  ) : null}
                  {runState.data.feature_indices &&
                  runState.data.feature_indices.length > 0 ? (
                    <div>
                      <dt>Feature Indices</dt>
                      <dd className="mono">
                        [{runState.data.feature_indices.join(", ")}]
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </details>
            </section>

            {/* Model Configuration */}
            <section className="card" aria-labelledby="model-config-heading">
              <h2 id="model-config-heading" className="card-title">
                Model Configuration
              </h2>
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
                  <span className="kv-label">Threshold Method</span>
                  <span className="kv-value mono">{thresholdMethod}</span>
                </div>
                {thresholdQuantile !== null ? (
                  <div className="kv-item">
                    <span className="kv-label">Quantile</span>
                    <span className="kv-value mono">{thresholdQuantile}</span>
                  </div>
                ) : null}
              </div>

              <details className="wf-details-disclosure">
                <summary>Advanced Parameters</summary>
                <dl className="wf-details-grid">
                  <div>
                    <dt>Label Rule</dt>
                    <dd className="mono">
                      {runState.data.window_config.label_rule}
                    </dd>
                  </div>
                  {remainingThresholdEntries.map(([key, val]) => (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd className="mono">{formatScalar(val)}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            </section>

            {/* Evaluation Summary */}
            <EvaluationSummaryCard summary={runState.data.evaluation_summary} />

            {/* Included Channels */}
            <section className="card" aria-labelledby="run-channels-heading">
              <div className="card-header">
                <div>
                  <h2 id="run-channels-heading" className="card-title">
                    Included Channels ({runState.data.channel_ids.length})
                  </h2>
                  <p className="card-subtitle">
                    Select a channel to open telemetry analysis with this run
                    preselected.
                  </p>
                </div>
                {runState.data.channel_ids.length > 0 ? (
                  <div className="runs-channel-controls">
                    <input
                      type="search"
                      className="filter-input"
                      value={channelFilter}
                      onChange={(event) => setChannelFilter(event.target.value)}
                      placeholder="Search channels..."
                      aria-label="Filter run channels"
                    />
                    {channelFilter.trim() ? (
                      <span className="muted-note mono">
                        {filteredChannels.length} /{" "}
                        {runState.data.channel_ids.length}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {filteredChannels.length === 0 ? (
                <p className="muted-note">
                  No channels match the current filter.
                </p>
              ) : (
                <ul className="runs-channels-grid">
                  {filteredChannels.map((channelId) => {
                    const featCount =
                      runState.data.channel_feature_counts[channelId];
                    return (
                      <li key={channelId}>
                        <Link
                          to={`/telemetry?run=${encodeURIComponent(runState.data.run_id)}&channel=${encodeURIComponent(channelId)}`}
                          className="runs-channel-card"
                        >
                          <div className="runs-channel-info">
                            <span className="runs-channel-id mono">
                              {channelId}
                            </span>
                            {featCount !== undefined ? (
                              <span className="runs-channel-feat mono">
                                {featCount} features
                              </span>
                            ) : null}
                          </div>
                          <span className="runs-channel-action mono">
                            Analyze <span aria-hidden="true">→</span>
                          </span>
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
    </>
  );
}
