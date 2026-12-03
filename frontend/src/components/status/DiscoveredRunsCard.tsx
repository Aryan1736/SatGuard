import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { HealthStatusState } from "../../hooks/useHealthStatus";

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
  const [query, setQuery] = useState("");

  const availableRuns =
    health.status === "ready" ? health.data.available_runs : [];

  const filteredRuns = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return availableRuns;
    }
    return availableRuns.filter((runId) =>
      runId.toLowerCase().includes(normalized)
    );
  }, [availableRuns, query]);

  return (
    <section className="card" aria-labelledby="discovered-runs-heading">
      <div className="card-header">
        <div>
          <h2 id="discovered-runs-heading" className="card-title">
            Discovered Experiment Runs
          </h2>
          <p className="card-subtitle">
            Run directories containing <code className="mono">run_summary.json</code>{" "}
            reported by <code className="mono">GET /health</code>.
          </p>
        </div>

        {availableRuns.length > 0 ? (
          <input
            type="search"
            className="filter-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter runs by ID..."
            aria-label="Filter discovered runs"
          />
        ) : null}
      </div>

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
              No discovered runs match <code className="mono">{query}</code>.
            </p>
          </div>
        ) : (
          <ul className="runs-list">
            {filteredRuns.map((runId) => {
              const isSelected = selectedRunId === runId;
              return (
                <li key={runId}>
                  <Link
                    to={`/runs?run=${encodeURIComponent(runId)}`}
                    className={`run-chip-link${isSelected ? " selected" : ""}`}
                  >
                    {runId}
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
