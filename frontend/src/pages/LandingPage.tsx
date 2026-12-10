import { Link } from "react-router-dom";
import { LandingNavbar } from "../components/landing/LandingNavbar";
import { SiteFooter } from "../components/landing/SiteFooter";
import { SpacecraftHero } from "../components/landing/SpacecraftHero";
import { StarfieldCanvas } from "../components/landing/StarfieldCanvas";
import "../styles/landing.css";

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Telemetry Ingestion & Validation",
    summary:
      "Reads multi-channel NASA SMAP and MSL time-series arrays without modifying originals, checking 2D shapes, feature parity, and finite numeric values while splitting chronologically.",
  },
  {
    step: "02",
    title: "Train-Only Scaling & Windowing",
    summary:
      "Fits normalization parameters strictly on normal training data (TelemetryScaler) and slices sequences into fixed-length windows (default length 100, stride 10) without future leakage.",
  },
  {
    step: "03",
    title: "Scoring & Validation Thresholds",
    summary:
      "Computes anomaly scores on held-out windows and selects alert thresholds using validation data only (quantile, target_far, or mean_std)—never tuning on the final test set.",
  },
  {
    step: "04",
    title: "Alert Intervals & Channel Evidence",
    summary:
      "Maps overlapping window scores to timesteps via elementwise maximum, groups detections into [start_idx, end_idx] intervals, and surfaces contributing features where supported.",
  },
];

const MODEL_FAMILIES = [
  {
    stage: "E1",
    family: "Statistical Baselines",
    title: "Robust Z-Score & EWMA",
    classes: "RobustZScoreBaseline · EWMABaseline",
    role: "Interpretable reference detectors using training-fitted median/MAD scaling or exponentially weighted moving averages, with per-feature score contributions.",
    evidence: "Baseline reference carried forward for Phase 3 inference.",
  },
  {
    stage: "E2",
    family: "Classical ML",
    title: "Isolation Forest",
    classes: "IsolationForestBaseline",
    role: "Non-deep detector fitted on deterministic window summary features with fixed random_state reproducibility.",
    evidence: "Evaluated on SMAP-52 & MSL-26; no per-channel attribution.",
  },
  {
    stage: "E3",
    family: "Neural Reconstruction",
    title: "Compact Autoencoder",
    classes: "ReconstructionAutoencoder",
    role: "PyTorch autoencoder trained on normal windows that scores held-out telemetry by reconstruction error and retains per-feature error contributions.",
    evidence: "SMAP-52: 0.338 FA events/1k steps, 36/66 event recall (F1 0.223).",
  },
  {
    stage: "E4",
    family: "Neural Forecasting",
    title: "Causal 1D CNN Forecaster",
    classes: "ForecastingCNN",
    role: "Compact causal 1D convolutional network predicting future telemetry steps from prior context without future observation leakage.",
    evidence: "SMAP-52: 43/66 event recall (F1 0.234, 0.898 FA/1k); MSL-26: 24/34.",
  },
];

const PIPELINE_CELLS = [
  { code: "E1", label: "Z-Score & EWMA" },
  { code: "E2", label: "Isolation Forest" },
  { code: "E3", label: "Autoencoder" },
  { code: "E4", label: "1D CNN Forecaster" },
  { code: "DATA", label: "52 SMAP · 26 MSL" },
  { code: "API", label: "FastAPI /score" },
];

export function LandingPage() {
  return (
    <div className="ts-landing-root">
      <StarfieldCanvas />
      <div className="ts-landing-content">
        <LandingNavbar />

        <main>
          {/* Asymmetric Editorial Hero */}
          <section className="ts-hero" aria-labelledby="hero-heading">
            <div className="ts-container ts-hero-grid">
              <div className="ts-hero-copy">
                <p className="ts-kicker">NASA SMAP / MSL RESEARCH PROTOTYPE</p>
                <h1 id="hero-heading" className="ts-hero-title">
                  Detecting unusual behavior in spacecraft telemetry
                </h1>
                <p className="ts-hero-subtitle">
                  SatGuard analyzes spacecraft telemetry—time-ordered sensor and
                  command readings—to flag unusual temporal behavior against
                  validation-selected thresholds. Try Demo Mode to run a real
                  preconfigured analysis immediately without training models or
                  downloading datasets. Anomaly scores highlight unusual
                  patterns, not confirmed spacecraft failures.
                </p>

                <div className="ts-hero-actions">
                  <Link
                    to="/demo"
                    className="ts-split-btn ts-split-btn--accent"
                  >
                    <span className="ts-split-label">Try Demo</span>
                    <span
                      className="ts-split-arrow ts-split-arrow--dark"
                      aria-hidden="true"
                    >
                      →
                    </span>
                  </Link>
                  <Link
                    to="/overview"
                    className="ts-split-btn ts-split-btn--light"
                  >
                    <span className="ts-split-label">Enter Mission Control</span>
                    <span
                      className="ts-split-arrow ts-split-arrow--accent"
                      aria-hidden="true"
                    >
                      →
                    </span>
                  </Link>
                </div>
              </div>

              <div className="ts-hero-visual">
                <SpacecraftHero />
              </div>
            </div>
          </section>

          {/* Section 1: How It Works */}
          <section
            id="telemetry-primer"
            className="ts-band"
            aria-labelledby="how-it-works-heading"
          >
            <div className="ts-container">
              <div className="ts-band-header">
                <p className="ts-kicker">01 · HOW IT WORKS</p>
                <h2 id="how-it-works-heading" className="ts-band-title">
                  From raw sensor streams to inspectable anomaly intervals
                </h2>
                <p className="ts-band-subtitle">
                  Training, evaluation, and the FastAPI inference service share
                  the same preprocessing, windowing, and scoring pipeline so
                  held-out results remain consistent and leakage-free.
                </p>
              </div>

              <div className="ts-workflow-grid">
                {WORKFLOW_STEPS.map((item) => (
                  <article key={item.step} className="ts-workflow-cell">
                    <span className="ts-workflow-step">{item.step}</span>
                    <h3 className="ts-workflow-title">{item.title}</h3>
                    <p className="ts-workflow-copy">{item.summary}</p>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* Section 2: Models */}
          <section
            id="research-models"
            className="ts-band"
            aria-labelledby="models-heading"
          >
            <div className="ts-container">
              <div className="ts-band-header">
                <p className="ts-kicker">02 · MODELS</p>
                <h2 id="models-heading" className="ts-band-title">
                  Statistical baselines and compact neural detectors (E1–E4)
                </h2>
                <p className="ts-band-subtitle">
                  SatGuard builds complexity incrementally—evaluating simple
                  interpretable detectors alongside compact neural models under
                  the exact same split and event-level metrics.
                </p>
              </div>

              <div className="ts-models-grid">
                {MODEL_FAMILIES.map((model) => (
                  <article key={model.stage} className="ts-model-cell">
                    <div className="ts-model-top">
                      <span className="ts-model-stage">{model.stage}</span>
                      <span className="ts-model-family">{model.family}</span>
                    </div>
                    <h3 className="ts-model-title">{model.title}</h3>
                    <p className="ts-model-classes">{model.classes}</p>
                    <p className="ts-model-copy">{model.role}</p>
                    <p className="ts-model-evidence">
                      <span className="ts-status-dot" aria-hidden="true" />
                      <span>{model.evidence}</span>
                    </p>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* Section 3: Research Scope, Dataset & Integrity */}
          <section
            id="research-scope"
            className="ts-band"
            aria-labelledby="research-heading"
          >
            <div className="ts-container ts-editorial-grid">
              <div className="ts-editorial-col ts-editorial-col--left">
                <p className="ts-kicker">03 · RESEARCH SCOPE &amp; DATASET</p>
                <h2 id="research-heading" className="ts-editorial-heading">
                  NASA SMAP &amp; MSL benchmark evaluation
                </h2>
                <p className="ts-editorial-copy">
                  Evaluations use public NASA SMAP and MSL telemetry arrays
                  tracked via an immutable dataset manifest. Of{" "}
                  <code className="mono">53</code> included SMAP channels (
                  <code className="mono">P-2</code> and{" "}
                  <code className="mono">T-10</code> excluded for label
                  ambiguity), <code className="mono">52</code> are eligible for
                  window evaluation (<code className="mono">D-12</code> excluded
                  due to <code className="mono">val_len=63 &lt; 100</code>). On
                  MSL, <code className="mono">26/27</code> labeled channels are
                  eligible (<code className="mono">T-9</code> excluded).
                </p>
                <p className="ts-editorial-copy">
                  Headline F1 alone is insufficient for rare anomalies;
                  SatGuard reports precision, recall, event-level recall,
                  false-alarm events per 1k steps, and mean detection delay.
                </p>
              </div>

              <div className="ts-editorial-col ts-editorial-col--right">
                <p className="ts-kicker">VISUAL EPISTEMOLOGY &amp; LIMITATIONS</p>
                <h2 className="ts-editorial-heading">
                  Clear separation between detections and labels
                </h2>

                <div className="ts-epistemology" aria-label="Chart visual key">
                  <div className="ts-epi-row">
                    <span className="ts-epi-item">
                      <span className="ts-epi-swatch ts-epi-swatch--detection" />
                      Model Detection
                    </span>
                    <span className="ts-epi-item">
                      <span className="ts-epi-swatch ts-epi-swatch--threshold" />
                      Validation Threshold
                    </span>
                    <span className="ts-epi-item">
                      <span className="ts-epi-swatch ts-epi-swatch--truth" />
                      Ground Truth (Separate Track)
                    </span>
                  </div>
                </div>

                <div
                  className="ts-disclaimer"
                  role="note"
                  aria-label="Research prototype disclaimer"
                >
                  <strong>Research Prototype Disclaimer:</strong> SatGuard is{" "}
                  <strong>not flight-qualified</strong> and is not suitable for
                  operational spacecraft monitoring. An anomaly score indicates
                  unusual temporal behavior—it does not establish a physical
                  fault or diagnose root cause.
                </div>

                <p className="ts-attribution-note">
                  Spacecraft 3D visualization uses the public-domain{" "}
                  <code className="mono">SMAP</code> spacecraft model courtesy
                  of NASA/JPL-Caltech, presented for research illustration
                  without NASA endorsement.
                </p>
              </div>
            </div>
          </section>

          {/* Bottom Bordered Architectural Strip */}
          <section className="ts-strip-band" aria-label="System components">
            <div className="ts-container">
              <div className="ts-strip-grid">
                {PIPELINE_CELLS.map((cell) => (
                  <div key={cell.code} className="ts-strip-cell">
                    <span className="ts-strip-code">{cell.code}</span>
                    <span className="ts-strip-label">{cell.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </main>

        <SiteFooter />
      </div>
    </div>
  );
}
