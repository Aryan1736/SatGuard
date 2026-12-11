import type {
  DatasetChannelSummarySchema,
  DatasetChannelsResponse,
} from "../../api/types";
import type { ComparisonLoadState } from "./RunComparisonView";

interface DatasetChannelSelectorProps {
  channelsState: ComparisonLoadState<DatasetChannelsResponse>;
  channelsList: DatasetChannelSummarySchema[];
  selectedChannelId: string;
  includedOnly: boolean;
  onChangeIncludedOnly: (value: boolean) => void;
  onSelectChannel: (channelId: string) => void;
  onRetry: () => void;
}

export function DatasetChannelSelector({
  channelsState,
  channelsList,
  selectedChannelId,
  includedOnly,
  onChangeIncludedOnly,
  onSelectChannel,
  onRetry,
}: DatasetChannelSelectorProps) {
  const selectedChannel =
    channelsList.find((ch) => ch.channel_id === selectedChannelId) ?? null;

  return (
    <div className="wf-subpanel">
      <div className="wf-subpanel-header">
        <div>
          <h3 className="wf-subpanel-title">NASA SMAP / MSL Benchmark Channel</h3>
          <p className="muted-note">
            Select a held-out <code className="mono">test</code> split channel from the
            manifest. Training and validation splits are never altered.
          </p>
        </div>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={includedOnly}
            onChange={(event) => onChangeIncludedOnly(event.target.checked)}
          />
          Included channels only
        </label>
      </div>

      {channelsState.status === "error" ? (
        <div className="alert alert--error" role="alert">
          <div className="alert-title">Unable to load dataset channels</div>
          <p className="alert-body">
            {channelsState.error.message} Check that the backend dataset manifest is
            available and retry.
          </p>
          <div>
            <button type="button" className="btn btn--sm" onClick={onRetry}>
              Retry
            </button>
          </div>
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
          onChange={(event) => onSelectChannel(event.target.value)}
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

      {channelsState.status === "ready" && channelsList.length === 0 ? (
        <div className="alert alert--warn" style={{ marginTop: "10px" }}>
          <div className="alert-title">No channels match the current filter</div>
          <p className="alert-body">
            Uncheck &ldquo;Included channels only&rdquo; or verify the server dataset
            manifest.
          </p>
        </div>
      ) : null}

      {selectedChannel ? (
        <>
          <dl className="wf-meta-strip" aria-label="Selected channel metadata">
            <div>
              <dt>Dataset / Spacecraft</dt>
              <dd className="mono">{selectedChannel.spacecraft ?? "Unknown"}</dd>
            </div>
            <div>
              <dt>Selected Channel</dt>
              <dd className="mono">
                {selectedChannel.channel_id}
                {selectedChannel.included ? " (Included)" : " (Excluded)"}
              </dd>
            </div>
            <div>
              <dt>Number of Samples</dt>
              <dd className="mono">
                {selectedChannel.sample_count !== null
                  ? selectedChannel.sample_count.toLocaleString()
                  : "—"}
              </dd>
            </div>
            <div>
              <dt>Ground Truth Availability</dt>
              <dd className="mono">
                {selectedChannel.has_ground_truth ? "Available" : "Unavailable"}
              </dd>
            </div>
          </dl>

          <details className="wf-details-disclosure">
            <summary>Dataset Details</summary>
            <dl className="wf-details-grid">
              <div>
                <dt>Test Split</dt>
                <dd className="mono">
                  {selectedChannel.has_test_data ? "Available" : "Unavailable"}
                </dd>
              </div>
              <div>
                <dt>Policy Status</dt>
                <dd className="mono">
                  {selectedChannel.included ? "Included" : "Excluded"}
                </dd>
              </div>
              {selectedChannel.notes ? (
                <div>
                  <dt>Manifest Note</dt>
                  <dd>{selectedChannel.notes}</dd>
                </div>
              ) : null}
            </dl>
          </details>
        </>
      ) : null}

      {selectedChannel && !selectedChannel.has_test_data ? (
        <div className="alert alert--warn" style={{ marginTop: "10px" }}>
          <div className="alert-title">Test telemetry unavailable</div>
          <p className="alert-body">
            Channel <code className="mono">{selectedChannel.channel_id}</code> does not
            have held-out test data on this server. Select another channel or upload
            custom telemetry.
          </p>
        </div>
      ) : null}
    </div>
  );
}
