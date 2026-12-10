import { useState } from "react";

export interface OnboardingStep {
  id: string;
  number: string;
  title: string;
  plainLanguage: string;
  technicalNote: string;
}

export const ONBOARDING_STEPS: OnboardingStep[] = [
  {
    id: "telemetry",
    number: "01",
    title: "Telemetry Data",
    plainLanguage:
      "Spacecraft send back streams of sensor readings and command flags over time. In this demo, each step contains multiple measurements recorded together.",
    technicalNote:
      "2D array of shape [n_timesteps, n_features] scaled with train-only TelemetryScaler parameters and sliced into overlapping sliding windows (default length 100, stride 10).",
  },
  {
    id: "scores",
    number: "02",
    title: "Anomaly Scores",
    plainLanguage:
      "SatGuard compares each window of incoming telemetry against normal patterns learned from past data. Higher scores mean the pattern looks more unusual—not that a physical failure is proven.",
    technicalNote:
      "Window-level detector scores are mapped to individual timesteps via elementwise maximum across overlapping windows.",
  },
  {
    id: "thresholds",
    number: "03",
    title: "Detection Thresholds",
    plainLanguage:
      "A threshold is the cutoff line drawn on the score chart. Anything above the amber dashed line is flagged as unusual behavior.",
    technicalNote:
      "Thresholds are calibrated strictly on held-out validation splits (e.g., quantile=0.99), never tuned on the final test sequence.",
  },
  {
    id: "intervals",
    number: "04",
    title: "Detected Intervals",
    plainLanguage:
      "Adjacent flagged timesteps are grouped into start-to-end time ranges called intervals, so you can inspect whole events instead of single noisy spikes.",
    technicalNote:
      "Contiguous above-threshold timesteps are merged into inclusive [start_idx, end_idx] intervals with configurable merge_gap_steps and min_interval_steps.",
  },
  {
    id: "evidence",
    number: "05",
    title: "Investigation Evidence",
    plainLanguage:
      "Selecting any detected interval asks the backend which sensor channels contributed most to the high score, alongside surrounding telemetry context.",
    technicalNote:
      "POST /investigate returns ranked per-feature attributions (where supported by the model) and evaluation-only ground-truth overlap if benchmark labels exist.",
  },
];

interface GuidedOnboardingProps {
  isOpen: boolean;
  onDismiss: () => void;
  onReopen: () => void;
}

export function GuidedOnboarding({
  isOpen,
  onDismiss,
  onReopen,
}: GuidedOnboardingProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [showTechnical, setShowTechnical] = useState(false);

  if (!isOpen) {
    return (
      <div className="demo-guide-collapsed">
        <span className="demo-guide-collapsed-text">
          New to spacecraft telemetry anomaly detection?
        </span>
        <button
          type="button"
          className="btn btn--sm"
          onClick={onReopen}
        >
          Show Guide (5 Concepts)
        </button>
      </div>
    );
  }

  const step = ONBOARDING_STEPS[activeIndex] ?? ONBOARDING_STEPS[0];

  return (
    <section
      className="demo-guide-card"
      aria-label="First-time guided onboarding"
    >
      <div className="demo-guide-header">
        <div>
          <p className="ts-kicker">FIRST-TIME GUIDE · {step.number} / 05</p>
          <h2 className="demo-guide-title">How to read a SatGuard analysis</h2>
        </div>

        <div className="demo-guide-header-actions">
          <button
            type="button"
            className="btn btn--sm"
            aria-pressed={showTechnical}
            onClick={() => setShowTechnical((prev) => !prev)}
          >
            {showTechnical ? "Hide technical note" : "Show technical note"}
          </button>
          <button
            type="button"
            className="btn btn--sm"
            onClick={onDismiss}
          >
            Skip guide
          </button>
        </div>
      </div>

      <div className="demo-guide-tabs" role="tablist" aria-label="Onboarding concepts">
        {ONBOARDING_STEPS.map((item, idx) => {
          const isActive = idx === activeIndex;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`demo-guide-tab${isActive ? " demo-guide-tab--active" : ""}`}
              onClick={() => setActiveIndex(idx)}
            >
              <span className="mono">{item.number}</span>
              <span>{item.title}</span>
            </button>
          );
        })}
      </div>

      <div className="demo-guide-body" role="tabpanel">
        <h3 className="demo-guide-step-title">{step.title}</h3>
        <p className="demo-guide-plain">{step.plainLanguage}</p>
        {showTechnical ? (
          <p className="demo-guide-tech">
            <span className="mono demo-guide-tech-label">Technical note: </span>
            {step.technicalNote}
          </p>
        ) : null}
      </div>

      <div className="demo-guide-footer">
        <button
          type="button"
          className="btn btn--sm"
          disabled={activeIndex === 0}
          onClick={() => setActiveIndex((idx) => Math.max(0, idx - 1))}
        >
          Previous
        </button>
        {activeIndex < ONBOARDING_STEPS.length - 1 ? (
          <button
            type="button"
            className="btn btn--sm btn--primary"
            onClick={() =>
              setActiveIndex((idx) =>
                Math.min(ONBOARDING_STEPS.length - 1, idx + 1)
              )
            }
          >
            Next concept
          </button>
        ) : (
          <button
            type="button"
            className="btn btn--sm btn--primary"
            onClick={onDismiss}
          >
            Got it
          </button>
        )}
      </div>
    </section>
  );
}
