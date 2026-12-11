import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ApiError, apiClient } from "../api/client";
import type { DemoScenarioResponse, ScoreResponse } from "../api/types";
import {
  IntervalInvestigationPanel,
  type InvestigationLoadState,
} from "../components/telemetry/IntervalInvestigationPanel";
import { IntervalsTableCard } from "../components/telemetry/IntervalsTableCard";
import { ScoreTimelineChart } from "../components/telemetry/ScoreTimelineChart";
import { computeIntervalGroundTruthSummary } from "../utils/intervalOverlap";
import "../styles/landing.css";
import "../styles/overview.css";
import "../styles/telemetry.css";
import "../styles/demo.css";

type DemoStage = 1 | 2 | 3 | 4 | 5;

const DEMO_STAGES: ReadonlyArray<{ id: DemoStage; num: string; label: string }> = [
  { id: 1, num: "01", label: "Introduction" },
  { id: 2, num: "02", label: "Analysis" },
  { id: 3, num: "03", label: "Results" },
  { id: 4, num: "04", label: "Investigation" },
  { id: 5, num: "05", label: "Technical Details" },
];

type DemoFailureKind =
  | "backend_unavailable"
  | "prerequisites_unavailable"
  | "artifact_unavailable"
  | "invalid_data"
  | "server_error";

interface DemoFailureInfo {
  kind: DemoFailureKind;
  title: string;
  whatHappened: string;
  whySeeingThis: string;
  whatToDoNext: string;
  recoveryCommand?: string | null;
}

function classifyApiError(
  err: unknown,
  phase: "scenario" | "score"
): DemoFailureInfo {
  if (err instanceof ApiError) {
    if (err.kind === "network" || err.kind === "timeout") {
      return {
        kind: "backend_unavailable",
        title: "Backend inference service is unavailable",
        whatHappened:
          err.kind === "timeout"
            ? "The request to the SatGuard API timed out before a response arrived."
            : "SatGuard could not reach the FastAPI inference service.",
        whySeeingThis:
          "Demo Mode runs real model inference on the Python backend rather than simulating fake results in your browser. If the API server is not running or is still starting up, demo requests cannot complete.",
        whatToDoNext:
          "Start the FastAPI backend locally, then click Retry below.",
        recoveryCommand:
          "uvicorn satguard.api.app:app --host 127.0.0.1 --port 8000",
      };
    }

    if (err.status === 404) {
      return {
        kind: "artifact_unavailable",
        title: "Required model artifact is unavailable",
        whatHappened:
          "The backend could not find the saved model files needed for this demo channel.",
        whySeeingThis:
          "The artifact directory (model.pkl, scaler.json, or threshold.json) may have been moved, deleted, or excluded from this environment.",
        whatToDoNext:
          "Reload the demo scenario to resolve an available artifact, or inspect discovered runs on Mission Overview.",
      };
    }

    if (err.status === 400 || err.status === 422) {
      return {
        kind: "invalid_data",
        title: "Demo telemetry is incompatible with the selected model",
        whatHappened:
          phase === "score"
            ? "The backend rejected the scoring request because the telemetry shape or parameters did not match the model artifact."
            : "The backend rejected the demo request parameters.",
        whySeeingThis:
          "The telemetry feature count or sequence length may not match the saved scaler and window configuration.",
        whatToDoNext:
          "Reload the demo scenario to fetch a matching telemetry and artifact pair, or switch to Analyze Telemetry for custom inspection.",
      };
    }

    return {
      kind: "server_error",
      title: "Unexpected server error during demo execution",
      whatHappened:
        "The SatGuard API encountered an unexpected condition while processing the demo request.",
      whySeeingThis:
        "An artifact file may be unreadable or the server encountered an internal error.",
      whatToDoNext:
        "It is safe to retry. If the problem persists, check the API server logs or inspect system status on Overview.",
    };
  }

  return {
    kind: "server_error",
    title: "Unexpected error",
    whatHappened: "An unexpected error interrupted Demo Mode.",
    whySeeingThis: "A network interruption or unexpected response occurred.",
    whatToDoNext: "Click Retry to reload the demo scenario.",
  };
}

export function DemoPage() {
  const [activeStage, setActiveStage] = useState<DemoStage>(1);
  const [showInvestigationExplorer, setShowInvestigationExplorer] =
    useState<boolean>(false);

  const [scenarioState, setScenarioState] = useState<
    | { status: "loading" }
    | { status: "ready"; data: DemoScenarioResponse }
    | { status: "unavailable"; data: DemoScenarioResponse }
    | { status: "error"; failure: DemoFailureInfo }
  >({ status: "loading" });

  const [scoreState, setScoreState] = useState<
    | { status: "idle" }
    | { status: "running" }
    | { status: "completed"; data: ScoreResponse }
    | { status: "error"; failure: DemoFailureInfo }
  >({ status: "idle" });

  const [investigationState, setInvestigationState] =
    useState<InvestigationLoadState>({
      status: "idle",
      intervalIndex: null,
      data: null,
      error: null,
    });

  const scenarioAbortRef = useRef<AbortController | null>(null);
  const scoreAbortRef = useRef<AbortController | null>(null);
  const investigateAbortRef = useRef<AbortController | null>(null);
  const scenarioReqIdRef = useRef(0);
  const scoreReqIdRef = useRef(0);
  const investigateReqIdRef = useRef(0);
  const investigationPanelRef = useRef<HTMLElement | null>(null);

  const loadScenario = useCallback(async () => {
    scenarioAbortRef.current?.abort();
    scoreAbortRef.current?.abort();
    investigateAbortRef.current?.abort();

    const controller = new AbortController();
    scenarioAbortRef.current = controller;
    const reqId = ++scenarioReqIdRef.current;

    setScenarioState({ status: "loading" });
    setScoreState({ status: "idle" });
    setInvestigationState({
      status: "idle",
      intervalIndex: null,
      data: null,
      error: null,
    });

    try {
      const scenario = await apiClient.getDemoScenario(controller.signal);
      if (controller.signal.aborted || reqId !== scenarioReqIdRef.current) {
        return;
      }
      if (!scenario.available) {
        setScenarioState({ status: "unavailable", data: scenario });
        return;
      }
      setScenarioState({ status: "ready", data: scenario });
    } catch (err) {
      if (controller.signal.aborted || reqId !== scenarioReqIdRef.current) {
        return;
      }
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setScenarioState({
        status: "error",
        failure: classifyApiError(err, "scenario"),
      });
    }
  }, []);

  useEffect(() => {
    void loadScenario();
    return () => {
      scenarioAbortRef.current?.abort();
      scoreAbortRef.current?.abort();
      investigateAbortRef.current?.abort();
    };
  }, [loadScenario]);

  const runInvestigation = useCallback(
    async (scenario: DemoScenarioResponse, intervalIndex: number) => {
      if (!scenario.run_id || !scenario.channel_id || !scenario.telemetry) {
        return;
      }
      investigateAbortRef.current?.abort();
      const controller = new AbortController();
      investigateAbortRef.current = controller;
      const reqId = ++investigateReqIdRef.current;

      setInvestigationState({
        status: "loading",
        intervalIndex,
        data: null,
        error: null,
      });

      try {
        const report = await apiClient.investigateChannel(
          {
            run_id: scenario.run_id,
            channel_id: scenario.channel_id,
            telemetry: scenario.telemetry,
            interval_index: intervalIndex,
            context_before_steps: 50,
            context_after_steps: 50,
            top_k_channels: 5,
            include_ground_truth:
              scenario.ground_truth_available && !scenario.is_synthetic,
          },
          controller.signal
        );
        if (
          controller.signal.aborted ||
          reqId !== investigateReqIdRef.current
        ) {
          return;
        }
        const firstReport = report.reports[0];
        if (!firstReport) {
          setInvestigationState({
            status: "error",
            intervalIndex,
            data: null,
            error: new ApiError(
              "No investigation report was returned for the selected interval.",
              "invalid_response"
            ),
          });
          return;
        }
        setInvestigationState({
          status: "ready",
          intervalIndex,
          data: firstReport,
          error: null,
        });
      } catch (err) {
        if (
          controller.signal.aborted ||
          reqId !== investigateReqIdRef.current
        ) {
          return;
        }
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const apiErr =
          err instanceof ApiError
            ? err
            : new ApiError(
                "Unable to load investigation evidence for this interval.",
                "network"
              );
        setInvestigationState({
          status: "error",
          intervalIndex,
          data: null,
          error: apiErr,
        });
      }
    },
    []
  );

  const handleRunDemo = useCallback(async () => {
    if (scenarioState.status !== "ready") {
      return;
    }
    const scenario = scenarioState.data;
    if (!scenario.run_id || !scenario.channel_id || !scenario.telemetry) {
      return;
    }

    scoreAbortRef.current?.abort();
    investigateAbortRef.current?.abort();
    const controller = new AbortController();
    scoreAbortRef.current = controller;
    const reqId = ++scoreReqIdRef.current;

    setScoreState({ status: "running" });
    setShowInvestigationExplorer(false);
    setInvestigationState({
      status: "idle",
      intervalIndex: null,
      data: null,
      error: null,
    });

    try {
      const result = await apiClient.scoreChannel(
        {
          run_id: scenario.run_id,
          channel_id: scenario.channel_id,
          telemetry: scenario.telemetry,
        },
        controller.signal
      );
      if (controller.signal.aborted || reqId !== scoreReqIdRef.current) {
        return;
      }
      setScoreState({ status: "completed", data: result });
      setActiveStage(3);
      if (result.intervals.length > 0) {
        void runInvestigation(scenario, 0);
      }
    } catch (err) {
      if (controller.signal.aborted || reqId !== scoreReqIdRef.current) {
        return;
      }
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setScoreState({
        status: "error",
        failure: classifyApiError(err, "score"),
      });
    }
  }, [runInvestigation, scenarioState]);

  const handleRestartDemo = useCallback(() => {
    scoreAbortRef.current?.abort();
    investigateAbortRef.current?.abort();
    setScoreState({ status: "idle" });
    setInvestigationState({
      status: "idle",
      intervalIndex: null,
      data: null,
      error: null,
    });
    setShowInvestigationExplorer(false);
    setActiveStage(1);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, []);

  const goToStage = useCallback((stage: DemoStage) => {
    setActiveStage(stage);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, []);

  const feature0Series = useMemo(() => {
    if (scenarioState.status !== "ready" || !scenarioState.data.telemetry) {
      return undefined;
    }
    return scenarioState.data.telemetry.map((row) => row[0] ?? 0);
  }, [scenarioState]);

  const analysisCompleted = scoreState.status === "completed";

  const selectedIntervalIdx = useMemo(() => {
    if (scoreState.status !== "completed" || scoreState.data.intervals.length === 0) {
      return null;
    }
    const idx = investigationState.intervalIndex ?? 0;
    return idx >= 0 && idx < scoreState.data.intervals.length ? idx : 0;
  }, [investigationState.intervalIndex, scoreState]);

  const selectedInterval = useMemo(() => {
    if (
      scoreState.status !== "completed" ||
      selectedIntervalIdx === null
    ) {
      return null;
    }
    return scoreState.data.intervals[selectedIntervalIdx] ?? null;
  }, [scoreState, selectedIntervalIdx]);

  const selectedIntervalHasGtOverlap = useMemo(() => {
    if (
      !selectedInterval ||
      scenarioState.status !== "ready" ||
      !scenarioState.data.ground_truth_available
    ) {
      return null;
    }
    return computeIntervalGroundTruthSummary(
      selectedInterval,
      scenarioState.data.ground_truth_intervals
    ).overlaps;
  }, [selectedInterval, scenarioState]);

  const renderFailureCard = (failure: DemoFailureInfo, onRetry: () => void) => (
    <section
      className="demo-state-card demo-state-card--error"
      role="alert"
      aria-live="polite"
    >
      <p className="demo-eyebrow">ACTION NEEDED</p>
      <h2 className="demo-state-title">{failure.title}</h2>
      <div className="demo-failure-grid">
        <div>
          <h3 className="demo-failure-label">What happened</h3>
          <p className="demo-failure-copy">{failure.whatHappened}</p>
        </div>
        <div>
          <h3 className="demo-failure-label">Why you are seeing this</h3>
          <p className="demo-failure-copy">{failure.whySeeingThis}</p>
        </div>
        <div>
          <h3 className="demo-failure-label">What you can do next</h3>
          <p className="demo-failure-copy">{failure.whatToDoNext}</p>
          {failure.recoveryCommand ? (
            <pre className="demo-command-box mono">{failure.recoveryCommand}</pre>
          ) : null}
        </div>
      </div>
      <div className="demo-state-actions">
        <button type="button" className="btn btn--primary" onClick={onRetry}>
          Retry
        </button>
        <Link to="/overview" className="btn">
          Check System Overview
        </Link>
      </div>
    </section>
  );

  const isStageAccessible = (stageId: DemoStage) => {
    if (stageId <= 2) return true;
    return analysisCompleted;
  };

  return (
    <div className="demo-page">
      <header className="ov-page-header">
        <div className="ov-page-header-row">
          <div>
            <h1 className="ov-page-title">Demo Mode</h1>
            <p className="ov-page-description">
              A guided walkthrough showing how SatGuard detects and explains
              unusual patterns in spacecraft telemetry.
            </p>
          </div>

          <div className="ov-quick-actions">
            {activeStage > 1 || analysisCompleted ? (
              <button
                type="button"
                className="btn"
                onClick={handleRestartDemo}
              >
                Restart Demonstration
              </button>
            ) : null}
            <Link to="/telemetry" className="btn">
              Advanced Workspace
            </Link>
          </div>
        </div>
      </header>

      {/* 5-Stage Progress Indicator */}
      <nav
        className="demo-stepper"
        aria-label="Demonstration progress"
      >
        {DEMO_STAGES.map((stage) => {
          const isCurrent = activeStage === stage.id;
          const accessible = isStageAccessible(stage.id);
          const isDone =
            stage.id < activeStage ||
            (stage.id === 2 && analysisCompleted) ||
            (stage.id === 3 && analysisCompleted && activeStage > 3);

          return (
            <button
              key={stage.id}
              type="button"
              disabled={!accessible}
              aria-current={isCurrent ? "step" : undefined}
              className={`demo-step${
                isCurrent ? " demo-step--active" : ""
              }${isDone && !isCurrent ? " demo-step--done" : ""}${
                !accessible ? " demo-step--locked" : ""
              }`}
              onClick={() => {
                if (accessible) {
                  goToStage(stage.id);
                }
              }}
            >
              <span className="demo-step-num mono">{stage.num}</span>
              <span className="demo-step-label">{stage.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Immediate backend/prerequisite errors stay visible on Stages 1 & 2 */}
      {scenarioState.status === "error" && activeStage <= 2
        ? renderFailureCard(scenarioState.failure, loadScenario)
        : null}

      {scenarioState.status === "unavailable" && activeStage <= 2 ? (
        <section className="demo-state-card demo-state-card--warn" role="status">
          <p className="demo-eyebrow">PREREQUISITES NEEDED</p>
          <h2 className="demo-state-title">
            No demo model artifact is ready on the backend yet
          </h2>
          <div className="demo-failure-grid">
            <div>
              <h3 className="demo-failure-label">What happened</h3>
              <p className="demo-failure-copy">
                {scenarioState.data.unavailable_reason ??
                  "The backend did not find a compatible model artifact for Demo Mode."}
              </p>
            </div>
            <div>
              <h3 className="demo-failure-label">Why you are seeing this</h3>
              <p className="demo-failure-copy">
                In a fresh checkout, model artifacts and NASA datasets are not
                checked into Git. Demo Mode requires either NASA SMAP artifacts
                or the deterministic synthetic demo artifact.
              </p>
            </div>
            <div>
              <h3 className="demo-failure-label">What you can do next</h3>
              <p className="demo-failure-copy">
                Generate the self-contained synthetic demo artifact in a few
                seconds, then click Retry:
              </p>
              {scenarioState.data.recovery_hint ? (
                <pre className="demo-command-box mono">
                  {scenarioState.data.recovery_hint}
                </pre>
              ) : null}
            </div>
          </div>
          <div className="demo-state-actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={loadScenario}
            >
              Retry
            </button>
            <Link to="/overview" className="btn">
              Inspect System Overview
            </Link>
          </div>
        </section>
      ) : null}

      {/* STAGE 1: INTRODUCTION */}
      {activeStage === 1 ? (
        <section
          className="demo-stage-card demo-hero-card"
          aria-labelledby="demo-intro-heading"
        >
          <div className="demo-hero-grid">
            <div className="demo-hero-copy">
              <div className="demo-provenance-row">
                <span className="demo-eyebrow">
                  PRECONFIGURED RESEARCH DEMONSTRATION
                </span>
                {scenarioState.status === "ready" ? (
                  <span
                    className={`demo-provenance-badge ${
                      scenarioState.data.is_synthetic
                        ? "demo-provenance-badge--synthetic"
                        : "demo-provenance-badge--nasa"
                    }`}
                  >
                    {scenarioState.data.provenance_label ??
                      (scenarioState.data.is_synthetic
                        ? "Synthetic / Simulated Demo Data"
                        : "NASA SMAP Benchmark Data")}
                  </span>
                ) : null}
              </div>

              <h2 id="demo-intro-heading" className="demo-hero-title">
                Can AI detect unusual behaviour in a spacecraft?
              </h2>
              <p className="demo-hero-desc">
                Spacecraft continuously generate thousands of sensor readings.
                SatGuard uses machine learning to identify unusual patterns in
                this telemetry and highlight intervals that deserve further
                investigation.
              </p>

              <ul className="demo-intro-points">
                <li>
                  <strong>Continuous telemetry:</strong> Spacecraft generate
                  continuous sensor readings over time.
                </li>
                <li>
                  <strong>Pattern recognition:</strong> Machine learning
                  identifies deviations from normal behaviour.
                </li>
                <li>
                  <strong>Focused review:</strong> SatGuard highlights unusual
                  intervals for investigation.
                </li>
              </ul>

              <div className="demo-stage-actions">
                <button
                  type="button"
                  className="btn btn--primary demo-cta-btn"
                  onClick={() => goToStage(2)}
                >
                  START DEMONSTRATION
                </button>
                {analysisCompleted ? (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => goToStage(3)}
                  >
                    View Results
                  </button>
                ) : null}
              </div>
            </div>

            <div className="demo-hero-visual" aria-hidden="true">
              <svg
                viewBox="0 0 320 220"
                className="demo-hero-svg"
              >
                <defs>
                  <linearGradient
                    id="demoOrbitGrad"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#F25C38" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#F25C38" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {/* Subtle orbital grid */}
                <line x1="20" y1="55" x2="300" y2="55" stroke="#272C3A" strokeWidth="1" />
                <line x1="20" y1="110" x2="300" y2="110" stroke="#272C3A" strokeWidth="1" />
                <line x1="20" y1="165" x2="300" y2="165" stroke="#272C3A" strokeWidth="1" />
                {/* Highlighted anomaly band */}
                <rect
                  x="176"
                  y="34"
                  width="54"
                  height="152"
                  fill="url(#demoOrbitGrad)"
                  stroke="#F25C38"
                  strokeOpacity="0.45"
                  strokeWidth="1"
                  rx="2"
                />
                {/* Threshold dashed line */}
                <line
                  x1="20"
                  y1="78"
                  x2="300"
                  y2="78"
                  stroke="#F59E0B"
                  strokeWidth="1.2"
                  strokeDasharray="4 4"
                />
                {/* Telemetry signal */}
                <polyline
                  fill="none"
                  stroke="#F4F4F6"
                  strokeWidth="2"
                  points="20,124 44,120 68,128 92,116 116,122 140,118 164,125 184,92 198,48 214,62 228,118 252,122 276,119 300,121"
                />
                <circle cx="198" cy="48" r="4.5" fill="#F25C38" />
                <text
                  x="203"
                  y="26"
                  textAnchor="middle"
                  fill="#F25C38"
                  fontSize="9.5"
                  fontFamily="var(--font-mono)"
                >
                  ANOMALY FLAGGED
                </text>
              </svg>
            </div>
          </div>
        </section>
      ) : null}

      {/* STAGE 2: HOW IT WORKS & RUN ANALYSIS */}
      {activeStage === 2 ? (
        <section
          className="demo-stage-card"
          aria-labelledby="demo-analysis-heading"
        >
          <div className="demo-stage-header">
            <span className="demo-eyebrow">STAGE 02 · HOW IT WORKS</span>
            <h2 id="demo-analysis-heading" className="demo-stage-title">
              How SatGuard analyzes spacecraft telemetry
            </h2>
            <p className="demo-stage-desc">
              Before running the live model, here is what happens behind the
              scenes in three steps.
            </p>
          </div>

          <div className="demo-process-grid">
            <div className="demo-process-card">
              <span className="demo-process-num mono">STEP 01</span>
              <h3>Telemetry Input</h3>
              <p>
                Historical spacecraft sensor readings are provided to SatGuard
                {scenarioState.status === "ready" && scenarioState.data.n_timesteps
                  ? ` (${scenarioState.data.n_timesteps.toLocaleString()} sequential measurements).`
                  : "."}
              </p>
            </div>

            <div className="demo-process-card">
              <span className="demo-process-num mono">STEP 02</span>
              <h3>AI Analysis</h3>
              <p>
                A pretrained anomaly-detection model evaluates telemetry patterns
                and scores how strongly each moment deviates from normal
                behaviour.
              </p>
            </div>

            <div className="demo-process-card">
              <span className="demo-process-num mono">STEP 03</span>
              <h3>Anomaly Detection</h3>
              <p>
                Unusual intervals are flagged wherever the anomaly score rises
                above the model&apos;s learned detection threshold.
              </p>
            </div>
          </div>

          {scenarioState.status === "loading" ? (
            <div
              className="demo-inline-status"
              aria-live="polite"
              aria-busy="true"
            >
              <p className="demo-state-title">
                Checking available spacecraft telemetry and model artifacts...
              </p>
              <p className="demo-state-copy">
                SatGuard is preparing the preconfigured telemetry example on the
                backend.
              </p>
            </div>
          ) : null}

          {scoreState.status === "running" ? (
            <div
              className="demo-inline-status"
              aria-live="polite"
              aria-busy="true"
            >
              <p className="demo-state-title">
                Analyzing spacecraft sensor readings...
              </p>
              <p className="demo-state-copy">
                Running live anomaly detection on the backend and comparing
                scores against the detection threshold.
              </p>
            </div>
          ) : null}

          {scoreState.status === "error"
            ? renderFailureCard(scoreState.failure, handleRunDemo)
            : null}

          <div className="demo-stage-footer">
            <button
              type="button"
              className="btn"
              onClick={() => goToStage(1)}
            >
              Previous
            </button>

            <div className="demo-stage-actions">
              {scenarioState.status === "ready" ? (
                <button
                  type="button"
                  className="btn btn--primary demo-cta-btn"
                  onClick={handleRunDemo}
                  disabled={scoreState.status === "running"}
                >
                  {scoreState.status === "running"
                    ? "Running Analysis..."
                    : analysisCompleted
                      ? "Re-run Analysis"
                      : "RUN ANALYSIS"}
                </button>
              ) : null}
              {analysisCompleted ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => goToStage(3)}
                >
                  Continue to Results
                </button>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      {/* STAGE 3: UNDERSTAND THE RESULTS */}
      {activeStage === 3 && scoreState.status === "completed" ? (
        <section
          className="demo-stage-card"
          aria-labelledby="demo-results-heading"
        >
          <div className="demo-stage-header">
            <span className="demo-eyebrow">STAGE 03 · UNDERSTAND THE RESULTS</span>
            <h2 id="demo-results-heading" className="demo-stage-title">
              {scoreState.data.intervals.length === 0
                ? "No unusual intervals exceeded the detection threshold"
                : `SatGuard identified ${scoreState.data.intervals.length} unusual time interval${
                    scoreState.data.intervals.length === 1 ? "" : "s"
                  } in the spacecraft telemetry.`}
            </h2>
            <p className="demo-stage-desc">
              {scoreState.data.intervals.length === 0
                ? "Every reading stayed below the cutoff, meaning no intervals were flagged as anomalous."
                : "Each flagged interval marks a contiguous period where the model saw patterns that differed from normal training data."}
            </p>
          </div>

          <div className="demo-kpi-grid">
            <div className="demo-kpi-card">
              <span className="demo-kpi-label">Flagged Anomaly Intervals</span>
              <span className="demo-kpi-value mono">
                {scoreState.data.intervals.length}
              </span>
              <span className="demo-kpi-hint">
                Periods where scores exceeded the threshold
              </span>
            </div>

            <div className="demo-kpi-card">
              <span className="demo-kpi-label">
                Telemetry Samples Evaluated
              </span>
              <span className="demo-kpi-value mono">
                {scoreState.data.n_timesteps.toLocaleString()}
              </span>
              <span className="demo-kpi-hint">
                Sequential sensor readings analyzed
              </span>
            </div>

            <div className="demo-kpi-card">
              <span className="demo-kpi-label">Detection Threshold</span>
              <span className="demo-kpi-value mono">
                {scoreState.data.threshold.toFixed(3)}
              </span>
              <span className="demo-kpi-hint">
                Cutoff above which readings are flagged
              </span>
            </div>

            <div className="demo-kpi-card">
              <span className="demo-kpi-label">Spacecraft / Dataset</span>
              <span className="demo-kpi-value">
                {scenarioState.status === "ready"
                  ? scenarioState.data.spacecraft ?? "Spacecraft"
                  : "Spacecraft"}
              </span>
              <span className="demo-kpi-hint">
                {scenarioState.status === "ready" &&
                scenarioState.data.is_synthetic
                  ? "Synthetic demo fixture"
                  : "Preconfigured NASA benchmark"}
              </span>
            </div>
          </div>

          {scoreState.data.intervals.length === 0 ? (
            <div className="demo-inline-status" role="status">
              <p className="demo-state-title">
                Zero intervals crossed the threshold (
                {scoreState.data.threshold.toFixed(4)})
              </p>
              <p className="demo-state-copy">
                This means no window exceeded the validation cutoff. Inspect the
                chart below to see how close anomaly scores came to the dashed
                threshold line.
              </p>
            </div>
          ) : null}

          <div className="demo-chart-guide">
            <p className="demo-chart-guide-copy">
              <strong>What to look for:</strong> Look for orange shaded regions
              where the anomaly score rises above the dashed threshold line.
              Click any highlighted interval to inspect it in detail.
            </p>
            <div className="demo-legend-row" aria-label="Chart legend">
              <span className="demo-legend-item">
                <span className="demo-legend-swatch demo-legend-swatch--signal" />
                Observed spacecraft sensor readings
              </span>
              <span className="demo-legend-item">
                <span className="demo-legend-swatch demo-legend-swatch--anomaly" />
                Unusual intervals identified by AI
              </span>
              <span className="demo-legend-item">
                <span className="demo-legend-swatch demo-legend-swatch--threshold" />
                Detection threshold
              </span>
            </div>
          </div>

          <div className="demo-chart-wrap">
            <ScoreTimelineChart
              timestepScores={scoreState.data.timestep_scores}
              threshold={scoreState.data.threshold}
              modelIntervals={scoreState.data.intervals}
              groundTruthIntervals={
                scenarioState.status === "ready"
                  ? scenarioState.data.ground_truth_intervals
                  : []
              }
              groundTruthAvailable={
                scenarioState.status === "ready"
                  ? scenarioState.data.ground_truth_available
                  : false
              }
              telemetryFeatureSeries={feature0Series}
              featureIndex={0}
              selectedIntervalIndex={investigationState.intervalIndex}
              onSelectInterval={(idx) => {
                if (scenarioState.status === "ready") {
                  void runInvestigation(scenarioState.data, idx);
                }
              }}
            />
          </div>

          <div className="demo-stage-footer">
            <button
              type="button"
              className="btn"
              onClick={() => goToStage(2)}
            >
              Previous
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => goToStage(4)}
            >
              Continue to Investigation
            </button>
          </div>
        </section>
      ) : null}

      {/* STAGE 4: INVESTIGATE AN ANOMALY */}
      {activeStage === 4 && scoreState.status === "completed" ? (
        <section
          className="demo-stage-card"
          aria-labelledby="demo-investigate-heading"
        >
          <div className="demo-stage-header">
            <span className="demo-eyebrow">STAGE 04 · INVESTIGATE AN ANOMALY</span>
            <h2 id="demo-investigate-heading" className="demo-stage-title">
              Let&apos;s investigate what the AI found.
            </h2>
            <p className="demo-stage-desc">
              Review one flagged interval in plain English, then open the
              detailed evidence view to inspect surrounding context and sensor
              contributions.
            </p>
          </div>

          {scoreState.data.intervals.length === 0 || !selectedInterval ? (
            <div className="demo-inline-status" role="status">
              <p className="demo-state-title">
                No flagged intervals to investigate
              </p>
              <p className="demo-state-copy">
                Because no interval exceeded the detection threshold, there is no
                flagged anomaly to inspect. You can still review the technical
                configuration in Stage 05.
              </p>
            </div>
          ) : (
            <>
              <div className="demo-interval-spotlight">
                <div className="demo-spotlight-top">
                  <div>
                    <span className="demo-eyebrow">
                      HIGHLIGHTED INTERVAL {(selectedIntervalIdx ?? 0) + 1} OF{" "}
                      {scoreState.data.intervals.length}
                    </span>
                    <p className="demo-spotlight-summary">
                      SatGuard identified unusual behaviour during this period.
                      Its anomaly score exceeded the detection threshold, so the
                      interval was flagged for further investigation.
                    </p>
                  </div>

                  {scoreState.data.intervals.length > 1 ? (
                    <div className="demo-interval-pager">
                      <button
                        type="button"
                        className="btn"
                        disabled={(selectedIntervalIdx ?? 0) <= 0}
                        onClick={() => {
                          if (
                            scenarioState.status === "ready" &&
                            selectedIntervalIdx !== null &&
                            selectedIntervalIdx > 0
                          ) {
                            void runInvestigation(
                              scenarioState.data,
                              selectedIntervalIdx - 1
                            );
                          }
                        }}
                      >
                        Previous Interval
                      </button>
                      <button
                        type="button"
                        className="btn"
                        disabled={
                          (selectedIntervalIdx ?? 0) >=
                          scoreState.data.intervals.length - 1
                        }
                        onClick={() => {
                          if (
                            scenarioState.status === "ready" &&
                            selectedIntervalIdx !== null &&
                            selectedIntervalIdx <
                              scoreState.data.intervals.length - 1
                          ) {
                            void runInvestigation(
                              scenarioState.data,
                              selectedIntervalIdx + 1
                            );
                          }
                        }}
                      >
                        Next Interval
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="demo-spotlight-metrics">
                  <div className="demo-spotlight-metric">
                    <span className="demo-kpi-label">Time Window</span>
                    <span className="demo-spotlight-val mono">
                      Steps {selectedInterval.start_idx} –{" "}
                      {selectedInterval.end_idx}
                    </span>
                    <span className="demo-kpi-hint">
                      Where the unusual pattern occurred
                    </span>
                  </div>

                  <div className="demo-spotlight-metric">
                    <span className="demo-kpi-label">Duration</span>
                    <span className="demo-spotlight-val mono">
                      {selectedInterval.duration_steps} steps
                    </span>
                    <span className="demo-kpi-hint">
                      Length of the flagged period
                    </span>
                  </div>

                  <div className="demo-spotlight-metric">
                    <span className="demo-kpi-label">Peak Anomaly Score</span>
                    <span className="demo-spotlight-val mono">
                      {selectedInterval.max_score.toFixed(3)}
                    </span>
                    <span className="demo-kpi-hint">
                      Highest deviation recorded in this interval
                    </span>
                  </div>

                  <div className="demo-spotlight-metric">
                    <span className="demo-kpi-label">
                      Compared to Threshold
                    </span>
                    <span className="demo-spotlight-val mono">
                      {scoreState.data.threshold > 0
                        ? `${(selectedInterval.max_score / scoreState.data.threshold).toFixed(2)}× cutoff`
                        : `> ${scoreState.data.threshold.toFixed(3)}`}
                    </span>
                    <span className="demo-kpi-hint">
                      Threshold is {scoreState.data.threshold.toFixed(3)}
                    </span>
                  </div>

                  <div className="demo-spotlight-metric">
                    <span className="demo-kpi-label">
                      Reference Label Overlap
                    </span>
                    <span className="demo-spotlight-val">
                      {selectedIntervalHasGtOverlap === null
                        ? "Unavailable"
                        : selectedIntervalHasGtOverlap
                          ? "Matches known anomaly"
                          : "No overlap"}
                    </span>
                    <span className="demo-kpi-hint">
                      Comparison with benchmark ground truth
                    </span>
                  </div>
                </div>

                <div className="demo-stage-actions">
                  <button
                    type="button"
                    className="btn btn--primary"
                    aria-expanded={showInvestigationExplorer}
                    onClick={() =>
                      setShowInvestigationExplorer((prev) => !prev)
                    }
                  >
                    {showInvestigationExplorer
                      ? "Hide Investigation Evidence"
                      : "EXPLORE THIS ANOMALY"}
                  </button>
                </div>
              </div>

              {showInvestigationExplorer && scenarioState.status === "ready" ? (
                <div className="demo-investigation-wrap">
                  <IntervalInvestigationPanel
                    panelRef={investigationPanelRef}
                    state={investigationState}
                    totalIntervals={scoreState.data.intervals.length}
                    channelGroundTruthIntervals={
                      scenarioState.data.ground_truth_available
                        ? scenarioState.data.ground_truth_intervals
                        : undefined
                    }
                    contextBeforeSteps={50}
                    contextAfterSteps={50}
                    topKChannels={5}
                    includeGroundTruth={
                      scenarioState.data.ground_truth_available &&
                      !scenarioState.data.is_synthetic
                    }
                    onSelectInterval={(idx) =>
                      void runInvestigation(scenarioState.data, idx)
                    }
                    onChangeContextBefore={() => {}}
                    onChangeContextAfter={() => {}}
                    onChangeTopK={() => {}}
                    onChangeIncludeGroundTruth={() => {}}
                    onRefresh={() => {
                      if (investigationState.intervalIndex !== null) {
                        void runInvestigation(
                          scenarioState.data,
                          investigationState.intervalIndex
                        );
                      }
                    }}
                    onClose={() => setShowInvestigationExplorer(false)}
                  />
                </div>
              ) : null}
            </>
          )}

          <div className="demo-stage-footer">
            <button
              type="button"
              className="btn"
              onClick={() => goToStage(3)}
            >
              Previous
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => goToStage(5)}
            >
              Continue to Technical Details
            </button>
          </div>
        </section>
      ) : null}

      {/* STAGE 5: ADVANCED TECHNICAL EXPLORATION */}
      {activeStage === 5 && scoreState.status === "completed" ? (
        <section
          className="demo-stage-card"
          aria-labelledby="demo-technical-heading"
        >
          <div className="demo-stage-header">
            <span className="demo-eyebrow">
              STAGE 05 · ADVANCED TECHNICAL EXPLORATION
            </span>
            <h2 id="demo-technical-heading" className="demo-stage-title">
              Explore the Technical Details
            </h2>
            <p className="demo-stage-desc">
              Inspect the underlying model configuration, dataset provenance,
              all detected intervals, and detailed feature attribution evidence.
              An anomaly score measures unusual temporal behaviour—not a
              confirmed physical fault or flight-qualified diagnosis.
            </p>
          </div>

          <div className="demo-disclosures-stack">
            <details className="demo-tech-disclosure">
              <summary className="demo-tech-disclosure-summary">
                <span>Model Architecture, Dataset Provenance &amp; Configuration</span>
                <span className="mono demo-disclosure-meta">
                  {scenarioState.status === "ready"
                    ? scenarioState.data.model_type
                    : scoreState.data.model_type}
                </span>
              </summary>
              <div className="demo-tech-disclosure-body">
                {scenarioState.status === "ready" ? (
                  <dl className="demo-tech-grid">
                    <div>
                      <dt>Model Label</dt>
                      <dd>
                        {scenarioState.data.model_label ??
                          scenarioState.data.model_type}
                      </dd>
                    </div>
                    <div>
                      <dt>Model Identifier</dt>
                      <dd className="mono">{scenarioState.data.model_type}</dd>
                    </div>
                    <div>
                      <dt>Run ID</dt>
                      <dd className="mono">{scenarioState.data.run_id}</dd>
                    </div>
                    <div>
                      <dt>Channel ID</dt>
                      <dd className="mono">{scenarioState.data.channel_id}</dd>
                    </div>
                    <div>
                      <dt>Spacecraft</dt>
                      <dd className="mono">
                        {scenarioState.data.spacecraft ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt>Provenance</dt>
                      <dd className="mono">{scenarioState.data.provenance}</dd>
                    </div>
                    <div>
                      <dt>Threshold Method</dt>
                      <dd className="mono">
                        {scoreState.data.threshold_method} (
                        {scoreState.data.threshold.toFixed(4)})
                      </dd>
                    </div>
                    <div>
                      <dt>Window Configuration</dt>
                      <dd className="mono">
                        len={scoreState.data.window_config.window_length},
                        stride={scoreState.data.window_config.stride},{" "}
                        {scoreState.data.window_config.label_rule}
                      </dd>
                    </div>
                    <div>
                      <dt>Ground Truth Labels</dt>
                      <dd className="mono">
                        {scenarioState.data.ground_truth_available
                          ? `${scenarioState.data.ground_truth_intervals.length} reference event(s)`
                          : "Unavailable"}
                      </dd>
                    </div>
                  </dl>
                ) : null}
              </div>
            </details>

            {scoreState.data.intervals.length > 0 ? (
              <details className="demo-tech-disclosure">
                <summary className="demo-tech-disclosure-summary">
                  <span>
                    Detailed Anomaly Intervals &amp; Ground-Truth Comparison
                  </span>
                  <span className="mono demo-disclosure-meta">
                    {scoreState.data.intervals.length} interval
                    {scoreState.data.intervals.length === 1 ? "" : "s"} · CSV /
                    JSON
                  </span>
                </summary>
                <div className="demo-tech-disclosure-body demo-tech-disclosure-body--flush">
                  <IntervalsTableCard
                    score={scoreState.data}
                    title="Flagged Anomaly Intervals"
                    headingId="demo-intervals-heading"
                    groundTruthIntervals={
                      scenarioState.status === "ready"
                        ? scenarioState.data.ground_truth_intervals
                        : []
                    }
                    groundTruthAvailable={
                      scenarioState.status === "ready"
                        ? scenarioState.data.ground_truth_available
                        : false
                    }
                    selectedIntervalIndex={investigationState.intervalIndex}
                    isInvestigating={investigationState.status === "loading"}
                    onInvestigateInterval={(idx) => {
                      if (scenarioState.status === "ready") {
                        void runInvestigation(scenarioState.data, idx);
                      }
                    }}
                  />
                </div>
              </details>
            ) : null}

            {scoreState.data.intervals.length > 0 &&
            scenarioState.status === "ready" ? (
              <details className="demo-tech-disclosure">
                <summary className="demo-tech-disclosure-summary">
                  <span>
                    Feature Contribution Scores &amp; Bounded Telemetry Context
                  </span>
                  <span className="mono demo-disclosure-meta">
                    Interval {(selectedIntervalIdx ?? 0) + 1}
                  </span>
                </summary>
                <div className="demo-tech-disclosure-body demo-tech-disclosure-body--flush">
                  <IntervalInvestigationPanel
                    panelRef={investigationPanelRef}
                    state={investigationState}
                    totalIntervals={scoreState.data.intervals.length}
                    channelGroundTruthIntervals={
                      scenarioState.data.ground_truth_available
                        ? scenarioState.data.ground_truth_intervals
                        : undefined
                    }
                    contextBeforeSteps={50}
                    contextAfterSteps={50}
                    topKChannels={5}
                    includeGroundTruth={
                      scenarioState.data.ground_truth_available &&
                      !scenarioState.data.is_synthetic
                    }
                    onSelectInterval={(idx) =>
                      void runInvestigation(scenarioState.data, idx)
                    }
                    onChangeContextBefore={() => {}}
                    onChangeContextAfter={() => {}}
                    onChangeTopK={() => {}}
                    onChangeIncludeGroundTruth={() => {}}
                    onRefresh={() => {
                      if (investigationState.intervalIndex !== null) {
                        void runInvestigation(
                          scenarioState.data,
                          investigationState.intervalIndex
                        );
                      }
                    }}
                    onClose={() => {}}
                  />
                </div>
              </details>
            ) : null}
          </div>

          <div className="demo-stage-footer">
            <button
              type="button"
              className="btn"
              onClick={() => goToStage(4)}
            >
              Previous
            </button>
            <div className="demo-stage-actions">
              <button
                type="button"
                className="btn"
                onClick={handleRestartDemo}
              >
                Restart Demonstration
              </button>
              <Link to="/runs" className="btn">
                Experiment Runs
              </Link>
              <Link to="/telemetry" className="btn btn--primary">
                Analyze Telemetry
              </Link>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
