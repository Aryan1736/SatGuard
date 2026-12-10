import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, apiClient } from "../api/client";
import type {
  DatasetChannelSummarySchema,
  DatasetChannelsResponse,
} from "../api/types";
import type { ComparisonLoadState } from "../components/telemetry/RunComparisonView";

export interface UseDatasetChannelsResult {
  includedOnly: boolean;
  setIncludedOnly: (value: boolean) => void;
  channelsState: ComparisonLoadState<DatasetChannelsResponse>;
  channelsList: DatasetChannelSummarySchema[];
  retryChannels: () => void;
}

/**
 * Fetches bundled SMAP/MSL dataset channel metadata from GET /datasets/smap-msl/channels
 * with AbortController cleanup and manual retry support.
 */
export function useDatasetChannels(initialIncludedOnly = false): UseDatasetChannelsResult {
  const [includedOnly, setIncludedOnly] = useState(initialIncludedOnly);
  const [channelsState, setChannelsState] = useState<
    ComparisonLoadState<DatasetChannelsResponse>
  >({ status: "loading", data: null, error: null });
  const [channelsNonce, setChannelsNonce] = useState(0);

  const retryChannels = useCallback(() => {
    setChannelsNonce((n) => n + 1);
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

  const channelsList = useMemo(
    () => (channelsState.status === "ready" ? channelsState.data.channels : []),
    [channelsState]
  );

  return {
    includedOnly,
    setIncludedOnly,
    channelsState,
    channelsList,
    retryChannels,
  };
}
