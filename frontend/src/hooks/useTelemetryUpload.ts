import { useCallback, useState } from "react";
import { ApiError, apiClient } from "../api/client";
import type { TelemetryUploadResponse } from "../api/types";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB (matches backend MAX_UPLOAD_BYTES)

export type UploadStatusState =
  | { status: "idle"; error: null }
  | { status: "uploading"; error: null }
  | { status: "error"; error: string };

export interface UseTelemetryUploadResult {
  uploadedTelemetry: TelemetryUploadResponse | null;
  uploadState: UploadStatusState;
  uploadFile: (
    file: File,
    options?: { runId?: string; channelId?: string }
  ) => Promise<TelemetryUploadResponse | null>;
  clearUpload: () => void;
  setUploadedTelemetry: (data: TelemetryUploadResponse | null) => void;
}

/**
 * Validates and uploads a custom .npy or .csv telemetry file via POST /telemetry/upload.
 * Performs client-side extension, non-empty, and max-size checks before sending to the server.
 */
export function useTelemetryUpload(
  onUploadedSuccess?: (data: TelemetryUploadResponse) => void,
  onCleared?: () => void
): UseTelemetryUploadResult {
  const [uploadedTelemetry, setUploadedTelemetry] =
    useState<TelemetryUploadResponse | null>(null);
  const [uploadState, setUploadState] = useState<UploadStatusState>({
    status: "idle",
    error: null,
  });

  const clearUpload = useCallback(() => {
    setUploadState({ status: "idle", error: null });
    setUploadedTelemetry(null);
    onCleared?.();
  }, [onCleared]);

  const uploadFile = useCallback(
    async (
      file: File,
      options?: { runId?: string; channelId?: string }
    ): Promise<TelemetryUploadResponse | null> => {
      const lower = file.name.toLowerCase();
      if (!lower.endsWith(".npy") && !lower.endsWith(".csv")) {
        setUploadState({
          status: "error",
          error: `Unsupported file "${file.name}". Please select a .npy or .csv file.`,
        });
        return null;
      }

      if (file.size === 0) {
        setUploadState({
          status: "error",
          error: `File "${file.name}" is empty. Provide a non-empty .npy or .csv telemetry matrix.`,
        });
        return null;
      }

      if (file.size > MAX_UPLOAD_BYTES) {
        const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
        setUploadState({
          status: "error",
          error: `File "${file.name}" is ${sizeMb} MiB, which exceeds the 10 MiB upload limit.`,
        });
        return null;
      }

      setUploadState({ status: "uploading", error: null });
      try {
        const parsed = await apiClient.uploadTelemetry(file, {
          runId: options?.runId || undefined,
          channelId: options?.channelId || undefined,
        });
        setUploadState({ status: "idle", error: null });
        setUploadedTelemetry(parsed);
        onUploadedSuccess?.(parsed);
        return parsed;
      } catch (err) {
        const message =
          err instanceof ApiError
            ? err.detail || err.message
            : err instanceof Error
              ? err.message
              : "Failed to upload and validate telemetry file.";
        setUploadState({ status: "error", error: message });
        return null;
      }
    },
    [onUploadedSuccess]
  );

  return {
    uploadedTelemetry,
    uploadState,
    uploadFile,
    clearUpload,
    setUploadedTelemetry,
  };
}
