import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import type { HealthStatusState } from "../../hooks/useHealthStatus";
import { LandingNavbar } from "../landing/LandingNavbar";
import { SiteFooter } from "../landing/SiteFooter";
import { Button, StatusBadge } from "../ui";

interface NavItem {
  to: string;
  label: string;
  badge?: string;
  end?: boolean;
}

const PRIMARY_NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Home", end: true },
  { to: "/overview", label: "Mission Overview" },
  { to: "/telemetry", label: "Analyze Telemetry" },
  { to: "/runs", label: "Experiment Runs" },
  { to: "/research", label: "Research & Models" },
];

const SECONDARY_NAV_ITEMS: NavItem[] = [
  { to: "/demo", label: "Demo Mode", badge: "Guided" },
  { to: "/#telemetry-primer", label: "How SatGuard Works" },
];

export type AppShellHealth = HealthStatusState & {
  baseUrl: string;
  retry: () => void;
};

interface AppShellProps {
  variant?: "workspace" | "landing";
  health?: AppShellHealth;
  children: ReactNode;
}

function renderHeaderStatus(health: HealthStatusState) {
  if (health.status === "loading") {
    return (
      <StatusBadge tone="neutral" dot live>
        API: Checking
      </StatusBadge>
    );
  }
  if (health.status === "error") {
    return (
      <StatusBadge tone="error" dot live>
        API: Unavailable
      </StatusBadge>
    );
  }
  if (!health.data.runs_root_exists) {
    return (
      <StatusBadge tone="warn" dot live>
        API: Connected (No Runs Root)
      </StatusBadge>
    );
  }
  return (
    <StatusBadge tone="ok" dot live>
      API: Connected
    </StatusBadge>
  );
}

export function AppShell({
  variant = "workspace",
  health,
  children,
}: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!sidebarOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSidebarOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [sidebarOpen]);

  if (variant === "landing") {
    return (
      <div className="ts-landing-root">
        <div className="ts-landing-content">
          <LandingNavbar mode="landing" />
          <main>{children}</main>
          <SiteFooter />
        </div>
      </div>
    );
  }

  const closeSidebar = () => setSidebarOpen(false);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-left">
          <button
            type="button"
            className="menu-button"
            aria-label={
              sidebarOpen ? "Close navigation menu" : "Open navigation menu"
            }
            aria-expanded={sidebarOpen}
            aria-controls="primary-sidebar"
            onClick={() => setSidebarOpen((open) => !open)}
          >
            {sidebarOpen ? "Close" : "Menu"}
          </button>

          <Link to="/" className="brand-link" onClick={closeSidebar}>
            <svg
              className="brand-icon"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <polygon
                points="12,2 21,7 21,17 12,22 3,17 3,7"
                stroke="currentColor"
                strokeWidth="1.6"
              />
              <polyline
                points="3,7 12,12 21,7"
                stroke="currentColor"
                strokeWidth="1.4"
              />
              <line
                x1="12"
                y1="12"
                x2="12"
                y2="22"
                stroke="#F25C38"
                strokeWidth="1.6"
              />
            </svg>
            <span>SATGUARD</span>
          </Link>

          <span className="brand-subtitle">Research Prototype</span>
        </div>

        {health ? (
          <div className="header-right">
            <span
              className="header-endpoint mono"
              title={`API Base URL: ${health.baseUrl}`}
            >
              {health.baseUrl}
            </span>
            {renderHeaderStatus(health)}
            <Button
              size="sm"
              onClick={health.retry}
              disabled={health.status === "loading"}
              aria-label="Refresh API status"
            >
              {health.status === "loading" ? "Checking..." : "Refresh"}
            </Button>
          </div>
        ) : null}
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
          aria-label="Primary workspace navigation"
        >
          <div className="sidebar-nav-groups">
            <div>
              <div className="sidebar-section-label">Workspace</div>
              <nav aria-label="Primary navigation">
                <ul className="nav-list">
                  {PRIMARY_NAV_ITEMS.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.end}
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

            <div>
              <div className="sidebar-section-label">Guided &amp; Reference</div>
              <nav aria-label="Secondary navigation">
                <ul className="nav-list">
                  {SECONDARY_NAV_ITEMS.map((item) =>
                    item.to.includes("#") ? (
                      <li key={item.to}>
                        <Link
                          to={item.to}
                          className="nav-link"
                          onClick={closeSidebar}
                        >
                          <span>{item.label}</span>
                        </Link>
                      </li>
                    ) : (
                      <li key={item.to}>
                        <NavLink
                          to={item.to}
                          className={({ isActive }) =>
                            `nav-link nav-link--accent${isActive ? " active" : ""}`
                          }
                          onClick={closeSidebar}
                        >
                          <span>{item.label}</span>
                          {item.badge ? (
                            <span className="nav-badge">{item.badge}</span>
                          ) : null}
                        </NavLink>
                      </li>
                    )
                  )}
                </ul>
              </nav>
            </div>
          </div>

          <div className="sidebar-footer">
            <p>
              Spacecraft telemetry anomaly-detection prototype. Not flight-qualified
              or intended for operational spacecraft monitoring.
            </p>
          </div>
        </aside>

        <main className="app-main">
          <div className="app-main-content">
            <div className="main-container ts-overview-main">{children}</div>
          </div>
          <SiteFooter />
        </main>
      </div>
    </div>
  );
}
