import { useCallback, useEffect, useState } from "react";
import { ApiError, apiClient } from "../api/client";
import type { ResearchArtifactsResponse } from "../api/types";
import type { AppShellHealth } from "../components/layout/AppShell";
import { AblationStudiesSection } from "../components/research/AblationStudiesSection";
import { DatasetCatalogSection } from "../components/research/DatasetCatalogSection";
import { EvaluationComparisonSection } from "../components/research/EvaluationComparisonSection";
import { ExperimentRunsSection } from "../components/research/ExperimentRunsSection";
import { ModelCatalogSection } from "../components/research/ModelCatalogSection";
import { PerChannelSection } from "../components/research/PerChannelSection";
import { ResearchModePanel } from "../components/research/ResearchModePanel";
import { ResearchOverviewSection } from "../components/research/ResearchOverviewSection";
import { ThresholdSensitivitySection } from "../components/research/ThresholdSensitivitySection";
import { Button, LinkButton, PageHeader } from "../components/ui";
import { useRunsMetadata } from "../hooks/useRunsMetadata";
import "../styles/landing.css";
import "../styles/overview.css";
import "../styles/research.css";

interface ResearchPageProps {
  health: AppShellHealth;
}

export function ResearchPage({ health }: ResearchPageProps) {
  const {
    availableRuns,
    runsMetadata: discoveredRuns,
    runsMetadataStatus: runsStatus,
    runsMetadataError: runsApiError,
  } = useRunsMetadata(health);

  const runsLoading =
    health.status === "loading" || runsStatus === "loading";

  const runsError =
    health.status === "error"
      ? health.error.message
      : runsApiError
        ? runsApiError.message
        : null;

  const [artifacts, setArtifacts] =
    useState<ResearchArtifactsResponse | null>(null);
  const [artifactsLoading, setArtifactsLoading] = useState<boolean>(false);
  const [artifactsError, setArtifactsError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const effectiveArtifactsLoading =
    health.status === "loading" || artifactsLoading;

  const reloadAll = useCallback(() => {
    health.retry();
    setReloadNonce((n) => n + 1);
  }, [health]);

  useEffect(() => {
    if (health.status === "error") {
      setArtifacts(null);
      setArtifactsLoading(false);
      setArtifactsError(health.error.message);
      return;
    }
    if (health.status !== "ready") {
      return;
    }

    const controller = new AbortController();
    setArtifactsLoading(true);
    setArtifactsError(null);

    apiClient
      .getResearchArtifacts(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setArtifacts(data);
          setArtifactsLoading(false);
        }
      })
      .catch((err) => {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        const msg =
          err instanceof ApiError
            ? err.message
            : "Failed to load recorded research artifacts.";
        setArtifactsError(msg);
        setArtifactsLoading(false);
      });

    return () => controller.abort();
  }, [health.status, health.error, reloadNonce]);

  return (
    <div className="research-page">
      <PageHeader
        kicker="RESEARCH · MODELS & BENCHMARK EVIDENCE"
        title="Research & Models"
        description="Explore implemented anomaly detectors, NASA SMAP/MSL dataset provenance, held-out benchmark evaluations, threshold sensitivity, and multichannel ablations."
        actions={
          <div className="ov-quick-actions">
            <Button
              size="sm"
              onClick={reloadAll}
              disabled={effectiveArtifactsLoading}
            >
              Refresh Evidence
            </Button>
            <LinkButton to="/telemetry" variant="primary" size="sm">
              Analyze Telemetry
            </LinkButton>
          </div>
        }
      />

      <nav className="research-section-nav" aria-label="Research sections">
        <a href="#research-overview" className="research-section-link">
          Overview
        </a>
        <a href="#model-catalog" className="research-section-link">
          Models
        </a>
        <a href="#dataset-catalog" className="research-section-link">
          Datasets
        </a>
        <a href="#experiment-runs" className="research-section-link">
          Experiment Runs
        </a>
        <a href="#evaluation-comparison" className="research-section-link">
          Evaluation
        </a>
        <a href="#per-channel" className="research-section-link">
          Per-Channel
        </a>
        <a href="#threshold-sensitivity" className="research-section-link">
          Threshold Sensitivity
        </a>
        <a href="#ablation-studies" className="research-section-link">
          Ablations
        </a>
        <a href="#research-mode" className="research-section-link">
          Research Mode
        </a>
      </nav>

      <div id="research-overview">
        <ResearchOverviewSection
          discoveredRunsCount={availableRuns.length}
          apiConnected={health.status === "ready"}
        />
      </div>

      <div id="model-catalog">
        <ModelCatalogSection runs={discoveredRuns} />
      </div>

      <div id="dataset-catalog">
        <DatasetCatalogSection />
      </div>

      <div id="experiment-runs">
        <ExperimentRunsSection
          runs={discoveredRuns}
          loading={runsLoading}
          errorMessage={runsError}
          onRetry={reloadAll}
        />
      </div>

      <div id="evaluation-comparison">
        <EvaluationComparisonSection
          leaderboard={artifacts?.leaderboard ?? null}
          loading={effectiveArtifactsLoading}
          errorMessage={artifactsError}
        />
      </div>

      <div id="per-channel">
        <PerChannelSection runs={discoveredRuns} />
      </div>

      <div id="threshold-sensitivity">
        <ThresholdSensitivitySection
          sensitivity={artifacts?.threshold_sensitivity ?? null}
          loading={effectiveArtifactsLoading}
          errorMessage={artifactsError}
        />
      </div>

      <div id="ablation-studies">
        <AblationStudiesSection
          ablation={artifacts?.multichannel_ablation ?? null}
          loading={effectiveArtifactsLoading}
          errorMessage={artifactsError}
        />
      </div>

      <div id="research-mode">
        <ResearchModePanel />
      </div>
    </div>
  );
}
