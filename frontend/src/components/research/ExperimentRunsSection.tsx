import type { RunMetadataResponse } from "../../api/types";
import { LinkButton, StateNotice } from "../ui";

interface ExperimentRunsSectionProps {
  runs: RunMetadataResponse[];
  loading: boolean;
  errorMessage: string | null;
  onRetry?: () => void;
}

export function ExperimentRunsSection({
  runs,
  loading,
  errorMessage,
  onRetry,
}: ExperimentRunsSectionProps) {
  return (
    <section
      className="research-section"
      aria-labelledby="experiment-runs-summary-heading"
    >
      {errorMessage ? (
        <StateNotice
          tone="error"
          title="Backend Run Catalog Unavailable"
          message={errorMessage}
          actionLabel={onRetry ? "Retry" : undefined}
          onAction={onRetry}
        />
      ) : loading ? (
        <StateNotice
          tone="neutral"
          title="Loading Recorded Experiments"
          message="Checking saved experiment runs in the workspace..."
        />
      ) : runs.length === 0 ? (
        <StateNotice
          tone="warn"
          title="No Experiment Runs Found"
          message="No saved experiment runs were discovered under the configured runs directory."
        />
      ) : (
        <div className="research-runs-banner">
          <div className="research-runs-banner-copy">
            <h2
              id="experiment-runs-summary-heading"
              className="research-runs-banner-title"
            >
              {runs.length} Recorded Experiment{" "}
              {runs.length === 1 ? "Run" : "Runs"} Available
            </h2>
            <p className="research-runs-banner-desc">
              Inspect full model configurations, confusion matrices, and
              per-run evaluation summaries in the dedicated Experiment Runs
              workspace.
            </p>
          </div>
          <div className="research-runs-banner-actions">
            <LinkButton to="/runs" variant="primary" size="sm">
              Open Experiment Runs
            </LinkButton>
            <LinkButton to="/telemetry" size="sm">
              Analyze Telemetry
            </LinkButton>
          </div>
        </div>
      )}
    </section>
  );
}
