import { useMemo } from "react";
import { Link } from "react-router-dom";
import type { RunMetadataResponse } from "../api/types";
import type { HealthStatusState } from "../hooks/useHealthStatus";
import {
  getRunDatasetLabel,
  useRunsMetadata,
} from "../hooks/useRunsMetadata";
import { IMPLEMENTED_MODELS } from "../utils/researchCatalog";
import "../styles/landing.css";
import "../styles/overview.css";

interface OverviewPageProps {
  health: HealthStatusState & {
    baseUrl: string;
    retry: () => void;
  };
}

const MAX_RECENT_RUNS = 6;

const DATASET_DISPLAY_LABELS: Record<string, string> = {
  smap: "SMAP",
  msl: "MSL",
  synthetic_demo: "Synthetic Demo",
};

function formatDatasetLabel(raw: string): string {
  const key = raw.trim().toLowerCase();
  return DATASET_DISPLAY_LABELS[key] ?? raw;
}

function formatRunDate(timestampUtc: string | null): string | null {
  if (!timestampUtc) return null;
  const parsed = Date.parse(timestampUtc);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function getRunMetaSummary(run: RunMetadataResponse): string {
  const parts: string[] = [];
  if (run.dataset.n_channels > 0) {
    parts.push(
      `${run.dataset.n_channels} ${run.dataset.n_channels === 1 ? "channel" : "channels"}`
    );
  }
  const micro = run.evaluation_summary?.micro as
    | Record<string, unknown>
    | undefined;
  if (micro && typeof micro.f1 === "number") {
    parts.push(`Eval F1 ${micro.f1.toFixed(3)}`);
  }
  const dateLabel = formatRunDate(run.timestamp_utc);
  if (dateLabel) {
    parts.push(dateLabel);
  }
  return parts.join(" · ") || "Ready for inspection";
}

export function OverviewPage({ health }: OverviewPageProps) {
  const {
    availableRuns,
    runsMetadataStatus,
    runsMetadata,
    runsById,
    datasets,
    runsMetadataError,
  } = useRunsMetadata(health);

  const recentRuns = useMemo(() => {
    if (runsMetadata.length > 0) {
      const sorted = [...runsMetadata].sort((a, b) => {
        const ta = a.timestamp_utc ? Date.parse(a.timestamp_utc) : 0;
        const tb = b.timestamp_utc ? Date.parse(b.timestamp_utc) : 0;
        return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
      });
      return sorted.slice(0, MAX_RECENT_RUNS).map((run) => ({
        runId: run.run_id,
        meta: run,
      }));
    }

    return availableRuns.slice(0, MAX_RECENT_RUNS).map((runId) => ({
      runId,
      meta: runsById.get(runId) ?? null,
    }));
  }, [runsMetadata, availableRuns, runsById]);

  const isLoading =
    health.status === "loading" || runsMetadataStatus === "loading";
  const hasError =
    health.status === "error" || runsMetadataStatus === "error";

  const runsCountDisplay =
    health.status === "loading"
      ? "…"
      : health.status === "error"
        ? "—"
        : String(availableRuns.length);

  const formattedDatasets = useMemo(() => {
    const seen = new Set<string>();
    const labels: string[] = [];
    for (const ds of datasets) {
      const label = formatDatasetLabel(ds);
      if (!seen.has(label)) {
        seen.add(label);
        labels.push(label);
      }
    }
    return labels;
  }, [datasets]);

  const modelFamiliesCount = useMemo(
    () => new Set(IMPLEMENTED_MODELS.map((m) => m.family)).size,
    []
  );

  const datasetsDisplay =
    isLoading
      ? "…"
      : hasError
        ? "—"
        : formattedDatasets.length > 0
          ? formattedDatasets.join(" · ")
          : "None";

  return (
    <>
      {/* Section A — Page Header */}
      <header className="ov-page-header">
        <div className="ov-page-header-row">
          <div>
            <h1 className="ov-page-title">Mission Overview</h1>
            <p className="ov-page-description">
              Your workspace for exploring spacecraft telemetry, running anomaly
              detection experiments, and investigating unusual behavior.
            </p>
          </div>
        </div>
      </header>

      {/* Section B — Primary Actions */}
      <section className="ov-actions-grid" aria-label="Primary workspace actions">
        <Link to="/telemetry" className="ov-action-card ov-action-card--primary">
          <div className="ov-action-top">
            <span className="ov-action-kicker">PRIMARY WORKFLOW</span>
            <svg
              className="ov-action-icon"
              width="20"
              height="20"
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
            >
              <polyline
                points="2,11 5.5,11 7.5,4.5 11,15 13.5,8.5 18,8.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <h2 className="ov-action-title">Analyze Telemetry</h2>
          <p className="ov-action-desc">
            Start a new spacecraft telemetry analysis.
          </p>
          <span className="ov-action-link">
            Open Telemetry Workspace <span aria-hidden="true">→</span>
          </span>
        </Link>

        <Link to="/demo" className="ov-action-card">
          <div className="ov-action-top">
            <span className="ov-action-kicker">GUIDED EXAMPLE</span>
            <svg
              className="ov-action-icon"
              width="20"
              height="20"
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
            >
              <polygon
                points="5.5,3.5 16,10 5.5,16.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <h2 className="ov-action-title">Try Demo</h2>
          <p className="ov-action-desc">
            Explore SatGuard using a preconfigured NASA telemetry example.
          </p>
          <span className="ov-action-link">
            Launch Interactive Demo <span aria-hidden="true">→</span>
          </span>
        </Link>
      </section>

      {/* Section C — Research Statistics */}
      <section className="ov-stats-grid" aria-label="Workspace statistics">
        <div className="ov-stat-cell">
          <span className="ov-kv-label">Available Experiment Runs</span>
          <span className="ov-summary-value mono">{runsCountDisplay}</span>
          <span className="ov-summary-meta">
            {health.status === "error"
              ? "Unavailable while offline"
              : "Trained runs ready for scoring & inspection"}
          </span>
        </div>

        <div className="ov-stat-cell">
          <span className="ov-kv-label">Supported Datasets</span>
          <span className="ov-summary-value">{datasetsDisplay}</span>
          <span className="ov-summary-meta">
            NASA benchmark telemetry collections
          </span>
        </div>

        <div className="ov-stat-cell">
          <span className="ov-kv-label">Implemented Detectors</span>
          <span className="ov-summary-value mono">
            {IMPLEMENTED_MODELS.length}
          </span>
          <span className="ov-summary-meta">
            {modelFamiliesCount} families across E1–E4 stages
          </span>
        </div>
      </section>

      {/* Section D — Recent Experiment Activity */}
      <section className="card" aria-labelledby="recent-runs-heading">
        <div className="card-header">
          <div>
            <h2 id="recent-runs-heading" className="card-title">
              Recent Experiment Runs
            </h2>
            <p className="card-subtitle">
              Select a trained run to inspect its configuration, channels, and
              evaluation summary.
            </p>
          </div>
          <Link to="/runs" className="ov-section-link mono">
            View All Experiments <span aria-hidden="true">→</span>
          </Link>
        </div>

        {isLoading ? (
          <div className="ov-state-notice" role="status" aria-live="polite">
            Loading recent experiment runs...
          </div>
        ) : hasError ? (
          <div className="alert alert--error" role="alert">
            <div className="alert-title">Unable to load experiment runs</div>
            <p className="alert-body">
              {health.status === "error"
                ? health.error.message
                : runsMetadataError?.message ??
                  "The workspace could not retrieve experiment metadata."}
            </p>
            <button type="button" className="btn" onClick={health.retry}>
              Retry
            </button>
          </div>
        ) : recentRuns.length === 0 ? (
          <div className="ov-state-notice">
            <p>No experiment runs are available in this workspace yet.</p>
            <Link to="/demo" className="ov-inline-link">
              Try the preconfigured NASA telemetry demo →
            </Link>
          </div>
        ) : (
          <ul className="ov-runs-list">
            {recentRuns.map(({ runId, meta }) => {
              const rawDataset = meta ? getRunDatasetLabel(meta) : "";
              const datasetLabel = rawDataset
                ? formatDatasetLabel(rawDataset)
                : "";
              return (
                <li key={runId} className="ov-run-item">
                  <Link
                    to={`/runs?run=${encodeURIComponent(runId)}`}
                    className="ov-run-row"
                  >
                    <div className="ov-run-main">
                      <span className="ov-run-id mono">{runId}</span>
                      {meta ? (
                        <div className="ov-run-tags">
                          <span className="ov-run-tag mono">
                            {meta.model_type}
                          </span>
                          {datasetLabel ? (
                            <span className="ov-run-tag mono">
                              {datasetLabel}
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <div className="ov-run-aside">
                      <span className="ov-run-meta">
                        {meta
                          ? getRunMetaSummary(meta)
                          : "Trained run available"}
                      </span>
                      <span className="ov-run-inspect mono">
                        Inspect <span aria-hidden="true">→</span>
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Section E — Research Environment */}
      <section className="card ov-env-card" aria-labelledby="research-env-heading">
        <div className="ov-env-content">
          <div>
            <h2 id="research-env-heading" className="card-title">
              Research Environment
            </h2>
            <p className="ov-env-copy">
              SatGuard evaluates statistical and compact neural anomaly
              detectors on public NASA SMAP and MSL benchmark telemetry using
              chronological, leakage-free splits, reproducible experiment
              configs, and interval-level channel attribution.
            </p>
          </div>
          <Link to="/research" className="ov-section-link mono">
            Explore Research &amp; Models <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      {/* Section F — Research Disclaimer */}
      <p className="ov-disclaimer" role="note">
        <strong>Research Prototype:</strong> SatGuard is not flight-qualified or
        intended for operational spacecraft monitoring. Anomaly scores indicate
        unusual temporal behavior and do not establish physical spacecraft
        faults or root causes.
      </p>
    </>
  );
}
