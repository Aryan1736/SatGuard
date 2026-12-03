import { useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import type { HealthStatusState } from "../../hooks/useHealthStatus";

interface NavItem {
  to: string;
  label: string;
  badge?: string;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/overview", label: "Overview" },
  { to: "/runs", label: "Experiment Runs" },
  { to: "/telemetry", label: "Telemetry & Scoring" },
];

interface AppShellProps {
  health: HealthStatusState & { baseUrl: string; retry: () => void };
  children: ReactNode;
}

function renderHeaderStatus(health: HealthStatusState) {
  if (health.status === "loading") {
    return (
      <span className="status-pill" aria-live="polite">
        <span className="status-dot" aria-hidden="true" />
        API: Checking
      </span>
    );
  }
  if (health.status === "error") {
    return (
      <span className="status-pill status-pill--error" aria-live="polite">
        <span className="status-dot" aria-hidden="true" />
        API: Unavailable
      </span>
    );
  }
  if (!health.data.runs_root_exists) {
    return (
      <span className="status-pill status-pill--warn" aria-live="polite">
        <span className="status-dot" aria-hidden="true" />
        API: Connected (No Runs Root)
      </span>
    );
  }
  return (
    <span className="status-pill status-pill--ok" aria-live="polite">
      <span className="status-dot" aria-hidden="true" />
      API: Connected
    </span>
  );
}

export function AppShell({ health, children }: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const closeSidebar = () => setSidebarOpen(false);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-left">
          <button
            type="button"
            className="menu-button"
            aria-label={sidebarOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={sidebarOpen}
            aria-controls="primary-sidebar"
            onClick={() => setSidebarOpen((open) => !open)}
          >
            ☰
          </button>
          <NavLink to="/" className="brand-link" onClick={closeSidebar}>
            <span className="brand-mark" aria-hidden="true">
              SG
            </span>
            <span>SatGuard</span>
          </NavLink>
          <span className="brand-subtitle">Research Prototype</span>
        </div>

        <div className="header-right">
          <span className="header-endpoint mono" title={`API Base URL: ${health.baseUrl}`}>
            {health.baseUrl}
          </span>
          {renderHeaderStatus(health)}
          <button
            type="button"
            className="btn btn--sm"
            onClick={health.retry}
            disabled={health.status === "loading"}
            aria-label="Refresh API status"
          >
            {health.status === "loading" ? "Checking..." : "Refresh"}
          </button>
        </div>
      </header>

      <div className="app-body">
        <div
          className={`sidebar-backdrop${sidebarOpen ? " open" : ""}`}
          aria-hidden="true"
          onClick={closeSidebar}
        />

        <aside
          id="primary-sidebar"
          className={`app-sidebar${sidebarOpen ? " open" : ""}`}
          aria-label="Primary navigation"
        >
          <div>
            <div className="sidebar-section-label">Workspace</div>
            <nav>
              <ul className="nav-list">
                {NAV_ITEMS.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.to === "/"}
                      className={({ isActive }) =>
                        `nav-link${isActive ? " active" : ""}`
                      }
                      onClick={closeSidebar}
                    >
                      <span>{item.label}</span>
                      {item.badge ? (
                        <span className="nav-badge">{item.badge}</span>
                      ) : null}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          <div className="sidebar-footer">
            <p>
              Spacecraft telemetry anomaly detection prototype. Not for
              operational spacecraft monitoring.
            </p>
          </div>
        </aside>

        <main className="app-main">
          <div className="main-container">{children}</div>
        </main>
      </div>
    </div>
  );
}
