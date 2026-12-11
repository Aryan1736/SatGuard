import { useState } from "react";
import { Button } from "../ui";

export function ResearchModePanel() {
  const [expanded, setExpanded] = useState(false);

  return (
    <section
      className="research-section"
      aria-labelledby="research-methodology-heading"
    >
      <div className="research-card-surface">
        <div className="research-methodology-header">
          <div>
            <h2
              id="research-methodology-heading"
              className="research-section-title"
            >
              Research Methodology &amp; Caveats
            </h2>
            <p className="research-section-subtitle">
              Chronological splitting, train-only scaling, validation-only
              thresholding, event-matching rules, and prototype boundaries.
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            aria-controls="research-mode-details"
          >
            {expanded
              ? "Hide Technical Methodology"
              : "Show Technical Methodology"}
          </Button>
        </div>

        {expanded ? (
          <div id="research-mode-details" className="research-methodology-grid">
            <div className="research-methodology-item">
              <h3>1. Train / Validation / Test Split Policy</h3>
              <p>
                Training data is never used as evaluation data. Each
                channel&apos;s <code className="mono">train/</code> sequence is
                split chronologically: the first 80% (
                <code className="mono">train_fit</code>) fits models and
                scalers, the final 20% tail (<code className="mono">val</code>)
                selects unsupervised thresholds, and{" "}
                <code className="mono">test/</code> remains untouched until
                final evaluation.
              </p>
            </div>

            <div className="research-methodology-item">
              <h3>2. Scaler Fitting &amp; Zero-Variance Fallback</h3>
              <p>
                <code className="mono">TelemetryScaler</code> is fitted on{" "}
                <code className="mono">train_fit</code> only. Zero-variance
                features (such as constant binary command flags or the 12 SMAP
                channels with <code className="mono">std(train[:, 0]) == 0</code>
                ) use an effective standard deviation of{" "}
                <code className="mono">1.0</code>.
              </p>
            </div>

            <div className="research-methodology-item">
              <h3>3. Input Dimensions &amp; Windowing</h3>
              <p>
                Default benchmark runs use{" "}
                <code className="mono">window_length=100</code>,{" "}
                <code className="mono">stride=10</code>, and the{" "}
                <code className="mono">overlap_any</code> label rule, preserving
                source sample indices. Short channels whose validation tail is
                shorter than 100 steps (<code className="mono">D-12</code> in
                SMAP; <code className="mono">T-9</code> in MSL) are explicitly
                excluded.
              </p>
            </div>

            <div className="research-methodology-item">
              <h3>4. Unsupervised Validation Thresholding</h3>
              <p>
                Default runs select thresholds from validation scores using the{" "}
                <code className="mono">0.99</code> quantile without inspecting
                test scores or test labels. Test data must remain untouched by
                threshold tuning.
              </p>
            </div>

            <div className="research-methodology-item">
              <h3>5. Pointwise vs. Event-Based Metrics</h3>
              <p>
                Pointwise Precision/Recall/F1 and Event-Based Precision/Recall
                measure different behaviors. Flagging a 100-step window marks
                all covered timesteps anomalous, inflating timestep false-alarm
                rate even when event recall is moderate. Point-adjusted (PA)
                metrics and ROC-AUC/PR-AUC are not computed.
              </p>
            </div>

            <div className="research-methodology-item">
              <h3>6. Score Interpretation &amp; Comparability</h3>
              <p>
                Anomaly scores are not failure probabilities, and channel
                contributions do not diagnose physical fault root causes.
                Results across SMAP (<code className="mono">D=25</code>) and MSL
                (<code className="mono">D=55</code>) or across different{" "}
                <code className="mono">time_agg</code> settings are not directly
                interchangeable.
              </p>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
