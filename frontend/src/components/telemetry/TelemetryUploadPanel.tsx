import { useRef, useState } from "react";
import { ApiError, apiClient } from "../../api/client";
import type { TelemetryUploadResponse } from "../../api/types";

interface TelemetryUploadPanelProps {
  runId: string;
  channelId: string;
  uploadedTelemetry: TelemetryUploadResponse | null;
  onUploaded: (data: TelemetryUploadResponse) => void;
  onClear: () => void;
}

export function TelemetryUploadPanel({
  runId,
  channelId,
  uploadedTelemetry,
  onUploaded,
  onClear,
}: TelemetryUploadPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploadState, setUploadState] = useState<
    | { status: "idle"; error: null }
    | { status: "uploading"; error: null }
    | { status: "error"; error: string }
  >({ status: "idle", error: null });

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".npy") && !lower.endsWith(".csv")) {
      setUploadState({
        status: "error",
        error: `Unsupported file "${file.name}". Please select a .npy or .csv file.`,
      });
      return;
    }

    setUploadState({ status: "uploading", error: null });
    try {
      const parsed = await apiClient.uploadTelemetry(file, {
        runId: runId || undefined,
        channelId: channelId || undefined,
      });
      setUploadState({ status: "idle", error: null });
      onUploaded(parsed);
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.detail || err.message
          : err instanceof Error
            ? err.message
            : "Failed to upload and validate telemetry file.";
      setUploadState({ status: "error", error: message });
    }
  };

  return (
    <div className="upload-panel">
      <div className="upload-panel-row">
        <div className="field" style={{ flex: 1 }}>
          <label htmlFor="custom-telemetry-file" className="field-label">
            Upload Custom Telemetry (.npy / .csv)
          </label>
          <input
            ref={inputRef}
            id="custom-telemetry-file"
            type="file"
            accept=".npy,.csv"
            className="field-input mono"
            disabled={uploadState.status === "uploading"}
            onChange={(event) => void handleFileChange(event)}
          />
          <p className="muted-note" style={{ marginTop: "4px" }}>
            Validated on the backend via <code className="mono">POST /telemetry/upload</code>{" "}
            (<code className="mono">allow_pickle=False</code> for <code className="mono">.npy</code>,
            finite numeric matrix required). Associated with the selected{" "}
            <code className="mono">(run_id, channel_id)</code> artifact for session scoring only;
            bundled datasets and artifacts remain unmodified.
          </p>
        </div>

        {uploadedTelemetry ? (
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => {
              if (inputRef.current) {
                inputRef.current.value = "";
              }
              setUploadState({ status: "idle", error: null });
              onClear();
            }}
          >
            Clear Upload
          </button>
        ) : null}
      </div>

      {uploadState.status === "uploading" ? (
        <div className="alert" role="status" style={{ marginTop: "10px" }}>
          <div className="alert-title">Validating uploaded telemetry...</div>
          <p className="alert-body">
            Checking file format, shape, finite numeric values, and artifact compatibility.
          </p>
        </div>
      ) : null}

      {uploadState.status === "error" ? (
        <div className="alert alert--error" role="alert" style={{ marginTop: "10px" }}>
          <div className="alert-title">Upload validation failed</div>
          <p className="alert-body">{uploadState.error}</p>
        </div>
      ) : null}

      {uploadedTelemetry ? (
        <div className="alert" role="status" style={{ marginTop: "10px" }}>
          <div className="alert-title">
            Loaded custom {uploadedTelemetry.file_format.toUpperCase()} telemetry:{" "}
            <code className="mono">{uploadedTelemetry.filename}</code>
          </div>
          <p className="alert-body mono">
            {uploadedTelemetry.n_timesteps} timesteps × {uploadedTelemetry.n_features} features
            {uploadedTelemetry.timestamps
              ? ` · ${uploadedTelemetry.timestamps.length} timestamps parsed`
              : ""}
            {uploadedTelemetry.run_id && uploadedTelemetry.channel_id
              ? ` · validated against (${uploadedTelemetry.run_id}, ${uploadedTelemetry.channel_id})`
              : ""}
          </p>
        </div>
      ) : null}
    </div>
  );
}
