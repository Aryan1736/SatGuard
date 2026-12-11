import { useEffect, useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import type { HealthStatusState } from "../../hooks/useHealthStatus";
import "../../styles/landing.css";
import { LandingNavbar } from "../landing/LandingNavbar";
import { SiteFooter } from "../landing/SiteFooter";
import { BrandMark } from "./BrandMark";

type NavIconId = "home" | "overview" | "telemetry" | "runs" | "research" | "demo";

interface NavItem {
  to: string;
  label: string;
  icon: NavIconId;
  badge?: string;
  end?: boolean;
}

const PRIMARY_NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Home", icon: "home", end: true },
  { to: "/overview", label: "Mission Overview", icon: "overview" },
  { to: "/telemetry", label: "Analyze Telemetry", icon: "telemetry" },
  { to: "/runs", label: "Experiment Runs", icon: "runs" },
  { to: "/research", label: "Research & Models", icon: "research" },
];

const SECONDARY_NAV_ITEMS: NavItem[] = [
  { to: "/demo", label: "Demo Mode", icon: "demo", badge: "Guided" },
];

function renderNavIcon(icon: NavIconId) {
  switch (icon) {
    case "home":
      return (
        <svg className="nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M2.5 7.2L8 2.5L13.5 7.2V13.5H9.8V9.5H6.2V13.5H2.5V7.2Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        </svg>
      );
    case "overview":
      return (
        <svg className="nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="2.2" y="2.2" width="4.8" height="4.8" stroke="currentColor" strokeWidth="1.3" />
          <rect x="9" y="2.2" width="4.8" height="4.8" stroke="currentColor" strokeWidth="1.3" />
          <rect x="2.2" y="9" width="4.8" height="4.8" stroke="currentColor" strokeWidth="1.3" />
          <rect x="9" y="9" width="4.8" height="4.8" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      );
    case "telemetry":
      return (
        <svg className="nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <polyline points="1.5,9.5 4.5,9.5 6.3,4 9.2,12 11.2,7.5 14.5,7.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "runs":
      return (
        <svg className="nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <line x1="2.5" y1="4" x2="13.5" y2="4" stroke="currentColor" strokeWidth="1.3" />
          <line x1="2.5" y1="8" x2="13.5" y2="8" stroke="currentColor" strokeWidth="1.3" />
          <line x1="2.5" y1="12" x2="10" y2="12" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      );
    case "research":
      return (
        <svg className="nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <polygon points="8,2 13.5,5.2 13.5,10.8 8,14 2.5,10.8 2.5,5.2" stroke="currentColor" strokeWidth="1.3" />
          <circle cx="8" cy="8" r="1.8" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      );
    case "demo":
      return (
        <svg className="nav-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <polygon points="4.5,3 13,8 4.5,13" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        </svg>
      );
  }
}

export type AppShellHealth = HealthStatusState & {
  baseUrl: string;
  retry: () => void;
};

interface AppShellProps {
  variant?: "workspace" | "landing";
  health?: AppShellHealth;
  children: ReactNode;
}

export function AppShell({
  variant = "workspace",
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
          <div className="header-brand-zone">
            <BrandMark onClick={closeSidebar} />
          </div>

          <span className="brand-subtitle">Research Prototype</span>
        </div>

        <div className="header-right">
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
                        <span className="nav-link-content">
                          {renderNavIcon(item.icon)}
                          <span>{item.label}</span>
                        </span>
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
              <div className="sidebar-section-label">Guided</div>
              <nav aria-label="Secondary navigation">
                <ul className="nav-list">
                  {SECONDARY_NAV_ITEMS.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        className={({ isActive }) =>
                          `nav-link nav-link--accent${isActive ? " active" : ""}`
                        }
                        onClick={closeSidebar}
                      >
                        <span className="nav-link-content">
                          {renderNavIcon(item.icon)}
                          <span>{item.label}</span>
                        </span>
                        {item.badge ? (
                          <span className="nav-badge">{item.badge}</span>
                        ) : null}
                      </NavLink>
                    </li>
                  ))}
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
