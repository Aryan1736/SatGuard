import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { HealthStatusState } from "../../hooks/useHealthStatus";
import {
  filterRunIds,
  getRunDatasetLabel,
  useRunsMetadata,
  type RunFilterValues,
} from "../../hooks/useRunsMetadata";
import { RunFilterControls } from "../runs/RunFilterControls";

interface DiscoveredRunsCardProps {
  health: HealthStatusState & {
    baseUrl: string;
    retry: () => void;
  };
  selectedRunId?: string | null;
}

export function DiscoveredRunsCard({
  health,
  selectedRunId,
}: DiscoveredRunsCardProps) {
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

  return (
    <section className="card" aria-labelledby="discovered-runs-heading">
      <div className="card-header">
        <div>
          <h2 id="discovered-runs-heading" className="card-title">
            Discovered Experiment Runs
          </h2>
          <p className="card-subtitle">
            Run directories containing <code className="mono">run_summary.json</code>{" "}
            reported by <code className="mono">GET /health</code> and{" "}
            <code className="mono">GET /runs</code>.
          </p>
        </div>
      </div>

      {health.status === "ready" && availableRuns.length > 0 ? (
        <RunFilterControls
          filters={filters}
          onChange={setFilters}
          modelTypes={modelTypes}
          datasets={datasets}
          totalCount={availableRuns.length}
          filteredCount={filteredRuns.length}
          idPrefix="overview-runs-filter"
        />
      ) : null}

      {health.status === "loading" ? (
        <div className="alert" role="status">
          <div className="alert-title">Loading experiment runs...</div>
          <p className="alert-body">
            Waiting for <code className="mono">GET /health</code> from{" "}
            <code className="mono">{health.baseUrl}</code>.
          </p>
        </div>
      ) : null}

      {health.status === "error" ? (
        <div className="alert alert--error" role="alert">
          <div className="alert-title">Unable to load runs</div>
          <p className="alert-body">{health.error.message}</p>
          <div>
            <button type="button" className="btn btn--sm" onClick={health.retry}>
              Retry
            </button>
          </div>
        </div>
      ) : null}

      {health.status === "ready" && !health.data.runs_root_exists ? (
        <div className="alert alert--warn">
          <div className="alert-title">Runs directory missing on backend</div>
          <p className="alert-body">
            Configured <code className="mono">runs_root</code> (
            <code className="mono">{health.data.runs_root}</code>) does not exist.
          </p>
        </div>
      ) : null}

      {health.status === "ready" &&
      health.data.runs_root_exists &&
      availableRuns.length === 0 ? (
        <div className="alert">
          <div className="alert-title">No experiment runs found</div>
          <p className="alert-body">
            No valid run directories were found under{" "}
            <code className="mono">{health.data.runs_root}</code>.
          </p>
        </div>
      ) : null}

      {health.status === "ready" && availableRuns.length > 0 ? (
        filteredRuns.length === 0 ? (
          <div className="alert">
            <div className="alert-title">No matching runs</div>
            <p className="alert-body">
              No discovered runs match the active filters.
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
        ) : (
          <ul className="runs-list">
            {filteredRuns.map((runId) => {
              const isSelected = selectedRunId === runId;
              const meta = runsById.get(runId);
              const dsLabel = meta ? getRunDatasetLabel(meta) : "";
              return (
                <li key={runId}>
                  <Link
                    to={`/runs?run=${encodeURIComponent(runId)}`}
                    className={`run-chip-link${isSelected ? " selected" : ""}`}
                    title={
                      meta
                        ? `${meta.model_type}${dsLabel ? ` · ${dsLabel}` : ""}`
                        : runId
                    }
                  >
                    <span>{runId}</span>
                    {meta ? (
                      <span className="run-chip-meta">
                        {meta.model_type}
                        {dsLabel ? ` · ${dsLabel}` : ""}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        )
      ) : null}
    </section>
  );
}
