import { useState } from "react";
import { Link } from "react-router-dom";
import { SpacecraftHero } from "../components/landing/SpacecraftHero";
import "../styles/landing.css";

const PROBLEM_CARDS = [
  {
    code: "01 · CHALLENGE",
    label: "PROBLEM",
    copy: "Spacecraft constantly send information about their sensors and systems. These readings change over time, and unusual patterns can be difficult to identify manually.",
  },
  {
    code: "02 · APPROACH",
    label: "SOLUTION",
    copy: "SatGuard analyzes these readings, learns patterns from historical data and highlights periods that look unusual.",
  },
  {
    code: "03 · RESULT",
    label: "VALUE",
    copy: "Researchers can inspect flagged periods, examine contributing sensor channels and understand where further investigation may be useful.",
  },
];

type WorkflowIconId = "collect" | "learn" | "detect" | "investigate";

const WORKFLOW_STEPS: Array<{
  step: string;
  icon: WorkflowIconId;
  title: string;
  summary: string;
}> = [
  {
    step: "01",
    icon: "collect",
    title: "Collect spacecraft data",
    summary:
      "SatGuard works with time-based readings collected from spacecraft sensors.",
  },
  {
    step: "02",
    icon: "learn",
    title: "Learn normal patterns",
    summary:
      "Machine learning models learn patterns from historical telemetry.",
  },
  {
    step: "03",
    icon: "detect",
    title: "Detect unusual behavior",
    summary:
      "The system identifies readings and time periods that differ from learned patterns.",
  },
  {
    step: "04",
    icon: "investigate",
    title: "Investigate the results",
    summary:
      "Explore flagged intervals, anomaly scores and contributing sensor channels.",
  },
];

function renderWorkflowIcon(icon: WorkflowIconId) {
  switch (icon) {
    case "collect":
      return (
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <rect x="2.5" y="4" width="15" height="3.5" stroke="currentColor" strokeWidth="1.4" />
          <rect x="2.5" y="9.5" width="15" height="3.5" stroke="currentColor" strokeWidth="1.4" />
          <line x1="5" y1="15.5" x2="15" y2="15.5" stroke="#F25C38" strokeWidth="1.4" />
        </svg>
      );
    case "learn":
      return (
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <polyline
            points="2,13 6,13 8,7 11.5,14.5 14,9.5 18,9.5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="14" cy="9.5" r="2" fill="#F25C38" />
        </svg>
      );
    case "detect":
      return (
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <line x1="2.5" y1="12" x2="17.5" y2="12" stroke="#F59E0B" strokeWidth="1.3" strokeDasharray="2.5 2" />
          <polyline
            points="2.5,14.5 6.5,14 9,5.5 12,14 17.5,14.5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "investigate":
      return (
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <rect x="3" y="10" width="3" height="6.5" stroke="currentColor" strokeWidth="1.3" />
          <rect x="8.5" y="4" width="3" height="12.5" stroke="#F25C38" strokeWidth="1.3" />
          <rect x="14" y="7.5" width="3" height="9" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      );
  }
}

const MODEL_FAMILIES = [
  {
    stage: "E1",
    family: "Statistical Baselines",
    title: "Statistical Anomaly Detection",
    description:
      "Identifies readings that behave differently from typical historical patterns using statistical techniques.",
    technicalTags: ["Robust Z-Score", "EWMA", "Training-fitted scaling"],
    classes: "RobustZScoreBaseline · EWMABaseline",
    evidence: "Baseline reference with per-feature score contributions.",
  },
  {
    stage: "E2",
    family: "Isolation Forest",
    title: "Finding Unusual Patterns",
    description:
      "Identifies unusual combinations of telemetry measurements using a classical machine learning approach.",
    technicalTags: [
      "Isolation Forest",
      "Window-based features",
      "Deterministic configuration",
    ],
    classes: "IsolationForestBaseline",
    evidence: "Evaluated on SMAP-52 & MSL-26; no per-channel attribution.",
  },
  {
    stage: "E3",
    family: "Reconstruction Autoencoder",
    title: "Learning Normal Behavior",
    description:
      "Learns to reconstruct familiar telemetry patterns and uses reconstruction differences to identify unusual behavior.",
    technicalTags: [
      "PyTorch",
      "Reconstruction error",
      "Per-feature contributions",
    ],
    classes: "ReconstructionAutoencoder",
    evidence: "SMAP-52: 0.338 FA events/1k steps, 36/66 event recall (F1 0.223).",
  },
  {
    stage: "E4",
    family: "Forecasting CNN",
    title: "Predicting Telemetry Patterns",
    description:
      "Predicts upcoming telemetry readings from previous observations and flags unusually large prediction errors.",
    technicalTags: [
      "Causal 1D CNN",
      "Forecasting error",
      "Temporal context",
    ],
    classes: "ForecastingCNN",
    evidence: "SMAP-52: 43/66 event recall (F1 0.234, 0.898 FA/1k); MSL-26: 24/34.",
  },
];

const EVALUATION_METRICS = [
  {
    name: "Precision",
    summary: "Share of flagged detections that correspond to labeled anomalies.",
  },
  {
    name: "Recall",
    summary: "Share of labeled anomalous timesteps successfully detected.",
  },
  {
    name: "F1 Score",
    summary: "Harmonic balance between precision and recall.",
  },
  {
    name: "False Alarms",
    summary: "False-alarm events per 1,000 timesteps on held-out sequences.",
  },
  {
    name: "Detection Delay",
    summary: "Steps elapsed between anomaly onset and first detection.",
  },
  {
    name: "Event-Level Detection",
    summary: "Fraction of distinct anomaly intervals caught as whole events.",
  },
];

export function LandingPage() {
  const [pipelineOpen, setPipelineOpen] = useState(false);
  const [expandedModels, setExpandedModels] = useState<Record<string, boolean>>({});

  const toggleModel = (stage: string) => {
    setExpandedModels((prev) => ({ ...prev, [stage]: !prev[stage] }));
  };

  return (
    <>
      {/* Hero Section */}
      <section className="ts-hero" aria-labelledby="hero-heading">
        <div className="ts-container ts-hero-grid">
          <div className="ts-hero-copy">
            <p className="ts-kicker">SPACECRAFT TELEMETRY MONITORING</p>
            <h1 id="hero-heading" className="ts-hero-title">
              Making spacecraft data easier to understand.
            </h1>
            <p className="ts-hero-lead">
              Find unusual patterns in spacecraft sensor readings with
              AI-powered anomaly detection.
            </p>
            <p className="ts-hero-subtitle">
              SatGuard analyzes historical spacecraft telemetry, highlights
              unusual behavior and helps researchers investigate when and where
              it happened.
            </p>

            <div className="ts-hero-actions">
              <Link to="/demo" className="ts-split-btn ts-split-btn--accent">
                <span className="ts-split-label">TRY INTERACTIVE DEMO</span>
                <span
                  className="ts-split-arrow ts-split-arrow--dark"
                  aria-hidden="true"
                >
                  →
                </span>
              </Link>
              <Link to="/overview" className="ts-split-btn ts-split-btn--light">
                <span className="ts-split-label">EXPLORE THE PLATFORM</span>
                <span
                  className="ts-split-arrow ts-split-arrow--accent"
                  aria-hidden="true"
                >
                  →
                </span>
              </Link>
            </div>

            <p className="ts-hero-context">
              Research prototype · NASA SMAP / MSL benchmark data
            </p>
          </div>

          <div className="ts-hero-visual">
            <SpacecraftHero />
          </div>
        </div>
      </section>

      {/* What Is SatGuard? */}
      <section
        id="what-is-satguard"
        className="ts-band"
        aria-labelledby="what-is-heading"
      >
        <div className="ts-container">
          <div className="ts-band-header">
            <p className="ts-kicker">01 · WHAT IS SATGUARD</p>
            <h2 id="what-is-heading" className="ts-band-title">
              What happens when spacecraft data becomes difficult to interpret?
            </h2>
          </div>

          <div className="ts-problem-grid">
            {PROBLEM_CARDS.map((card) => (
              <article key={card.label} className="ts-problem-cell">
                <div className="ts-problem-head">
                  <span className="ts-workflow-step">{card.code}</span>
                  <span className="ts-problem-badge">{card.label}</span>
                </div>
                <p className="ts-problem-copy">{card.copy}</p>
              </article>
            ))}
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
            <p className="ts-kicker">02 · HOW IT WORKS</p>
            <h2 id="how-it-works-heading" className="ts-band-title">
              From raw sensor streams to inspectable anomaly intervals
            </h2>
            <p className="ts-band-subtitle">
              A consistent four-step workflow turns time-ordered spacecraft
              telemetry into clear, reviewable detections.
            </p>
          </div>

          <div className="ts-workflow-grid">
            {WORKFLOW_STEPS.map((item) => (
              <article key={item.step} className="ts-workflow-cell">
                <div className="ts-workflow-top">
                  <span className="ts-workflow-step">{item.step}</span>
                  <span className="ts-workflow-icon">
                    {renderWorkflowIcon(item.icon)}
                  </span>
                </div>
                <h3 className="ts-workflow-title">{item.title}</h3>
                <p className="ts-workflow-copy">{item.summary}</p>
              </article>
            ))}
          </div>

          <div className="ts-disclosure">
            <button
              type="button"
              className="ts-disclosure-trigger"
              aria-expanded={pipelineOpen}
              aria-controls="technical-pipeline-panel"
              onClick={() => setPipelineOpen((open) => !open)}
            >
              <span className="ts-disclosure-leading">
                <span className="ts-disclosure-indicator" aria-hidden="true" />
                <span className="ts-disclosure-labels">
                  <span className="ts-disclosure-title">
                    Technical pipeline
                  </span>
                  <span className="ts-disclosure-subtitle">
                    Preprocessing, windowing &amp; validation
                  </span>
                </span>
              </span>
              <svg
                className={`ts-disclosure-chevron${pipelineOpen ? " is-open" : ""}`}
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <polyline
                  points="4,6 8,10 12,6"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            <div
              id="technical-pipeline-panel"
              className={`ts-disclosure-collapse${pipelineOpen ? " is-open" : ""}`}
              aria-hidden={!pipelineOpen}
            >
              <div className="ts-disclosure-collapse-inner">
                <div className="ts-disclosure-body">
                  <p>
                    SatGuard reads multi-channel NASA SMAP and MSL arrays without
                    modifying originals, fits{" "}
                    <code className="mono">TelemetryScaler</code> strictly on
                    normal training splits, slices sequences into fixed sliding
                    windows (default length 100, stride 10) without future
                    leakage, calibrates thresholds on validation splits only (
                    <code className="mono">quantile</code>,{" "}
                    <code className="mono">target_far</code>, or{" "}
                    <code className="mono">mean_std</code>), and groups
                    contiguous detections into{" "}
                    <code className="mono">[start_idx, end_idx]</code> intervals
                    with per-channel evidence where supported.
                  </p>
                </div>
              </div>
            </div>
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
            <p className="ts-kicker">03 · MODELS</p>
            <h2 id="models-heading" className="ts-band-title">
              Four anomaly-detection approaches evaluated side by side (E1–E4)
            </h2>
            <p className="ts-band-subtitle">
              SatGuard compares interpretable statistical baselines with compact
              neural models under the exact same data splits and evaluation
              metrics.
            </p>
          </div>

          <div className="ts-models-grid">
            {MODEL_FAMILIES.map((model) => {
              const isExpanded = Boolean(expandedModels[model.stage]);
              const panelId = `model-details-${model.stage}`;
              return (
                <article key={model.stage} className="ts-model-cell">
                  <div className="ts-model-top">
                    <span className="ts-model-stage">{model.stage}</span>
                    <span className="ts-model-family">{model.family}</span>
                  </div>
                  <h3 className="ts-model-title">{model.title}</h3>
                  <p className="ts-model-copy">{model.description}</p>

                  <div className="ts-model-details">
                    <button
                      type="button"
                      className="ts-model-details-trigger"
                      aria-expanded={isExpanded}
                      aria-controls={panelId}
                      onClick={() => toggleModel(model.stage)}
                    >
                      <span>Technical details</span>
                      <svg
                        className={`ts-disclosure-chevron${isExpanded ? " is-open" : ""}`}
                        width="14"
                        height="14"
                        viewBox="0 0 16 16"
                        fill="none"
                        aria-hidden="true"
                      >
                        <polyline
                          points="4,6 8,10 12,6"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>

                    {isExpanded ? (
                      <div id={panelId} className="ts-model-details-body">
                        <div className="ts-model-tags">
                          {model.technicalTags.map((tag) => (
                            <span key={tag} className="ts-model-tag">
                              {tag}
                            </span>
                          ))}
                        </div>
                        <p className="ts-model-classes">{model.classes}</p>
                        <p className="ts-model-evidence">
                          <span className="ts-status-dot" aria-hidden="true" />
                          <span>{model.evidence}</span>
                        </p>
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 3: Research Scope & Dataset */}
      <section
        id="research-scope"
        className="ts-band"
        aria-labelledby="research-heading"
      >
        <div className="ts-container ts-editorial-grid">
          <div className="ts-editorial-col ts-editorial-col--left">
            <p className="ts-kicker">04 · RESEARCH &amp; DATASET</p>
            <h2 id="research-heading" className="ts-editorial-heading">
              Built and evaluated using real spacecraft telemetry.
            </h2>
            <p className="ts-editorial-copy">
              SatGuard uses publicly available NASA SMAP and MSL telemetry
              benchmarks to evaluate how different anomaly-detection approaches
              identify unusual behavior in spacecraft sensor data.
            </p>
            <ul className="ts-research-points">
              <li>
                <strong>Public benchmark datasets:</strong> Tracked via an
                immutable manifest covering <code className="mono">52</code>{" "}
                eligible SMAP channels (<code className="mono">P-2</code>,{" "}
                <code className="mono">T-10</code>, and{" "}
                <code className="mono">D-12</code> excluded) and{" "}
                <code className="mono">26/27</code> MSL channels (
                <code className="mono">T-9</code> excluded).
              </li>
              <li>
                <strong>Multiple model families:</strong> Evaluates statistical
                baselines, classical ML, and compact PyTorch detectors on the
                same benchmark sequences.
              </li>
              <li>
                <strong>Leakage-free splits:</strong> Training, validation, and
                held-out test splits are separated chronologically, with
                thresholds tuned on validation data only.
              </li>
              <li>
                <strong>Beyond accuracy alone:</strong> Rare anomalies require
                event-level recall, false-alarm rate, and detection delay
                alongside precision and F1.
              </li>
            </ul>
          </div>

          <div className="ts-editorial-col ts-editorial-col--right">
            <p className="ts-kicker">EVALUATION METHODOLOGY &amp; INTEGRITY</p>
            <h2 className="ts-editorial-heading">
              Clear metrics and honest separation of detections from labels
            </h2>

            <div className="ts-metrics-grid" aria-label="Research evaluation metrics">
              {EVALUATION_METRICS.map((metric) => (
                <div key={metric.name} className="ts-metric-cell">
                  <span className="ts-metric-name">{metric.name}</span>
                  <span className="ts-metric-desc">{metric.summary}</span>
                </div>
              ))}
            </div>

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
              <strong>Research Prototype Disclaimer:</strong> SatGuard is a
              research prototype, not a flight-qualified monitoring system. An
              anomaly indicates unusual behavior; it does not confirm a
              spacecraft fault or diagnose its physical cause.
            </div>

            <p className="ts-attribution-note">
              Spacecraft 3D visualization uses the public-domain{" "}
              <code className="mono">SMAP</code> spacecraft model courtesy of
              NASA/JPL-Caltech, presented for research illustration without NASA
              endorsement.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
