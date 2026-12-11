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

const RESEARCH_SECTIONS = [
  { id: "research-overview", label: "Overview" },
  { id: "model-catalog", label: "Models" },
  { id: "dataset-catalog", label: "Datasets" },
  { id: "evaluation-comparison", label: "Performance" },
  { id: "per-channel", label: "Per-Channel" },
  { id: "threshold-sensitivity", label: "Threshold" },
  { id: "ablation-studies", label: "Ablations" },
  { id: "research-mode", label: "Methodology" },
] as const;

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
  const [activeSection, setActiveSection] = useState<string>("research-overview");

  useEffect(() => {
    const updateActiveFromScroll = () => {
      const offset = 156;
      let current: string = RESEARCH_SECTIONS[0].id;
      for (const sec of RESEARCH_SECTIONS) {
        const el = document.getElementById(sec.id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= offset) {
          current = sec.id;
        }
      }
      setActiveSection(current);
    };

    window.addEventListener("scroll", updateActiveFromScroll, { passive: true });
    updateActiveFromScroll();

    if (typeof IntersectionObserver === "undefined") {
      return () => {
        window.removeEventListener("scroll", updateActiveFromScroll);
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort(
            (a, b) => a.boundingClientRect.top - b.boundingClientRect.top
          );
        if (visible.length > 0 && visible[0].target.id) {
          setActiveSection(visible[0].target.id);
        }
      },
      { rootMargin: "-140px 0px -55% 0px", threshold: [0, 0.2] }
    );

    for (const sec of RESEARCH_SECTIONS) {
      const el = document.getElementById(sec.id);
      if (el) observer.observe(el);
    }

    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", updateActiveFromScroll);
    };
  }, []);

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
        title="Research & Models"
        description="Explore how different machine-learning approaches identify anomalies in spacecraft telemetry using NASA benchmark datasets."
        actions={
          <div className="ov-quick-actions">
            <Button
              size="sm"
              onClick={reloadAll}
              disabled={effectiveArtifactsLoading}
            >
              Refresh
            </Button>
            <LinkButton to="/runs" size="sm">
              Experiment Runs
            </LinkButton>
            <LinkButton to="/telemetry" variant="primary" size="sm">
              Analyze Telemetry
            </LinkButton>
          </div>
        }
      />

      <nav className="research-section-nav" aria-label="Research sections">
        {RESEARCH_SECTIONS.map((sec) => {
          const isActive = activeSection === sec.id;
          return (
            <a
              key={sec.id}
              href={`#${sec.id}`}
              className={`research-section-link${isActive ? " research-section-link--active" : ""}`}
              aria-current={isActive ? "true" : undefined}
              onClick={() => setActiveSection(sec.id)}
            >
              {sec.label}
            </a>
          );
        })}
      </nav>

      <div id="research-overview" className="research-anchor-target">
        <ResearchOverviewSection
          discoveredRunsCount={availableRuns.length}
          apiConnected={health.status === "ready"}
          runsLoading={runsLoading}
        />
      </div>

      <div id="experiment-runs" className="research-anchor-target">
        <ExperimentRunsSection
          runs={discoveredRuns}
          loading={runsLoading}
          errorMessage={runsError}
          onRetry={reloadAll}
        />
      </div>

      <div id="model-catalog" className="research-anchor-target">
        <ModelCatalogSection runs={discoveredRuns} />
      </div>

      <div id="dataset-catalog" className="research-anchor-target">
        <DatasetCatalogSection />
      </div>

      <div id="evaluation-comparison" className="research-anchor-target">
        <EvaluationComparisonSection
          leaderboard={artifacts?.leaderboard ?? null}
          loading={effectiveArtifactsLoading}
          errorMessage={artifactsError}
        />
      </div>

      <div id="per-channel" className="research-anchor-target">
        <PerChannelSection runs={discoveredRuns} />
      </div>

      <div id="threshold-sensitivity" className="research-anchor-target">
        <ThresholdSensitivitySection
          sensitivity={artifacts?.threshold_sensitivity ?? null}
          loading={effectiveArtifactsLoading}
          errorMessage={artifactsError}
        />
      </div>

      <div id="ablation-studies" className="research-anchor-target">
        <AblationStudiesSection
          ablation={artifacts?.multichannel_ablation ?? null}
          loading={effectiveArtifactsLoading}
          errorMessage={artifactsError}
        />
      </div>

      <div id="research-mode" className="research-anchor-target">
        <ResearchModePanel />
      </div>
    </div>
  );
}
