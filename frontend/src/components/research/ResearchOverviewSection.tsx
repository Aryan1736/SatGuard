import { Panel, StateNotice } from "../ui";

interface ResearchOverviewSectionProps {
  discoveredRunsCount: number;
  apiConnected: boolean;
}

export function ResearchOverviewSection({
  discoveredRunsCount,
  apiConnected,
}: ResearchOverviewSectionProps) {
  return (
    <Panel
      title="Research Overview"
      subtitle="Methodology, supported benchmarks, implemented model families, and evaluation scope."
      ariaLabelledBy="research-overview-heading"
    >
      <div className="research-overview-grid">
        <div className="research-overview-cell">
          <span className="ov-kv-label">Evaluation Scope</span>
          <span className="ov-summary-value">SMAP &amp; MSL</span>
          <span className="ov-summary-meta">
            52 SMAP channels (419,699 test steps, 66 events) and 26 MSL channels
            (72,633 test steps, 34 events) evaluated separately.
          </span>
        </div>

        <div className="research-overview-cell">
          <span className="ov-kv-label">Implemented Models</span>
          <span className="ov-summary-value">5 Families</span>
          <span className="ov-summary-meta">
            Robust Z-Score, Causal EWMA, Isolation Forest, Reconstruction
            Autoencoder, and Causal 1D CNN Forecaster.
          </span>
        </div>

        <div className="research-overview-cell">
          <span className="ov-kv-label">Evaluation Protocol</span>
          <span className="ov-summary-value">Leakage-Free Split</span>
          <span className="ov-summary-meta">
            Train-only scaler fit, chronological 80/20 train/validation split,
            validation-only thresholding, untouched held-out test split.
          </span>
        </div>

        <div className="research-overview-cell">
          <span className="ov-kv-label">Discovered Runs</span>
          <span className="ov-summary-value mono">
            {apiConnected ? String(discoveredRunsCount) : "Offline"}
          </span>
          <span className="ov-summary-meta">
            Detailed markdown reports are archived under{" "}
            <code className="mono">docs/research/reports/</code>.
          </span>
        </div>
      </div>

      <div style={{ marginTop: "var(--space-3)" }}>
        <StateNotice
          tone="neutral"
          title="Research Prototype Boundaries"
          message="SatGuard is a research prototype, not a flight-qualified monitoring system. Anomaly scores measure deviation from learned normal patterns rather than failure probability or physical fault root cause. Cross-dataset metrics (SMAP vs. MSL) are never pooled into a single ranking."
        />
      </div>
    </Panel>
  );
}
