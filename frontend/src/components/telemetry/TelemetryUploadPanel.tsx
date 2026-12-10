import { useRef } from "react";
import type { TelemetryUploadResponse } from "../../api/types";
import { useTelemetryUpload } from "../../hooks/useTelemetryUpload";

interface TelemetryUploadPanelProps {
  runId: string;
  channelId: string;
  expectedInputFeatures?: number | null;
  windowLength?: number | null;
  uploadedTelemetry: TelemetryUploadResponse | null;
  onUploaded: (data: TelemetryUploadResponse) => void;
  onClear: () => void;
}

export function TelemetryUploadPanel({
  runId,
  channelId,
  expectedInputFeatures = null,
  windowLength = null,
  uploadedTelemetry,
  onUploaded,
  onClear,
}: TelemetryUploadPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { uploadState, uploadFile, clearUpload } = useTelemetryUpload(
    onUploaded,
    onClear
  );

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    await uploadFile(file, {
      runId: runId || undefined,
      channelId: channelId || undefined,
    });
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
          <p className="muted-note" style={{ marginTop: "6px" }}>
            <strong>Requirements:</strong> <code className="mono">.csv</code> (numeric
            columns, optional <code className="mono">timestamp</code> column) or{" "}
            <code className="mono">.npy</code> (<code className="mono">allow_pickle=False</code>
            , 2D finite numeric matrix), max <code className="mono">10 MiB</code>
            {expectedInputFeatures !== null
              ? `, ${expectedInputFeatures} features expected`
              : ""}
            {windowLength !== null ? `, ≥ ${windowLength} timesteps` : ""}.
          </p>
          <p className="muted-note" style={{ marginTop: "4px" }}>
            Validated on the backend via <code className="mono">POST /telemetry/upload</code>{" "}
            for this session only. Uploaded files are <strong>not</strong> permanently
            stored on the server, and bundled datasets/artifacts remain unmodified.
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
              clearUpload();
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
          <p className="muted-note mono" style={{ marginTop: "4px" }}>
            {uploadedTelemetry.feature_names &&
            uploadedTelemetry.feature_names.length > 0
              ? `Features: ${uploadedTelemetry.feature_names
                  .slice(0, 6)
                  .map((name, idx) => `F${idx}: ${name}`)
                  .join(", ")}${
                  uploadedTelemetry.feature_names.length > 6
                    ? `, +${uploadedTelemetry.feature_names.length - 6} more`
                    : ""
                }`
              : `No header names supplied; using default feature indices (F0–F${Math.max(0, uploadedTelemetry.n_features - 1)}).`}
          </p>
        </div>
      ) : null}
    </div>
  );
}
