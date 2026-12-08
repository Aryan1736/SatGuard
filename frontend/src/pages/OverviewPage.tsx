import { Link } from "react-router-dom";
import { LandingNavbar } from "../components/landing/LandingNavbar";
import { SiteFooter } from "../components/landing/SiteFooter";
import { StarfieldCanvas } from "../components/landing/StarfieldCanvas";
import { ApiHealthCard } from "../components/status/ApiHealthCard";
import { DiscoveredRunsCard } from "../components/status/DiscoveredRunsCard";
import type { HealthStatusState } from "../hooks/useHealthStatus";
import "../styles/landing.css";
import "../styles/overview.css";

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
    <div className="ts-landing-root">
      <StarfieldCanvas />
      <div className="ts-landing-content">
        <LandingNavbar mode="workspace" />

        <main className="ts-overview-main">
          <div className="ts-container">
            <header className="ov-page-header">
              <div className="ov-page-header-row">
                <div>
                  <p className="ts-kicker">CONSOLE · LIVE SYSTEM STATUS</p>
                  <h1 className="ov-page-title">Mission Control Overview</h1>
                  <p className="ov-page-description">
                    Live status and artifact discovery for the SatGuard
                    spacecraft telemetry anomaly-detection research prototype.
                  </p>
                </div>

                <div className="ov-header-meta">
                  {health.checkedAt ? (
                    <span className="ov-checked-note mono">
                      Last checked {health.checkedAt.toLocaleTimeString()}
                    </span>
                  ) : null}
                  <div className="ov-quick-actions">
                    <Link to="/runs" className="ts-split-btn ts-split-btn--light">
                      <span className="ts-split-label">Inspect Runs</span>
                      <span
                        className="ts-split-arrow ts-split-arrow--accent"
                        aria-hidden="true"
                      >
                        →
                      </span>
                    </Link>
                    <Link
                      to="/telemetry"
                      className="ts-split-btn ts-split-btn--accent"
                    >
                      <span className="ts-split-label">Score Telemetry</span>
                      <span
                        className="ts-split-arrow ts-split-arrow--dark"
                        aria-hidden="true"
                      >
                        →
                      </span>
                    </Link>
                  </div>
                </div>
              </div>
            </header>

            <section className="ov-summary-grid" aria-label="Backend status summary">
              <div className="ov-summary-cell">
                <span className="ov-kv-label">Backend API</span>
                <span className="ov-summary-value">{apiReachability}</span>
                <span className="ov-summary-meta mono">{health.baseUrl}</span>
              </div>

              <div className="ov-summary-cell">
                <span className="ov-kv-label">Service &amp; Version</span>
                <span className="ov-summary-value mono">{serviceValue}</span>
                <span className="ov-summary-meta">
                  {health.status === "ready"
                    ? `Status: ${health.data.status}`
                    : "Awaiting /health response"}
                </span>
              </div>

              <div className="ov-summary-cell">
                <span className="ov-kv-label">Runs Root</span>
                <span className="ov-summary-value">{runsRootValue}</span>
                <span className="ov-summary-meta mono">
                  {health.status === "ready" ? health.data.runs_root : "—"}
                </span>
              </div>

              <div className="ov-summary-cell">
                <span className="ov-kv-label">Discovered Runs</span>
                <span className="ov-summary-value mono">{runsCountValue}</span>
                <span className="ov-summary-meta">
                  Directories with <code className="mono">run_summary.json</code>
                </span>
              </div>
            </section>

            <div className="ov-panels-stack">
              <DiscoveredRunsCard health={health} />
              <ApiHealthCard health={health} />
            </div>

            <div className="ov-bottom-grid">
              <section className="card">
                <h2 className="card-title">Active Backend Endpoints</h2>
                <p className="card-subtitle">
                  Verified against{" "}
                  <code className="mono">src/satguard/api/app.py</code> on this
                  branch.
                </p>
                <ul className="contract-list">
                  <li className="contract-row">
                    <span className="contract-endpoint">GET /health</span>
                    <span className="status-pill status-pill--ok">
                      Integrated
                    </span>
                  </li>
                  <li className="contract-row">
                    <span className="contract-endpoint">GET /runs</span>
                    <span className="status-pill status-pill--ok">
                      Integrated
                    </span>
                  </li>
                  <li className="contract-row">
                    <span className="contract-endpoint">
                      GET /runs/&#123;run_id&#125;
                    </span>
                    <span className="status-pill status-pill--ok">
                      Integrated
                    </span>
                  </li>
                  <li className="contract-row">
                    <span className="contract-endpoint">
                      GET /datasets/smap-msl/channels*
                    </span>
                    <span className="status-pill status-pill--ok">
                      Integrated
                    </span>
                  </li>
                  <li className="contract-row">
                    <span className="contract-endpoint">
                      POST /telemetry/upload
                    </span>
                    <span className="status-pill status-pill--ok">
                      Integrated
                    </span>
                  </li>
                  <li className="contract-row">
                    <span className="contract-endpoint">POST /score</span>
                    <span className="status-pill status-pill--ok">
                      Integrated
                    </span>
                  </li>
                  <li className="contract-row">
                    <span className="contract-endpoint">POST /investigate</span>
                    <span className="status-pill status-pill--ok">
                      Integrated
                    </span>
                  </li>
                  <li className="contract-row">
                    <span className="contract-endpoint">
                      POST /stream/replay
                    </span>
                    <span className="status-pill status-pill--ok">
                      Integrated
                    </span>
                  </li>
                </ul>
              </section>

              <section className="card">
                <h2 className="card-title">Scope &amp; Research Integrity</h2>
                <p className="card-subtitle">
                  SatGuard is a research prototype for evaluating anomaly
                  detectors on public NASA SMAP/MSL telemetry.
                </p>
                <p className="muted-note">
                  An anomaly score indicates unusual temporal behavior—it does
                  not diagnose a physical fault or root cause, and SatGuard is
                  not intended for operational spacecraft monitoring.
                </p>
              </section>
            </div>
          </div>
        </main>

        <SiteFooter />
      </div>
    </div>
  );
}
