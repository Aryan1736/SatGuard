import { ApiHealthCard } from "../components/status/ApiHealthCard";
import { DiscoveredRunsCard } from "../components/status/DiscoveredRunsCard";
import type { HealthStatusState } from "../hooks/useHealthStatus";

interface OverviewPageProps {
  health: HealthStatusState & {
    baseUrl: string;
    retry: () => void;
  };
}

export function OverviewPage({ health }: OverviewPageProps) {
  const apiReachability =
    health.status === "loading"
      ? "Checking..."
      : health.status === "error"
        ? "Unavailable"
        : "Connected";

  const serviceValue =
    health.status === "ready"
      ? `${health.data.service} v${health.data.version}`
      : "—";

  const runsRootValue =
    health.status === "ready"
      ? health.data.runs_root_exists
        ? "Available"
        : "Missing"
      : "—";

  const runsCountValue =
    health.status === "ready"
      ? String(health.data.available_runs.length)
      : "—";

  return (
    <>
      <header className="page-header">
        <div className="page-header-row">
          <div>
            <h1 className="page-title">Mission Control Overview</h1>
            <p className="page-description">
              Live status and artifact discovery for the SatGuard spacecraft
              telemetry anomaly-detection research prototype.
            </p>
          </div>
          {health.checkedAt ? (
            <span className="muted-note mono">
              Last checked {health.checkedAt.toLocaleTimeString()}
            </span>
          ) : null}
        </div>
      </header>

      <section className="summary-grid" aria-label="Backend status summary">
        <div className="summary-card">
          <span className="kv-label">Backend API</span>
          <span className="summary-value">{apiReachability}</span>
          <span className="summary-meta mono">{health.baseUrl}</span>
        </div>

        <div className="summary-card">
          <span className="kv-label">Service &amp; Version</span>
          <span className="summary-value mono">{serviceValue}</span>
          <span className="summary-meta">
            {health.status === "ready"
              ? `Status: ${health.data.status}`
              : "Awaiting /health response"}
          </span>
        </div>

        <div className="summary-card">
          <span className="kv-label">Runs Root</span>
          <span className="summary-value">{runsRootValue}</span>
          <span className="summary-meta mono">
            {health.status === "ready" ? health.data.runs_root : "—"}
          </span>
        </div>

        <div className="summary-card">
          <span className="kv-label">Discovered Runs</span>
          <span className="summary-value mono">{runsCountValue}</span>
          <span className="summary-meta">
            Directories with <code className="mono">run_summary.json</code>
          </span>
        </div>
      </section>

      <DiscoveredRunsCard health={health} />

      <ApiHealthCard health={health} />

      <div className="grid-two">
        <section className="card">
          <h2 className="card-title">Active Backend Endpoints</h2>
          <p className="card-subtitle">
            Verified against <code className="mono">src/satguard/api/app.py</code>{" "}
            on this branch.
          </p>
          <ul className="contract-list">
            <li className="contract-row">
              <span className="contract-endpoint">GET /health</span>
              <span className="status-pill status-pill--ok">Integrated</span>
            </li>
            <li className="contract-row">
              <span className="contract-endpoint">GET /runs/&#123;run_id&#125;</span>
              <span className="status-pill">Typed in client</span>
            </li>
            <li className="contract-row">
              <span className="contract-endpoint">GET /datasets/smap-msl/channels*</span>
              <span className="status-pill">Typed in client</span>
            </li>
            <li className="contract-row">
              <span className="contract-endpoint">POST /score</span>
              <span className="status-pill">Typed in client</span>
            </li>
          </ul>
        </section>

        <section className="card">
          <h2 className="card-title">Scope &amp; Research Integrity</h2>
          <p className="card-subtitle">
            SatGuard is a research prototype for evaluating anomaly detectors on
            public NASA SMAP/MSL telemetry.
          </p>
          <p className="muted-note">
            An anomaly score indicates unusual temporal behavior—it does not
            diagnose a physical fault or root cause, and SatGuard is not
            intended for operational spacecraft monitoring.
          </p>
        </section>
      </div>
    </>
  );
}
