import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ApiError, apiClient } from "../api/client";
import type {
  DatasetChannelsResponse,
  DatasetGroundTruthResponse,
  DatasetTelemetryResponse,
  RunMetadataResponse,
  ScoreResponse,
  TelemetryUploadResponse,
} from "../api/types";
import { LandingNavbar } from "../components/landing/LandingNavbar";
import { SiteFooter } from "../components/landing/SiteFooter";
import { StarfieldCanvas } from "../components/landing/StarfieldCanvas";
import { RunFilterControls } from "../components/runs/RunFilterControls";
import { IntervalsTableCard } from "../components/telemetry/IntervalsTableCard";
import {
  IntervalInvestigationPanel,
  type InvestigationLoadState,
} from "../components/telemetry/IntervalInvestigationPanel";
import {
  RunComparisonView,
  type ComparisonLoadState,
} from "../components/telemetry/RunComparisonView";
import {
  FEATURE_PALETTE,
  ScoreTimelineChart,
  type TelemetrySeriesItem,
} from "../components/telemetry/ScoreTimelineChart";
import {
  StreamReplayPlayer,
  type ReplayLoadState,
} from "../components/telemetry/StreamReplayPlayer";
import { TelemetryUploadPanel } from "../components/telemetry/TelemetryUploadPanel";
import type { HealthStatusState } from "../hooks/useHealthStatus";
import {
  filterRunIds,
  useRunsMetadata,
  type RunFilterValues,
} from "../hooks/useRunsMetadata";
import "../styles/landing.css";
import "../styles/overview.css";
import "../styles/runs.css";
import "../styles/telemetry.css";

interface TelemetryPageProps {
  health: HealthStatusState & {
    baseUrl: string;
    retry: () => void;
  };
}

type LoadState<T> = ComparisonLoadState<T>;
type TelemetryMode = "single" | "compare";
type TelemetrySource = "dataset" | "upload";

export function TelemetryPage({ health }: TelemetryPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlRun = searchParams.get("run") ?? "";
  const urlRunB = searchParams.get("runB") ?? "";
  const urlChannel = searchParams.get("channel") ?? "";

  const [mode, setMode] = useState<TelemetryMode>(urlRunB ? "compare" : "single");
  const [telemetrySource, setTelemetrySource] =
    useState<TelemetrySource>("dataset");

  const [runFilters, setRunFilters] = useState<RunFilterValues>({
    modelType: "",
    dataset: "",
    query: "",
  });

  const {
    availableRuns,
    runsById,
    modelTypes,
    datasets,
  } = useRunsMetadata(health);

  const filteredRuns = useMemo(
    () => filterRunIds(availableRuns, runsById, runFilters),
    [availableRuns, runsById, runFilters]
  );

  const [includedOnly, setIncludedOnly] = useState(false);
  const [channelsState, setChannelsState] = useState<
    LoadState<DatasetChannelsResponse>
  >({ status: "loading", data: null, error: null });
  const [channelsNonce, setChannelsNonce] = useState(0);

  const selectedRunId = useMemo(() => {
    if (urlRun) return urlRun;
    if (filteredRuns.length > 0) return filteredRuns[0];
    return availableRuns.length > 0 ? availableRuns[0] : "";
  }, [urlRun, filteredRuns, availableRuns]);

  const selectedRunBId = useMemo(() => {
    if (urlRunB) return urlRunB;
    if (filteredRuns.length > 1) {
      return filteredRuns.find((r) => r !== selectedRunId) ?? filteredRuns[0];
    }
    if (availableRuns.length > 1) {
      return availableRuns.find((r) => r !== selectedRunId) ?? availableRuns[0];
    }
    return selectedRunId;
  }, [urlRunB, filteredRuns, availableRuns, selectedRunId]);

  const [runMetaState, setRunMetaState] = useState<
    LoadState<RunMetadataResponse>
  >({ status: "idle", data: null, error: null });
  const [runBMetaState, setRunBMetaState] = useState<
    LoadState<RunMetadataResponse>
  >({ status: "idle", data: null, error: null });

  const [mergeGapSteps, setMergeGapSteps] = useState<number>(0);
  const [minIntervalSteps, setMinIntervalSteps] = useState<number>(1);
  const [selectedFeatures, setSelectedFeatures] = useState<number[]>([0]);
  const [normalizeTelemetry, setNormalizeTelemetry] = useState<boolean>(true);

  const [uploadedTelemetry, setUploadedTelemetry] =
    useState<TelemetryUploadResponse | null>(null);

  const [telemetryState, setTelemetryState] = useState<
    LoadState<DatasetTelemetryResponse>
  >({ status: "idle", data: null, error: null });
  const [groundTruthState, setGroundTruthState] = useState<
    LoadState<DatasetGroundTruthResponse>
  >({ status: "idle", data: null, error: null });
  const [scoreState, setScoreState] = useState<LoadState<ScoreResponse>>({
    status: "idle",
    data: null,
    error: null,
  });

  const [compareRunAState, setCompareRunAState] = useState<
    LoadState<ScoreResponse>
  >({ status: "idle", data: null, error: null });
  const [compareRunBState, setCompareRunBState] = useState<
    LoadState<ScoreResponse>
  >({ status: "idle", data: null, error: null });

  const [contextBeforeSteps, setContextBeforeSteps] = useState<number>(50);
  const [contextAfterSteps, setContextAfterSteps] = useState<number>(50);
  const [topKChannels, setTopKChannels] = useState<number>(5);
  const [includeGroundTruthInInvestigation, setIncludeGroundTruthInInvestigation] =
    useState<boolean>(true);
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
  const investigationPanelRef = useRef<HTMLElement | null>(null);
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

  useEffect(() => {
    if (investigationFocusNonce === 0) {
      return;
    }
    const el = investigationPanelRef.current;
    if (el) {
      el.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
      el.focus?.({ preventScroll: true });
    }
  }, [investigationFocusNonce]);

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
    setScoreState({ status: "idle", data: null, error: null });
    setCompareRunAState({ status: "idle", data: null, error: null });
    setCompareRunBState({ status: "idle", data: null, error: null });
    setTelemetryState({ status: "idle", data: null, error: null });
    setGroundTruthState({ status: "idle", data: null, error: null });
    setSelectedFeatures([0]);
  }, [resetInvestigation, resetReplay]);

  useEffect(() => {
    return () => {
      scoringAbortRef.current?.abort();
      investigationAbortRef.current?.abort();
      replayAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setChannelsState({ status: "loading", data: null, error: null });

    apiClient
      .getDatasetChannels({ includedOnly }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setChannelsState({ status: "ready", data, error: null });
        }
      })
      .catch((err) => {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        const apiError =
          err instanceof ApiError
            ? err
            : new ApiError("Failed to load dataset channels.", "network", {
                cause: err,
              });
        setChannelsState({ status: "error", data: null, error: apiError });
      });

    return () => controller.abort();
  }, [includedOnly, channelsNonce]);

  useEffect(() => {
    if (!selectedRunId) {
      setRunMetaState({ status: "idle", data: null, error: null });
      return;
    }

    const controller = new AbortController();
    setRunMetaState({ status: "loading", data: null, error: null });

    apiClient
      .getRunMetadata(selectedRunId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setRunMetaState({ status: "ready", data, error: null });
        }
      })
      .catch((err) => {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        const apiError =
          err instanceof ApiError
            ? err
            : new ApiError("Failed to load run metadata.", "network", {
                cause: err,
              });
        setRunMetaState({ status: "error", data: null, error: apiError });
      });

    return () => controller.abort();
  }, [selectedRunId]);

  useEffect(() => {
    if (mode !== "compare" || !selectedRunBId) {
      setRunBMetaState({ status: "idle", data: null, error: null });
      return;
    }

    const controller = new AbortController();
    setRunBMetaState({ status: "loading", data: null, error: null });

    apiClient
      .getRunMetadata(selectedRunBId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setRunBMetaState({ status: "ready", data, error: null });
        }
      })
      .catch((err) => {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        const apiError =
          err instanceof ApiError
            ? err
            : new ApiError("Failed to load Run B metadata.", "network", {
                cause: err,
              });
        setRunBMetaState({ status: "error", data: null, error: apiError });
      });

    return () => controller.abort();
  }, [mode, selectedRunBId]);

  const channelsList =
    channelsState.status === "ready" ? channelsState.data.channels : [];

  const selectedChannelId = useMemo(() => {
    if (urlChannel) {
      return urlChannel;
    }
    if (channelsList.length === 0) {
      return "";
    }
    if (runMetaState.status === "ready") {
      const matching = channelsList.find((ch) =>
        runMetaState.data.channel_ids.includes(ch.channel_id)
      );
      if (matching) {
        return matching.channel_id;
      }
    }
    return channelsList[0].channel_id;
  }, [urlChannel, channelsList, runMetaState]);

  useEffect(() => {
    resetScoringResults();
  }, [
    selectedRunId,
    selectedRunBId,
    selectedChannelId,
    mode,
    telemetrySource,
    resetScoringResults,
  ]);

  useEffect(() => {
    if (
      uploadedTelemetry &&
      (uploadedTelemetry.run_id !== selectedRunId ||
        uploadedTelemetry.channel_id !== selectedChannelId)
    ) {
      setUploadedTelemetry(null);
    }
  }, [uploadedTelemetry, selectedRunId, selectedChannelId]);

  const updateSelection = useCallback(
    (nextRun: string, nextChannel: string, nextRunB?: string) => {
      const next: Record<string, string> = {};
      if (nextRun) next.run = nextRun;
      if (nextChannel) next.channel = nextChannel;
      if (nextRunB) next.runB = nextRunB;
      setSearchParams(next);
    },
    [setSearchParams]
  );

  const channelTrainedInRun =
    runMetaState.status === "ready" && selectedChannelId
      ? runMetaState.data.channel_ids.includes(selectedChannelId)
      : true;

  const channelTrainedInRunB =
    mode === "compare" && runBMetaState.status === "ready" && selectedChannelId
      ? runBMetaState.data.channel_ids.includes(selectedChannelId)
      : true;

  const compareCompatibilityError = useMemo(() => {
    if (
      mode !== "compare" ||
      runMetaState.status !== "ready" ||
      runBMetaState.status !== "ready" ||
      !selectedChannelId
    ) {
      return null;
    }
    const countA = runMetaState.data.channel_feature_counts[selectedChannelId];
    const countB = runBMetaState.data.channel_feature_counts[selectedChannelId];
    if (countA !== undefined && countB !== undefined && countA !== countB) {
      return `Feature count mismatch for ${selectedChannelId}: ${selectedRunId} expects ${countA} features, while ${selectedRunBId} expects ${countB}.`;
    }
    if (telemetrySource === "upload" && uploadedTelemetry) {
      if (countB !== undefined && uploadedTelemetry.n_features !== countB) {
        return `Uploaded telemetry has ${uploadedTelemetry.n_features} features, but Run B (${selectedRunBId}) expects ${countB} features for ${selectedChannelId}.`;
      }
      const winA = runMetaState.data.window_config.window_length;
      const winB = runBMetaState.data.window_config.window_length;
      if (uploadedTelemetry.n_timesteps < winA) {
        return `Uploaded telemetry has ${uploadedTelemetry.n_timesteps} timesteps, which is shorter than Run A (${selectedRunId}) window_length=${winA}.`;
      }
      if (uploadedTelemetry.n_timesteps < winB) {
        return `Uploaded telemetry has ${uploadedTelemetry.n_timesteps} timesteps, which is shorter than Run B (${selectedRunBId}) window_length=${winB}.`;
      }
    }
    return null;
  }, [
    mode,
    runMetaState,
    runBMetaState,
    selectedChannelId,
    selectedRunId,
    selectedRunBId,
    telemetrySource,
    uploadedTelemetry,
  ]);

  const activeTelemetryMatrix = useMemo(() => {
    if (telemetrySource === "upload") {
      return uploadedTelemetry
        ? {
            telemetry: uploadedTelemetry.telemetry,
            n_features: uploadedTelemetry.n_features,
            timestamps: uploadedTelemetry.timestamps,
            feature_names: uploadedTelemetry.feature_names,
          }
        : null;
    }
    if (telemetryState.status === "ready") {
      return {
        telemetry: telemetryState.data.telemetry,
        n_features: telemetryState.data.n_features,
        timestamps: null,
        feature_names: null,
      };
    }
    return null;
  }, [telemetrySource, uploadedTelemetry, telemetryState]);

  const telemetrySeriesList = useMemo<TelemetrySeriesItem[]>(() => {
    if (!activeTelemetryMatrix || activeTelemetryMatrix.n_features < 1) {
      return [];
    }
    const maxIdx = activeTelemetryMatrix.n_features - 1;
    const validIndices = selectedFeatures.filter(
      (idx) => idx >= 0 && idx <= maxIdx
    );
    const indicesToPlot = validIndices.length > 0 ? validIndices : [0];

    return indicesToPlot.map((idx, paletteIdx) => ({
      index: idx,
      label:
        activeTelemetryMatrix.feature_names?.[idx] ?? `Feature ${idx}`,
      values: activeTelemetryMatrix.telemetry.map((row) => row[idx] ?? 0),
      color: FEATURE_PALETTE[paletteIdx % FEATURE_PALETTE.length],
    }));
  }, [activeTelemetryMatrix, selectedFeatures]);

  const toggleFeature = useCallback((idx: number) => {
    setSelectedFeatures((prev) => {
      if (prev.includes(idx)) {
        if (prev.length === 1) {
          return prev;
        }
        return prev.filter((item) => item !== idx);
      }
      return [...prev, idx].sort((a, b) => a - b);
    });
  }, []);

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
  ]);

  const isScoringBusy =
    scoreState.status === "loading" ||
    compareRunAState.status === "loading" ||
    compareRunBState.status === "loading";

  const uploadValidForSelection =
    Boolean(uploadedTelemetry) &&
    uploadedTelemetry?.run_id === selectedRunId &&
    uploadedTelemetry?.channel_id === selectedChannelId;

  const canScore =
    Boolean(selectedRunId) &&
    Boolean(selectedChannelId) &&
    (mode === "single" || Boolean(selectedRunBId)) &&
    (telemetrySource === "dataset" || uploadValidForSelection) &&
    !compareCompatibilityError &&
    !isScoringBusy;

  const featureCount = activeTelemetryMatrix?.n_features ?? 0;

  useEffect(() => {
    if (featureCount < 1) {
      return;
    }
    setSelectedFeatures((prev) => {
      const valid = prev.filter((idx) => idx >= 0 && idx < featureCount);
      if (valid.length === prev.length && valid.length > 0) {
        return prev;
      }
      return valid.length > 0 ? valid : [0];
    });
  }, [featureCount]);

  return (
    <div className="ts-landing-root">
      <StarfieldCanvas />
      <div className="ts-landing-content">
        <LandingNavbar mode="workspace" />

        <main className="ts-overview-main">
          <div className="ts-container">
            <header className="ov-page-header">
              <div className="ov-page-header-row">
                <div>
                  <p className="ts-kicker">CONSOLE · HELD-OUT TELEMETRY SCORING</p>
                  <h1 className="ov-page-title">Telemetry &amp; Scoring</h1>
                  <p className="ov-page-description">
                    Load held-out SMAP/MSL channel telemetry or upload custom{" "}
                    <code className="mono">.npy</code>/<code className="mono">.csv</code>{" "}
                    telemetry, run <code className="mono">POST /score</code> against
                    saved artifacts, compare two runs side by side, and export
                    detected intervals.
                  </p>
                </div>

                <div className="mode-toggle-group" role="group" aria-label="Scoring mode">
                  <button
                    type="button"
                    className={`btn btn--sm${mode === "single" ? " btn--active" : ""}`}
                    aria-pressed={mode === "single"}
                    onClick={() => setMode("single")}
                  >
                    Single Run
                  </button>
                  <button
                    type="button"
                    className={`btn btn--sm${mode === "compare" ? " btn--active" : ""}`}
                    aria-pressed={mode === "compare"}
                    onClick={() => setMode("compare")}
                  >
                    Compare Two Runs
                  </button>
                </div>
              </div>
            </header>

            <div className="runs-stack">
              <section className="card" aria-labelledby="scoring-controls-heading">
                <div className="card-header">
                  <div>
                    <h2 id="scoring-controls-heading" className="card-title">
                      Scoring Configuration
                    </h2>
                    <p className="card-subtitle">
                      Score telemetry (<code className="mono">POST /score</code>),
                      replay streams chronologically (
                      <code className="mono">POST /stream/replay</code>), and
                      investigate detected intervals (
                      <code className="mono">POST /investigate</code>) using each
                      run&apos;s fixed validation threshold.
                    </p>
                  </div>
                  <div className="telemetry-source-toggles">
                    <div
                      className="mode-toggle-group"
                      role="group"
                      aria-label="Telemetry source"
                    >
                      <button
                        type="button"
                        className={`btn btn--sm${telemetrySource === "dataset" ? " btn--active" : ""}`}
                        aria-pressed={telemetrySource === "dataset"}
                        onClick={() => setTelemetrySource("dataset")}
                      >
                        Bundled SMAP/MSL
                      </button>
                      <button
                        type="button"
                        className={`btn btn--sm${telemetrySource === "upload" ? " btn--active" : ""}`}
                        aria-pressed={telemetrySource === "upload"}
                        onClick={() => setTelemetrySource("upload")}
                      >
                        Custom Upload (.npy / .csv)
                      </button>
                    </div>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={includedOnly}
                        onChange={(event) => setIncludedOnly(event.target.checked)}
                      />
                      Included channels only
                    </label>
                  </div>
                </div>

                {availableRuns.length > 0 ? (
                  <RunFilterControls
                    filters={runFilters}
                    onChange={setRunFilters}
                    modelTypes={modelTypes}
                    datasets={datasets}
                    totalCount={availableRuns.length}
                    filteredCount={filteredRuns.length}
                    idPrefix="telemetry-runs-filter"
                  />
                ) : null}

                {channelsState.status === "error" ? (
                  <div className="alert alert--error" role="alert">
                    <div className="alert-title">Unable to load dataset channels</div>
                    <p className="alert-body">{channelsState.error.message}</p>
                    <div>
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() => setChannelsNonce((n) => n + 1)}
                      >
                        Retry
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="controls-grid">
                  <div className="field">
                    <label htmlFor="telemetry-run-select" className="field-label">
                      {mode === "compare" ? "Run A" : "Experiment Run"}
                    </label>
                    <select
                      id="telemetry-run-select"
                      className="field-select mono"
                      value={selectedRunId}
                      disabled={availableRuns.length === 0 || filteredRuns.length === 0}
                      onChange={(event) =>
                        updateSelection(
                          event.target.value,
                          selectedChannelId,
                          mode === "compare" ? selectedRunBId : undefined
                        )
                      }
                    >
                      {availableRuns.length === 0 ? (
                        <option value="">No runs available</option>
                      ) : filteredRuns.length === 0 ? (
                        <option value="">No matching runs</option>
                      ) : null}
                      {filteredRuns.map((runId) => (
                        <option key={runId} value={runId}>
                          {runId}
                        </option>
                      ))}
                    </select>
                  </div>

                  {mode === "compare" ? (
                    <div className="field">
                      <label htmlFor="telemetry-run-b-select" className="field-label">
                        Run B
                      </label>
                      <select
                        id="telemetry-run-b-select"
                        className="field-select mono"
                        value={selectedRunBId}
                        disabled={availableRuns.length === 0 || filteredRuns.length === 0}
                        onChange={(event) =>
                          updateSelection(
                            selectedRunId,
                            selectedChannelId,
                            event.target.value
                          )
                        }
                      >
                        {filteredRuns.length === 0 ? (
                          <option value="">No matching runs</option>
                        ) : null}
                        {filteredRuns.map((runId) => (
                          <option key={runId} value={runId}>
                            {runId}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}

                  <div className="field">
                    <label htmlFor="telemetry-channel-select" className="field-label">
                      Dataset Channel
                    </label>
                    <select
                      id="telemetry-channel-select"
                      className="field-select mono"
                      value={selectedChannelId}
                      disabled={channelsList.length === 0}
                      onChange={(event) =>
                        updateSelection(
                          selectedRunId,
                          event.target.value,
                          mode === "compare" ? selectedRunBId : undefined
                        )
                      }
                    >
                      {channelsList.length === 0 ? (
                        <option value="">
                          {channelsState.status === "loading"
                            ? "Loading channels..."
                            : "No channels available"}
                        </option>
                      ) : null}
                      {channelsList.map((ch) => (
                        <option key={ch.channel_id} value={ch.channel_id}>
                          {ch.channel_id}
                          {ch.spacecraft ? ` (${ch.spacecraft})` : ""}
                          {!ch.included ? " [excluded]" : ""}
                        </option>
                      ))}
                    </select>
                  </div>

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
                        setMergeGapSteps(Math.max(0, Number(event.target.value) || 0))
                      }
                    />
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
                        setMinIntervalSteps(Math.max(1, Number(event.target.value) || 1))
                      }
                    />
                  </div>

                  <div className="field">
                    <div className="export-actions">
                      <button
                        type="button"
                        className="btn btn--primary"
                        disabled={!canScore}
                        onClick={() => void runScoring()}
                      >
                        {isScoringBusy
                          ? "Scoring..."
                          : mode === "compare"
                            ? "Compare Runs"
                            : "Score Channel"}
                      </button>
                      {mode === "single" ? (
                        <button
                          type="button"
                          className="btn"
                          disabled={!canScore || replayState.status === "loading"}
                          onClick={() => void runReplay()}
                        >
                          {replayState.status === "loading"
                            ? "Replaying..."
                            : "Replay Stream"}
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>

                {telemetrySource === "upload" ? (
                  <TelemetryUploadPanel
                    runId={selectedRunId}
                    channelId={selectedChannelId}
                    uploadedTelemetry={uploadedTelemetry}
                    onUploaded={(data) => {
                      resetScoringResults();
                      setUploadedTelemetry(data);
                    }}
                    onClear={() => {
                      resetScoringResults();
                      setUploadedTelemetry(null);
                    }}
                  />
                ) : null}

                {!channelTrainedInRun ? (
                  <div className="alert alert--warn">
                    <div className="alert-title">Channel not in selected run</div>
                    <p className="alert-body">
                      Channel <code className="mono">{selectedChannelId}</code> is not
                      listed in <code className="mono">{selectedRunId}</code>&apos;s{" "}
                      <code className="mono">channel_ids</code>. Scoring this
                      combination may fail if the selected run has no saved artifact for
                      this channel.
                    </p>
                  </div>
                ) : null}

                {mode === "compare" && !channelTrainedInRunB ? (
                  <div className="alert alert--warn">
                    <div className="alert-title">Channel not in Run B</div>
                    <p className="alert-body">
                      Channel <code className="mono">{selectedChannelId}</code> is not
                      listed in <code className="mono">{selectedRunBId}</code>&apos;s{" "}
                      <code className="mono">channel_ids</code>.
                    </p>
                  </div>
                ) : null}

                {compareCompatibilityError ? (
                  <div className="alert alert--error" role="alert">
                    <div className="alert-title">Incompatible runs for comparison</div>
                    <p className="alert-body">{compareCompatibilityError}</p>
                  </div>
                ) : null}
              </section>

              {featureCount > 1 &&
              ((mode === "single" &&
                (scoreState.status === "ready" ||
                  replayState.status === "ready")) ||
                (mode === "compare" &&
                  (compareRunAState.status === "ready" ||
                    compareRunBState.status === "ready"))) ? (
                <section className="card" aria-label="Multi-feature telemetry selection">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">Telemetry Feature Selection</h2>
                      <p className="card-subtitle">
                        Select one or more features to plot simultaneously (no extra
                        API requests are made when toggling features).
                      </p>
                    </div>
                    <div className="feature-quick-actions">
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={normalizeTelemetry}
                          onChange={(event) =>
                            setNormalizeTelemetry(event.target.checked)
                          }
                        />
                        Normalize scales (0–1)
                      </label>
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() =>
                          setSelectedFeatures(
                            Array.from(
                              { length: Math.min(4, featureCount) },
                              (_, i) => i
                            )
                          )
                        }
                      >
                        First {Math.min(4, featureCount)}
                      </button>
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() => setSelectedFeatures([0])}
                      >
                        Reset (F0)
                      </button>
                    </div>
                  </div>
                  <div className="feature-chips-bar" role="group" aria-label="Telemetry features">
                    {Array.from({ length: featureCount }, (_, idx) => {
                      const active = selectedFeatures.includes(idx);
                      const customName = activeTelemetryMatrix?.feature_names?.[idx];
                      const label =
                        customName && customName.trim().length > 0
                          ? `${customName} (F${idx})`
                          : `F${idx}`;
                      return (
                        <button
                          key={idx}
                          type="button"
                          className={`feature-chip mono${active ? " feature-chip--active" : ""}`}
                          aria-pressed={active}
                          onClick={() => toggleFeature(idx)}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {mode === "compare" ? (
                <RunComparisonView
                  runAId={selectedRunId}
                  runBId={selectedRunBId}
                  runAState={compareRunAState}
                  runBState={compareRunBState}
                  groundTruthState={groundTruthState}
                  telemetrySeriesList={telemetrySeriesList}
                  normalizeTelemetry={normalizeTelemetry}
                  featureNames={activeTelemetryMatrix?.feature_names}
                />
              ) : null}

              {mode === "single" && replayState.status !== "idle" ? (
                <StreamReplayPlayer
                  state={replayState}
                  telemetrySeriesList={telemetrySeriesList}
                  normalizeTelemetry={normalizeTelemetry}
                  selectedIntervalIndex={
                    investigationOrigin === "replay"
                      ? investigationState.intervalIndex
                      : null
                  }
                  isInvestigating={
                    investigationOrigin === "replay" &&
                    investigationState.status === "loading"
                  }
                  onInvestigateInterval={(idx) =>
                    void runInvestigation(idx, "replay")
                  }
                  onRetry={() => void runReplay()}
                  onClose={() => {
                    resetReplay();
                    if (investigationOrigin === "replay") {
                      resetInvestigation();
                    }
                  }}
                />
              ) : null}

              {mode === "single" && scoreState.status === "loading" ? (
                <section className="card" role="status">
                  <div className="alert">
                    <div className="alert-title">Running inference...</div>
                    <p className="alert-body">
                      Scoring <code className="mono">{selectedChannelId}</code> with{" "}
                      <code className="mono">{selectedRunId}</code>.
                    </p>
                  </div>
                </section>
              ) : null}

              {mode === "single" && scoreState.status === "error" ? (
                <section className="card" role="alert">
                  <div className="alert alert--error">
                    <div className="alert-title">Scoring failed</div>
                    <p className="alert-body">{scoreState.error.message}</p>
                    <div>
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() => void runScoring()}
                      >
                        Retry
                      </button>
                    </div>
                  </div>
                </section>
              ) : null}

              {mode === "single" && scoreState.status === "ready" ? (
                <>
                  <section className="ov-summary-grid" aria-label="Scoring summary">
                    <div className="ov-summary-cell">
                      <span className="ov-kv-label">Model Type</span>
                      <span className="ov-summary-value mono">
                        {scoreState.data.model_type}
                      </span>
                      <span className="ov-summary-meta mono">
                        {scoreState.data.run_id} / {scoreState.data.channel_id}
                      </span>
                    </div>
                    <div className="ov-summary-cell">
                      <span className="ov-kv-label">Saved Threshold</span>
                      <span className="ov-summary-value mono">
                        {scoreState.data.threshold.toFixed(4)}
                      </span>
                      <span className="ov-summary-meta mono">
                        Method: {scoreState.data.threshold_method}
                      </span>
                    </div>
                    <div className="ov-summary-cell">
                      <span className="ov-kv-label">Model-Detected Intervals</span>
                      <span className="ov-summary-value mono">
                        {scoreState.data.intervals.length}
                      </span>
                      <span className="ov-summary-meta mono">
                        {scoreState.data.n_timesteps} steps ·{" "}
                        {scoreState.data.n_windows} windows
                      </span>
                    </div>
                    <div className="ov-summary-cell">
                      <span className="ov-kv-label">Ground-Truth Intervals</span>
                      <span className="ov-summary-value mono">
                        {groundTruthState.status === "ready"
                          ? groundTruthState.data.available
                            ? groundTruthState.data.intervals.length
                            : "Unavailable"
                          : "—"}
                      </span>
                      <span className="ov-summary-meta">
                        Reference labels only (not model detections)
                      </span>
                    </div>
                  </section>

                  <section className="card" aria-labelledby="timeline-heading">
                    <div className="card-header">
                      <div>
                        <h2 id="timeline-heading" className="card-title">
                          Telemetry &amp; Anomaly Score Timeline
                        </h2>
                        <p className="card-subtitle">
                          Model detections and reference ground-truth intervals are
                          rendered on separate visual layers.
                        </p>
                      </div>
                    </div>

                    {groundTruthState.status === "ready" &&
                    !groundTruthState.data.available ? (
                      <div className="alert alert--warn">
                        <div className="alert-title">Ground truth unavailable</div>
                        <p className="alert-body">
                          {groundTruthState.data.reason ??
                            "No unambiguous ground-truth intervals are available for this channel."}
                        </p>
                      </div>
                    ) : null}

                    <ScoreTimelineChart
                      timestepScores={scoreState.data.timestep_scores}
                      threshold={scoreState.data.threshold}
                      modelIntervals={scoreState.data.intervals}
                      groundTruthIntervals={
                        groundTruthState.status === "ready" &&
                        groundTruthState.data.available
                          ? groundTruthState.data.intervals
                          : []
                      }
                      groundTruthAvailable={
                        groundTruthState.status === "ready" &&
                        groundTruthState.data.available
                      }
                      telemetrySeriesList={telemetrySeriesList}
                      normalizeTelemetry={normalizeTelemetry}
                    />
                  </section>

                  <div className="ov-bottom-grid">
                    <IntervalsTableCard
                      score={scoreState.data}
                      title={`Model-Detected Intervals (${scoreState.data.intervals.length})`}
                      featureNames={activeTelemetryMatrix?.feature_names}
                      selectedIntervalIndex={
                        investigationOrigin === "score"
                          ? investigationState.intervalIndex
                          : null
                      }
                      isInvestigating={
                        investigationOrigin === "score" &&
                        investigationState.status === "loading"
                      }
                      onInvestigateInterval={(idx) =>
                        void runInvestigation(idx, "score")
                      }
                    />

                    <section className="card" aria-labelledby="gt-intervals-heading">
                      <h2 id="gt-intervals-heading" className="card-title">
                        Ground-Truth Intervals (Reference Labels)
                      </h2>
                      {groundTruthState.status === "error" ? (
                        <div className="alert alert--error">
                          <div className="alert-title">Ground truth request failed</div>
                          <p className="alert-body">{groundTruthState.error.message}</p>
                        </div>
                      ) : groundTruthState.status === "ready" &&
                        !groundTruthState.data.available ? (
                        <p className="muted-note">
                          Unavailable:{" "}
                          {groundTruthState.data.reason ??
                            "No unambiguous labels for this channel."}
                        </p>
                      ) : groundTruthState.status === "ready" &&
                        groundTruthState.data.intervals.length === 0 ? (
                        <p className="muted-note">
                          No labeled anomaly intervals for this channel.
                        </p>
                      ) : groundTruthState.status === "ready" ? (
                        <div className="table-wrap">
                          <table className="data-table">
                            <thead>
                              <tr>
                                <th>Range</th>
                                <th>Steps</th>
                                <th>Anomaly Class</th>
                              </tr>
                            </thead>
                            <tbody>
                              {groundTruthState.data.intervals.map((gt, idx) => (
                                <tr key={`${gt.start_idx}-${gt.end_idx}-${idx}`}>
                                  <td className="mono">
                                    [{gt.start_idx}, {gt.end_idx}]
                                  </td>
                                  <td className="mono">
                                    {gt.end_idx - gt.start_idx + 1}
                                  </td>
                                  <td className="mono">{gt.anomaly_class ?? "—"}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="muted-note">No ground truth loaded.</p>
                      )}
                    </section>
                  </div>
                </>
              ) : null}

              {mode === "single" && investigationState.status !== "idle" ? (
                <IntervalInvestigationPanel
                  panelRef={investigationPanelRef}
                  state={investigationState}
                  contextBeforeSteps={contextBeforeSteps}
                  contextAfterSteps={contextAfterSteps}
                  topKChannels={topKChannels}
                  includeGroundTruth={
                    telemetrySource === "dataset" &&
                    includeGroundTruthInInvestigation
                  }
                  selectedFeatures={selectedFeatures}
                  onToggleFeatureIndex={toggleFeature}
                  onChangeContextBefore={setContextBeforeSteps}
                  onChangeContextAfter={setContextAfterSteps}
                  onChangeTopK={setTopKChannels}
                  onChangeIncludeGroundTruth={
                    setIncludeGroundTruthInInvestigation
                  }
                  onRefresh={() => {
                    if (investigationState.intervalIndex !== null) {
                      void runInvestigation(
                        investigationState.intervalIndex,
                        investigationOrigin ?? "score"
                      );
                    }
                  }}
                  onClose={resetInvestigation}
                />
              ) : null}
            </div>
          </div>
        </main>

        <SiteFooter />
      </div>
    </div>
  );
}
