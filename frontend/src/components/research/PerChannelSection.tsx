import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ApiError, apiClient } from "../../api/client";
import type {
  RunChannelEvaluationResponse,
  RunMetadataResponse,
} from "../../api/types";
import {
  formatModelDisplayName,
  formatResearchInt,
  formatResearchMetric,
} from "../../utils/researchCatalog";
import { StateNotice, StatusBadge } from "../ui";

interface PerChannelSectionProps {
  runs: RunMetadataResponse[];
}

export function PerChannelSection({ runs }: PerChannelSectionProps) {
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [channelQuery, setChannelQuery] = useState<string>("");
  const [onlyZeroDet, setOnlyZeroDet] = useState<boolean>(false);
  const [evalData, setEvalData] =
    useState<RunChannelEvaluationResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeRunId = useMemo(() => {
    if (selectedRunId && runs.some((r) => r.run_id === selectedRunId)) {
      return selectedRunId;
    }
    return runs[0]?.run_id ?? "";
  }, [runs, selectedRunId]);

  useEffect(() => {
    if (!activeRunId) {
      setEvalData(null);
      setErrorMessage(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setErrorMessage(null);

    apiClient
      .getRunEvaluation(activeRunId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setEvalData(data);
          setLoading(false);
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
            : "Failed to load per-channel evaluation.";
        setErrorMessage(msg);
        setLoading(false);
      });

    return () => controller.abort();
  }, [activeRunId]);

  const filteredChannels = useMemo(() => {
    if (!evalData) return [];
    const needle = channelQuery.trim().toLowerCase();
    return evalData.channels.filter((ch) => {
      if (onlyZeroDet && ch.detected_events !== 0) {
        return false;
      }
      if (needle && !ch.channel_id.toLowerCase().includes(needle)) {
        return false;
      }
      return true;
    });
  }, [evalData, channelQuery, onlyZeroDet]);

  const summaryStats = useMemo(() => {
    if (!evalData || evalData.channels.length === 0) return null;
    const total = evalData.channels.length;
    const zeroDet = evalData.channels.filter(
      (c) => c.detected_events === 0
    ).length;
    const highFar = evalData.channels.filter(
      (c) => typeof c.false_alarm_rate === "number" && c.false_alarm_rate >= 0.9
    ).length;
    return { total, zeroDet, highFar };
  }, [evalData]);

  return (
    <section
      className="research-section"
      aria-labelledby="per-channel-performance-heading"
    >
      <div className="research-section-header">
        <h2
          id="per-channel-performance-heading"
          className="research-section-title"
        >
          Per-Channel Performance
        </h2>
        <p className="research-section-subtitle">
          Inspect channel-level F1, event recall, false-alarm rate, and
          detection delay across individual spacecraft telemetry channels.
        </p>
      </div>

      {runs.length === 0 ? (
        <StateNotice
          tone="neutral"
          title="No Runs Available"
          message="Per-channel evaluation requires at least one discovered experiment run."
        />
      ) : (
        <div className="research-card-surface">
          <div className="research-filter-row">
            <label className="field">
              <span className="field-label">Experiment Run</span>
              <select
                className="select"
                aria-label="Select run for per-channel evaluation"
                value={activeRunId}
                onChange={(e) => setSelectedRunId(e.target.value)}
              >
                {runs.map((r) => (
                  <option key={r.run_id} value={r.run_id}>
                    {r.run_id} — {formatModelDisplayName(r.model_type)}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span className="field-label">Filter Channel</span>
              <input
                type="search"
                className="input"
                aria-label="Filter channels by ID"
                placeholder="e.g. P-1"
                value={channelQuery}
                onChange={(e) => setChannelQuery(e.target.value)}
              />
            </label>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={onlyZeroDet}
                onChange={(e) => setOnlyZeroDet(e.target.checked)}
              />
              <span>Only 0-detection channels</span>
            </label>
          </div>

          {summaryStats ? (
            <div className="research-chip-row research-summary-strip">
              <span className="research-chip">
                Channels: {summaryStats.total}
              </span>
              <span className="research-chip">
                Zero-detection channels: {summaryStats.zeroDet}/
                {summaryStats.total}
              </span>
              <span className="research-chip">
                FAR &gt;= 0.90 channels: {summaryStats.highFar}/
                {summaryStats.total}
              </span>
            </div>
          ) : null}

          {errorMessage ? (
            <StateNotice
              tone="error"
              title="Per-Channel Evaluation Unavailable"
              message={errorMessage}
            />
          ) : loading ? (
            <StateNotice
              tone="neutral"
              title="Loading Per-Channel Evaluation"
              message={`Loading channel breakdown for ${activeRunId}...`}
            />
          ) : filteredChannels.length === 0 ? (
            <StateNotice
              tone="neutral"
              title="No Matching Channels"
              message="No channels in this run match the current filter."
            />
          ) : (
            <div className="research-table-wrap">
              <table className="research-table">
                <thead>
                  <tr>
                    <th>Channel</th>
                    <th className="num">Test Steps</th>
                    <th className="num">Threshold</th>
                    <th className="num">Precision</th>
                    <th className="num">Recall</th>
                    <th className="num">F1</th>
                    <th className="num">FAR</th>
                    <th className="num">Events (Det/Tot)</th>
                    <th className="num">Event Recall</th>
                    <th className="num">Mean Delay</th>
                    <th>Inspect</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredChannels.map((ch) => {
                    const isZeroDet = ch.detected_events === 0;
                    const isHighFar =
                      typeof ch.false_alarm_rate === "number" &&
                      ch.false_alarm_rate >= 0.9;
                    return (
                      <tr
                        key={ch.channel_id}
                        className={
                          isZeroDet ? "research-row-muted" : undefined
                        }
                      >
                        <td className="mono">{ch.channel_id}</td>
                        <td className="num mono">
                          {formatResearchInt(ch.test_length)}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(ch.threshold, 3)}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(ch.precision)}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(ch.recall)}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(ch.f1)}
                        </td>
                        <td className="num mono">
                          {isHighFar && typeof ch.false_alarm_rate === "number" ? (
                            <StatusBadge tone="warn">
                              {ch.false_alarm_rate.toFixed(3)}
                            </StatusBadge>
                          ) : (
                            formatResearchMetric(ch.false_alarm_rate)
                          )}
                        </td>
                        <td className="num mono">
                          {ch.detected_events !== null &&
                          ch.detected_events !== undefined &&
                          ch.total_events !== null &&
                          ch.total_events !== undefined
                            ? `${ch.detected_events}/${ch.total_events}`
                            : "Unavailable"}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(ch.event_recall)}
                        </td>
                        <td className="num mono">
                          {formatResearchMetric(ch.mean_detection_delay, 1)}
                        </td>
                        <td>
                          <Link
                            to={`/telemetry?run=${encodeURIComponent(activeRunId)}&channel=${encodeURIComponent(ch.channel_id)}`}
                            className="research-inline-link"
                          >
                            Telemetry
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
