import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";

interface LandingNavbarProps {
  mode?: "landing" | "workspace";
}

const LANDING_SECTIONS = [
  { id: "telemetry-primer", label: "How It Works" },
  { id: "research-models", label: "Models" },
  { id: "research-scope", label: "Research" },
] as const;

type LandingSectionId = (typeof LANDING_SECTIONS)[number]["id"];

export function LandingNavbar({ mode = "landing" }: LandingNavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<LandingSectionId | null>(
    null
  );

  const isWorkspace = mode === "workspace";
  const { pathname, hash } = useLocation();
  const isDemo = pathname === "/demo";
  const isOverview = pathname === "/overview";
  const isRuns = pathname === "/runs";
  const isTelemetry = pathname === "/telemetry";

  useEffect(() => {
    if (!menuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [menuOpen]);

  useEffect(() => {
    if (isWorkspace) {
      setActiveSection(null);
      return;
    }

    const computeActiveSection = () => {
      const scrollY = window.scrollY || window.pageYOffset || 0;
      if (scrollY < 160 && !hash) {
        setActiveSection(null);
        return;
      }

      const docHeight = document.documentElement.scrollHeight;
      if (window.innerHeight + scrollY >= docHeight - 40) {
        if (document.getElementById("research-scope")) {
          setActiveSection("research-scope");
          return;
        }
      }

      let current: LandingSectionId | null = null;
      for (const sec of LANDING_SECTIONS) {
        const el = document.getElementById(sec.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= 180) {
          current = sec.id;
        }
      }
      setActiveSection(current);
    };

    let rafId = 0;
    const onScroll = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        computeActiveSection();
      });
    };

    computeActiveSection();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    return () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [isWorkspace, hash]);

  const closeMenu = () => setMenuOpen(false);

  const handleSectionClick = (sectionId: LandingSectionId) => {
    setActiveSection(sectionId);
    closeMenu();
  };

  return (
    <header className="ts-header">
      <div className="ts-header-inner">
        <Link to="/" className="ts-brand" onClick={closeMenu}>
          <svg
            className="ts-brand-icon"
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
          <span className="ts-brand-text">SATGUARD</span>
        </Link>

        {isWorkspace ? (
          <nav className="ts-nav-tiles" aria-label="Workspace navigation">
            <Link to="/" className="ts-nav-tile">
              <span className="ts-tile-dot" aria-hidden="true" />
              <span className="ts-tile-label">Home</span>
            </Link>
            <Link
              to="/demo"
              className={`ts-nav-tile${isDemo ? " ts-nav-tile--active" : ""}`}
              aria-current={isDemo ? "page" : undefined}
            >
              <span className="ts-tile-dot" aria-hidden="true" />
              <span className="ts-tile-label">Demo</span>
            </Link>
            <Link
              to="/overview"
              className={`ts-nav-tile${isOverview ? " ts-nav-tile--active" : ""}`}
              aria-current={isOverview ? "page" : undefined}
            >
              <span className="ts-tile-dot" aria-hidden="true" />
              <span className="ts-tile-label">Overview</span>
            </Link>
            <Link
              to="/runs"
              className={`ts-nav-tile${isRuns ? " ts-nav-tile--active" : ""}`}
              aria-current={isRuns ? "page" : undefined}
            >
              <span className="ts-tile-dot" aria-hidden="true" />
              <span className="ts-tile-label">Experiments</span>
            </Link>
            <Link
              to="/telemetry"
              className="ts-nav-tile ts-nav-tile--primary"
              aria-current={isTelemetry ? "page" : undefined}
            >
              <span className="ts-tile-dot" aria-hidden="true" />
              <span className="ts-tile-label">Telemetry</span>
            </Link>
          </nav>
        ) : (
          <nav className="ts-nav-tiles" aria-label="Landing navigation">
            {LANDING_SECTIONS.map((sec) => {
              const isActive = activeSection === sec.id;
              return (
                <a
                  key={sec.id}
                  href={`#${sec.id}`}
                  className={`ts-nav-tile${isActive ? " ts-nav-tile--active" : ""}`}
                  aria-current={isActive ? "location" : undefined}
                  onClick={() => handleSectionClick(sec.id)}
                >
                  <span className="ts-tile-dot" aria-hidden="true" />
                  <span className="ts-tile-label">{sec.label}</span>
                </a>
              );
            })}
            <Link to="/demo" className="ts-nav-tile">
              <span className="ts-tile-dot" aria-hidden="true" />
              <span className="ts-tile-label">Demo Mode</span>
            </Link>
            <Link to="/overview" className="ts-nav-tile ts-nav-tile--primary">
              <span className="ts-tile-dot" aria-hidden="true" />
              <span className="ts-tile-label">Mission Control</span>
            </Link>
          </nav>
        )}

        <div className="ts-mobile-actions">
          <Link
            to={isWorkspace ? "/telemetry" : "/overview"}
            className="ts-nav-tile ts-nav-tile--primary ts-nav-tile--compact"
            onClick={closeMenu}
          >
            <span className="ts-tile-dot" aria-hidden="true" />
            <span className="ts-tile-label">
              {isWorkspace ? "Telemetry" : "Mission Control"}
            </span>
          </Link>
          <button
            type="button"
            className="ts-nav-tile ts-nav-tile--toggle"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
            aria-controls="landing-mobile-menu"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <span className="ts-tile-dot" aria-hidden="true" />
            <span className="ts-tile-label">{menuOpen ? "Close" : "Menu"}</span>
          </button>
        </div>
      </div>

      {menuOpen ? (
        <nav
          id="landing-mobile-menu"
          className="ts-mobile-grid"
          aria-label="Mobile landing navigation"
        >
          {isWorkspace ? (
            <>
              <Link
                to="/"
                className="ts-nav-tile ts-mobile-grid-item"
                onClick={closeMenu}
              >
                <span className="ts-tile-dot" aria-hidden="true" />
                <span className="ts-tile-label">Home</span>
              </Link>
              <Link
                to="/demo"
                className={`ts-nav-tile ts-mobile-grid-item${isDemo ? " ts-nav-tile--active" : ""}`}
                aria-current={isDemo ? "page" : undefined}
                onClick={closeMenu}
              >
                <span className="ts-tile-dot" aria-hidden="true" />
                <span className="ts-tile-label">Demo</span>
              </Link>
              <Link
                to="/overview"
                className={`ts-nav-tile ts-mobile-grid-item${isOverview ? " ts-nav-tile--active" : ""}`}
                aria-current={isOverview ? "page" : undefined}
                onClick={closeMenu}
              >
                <span className="ts-tile-dot" aria-hidden="true" />
                <span className="ts-tile-label">Overview</span>
              </Link>
              <Link
                to="/runs"
                className={`ts-nav-tile ts-mobile-grid-item${isRuns ? " ts-nav-tile--active" : ""}`}
                aria-current={isRuns ? "page" : undefined}
                onClick={closeMenu}
              >
                <span className="ts-tile-dot" aria-hidden="true" />
                <span className="ts-tile-label">Experiments</span>
              </Link>
              <Link
                to="/telemetry"
                className="ts-nav-tile ts-nav-tile--primary ts-mobile-grid-item"
                aria-current={isTelemetry ? "page" : undefined}
                onClick={closeMenu}
              >
                <span className="ts-tile-dot" aria-hidden="true" />
                <span className="ts-tile-label">Telemetry</span>
              </Link>
            </>
          ) : (
            <>
              {LANDING_SECTIONS.map((sec) => {
                const isActive = activeSection === sec.id;
                return (
                  <a
                    key={sec.id}
                    href={`#${sec.id}`}
                    className={`ts-nav-tile ts-mobile-grid-item${isActive ? " ts-nav-tile--active" : ""}`}
                    aria-current={isActive ? "location" : undefined}
                    onClick={() => handleSectionClick(sec.id)}
                  >
                    <span className="ts-tile-dot" aria-hidden="true" />
                    <span className="ts-tile-label">{sec.label}</span>
                  </a>
                );
              })}
              <Link
                to="/demo"
                className="ts-nav-tile ts-mobile-grid-item"
                onClick={closeMenu}
              >
                <span className="ts-tile-dot" aria-hidden="true" />
                <span className="ts-tile-label">Demo Mode</span>
              </Link>
              <Link
                to="/overview"
                className="ts-nav-tile ts-nav-tile--primary ts-mobile-grid-item"
                onClick={closeMenu}
              >
                <span className="ts-tile-dot" aria-hidden="true" />
                <span className="ts-tile-label">Mission Control</span>
              </Link>
            </>
          )}
        </nav>
      ) : null}
    </header>
  );
}
