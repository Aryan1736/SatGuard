import { Link } from "react-router-dom";

export function SiteFooter() {
  return (
    <footer className="ts-footer">
      <div className="ts-container">
        <div className="ts-footer-grid">
          <div className="ts-footer-brand-col">
            <div className="ts-footer-brand-row">
              <span className="ts-footer-accent-bar" aria-hidden="true" />
              <span className="ts-footer-brand-name">SATGUARD</span>
              <span className="ts-footer-badge">RESEARCH PROTOTYPE</span>
            </div>
            <p className="ts-footer-summary">
              Spacecraft telemetry anomaly-detection prototype evaluated on
              public NASA SMAP and MSL benchmark datasets. Not flight-qualified
              or intended for operational spacecraft monitoring.
            </p>
            <p className="ts-footer-credit">
              3D Model: NASA/JPL-Caltech SMAP (Public Domain)
            </p>
          </div>

          <div className="ts-footer-nav-cols">
            <div className="ts-footer-col">
              <h3 className="ts-footer-col-title">SECTIONS</h3>
              <ul className="ts-footer-list">
                <li>
                  <Link to="/#telemetry-primer">How It Works</Link>
                </li>
                <li>
                  <Link to="/#research-models">Models (E1–E4)</Link>
                </li>
                <li>
                  <Link to="/#research-scope">Research Scope</Link>
                </li>
              </ul>
            </div>

            <div className="ts-footer-col">
              <h3 className="ts-footer-col-title">WORKSPACE</h3>
              <ul className="ts-footer-list">
                <li>
                  <Link to="/demo">Demo Mode</Link>
                </li>
                <li>
                  <Link to="/overview">Mission Control</Link>
                </li>
                <li>
                  <Link to="/runs">Experiment Runs</Link>
                </li>
                <li>
                  <Link to="/telemetry">Telemetry &amp; Scoring</Link>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
