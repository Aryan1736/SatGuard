import { useState } from "react";
import type { TelemetryMode, TelemetrySourceKind } from "../../hooks/useTelemetryScoring";

interface AdvancedOptionsProps {
  mode: TelemetryMode;
  onChangeMode: (mode: TelemetryMode) => void;
  telemetrySource: TelemetrySourceKind;
  mergeGapSteps: number;
  onChangeMergeGap: (value: number) => void;
  minIntervalSteps: number;
  onChangeMinInterval: (value: number) => void;
  contextBeforeSteps: number;
  onChangeContextBefore: (value: number) => void;
  contextAfterSteps: number;
  onChangeContextAfter: (value: number) => void;
  topKChannels: number;
  onChangeTopK: (value: number) => void;
  includeGroundTruth: boolean;
  onChangeIncludeGroundTruth: (value: boolean) => void;
}

export function AdvancedOptions({
  mode,
  onChangeMode,
  telemetrySource,
  mergeGapSteps,
  onChangeMergeGap,
  minIntervalSteps,
  onChangeMinInterval,
  contextBeforeSteps,
  onChangeContextBefore,
  contextAfterSteps,
  onChangeContextAfter,
  topKChannels,
  onChangeTopK,
  includeGroundTruth,
  onChangeIncludeGroundTruth,
}: AdvancedOptionsProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="wf-advanced-wrap">
      <div className="wf-advanced-header">
        <button
          type="button"
          className="btn btn--sm"
          aria-expanded={open}
          aria-controls="telemetry-advanced-options"
          onClick={() => setOpen((prev) => !prev)}
        >
          {open ? "Hide Advanced Options" : "Advanced Options"}
        </button>
        <span className="muted-note">
          Optional interval post-processing, investigation context, and run comparison
          settings.
        </span>
      </div>

      {open ? (
        <div id="telemetry-advanced-options" className="wf-advanced-body">
          <div className="controls-grid">
            <div className="field">
              <label htmlFor="merge-gap-input" className="field-label">
                Merge Gap Steps (&ge; 0)
              </label>
              <input
                id="merge-gap-input"
                type="number"
                min={0}
                step={1}
                className="field-input mono"
                value={mergeGapSteps}
                onChange={(event) =>
                  onChangeMergeGap(Math.max(0, Number(event.target.value) || 0))
                }
              />
              <span className="wf-helper-text">
                Combine flagged windows separated by at most this many normal steps.
              </span>
            </div>

            <div className="field">
              <label htmlFor="min-interval-input" className="field-label">
                Min Interval Steps (&ge; 1)
              </label>
              <input
                id="min-interval-input"
                type="number"
                min={1}
                step={1}
                className="field-input mono"
                value={minIntervalSteps}
                onChange={(event) =>
                  onChangeMinInterval(Math.max(1, Number(event.target.value) || 1))
                }
              />
              <span className="wf-helper-text">
                Filter out brief anomalous spikes shorter than this step count.
              </span>
            </div>

            <div className="field">
              <label htmlFor="adv-context-before" className="field-label">
                Context Before (steps)
              </label>
              <input
                id="adv-context-before"
                type="number"
                min={0}
                step={10}
                className="field-input mono"
                value={contextBeforeSteps}
                onChange={(event) =>
                  onChangeContextBefore(Math.max(0, Number(event.target.value) || 0))
                }
              />
              <span className="wf-helper-text">
                Pre-interval baseline steps included in investigation plots.
              </span>
            </div>

            <div className="field">
              <label htmlFor="adv-context-after" className="field-label">
                Context After (steps)
              </label>
              <input
                id="adv-context-after"
                type="number"
                min={0}
                step={10}
                className="field-input mono"
                value={contextAfterSteps}
                onChange={(event) =>
                  onChangeContextAfter(Math.max(0, Number(event.target.value) || 0))
                }
              />
              <span className="wf-helper-text">
                Post-interval recovery steps included in investigation plots.
              </span>
            </div>

            <div className="field">
              <label htmlFor="adv-top-k" className="field-label">
                Top-K Contributing Features
              </label>
              <input
                id="adv-top-k"
                type="number"
                min={1}
                step={1}
                className="field-input mono"
                value={topKChannels}
                onChange={(event) =>
                  onChangeTopK(Math.max(1, Number(event.target.value) || 1))
                }
              />
              <span className="wf-helper-text">
                Maximum feature contributions ranked in interval investigation reports.
              </span>
            </div>
          </div>

          <div className="wf-advanced-footer">
            <div className="mode-toggle-group" role="group" aria-label="Comparison mode">
              <button
                type="button"
                className={`btn btn--sm${mode === "single" ? " btn--active" : ""}`}
                aria-pressed={mode === "single"}
                onClick={() => onChangeMode("single")}
              >
                Single Run
              </button>
              <button
                type="button"
                className={`btn btn--sm${mode === "compare" ? " btn--active" : ""}`}
                aria-pressed={mode === "compare"}
                onClick={() => onChangeMode("compare")}
              >
                Compare Two Runs
              </button>
            </div>

            {telemetrySource === "dataset" ? (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={includeGroundTruth}
                  onChange={(event) =>
                    onChangeIncludeGroundTruth(event.target.checked)
                  }
                />
                Include reference ground-truth overlap in investigation
              </label>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
