import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ApiError, apiClient } from "../api/client";
import type { DemoScenarioResponse, ScoreResponse } from "../api/types";
import { GuidedOnboarding } from "../components/demo/GuidedOnboarding";
import {
  IntervalInvestigationPanel,
  type InvestigationLoadState,
} from "../components/telemetry/IntervalInvestigationPanel";
import { IntervalsTableCard } from "../components/telemetry/IntervalsTableCard";
import { ScoreTimelineChart } from "../components/telemetry/ScoreTimelineChart";
import "../styles/landing.css";
import "../styles/overview.css";
import "../styles/telemetry.css";
import "../styles/demo.css";

const ONBOARDING_STORAGE_KEY = "satguard.demo.onboardingDismissed";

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
          "Reload the demo scenario to resolve an available artifact, or inspect discovered runs on Mission Control Overview.",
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
          "Reload the demo scenario to fetch a matching telemetry and artifact pair, or switch to Telemetry & Scoring for custom inspection.",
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

function readInitialOnboardingOpen(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_STORAGE_KEY) !== "true";
  } catch {
    return true;
  }
}

export function DemoPage() {
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(
    readInitialOnboardingOpen
  );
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
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);

  const scenarioAbortRef = useRef<AbortController | null>(null);
  const scoreAbortRef = useRef<AbortController | null>(null);
  const investigateAbortRef = useRef<AbortController | null>(null);
  const scenarioReqIdRef = useRef(0);
  const scoreReqIdRef = useRef(0);
  const investigateReqIdRef = useRef(0);
  const investigationPanelRef = useRef<HTMLElement | null>(null);

  const handleDismissOnboarding = () => {
    setOnboardingOpen(false);
    try {
      window.localStorage.setItem(ONBOARDING_STORAGE_KEY, "true");
    } catch {
      // Ignore storage failures in restricted environments.
    }
  };

  const handleReopenOnboarding = () => {
    setOnboardingOpen(true);
    try {
      window.localStorage.removeItem(ONBOARDING_STORAGE_KEY);
    } catch {
      // Ignore storage failures.
    }
  };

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
            include_ground_truth: scenario.ground_truth_available && !scenario.is_synthetic,
          },
          controller.signal
        );
        if (controller.signal.aborted || reqId !== investigateReqIdRef.current) {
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
        if (controller.signal.aborted || reqId !== investigateReqIdRef.current) {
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

  const feature0Series = useMemo(() => {
    if (scenarioState.status !== "ready" || !scenarioState.data.telemetry) {
      return undefined;
    }
    return scenarioState.data.telemetry.map((row) => row[0] ?? 0);
  }, [scenarioState]);

  const peakOverallScore = useMemo(() => {
    if (scoreState.status !== "completed" || scoreState.data.timestep_scores.length === 0) {
      return null;
    }
    return Math.max(...scoreState.data.timestep_scores);
  }, [scoreState]);

  const renderFailureCard = (failure: DemoFailureInfo, onRetry: () => void) => (
    <section
      className="demo-state-card demo-state-card--error"
      role="alert"
      aria-live="polite"
    >
      <p className="ts-kicker">DEMO STATUS · ACTION NEEDED</p>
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

  return (
    <>
            <header className="ov-page-header">
              <div className="ov-page-header-row">
                <div>
                  <p className="ts-kicker">DEMO MODE · GUIDED EXAMPLE</p>
                  <h1 className="ov-page-title">
                    Interactive Spacecraft Telemetry Demo
                  </h1>
                  <p className="ov-page-description">
                    Run real SatGuard anomaly detection on a preconfigured
                    telemetry stream—no model training, YAML setup, or manual
                    dataset download required.
                  </p>
                </div>

                <div className="ov-quick-actions">
                  <Link
                    to="/telemetry"
                    className="ts-split-btn ts-split-btn--light"
                  >
                    <span className="ts-split-label">Advanced Workspace</span>
                    <span
                      className="ts-split-arrow ts-split-arrow--accent"
                      aria-hidden="true"
                    >
                      →
                    </span>
                  </Link>
                </div>
              </div>
            </header>

            <GuidedOnboarding
              isOpen={onboardingOpen}
              onDismiss={handleDismissOnboarding}
              onReopen={handleReopenOnboarding}
            />

            {/* State 2: Demo data loading */}
            {scenarioState.status === "loading" ? (
              <section
                className="demo-state-card"
                aria-live="polite"
                aria-busy="true"
              >
                <p className="ts-kicker">LOADING DEMO SCENARIO</p>
                <h2 className="demo-state-title">
                  Checking available spacecraft telemetry and model artifacts...
                </h2>
                <p className="demo-state-copy">
                  SatGuard is querying the backend API for a verified,
                  self-contained example scenario.
                </p>
              </section>
            ) : null}

            {/* State 7/8/9/10: Backend unavailable or scenario load error */}
            {scenarioState.status === "error"
              ? renderFailureCard(scenarioState.failure, loadScenario)
              : null}

            {/* State 3: Demo prerequisites unavailable */}
            {scenarioState.status === "unavailable" ? (
              <section className="demo-state-card demo-state-card--warn" role="status">
                <p className="ts-kicker">DEMO PREREQUISITES UNAVAILABLE</p>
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
                      In a fresh checkout, model artifacts and NASA datasets are
                      not checked into Git. Demo Mode requires either the
                      NASA SMAP artifacts or the deterministic synthetic demo
                      artifact.
                    </p>
                  </div>
                  <div>
                    <h3 className="demo-failure-label">What you can do next</h3>
                    <p className="demo-failure-copy">
                      Generate the self-contained synthetic demo artifact in a
                      few seconds, then click Retry:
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

            {/* State 1, 4, 5, 6: Scenario Ready */}
            {scenarioState.status === "ready" ? (
              <>
                <section
                  className="demo-scenario-card"
                  aria-labelledby="demo-scenario-title"
                >
                  <div className="demo-scenario-top">
                    <div className="demo-provenance-row">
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
                      <span className="demo-model-badge mono">
                        Model: {scenarioState.data.model_label ?? scenarioState.data.model_type}
                      </span>
                    </div>

                    <h2 id="demo-scenario-title" className="demo-scenario-title">
                      {scenarioState.data.title}
                    </h2>
                    <p className="demo-scenario-desc">
                      {scenarioState.data.description}
                    </p>
                  </div>

                  <div className="demo-scenario-facts">
                    <div className="demo-fact">
                      <span className="demo-fact-label">What it represents</span>
                      <span className="demo-fact-value">
                        {scenarioState.data.n_timesteps?.toLocaleString()} time
                        steps across {scenarioState.data.n_features} sensor &amp;
                        command features.{" "}
                        {scenarioState.data.feature_note}
                      </span>
                    </div>
                    <div className="demo-fact">
                      <span className="demo-fact-label">
                        What happens when you run it
                      </span>
                      <span className="demo-fact-value">
                        Your browser sends this telemetry to{" "}
                        <code className="mono">POST /score</code>. The backend
                        applies the pre-fitted scaler, scores sliding windows,
                        and flags intervals above the validation threshold.
                      </span>
                    </div>
                  </div>

                  <div className="demo-scenario-actions">
                    <button
                      type="button"
                      className="ts-split-btn ts-split-btn--accent"
                      onClick={handleRunDemo}
                      disabled={scoreState.status === "running"}
                    >
                      <span className="ts-split-label">
                        {scoreState.status === "running"
                          ? "Running Analysis..."
                          : scoreState.status === "completed"
                            ? "Re-run Demo Analysis"
                            : "Run Demo Analysis"}
                      </span>
                      <span
                        className="ts-split-arrow ts-split-arrow--dark"
                        aria-hidden="true"
                      >
                        →
                      </span>
                    </button>

                    <button
                      type="button"
                      className="btn"
                      aria-expanded={showTechnicalDetails}
                      onClick={() => setShowTechnicalDetails((prev) => !prev)}
                    >
                      {showTechnicalDetails
                        ? "Hide Technical Details"
                        : "Show Technical Details"}
                    </button>
                  </div>

                  {showTechnicalDetails ? (
                    <div className="demo-tech-details">
                      <dl className="demo-tech-grid">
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
                          <dd className="mono">{scenarioState.data.spacecraft ?? "—"}</dd>
                        </div>
                        <div>
                          <dt>Provenance</dt>
                          <dd className="mono">{scenarioState.data.provenance}</dd>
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
                    </div>
                  ) : null}
                </section>

                {/* State 4: Analysis running */}
                {scoreState.status === "running" ? (
                  <section
                    className="demo-state-card"
                    aria-live="polite"
                    aria-busy="true"
                  >
                    <p className="ts-kicker">ANALYSIS RUNNING</p>
                    <h2 className="demo-state-title">
                      Scoring telemetry windows against validation threshold...
                    </h2>
                    <p className="demo-state-copy">
                      Executing real inference on{" "}
                      <code className="mono">{scenarioState.data.run_id}</code>{" "}
                      for channel{" "}
                      <code className="mono">{scenarioState.data.channel_id}</code>.
                    </p>
                  </section>
                ) : null}

                {/* State 7/8/9/10: Scoring error */}
                {scoreState.status === "error"
                  ? renderFailureCard(scoreState.failure, handleRunDemo)
                  : null}

                {/* State 5 & 6: Analysis completed */}
                {scoreState.status === "completed" ? (
                  <div className="demo-results-stack">
                    {/* Plain-language results summary */}
                    <section
                      className="demo-summary-card"
                      aria-labelledby="demo-summary-heading"
                    >
                      <p className="ts-kicker">ANALYSIS RESULTS · PLAIN-LANGUAGE SUMMARY</p>
                      <h2 id="demo-summary-heading" className="demo-summary-title">
                        {scoreState.data.intervals.length === 0
                          ? "No unusual intervals exceeded the detection threshold"
                          : `SatGuard flagged ${scoreState.data.intervals.length} unusual time interval${
                              scoreState.data.intervals.length === 1 ? "" : "s"
                            }`}
                      </h2>

                      <div className="demo-interpretation-grid">
                        <div className="demo-interp-item">
                          <h3>What happened?</h3>
                          <p>
                            {scoreState.data.intervals.length === 0
                              ? "Across the entire sequence, anomaly scores stayed below the validation threshold."
                              : `The model detected ${scoreState.data.intervals.length} contiguous period(s) where telemetry deviated from normal training patterns.`}
                          </p>
                        </div>
                        <div className="demo-interp-item">
                          <h3>Where and when?</h3>
                          <p>
                            Channel{" "}
                            <code className="mono">{scoreState.data.channel_id}</code>{" "}
                            ({scenarioState.data.spacecraft ?? "Spacecraft"}),{" "}
                            {scoreState.data.n_timesteps.toLocaleString()} timesteps
                            evaluated across{" "}
                            {scoreState.data.n_windows.toLocaleString()} windows.
                          </p>
                        </div>
                        <div className="demo-interp-item">
                          <h3>How unusual was it?</h3>
                          <p>
                            Peak anomaly score was{" "}
                            <code className="mono">
                              {peakOverallScore !== null
                                ? peakOverallScore.toFixed(3)
                                : "—"}
                            </code>{" "}
                            compared to the validation threshold of{" "}
                            <code className="mono">
                              {scoreState.data.threshold.toFixed(3)}
                            </code>
                            .
                          </p>
                        </div>
                        <div className="demo-interp-item">
                          <h3>What are the limitations?</h3>
                          <p>
                            An anomaly score measures unusual temporal behavior,
                            not a confirmed spacecraft failure or physical root
                            cause. SatGuard is a research prototype, not
                            flight-qualified.
                          </p>
                        </div>
                      </div>
                    </section>

                    {/* State 6: Dedicated empty-intervals callout */}
                    {scoreState.data.intervals.length === 0 ? (
                      <section
                        className="demo-state-card"
                        role="status"
                        aria-live="polite"
                      >
                        <p className="ts-kicker">NO DETECTED INTERVALS</p>
                        <h3 className="demo-state-title">
                          Zero intervals crossed the threshold ({scoreState.data.threshold.toFixed(4)})
                        </h3>
                        <p className="demo-state-copy">
                          This means no window in this run exceeded the
                          validation-selected cutoff. It does not prove the
                          absence of subtle anomalies—inspect the score timeline
                          below to see how close scores came to the threshold.
                        </p>
                      </section>
                    ) : null}

                    {/* Reuse ScoreTimelineChart */}
                    <section className="card" aria-label="Anomaly score and telemetry timeline">
                      <ScoreTimelineChart
                        timestepScores={scoreState.data.timestep_scores}
                        threshold={scoreState.data.threshold}
                        modelIntervals={scoreState.data.intervals}
                        groundTruthIntervals={
                          scenarioState.data.ground_truth_intervals
                        }
                        groundTruthAvailable={
                          scenarioState.data.ground_truth_available
                        }
                        telemetryFeatureSeries={feature0Series}
                        featureIndex={0}
                        selectedIntervalIndex={investigationState.intervalIndex}
                        onSelectInterval={(idx) =>
                          void runInvestigation(scenarioState.data, idx)
                        }
                      />
                    </section>

                    {/* Reuse IntervalsTableCard & IntervalInvestigationPanel */}
                    {scoreState.data.intervals.length > 0 ? (
                      <>
                        <IntervalsTableCard
                          score={scoreState.data}
                          title="Flagged Anomaly Intervals"
                          headingId="demo-intervals-heading"
                          groundTruthIntervals={
                            scenarioState.data.ground_truth_intervals
                          }
                          groundTruthAvailable={
                            scenarioState.data.ground_truth_available
                          }
                          selectedIntervalIndex={investigationState.intervalIndex}
                          isInvestigating={investigationState.status === "loading"}
                          onInvestigateInterval={(idx) =>
                            void runInvestigation(scenarioState.data, idx)
                          }
                        />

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
                          onClose={() =>
                            setInvestigationState({
                              status: "idle",
                              intervalIndex: null,
                              data: null,
                              error: null,
                            })
                          }
                        />
                      </>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : null}
    </>
  );
}
