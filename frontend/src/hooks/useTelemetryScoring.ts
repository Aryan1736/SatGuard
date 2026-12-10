import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiClient } from "../api/client";
import type {
  DatasetGroundTruthResponse,
  DatasetTelemetryResponse,
  ScoreResponse,
  TelemetryUploadResponse,
} from "../api/types";
import type { InvestigationLoadState } from "../components/telemetry/IntervalInvestigationPanel";
import type { ComparisonLoadState } from "../components/telemetry/RunComparisonView";
import type { ReplayLoadState } from "../components/telemetry/StreamReplayPlayer";

export type TelemetryMode = "single" | "compare";
export type TelemetrySourceKind = "dataset" | "upload";

export interface TelemetryScoringParams {
  mode: TelemetryMode;
  telemetrySource: TelemetrySourceKind;
  selectedRunId: string;
  selectedRunBId: string;
  selectedChannelId: string;
  uploadedTelemetry: TelemetryUploadResponse | null;
  mergeGapSteps: number;
  minIntervalSteps: number;
  contextBeforeSteps: number;
  contextAfterSteps: number;
  topKChannels: number;
  includeGroundTruthInInvestigation: boolean;
}

export function useTelemetryScoring(params: TelemetryScoringParams) {
  const {
    mode,
    telemetrySource,
    selectedRunId,
    selectedRunBId,
    selectedChannelId,
    uploadedTelemetry,
    mergeGapSteps,
    minIntervalSteps,
    contextBeforeSteps,
    contextAfterSteps,
    topKChannels,
    includeGroundTruthInInvestigation,
  } = params;

  const [telemetryState, setTelemetryState] = useState<
    ComparisonLoadState<DatasetTelemetryResponse>
  >({ status: "idle", data: null, error: null });
  const [groundTruthState, setGroundTruthState] = useState<
    ComparisonLoadState<DatasetGroundTruthResponse>
  >({ status: "idle", data: null, error: null });
  const [scoreState, setScoreState] = useState<
    ComparisonLoadState<ScoreResponse>
  >({ status: "idle", data: null, error: null });
  const [compareRunAState, setCompareRunAState] = useState<
    ComparisonLoadState<ScoreResponse>
  >({ status: "idle", data: null, error: null });
  const [compareRunBState, setCompareRunBState] = useState<
    ComparisonLoadState<ScoreResponse>
  >({ status: "idle", data: null, error: null });
  const [scoringCancelled, setScoringCancelled] = useState(false);

  const [investigationState, setInvestigationState] =
    useState<InvestigationLoadState>({
      status: "idle",
      intervalIndex: null,
      data: null,
      error: null,
    });
  const [investigationOrigin, setInvestigationOrigin] = useState<
    "score" | "replay" | null
  >(null);
  const [investigationFocusNonce, setInvestigationFocusNonce] = useState(0);
  const [replayState, setReplayState] = useState<ReplayLoadState>({
    status: "idle",
    data: null,
    error: null,
  });

  const scoringGenRef = useRef(0);
  const scoringAbortRef = useRef<AbortController | null>(null);
  const investigationGenRef = useRef(0);
  const investigationAbortRef = useRef<AbortController | null>(null);
  const replayGenRef = useRef(0);
  const replayAbortRef = useRef<AbortController | null>(null);

  const resetInvestigation = useCallback(() => {
    investigationGenRef.current += 1;
    investigationAbortRef.current?.abort();
    investigationAbortRef.current = null;
    setInvestigationOrigin(null);
    setInvestigationState({
      status: "idle",
      intervalIndex: null,
      data: null,
      error: null,
    });
  }, []);

  const resetReplay = useCallback(() => {
    replayGenRef.current += 1;
    replayAbortRef.current?.abort();
    replayAbortRef.current = null;
    setReplayState({
      status: "idle",
      data: null,
      error: null,
    });
  }, []);

  const resetScoringResults = useCallback(() => {
    scoringGenRef.current += 1;
    scoringAbortRef.current?.abort();
    scoringAbortRef.current = null;
    resetInvestigation();
    resetReplay();
    setScoringCancelled(false);
    setScoreState({ status: "idle", data: null, error: null });
    setCompareRunAState({ status: "idle", data: null, error: null });
    setCompareRunBState({ status: "idle", data: null, error: null });
    setTelemetryState({ status: "idle", data: null, error: null });
    setGroundTruthState({ status: "idle", data: null, error: null });
  }, [resetInvestigation, resetReplay]);

  const cancelScoring = useCallback(() => {
    scoringGenRef.current += 1;
    scoringAbortRef.current?.abort();
    scoringAbortRef.current = null;
    setScoringCancelled(true);
    setScoreState({ status: "idle", data: null, error: null });
    setCompareRunAState({ status: "idle", data: null, error: null });
    setCompareRunBState({ status: "idle", data: null, error: null });
    setTelemetryState({ status: "idle", data: null, error: null });
    setGroundTruthState({ status: "idle", data: null, error: null });
  }, []);

  useEffect(() => {
    return () => {
      scoringAbortRef.current?.abort();
      investigationAbortRef.current?.abort();
      replayAbortRef.current?.abort();
    };
  }, []);

  const activeTelemetryMatrix =
    telemetrySource === "upload"
      ? uploadedTelemetry
        ? {
            telemetry: uploadedTelemetry.telemetry,
            n_features: uploadedTelemetry.n_features,
            timestamps: uploadedTelemetry.timestamps,
            feature_names: uploadedTelemetry.feature_names,
          }
        : null
      : telemetryState.status === "ready"
        ? {
            telemetry: telemetryState.data.telemetry,
            n_features: telemetryState.data.n_features,
            timestamps: null,
            feature_names: null,
          }
        : null;

  const runInvestigation = useCallback(
    async (intervalIndex: number, source: "score" | "replay" = "score") => {
      const sourceData =
        source === "replay"
          ? replayState.status === "ready"
            ? replayState.data
            : null
          : scoreState.status === "ready"
            ? scoreState.data
            : null;
      if (!sourceData || !activeTelemetryMatrix) {
        return;
      }

      investigationAbortRef.current?.abort();
      const controller = new AbortController();
      investigationAbortRef.current = controller;
      const requestGen = ++investigationGenRef.current;
      const isStale = () =>
        investigationGenRef.current !== requestGen || controller.signal.aborted;

      setInvestigationOrigin(source);
      setInvestigationState({
        status: "loading",
        intervalIndex,
        data: null,
        error: null,
      });
      setInvestigationFocusNonce((n) => n + 1);

      const includeGt =
        telemetrySource === "dataset" && includeGroundTruthInInvestigation;

      try {
        const response = await apiClient.investigateChannel(
          {
            run_id: sourceData.run_id,
            channel_id: sourceData.channel_id,
            telemetry: activeTelemetryMatrix.telemetry,
            timestamps: activeTelemetryMatrix.timestamps ?? undefined,
            merge_gap_steps: sourceData.interval_config.merge_gap_steps,
            min_interval_steps: sourceData.interval_config.min_interval_steps,
            interval_index: intervalIndex,
            context_before_steps: Math.max(0, Math.floor(contextBeforeSteps)),
            context_after_steps: Math.max(0, Math.floor(contextAfterSteps)),
            top_k_channels: Math.max(1, Math.floor(topKChannels)),
            feature_names: activeTelemetryMatrix.feature_names ?? undefined,
            include_ground_truth: includeGt,
          },
          controller.signal
        );

        if (isStale()) {
          return;
        }

        const report = response.reports[0];
        if (!report) {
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
          data: report,
          error: null,
        });
      } catch (err) {
        if (
          isStale() ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        const apiError =
          err instanceof ApiError
            ? err
            : new ApiError("Failed to investigate selected interval.", "network", {
                cause: err,
              });
        setInvestigationState({
          status: "error",
          intervalIndex,
          data: null,
          error: apiError,
        });
      }
    },
    [
      activeTelemetryMatrix,
      contextAfterSteps,
      contextBeforeSteps,
      includeGroundTruthInInvestigation,
      replayState,
      scoreState,
      telemetrySource,
      topKChannels,
    ]
  );

  const runReplay = useCallback(async () => {
    if (!selectedRunId || !selectedChannelId) {
      return;
    }
    if (
      telemetrySource === "upload" &&
      (!uploadedTelemetry ||
        uploadedTelemetry.run_id !== selectedRunId ||
        uploadedTelemetry.channel_id !== selectedChannelId)
    ) {
      return;
    }

    replayAbortRef.current?.abort();
    const controller = new AbortController();
    replayAbortRef.current = controller;
    const requestGen = ++replayGenRef.current;
    const isStale = () =>
      replayGenRef.current !== requestGen || controller.signal.aborted;

    if (investigationOrigin === "replay") {
      resetInvestigation();
    }
    setReplayState({ status: "loading", data: null, error: null });
    const cleanMergeGap = Math.max(0, Math.floor(mergeGapSteps));
    const cleanMinInterval = Math.max(1, Math.floor(minIntervalSteps));

    try {
      let telemetryPayload: number[][];
      let timestampsPayload: (string | number)[] | null = null;

      if (telemetrySource === "upload" && uploadedTelemetry) {
        telemetryPayload = uploadedTelemetry.telemetry;
        timestampsPayload = uploadedTelemetry.timestamps ?? null;
      } else if (telemetryState.status === "ready") {
        telemetryPayload = telemetryState.data.telemetry;
      } else {
        const fetched = await apiClient.getChannelTelemetry(
          selectedChannelId,
          controller.signal
        );
        if (isStale()) {
          return;
        }
        setTelemetryState({ status: "ready", data: fetched, error: null });
        telemetryPayload = fetched.telemetry;
      }

      const response = await apiClient.streamReplayChannel(
        {
          run_id: selectedRunId,
          channel_id: selectedChannelId,
          telemetry: telemetryPayload,
          timestamps: timestampsPayload,
          merge_gap_steps: cleanMergeGap,
          min_interval_steps: cleanMinInterval,
          include_ground_truth: telemetrySource === "dataset",
        },
        controller.signal
      );

      if (isStale()) {
        return;
      }

      setReplayState({ status: "ready", data: response, error: null });
    } catch (err) {
      if (
        isStale() ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      const apiError =
        err instanceof ApiError
          ? err
          : new ApiError("Failed to run streaming replay.", "network", {
              cause: err,
            });
      setReplayState({ status: "error", data: null, error: apiError });
    }
  }, [
    mergeGapSteps,
    minIntervalSteps,
    selectedChannelId,
    selectedRunId,
    telemetrySource,
    telemetryState,
    uploadedTelemetry,
    investigationOrigin,
    resetInvestigation,
  ]);

  const runScoring = useCallback(async () => {
    if (!selectedRunId || !selectedChannelId) {
      return;
    }
    if (
      telemetrySource === "upload" &&
      (!uploadedTelemetry ||
        uploadedTelemetry.run_id !== selectedRunId ||
        uploadedTelemetry.channel_id !== selectedChannelId)
    ) {
      return;
    }

    scoringAbortRef.current?.abort();
    const controller = new AbortController();
    scoringAbortRef.current = controller;
    const requestGen = ++scoringGenRef.current;
    const isStale = () =>
      scoringGenRef.current !== requestGen || controller.signal.aborted;

    setScoringCancelled(false);
    resetInvestigation();
    const cleanMergeGap = Math.max(0, Math.floor(mergeGapSteps));
    const cleanMinInterval = Math.max(1, Math.floor(minIntervalSteps));

    if (mode === "single") {
      setScoreState({ status: "loading", data: null, error: null });
    } else {
      setCompareRunAState({ status: "loading", data: null, error: null });
      setCompareRunBState({ status: "loading", data: null, error: null });
    }

    let telemetryRows: number[][];
    const timestampsPayload =
      telemetrySource === "upload" ? uploadedTelemetry?.timestamps ?? null : null;

    if (telemetrySource === "upload" && uploadedTelemetry) {
      telemetryRows = uploadedTelemetry.telemetry;
      setGroundTruthState({
        status: "ready",
        data: {
          channel_id: selectedChannelId,
          spacecraft: null,
          available: false,
          num_values: null,
          intervals: [],
          reason:
            "Ground-truth labels are not applicable to custom uploaded telemetry.",
        },
        error: null,
      });
    } else {
      setTelemetryState({ status: "loading", data: null, error: null });
      setGroundTruthState({ status: "loading", data: null, error: null });

      try {
        const [telemetryRes, groundTruthRes] = await Promise.all([
          apiClient.getChannelTelemetry(selectedChannelId, controller.signal),
          apiClient
            .getChannelGroundTruth(selectedChannelId, controller.signal)
            .catch((err) => err as unknown),
        ]);

        if (isStale()) return;

        setTelemetryState({ status: "ready", data: telemetryRes, error: null });
        telemetryRows = telemetryRes.telemetry;

        if (groundTruthRes instanceof Error) {
          const gtError =
            groundTruthRes instanceof ApiError
              ? groundTruthRes
              : new ApiError("Failed to load ground truth.", "network", {
                  cause: groundTruthRes,
                });
          setGroundTruthState({ status: "error", data: null, error: gtError });
        } else {
          setGroundTruthState({
            status: "ready",
            data: groundTruthRes as DatasetGroundTruthResponse,
            error: null,
          });
        }
      } catch (err) {
        if (isStale()) return;
        const apiError =
          err instanceof ApiError
            ? err
            : new ApiError("Failed to load channel telemetry.", "network", {
                cause: err,
              });
        setTelemetryState({ status: "error", data: null, error: apiError });
        if (mode === "single") {
          setScoreState({ status: "error", data: null, error: apiError });
        } else {
          setCompareRunAState({ status: "error", data: null, error: apiError });
          setCompareRunBState({ status: "error", data: null, error: apiError });
        }
        return;
      }
    }

    if (mode === "single") {
      try {
        const scored = await apiClient.scoreChannel(
          {
            run_id: selectedRunId,
            channel_id: selectedChannelId,
            telemetry: telemetryRows,
            timestamps: timestampsPayload,
            merge_gap_steps: cleanMergeGap,
            min_interval_steps: cleanMinInterval,
          },
          controller.signal
        );
        if (isStale()) return;
        setScoreState({ status: "ready", data: scored, error: null });
      } catch (err) {
        if (isStale()) return;
        const apiError =
          err instanceof ApiError
            ? err
            : new ApiError("Scoring request failed.", "network", { cause: err });
        setScoreState({ status: "error", data: null, error: apiError });
      }
      return;
    }

    const [resA, resB] = await Promise.allSettled([
      apiClient.scoreChannel(
        {
          run_id: selectedRunId,
          channel_id: selectedChannelId,
          telemetry: telemetryRows,
          timestamps: timestampsPayload,
          merge_gap_steps: cleanMergeGap,
          min_interval_steps: cleanMinInterval,
        },
        controller.signal
      ),
      apiClient.scoreChannel(
        {
          run_id: selectedRunBId,
          channel_id: selectedChannelId,
          telemetry: telemetryRows,
          timestamps: timestampsPayload,
          merge_gap_steps: cleanMergeGap,
          min_interval_steps: cleanMinInterval,
        },
        controller.signal
      ),
    ]);

    if (isStale()) return;

    if (resA.status === "fulfilled") {
      setCompareRunAState({ status: "ready", data: resA.value, error: null });
    } else {
      const apiError =
        resA.reason instanceof ApiError
          ? resA.reason
          : new ApiError("Scoring Run A failed.", "network", {
              cause: resA.reason,
            });
      setCompareRunAState({ status: "error", data: null, error: apiError });
    }

    if (resB.status === "fulfilled") {
      setCompareRunBState({ status: "ready", data: resB.value, error: null });
    } else {
      const apiError =
        resB.reason instanceof ApiError
          ? resB.reason
          : new ApiError("Scoring Run B failed.", "network", {
              cause: resB.reason,
            });
      setCompareRunBState({ status: "error", data: null, error: apiError });
    }
  }, [
    selectedRunId,
    selectedRunBId,
    selectedChannelId,
    telemetrySource,
    uploadedTelemetry,
    mergeGapSteps,
    minIntervalSteps,
    mode,
    resetInvestigation,
  ]);

  const isScoringBusy =
    scoreState.status === "loading" ||
    compareRunAState.status === "loading" ||
    compareRunBState.status === "loading";

  return {
    telemetryState,
    groundTruthState,
    scoreState,
    compareRunAState,
    compareRunBState,
    scoringCancelled,
    isScoringBusy,
    investigationState,
    investigationOrigin,
    investigationFocusNonce,
    replayState,
    activeTelemetryMatrix,
    runScoring,
    cancelScoring,
    runReplay,
    runInvestigation,
    resetScoringResults,
    resetReplay,
    resetInvestigation,
  };
}
