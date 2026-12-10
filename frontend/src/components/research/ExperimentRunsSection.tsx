import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { RunMetadataResponse } from "../../api/types";
import { formatModelDisplayName } from "../../utils/researchCatalog";
import { Panel, StateNotice, StatusBadge } from "../ui";

interface ExperimentRunsSectionProps {
  runs: RunMetadataResponse[];
  loading: boolean;
  errorMessage: string | null;
  onRetry?: () => void;
}

export function ExperimentRunsSection({
  runs,
  loading,
  errorMessage,
  onRetry,
}: ExperimentRunsSectionProps) {
  const [modelFilter, setModelFilter] = useState("");
  const [datasetFilter, setDatasetFilter] = useState("");
  const [query, setQuery] = useState("");

  const modelOptions = useMemo(
    () => Array.from(new Set(runs.map((r) => r.model_type))).sort(),
    [runs]
  );

  const datasetOptions = useMemo(() => {
    const labels = runs.map((r) =>
      r.dataset.is_synthetic
        ? "Synthetic"
        : r.dataset.subset || r.dataset.dataset_name || "Unknown"
    );
    return Array.from(new Set(labels)).sort();
  }, [runs]);

  const filteredRuns = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return runs.filter((run) => {
      if (modelFilter && run.model_type !== modelFilter) {
        return false;
      }
      const dsLabel = run.dataset.is_synthetic
        ? "Synthetic"
        : run.dataset.subset || run.dataset.dataset_name || "Unknown";
      if (datasetFilter && dsLabel !== datasetFilter) {
        return false;
      }
      if (needle) {
        const hay = `${run.run_id} ${run.model_type} ${dsLabel}`.toLowerCase();
        if (!hay.includes(needle)) {
          return false;
        }
      }
      return true;
    });
  }, [runs, modelFilter, datasetFilter, query]);

  return (
    <Panel
      title="Experiment Runs"
      subtitle="Discovered runs from GET /runs with configuration, channel count, and evaluation status."
      ariaLabelledBy="experiment-runs-heading"
    >
      {errorMessage ? (
        <StateNotice
          tone="error"
          title="Backend Run Catalog Unavailable"
          message={errorMessage}
          actionLabel={onRetry ? "Retry" : undefined}
          onAction={onRetry}
        />
      ) : loading ? (
        <StateNotice
          tone="neutral"
          title="Loading Experiment Runs"
          message="Fetching saved run metadata from GET /runs..."
        />
      ) : runs.length === 0 ? (
        <StateNotice
          tone="warn"
          title="No Experiment Runs Found"
          message="No directories with run_summary.json were discovered under the configured runs root."
        />
      ) : (
        <>
          <div className="research-filter-row">
            <label className="field">
              <span className="field-label">Model</span>
              <select
                className="select"
                aria-label="Filter runs by model"
                value={modelFilter}
                onChange={(e) => setModelFilter(e.target.value)}
              >
                <option value="">All models</option>
                {modelOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span className="field-label">Dataset</span>
              <select
                className="select"
                aria-label="Filter runs by dataset"
                value={datasetFilter}
                onChange={(e) => setDatasetFilter(e.target.value)}
              >
                <option value="">All datasets</option>
                {datasetOptions.map((ds) => (
                  <option key={ds} value={ds}>
                    {ds}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span className="field-label">Search Run ID</span>
              <input
                type="search"
                className="input"
                aria-label="Search runs by ID"
                placeholder="e.g. e4_forecasting"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </div>

          {filteredRuns.length === 0 ? (
            <StateNotice
              tone="neutral"
              title="No Matching Runs"
              message="No runs match the current model, dataset, or search filter."
            />
          ) : (
            <div className="research-table-wrap">
              <table className="research-table">
                <thead>
                  <tr>
                    <th>Run ID</th>
                    <th>Model</th>
                    <th>Dataset</th>
                    <th className="num">Window / Stride</th>
                    <th className="num">Channels</th>
                    <th>Evaluation</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRuns.map((run) => {
                    const dsLabel = run.dataset.is_synthetic
                      ? "Synthetic"
                      : run.dataset.subset || run.dataset.dataset_name || "—";
                    const hasEval = Boolean(run.evaluation_summary);
                    const firstChannel = run.channel_ids[0];
                    return (
                      <tr key={run.run_id}>
                        <td className="mono">{run.run_id}</td>
                        <td>{formatModelDisplayName(run.model_type)}</td>
                        <td>
                          <StatusBadge
                            tone={run.dataset.is_synthetic ? "warn" : "neutral"}
                          >
                            {dsLabel}
                          </StatusBadge>
                        </td>
                        <td className="num mono">
                          {run.window_config.window_length} /{" "}
                          {run.window_config.stride}
                        </td>
                        <td className="num mono">{run.dataset.n_channels}</td>
                        <td>
                          {hasEval ? (
                            <StatusBadge tone="ok">Recorded</StatusBadge>
                          ) : (
                            <StatusBadge tone="neutral">
                              Unavailable
                            </StatusBadge>
                          )}
                        </td>
                        <td>
                          <div className="research-action-links">
                            <Link
                              to={`/runs?run=${encodeURIComponent(run.run_id)}`}
                              className="research-inline-link"
                            >
                              Run Details
                            </Link>
                            {firstChannel ? (
                              <Link
                                to={`/telemetry?run=${encodeURIComponent(run.run_id)}&channel=${encodeURIComponent(firstChannel)}`}
                                className="research-inline-link"
                              >
                                Analyze ({firstChannel})
                              </Link>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
