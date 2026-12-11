import { StateNotice } from "../ui";

interface ResearchOverviewSectionProps {
  discoveredRunsCount: number;
  apiConnected: boolean;
  runsLoading: boolean;
}

export function ResearchOverviewSection({
  discoveredRunsCount,
  apiConnected,
  runsLoading,
}: ResearchOverviewSectionProps) {
  const runsValue = runsLoading
    ? "…"
    : apiConnected
      ? String(discoveredRunsCount)
      : "Offline";

  return (
    <section
      className="research-section"
      aria-labelledby="research-at-a-glance-heading"
    >
      <div className="research-section-header">
        <h2 id="research-at-a-glance-heading" className="research-section-title">
          Research at a Glance
        </h2>
        <p className="research-section-subtitle">
          Evaluating statistical, classical ML, and compact PyTorch detectors on
          held-out NASA spacecraft telemetry under a leakage-free chronological
          protocol.
        </p>
      </div>

      <div className="research-kpi-grid">
        <div className="research-kpi-card">
          <span className="research-kpi-label">Implemented Model Families</span>
          <span className="research-kpi-value mono">5</span>
          <span className="research-kpi-meta">
            E1, E1-EWMA, E2, E3 &amp; E4
          </span>
        </div>

        <div className="research-kpi-card">
          <span className="research-kpi-label">Benchmark Datasets</span>
          <span className="research-kpi-value mono">2</span>
          <span className="research-kpi-meta">
            NASA SMAP &amp; MSL (evaluated separately)
          </span>
        </div>

        <div className="research-kpi-card">
          <span className="research-kpi-label">Evaluated Benchmark Channels</span>
          <span className="research-kpi-value mono">78</span>
          <span className="research-kpi-meta">
            52 SMAP + 26 MSL eligible channels
          </span>
        </div>

        <div className="research-kpi-card">
          <span className="research-kpi-label">Recorded Experiment Runs</span>
          <span className="research-kpi-value mono">{runsValue}</span>
          <span className="research-kpi-meta">
            {apiConnected
              ? "Discovered in workspace run catalog"
              : "Connect backend to inspect saved runs"}
          </span>
        </div>
      </div>

      <p className="research-objective-note">
        <strong>Research Objective:</strong> Measure how well unsupervised
        detectors trained on historical normal telemetry generalize to unseen
        anomalous intervals across spacecraft missions without threshold
        leakage or post-hoc label tuning.
      </p>

      <StateNotice
        tone="neutral"
        title="Research Prototype Boundaries"
        message="SatGuard is a research prototype, not a flight-qualified monitoring system. Anomaly scores measure deviation from learned normal patterns rather than failure probability or physical fault root cause. Cross-dataset metrics (SMAP vs. MSL) are never pooled into a single ranking."
      />
    </section>
  );
}
