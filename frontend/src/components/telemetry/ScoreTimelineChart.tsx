import { useMemo, useState, type KeyboardEvent, type MouseEvent } from "react";
import type {
  AnomalyIntervalSchema,
  GroundTruthIntervalSchema,
} from "../../api/types";

export interface TelemetrySeriesItem {
  index: number;
  label: string;
  values: number[];
  color?: string;
}

export const FEATURE_PALETTE = [
  "#a1a1aa",
  "#34d399",
  "#a78bfa",
  "#f472b6",
  "#60a5fa",
  "#facc15",
  "#2dd4bf",
  "#fb923c",
] as const;

interface ScoreTimelineChartProps {
  timestepScores: number[];
  threshold: number;
  modelIntervals: AnomalyIntervalSchema[];
  groundTruthIntervals: GroundTruthIntervalSchema[];
  groundTruthAvailable: boolean;
  telemetryFeatureSeries?: number[];
  featureIndex?: number;
  telemetrySeriesList?: TelemetrySeriesItem[];
  normalizeTelemetry?: boolean;
  selectedIntervalIndex?: number | null;
  onSelectInterval?: (intervalIndex: number) => void;
  indexOffset?: number;
}

const WIDTH = 920;
const SCORE_HEIGHT = 250;
const TELEMETRY_HEIGHT = 185;
const PAD_LEFT = 68;
const PAD_RIGHT = 18;
const PAD_TOP = 20;
const PAD_BOTTOM = 34;
const MAX_POINTS = 1000;

function formatAxisNumber(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e4 || (value !== 0 && abs < 1e-2)) {
    return value.toExponential(1);
  }
  return value.toFixed(2);
}

function formatReadoutScore(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e5 || (value !== 0 && abs < 1e-3)) {
    return value.toExponential(2);
  }
  return value.toFixed(4);
}

function buildPolylinePoints(
  values: number[],
  plotWidth: number,
  plotHeight: number,
  minVal: number,
  maxVal: number,
  yOffset: number
): string {
  if (values.length === 0) {
    return "";
  }
  const n = values.length;
  const step = Math.max(1, Math.floor(n / MAX_POINTS));
  const span = maxVal - minVal || 1;
  const points: string[] = [];

  for (let i = 0; i < n; i += step) {
    const x = PAD_LEFT + (n === 1 ? plotWidth / 2 : (i / (n - 1)) * plotWidth);
    const norm = (values[i] - minVal) / span;
    const y = yOffset + plotHeight - norm * plotHeight;
    points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }

  if ((n - 1) % step !== 0) {
    const lastIdx = n - 1;
    const x = PAD_LEFT + plotWidth;
    const norm = (values[lastIdx] - minVal) / span;
    const y = yOffset + plotHeight - norm * plotHeight;
    points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }

  return points.join(" ");
}

function indexToX(idx: number, total: number, plotWidth: number): number {
  if (total <= 1) {
    return PAD_LEFT;
  }
  return PAD_LEFT + (idx / (total - 1)) * plotWidth;
}

export function ScoreTimelineChart({
  timestepScores,
  threshold,
  modelIntervals,
  groundTruthIntervals,
  groundTruthAvailable,
  telemetryFeatureSeries,
  featureIndex = 0,
  telemetrySeriesList,
  normalizeTelemetry = false,
  selectedIntervalIndex = null,
  onSelectInterval,
  indexOffset = 0,
}: ScoreTimelineChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const n = timestepScores.length;
  const plotWidth = WIDTH - PAD_LEFT - PAD_RIGHT;
  const scorePlotHeight = SCORE_HEIGHT - PAD_TOP - PAD_BOTTOM;

  const { minScore, maxScore, thresholdY, scorePoints } = useMemo(() => {
    if (n === 0) {
      return {
        minScore: 0,
        maxScore: 1,
        thresholdY: PAD_TOP,
        scorePoints: "",
      };
    }
    let minVal = threshold;
    let maxVal = threshold;
    for (const s of timestepScores) {
      if (s < minVal) minVal = s;
      if (s > maxVal) maxVal = s;
    }
    const pad = (maxVal - minVal) * 0.08 || 0.5;
    const lo = Math.min(0, minVal);
    const hi = maxVal + pad;
    const span = hi - lo || 1;
    const tY =
      PAD_TOP + scorePlotHeight - ((threshold - lo) / span) * scorePlotHeight;

    return {
      minScore: lo,
      maxScore: hi,
      thresholdY: tY,
      scorePoints: buildPolylinePoints(
        timestepScores,
        plotWidth,
        scorePlotHeight,
        lo,
        hi,
        PAD_TOP
      ),
    };
  }, [timestepScores, threshold, n, plotWidth, scorePlotHeight]);

  const telemetryPlot = useMemo(() => {
    const rawList: TelemetrySeriesItem[] =
      telemetrySeriesList && telemetrySeriesList.length > 0
        ? telemetrySeriesList.filter((s) => s.values.length > 0)
        : telemetryFeatureSeries && telemetryFeatureSeries.length > 0
          ? [
              {
                index: featureIndex,
                label: `Feature ${featureIndex}`,
                values: telemetryFeatureSeries,
                color: FEATURE_PALETTE[0],
              },
            ]
          : [];

    if (rawList.length === 0) {
      return null;
    }

    const h = TELEMETRY_HEIGHT - PAD_TOP - PAD_BOTTOM;
    const usePerSeriesNorm = normalizeTelemetry && rawList.length > 1;

    const stats = rawList.map((series, idx) => {
      let lo = series.values[0];
      let hi = series.values[0];
      for (const v of series.values) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      return {
        index: series.index,
        label: series.label,
        color: series.color ?? FEATURE_PALETTE[idx % FEATURE_PALETTE.length],
        values: series.values,
        minVal: lo,
        maxVal: hi,
      };
    });

    let globalLo = stats[0].minVal;
    let globalHi = stats[0].maxVal;
    if (!usePerSeriesNorm) {
      for (const st of stats) {
        if (st.minVal < globalLo) globalLo = st.minVal;
        if (st.maxVal > globalHi) globalHi = st.maxVal;
      }
    } else {
      globalLo = 0;
      globalHi = 1;
    }

    const renderedSeries = stats.map((st) => {
      const lo = usePerSeriesNorm ? st.minVal : globalLo;
      const hi = usePerSeriesNorm ? st.maxVal : globalHi;
      return {
        index: st.index,
        label: st.label,
        color: st.color,
        minVal: st.minVal,
        maxVal: st.maxVal,
        points: buildPolylinePoints(st.values, plotWidth, h, lo, hi, PAD_TOP),
      };
    });

    return {
      minVal: globalLo,
      maxVal: globalHi,
      normalized: usePerSeriesNorm,
      series: renderedSeries,
    };
  }, [
    telemetrySeriesList,
    telemetryFeatureSeries,
    featureIndex,
    normalizeTelemetry,
    plotWidth,
  ]);

  const hoverDetails = useMemo(() => {
    if (hoverIdx === null || hoverIdx < 0 || hoverIdx >= n) {
      return null;
    }
    const scoreVal = timestepScores[hoverIdx];
    const sampleIdx = indexOffset + hoverIdx;
    const matchedDetIdx = modelIntervals.findIndex(
      (iv) => hoverIdx >= iv.start_idx && hoverIdx <= iv.end_idx
    );
    const matchedGt = groundTruthAvailable
      ? groundTruthIntervals.find(
          (gt) => hoverIdx >= gt.start_idx && hoverIdx <= gt.end_idx
        )
      : undefined;

    return {
      localIdx: hoverIdx,
      sampleIdx,
      scoreVal,
      exceeds: scoreVal > threshold,
      matchedDetIdx,
      matchedDet: matchedDetIdx >= 0 ? modelIntervals[matchedDetIdx] : null,
      matchedGt: matchedGt ?? null,
    };
  }, [
    hoverIdx,
    n,
    timestepScores,
    indexOffset,
    modelIntervals,
    groundTruthAvailable,
    groundTruthIntervals,
    threshold,
  ]);

  const handleSvgMouseMove = (event: MouseEvent<SVGSVGElement>) => {
    if (n === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((event.clientX - rect.left) / rect.width) * WIDTH;
    const clampedPlotX = Math.max(
      0,
      Math.min(plotWidth, svgX - PAD_LEFT)
    );
    const ratio = plotWidth > 0 ? clampedPlotX / plotWidth : 0;
    const idx = Math.round(ratio * Math.max(0, n - 1));
    setHoverIdx(Math.max(0, Math.min(n - 1, idx)));
  };

  const handleIntervalKeyDown = (
    event: KeyboardEvent<SVGRectElement>,
    idx: number
  ) => {
    if (!onSelectInterval) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelectInterval(idx);
    }
  };

  if (n === 0) {
    return null;
  }

  const hoverX =
    hoverDetails !== null ? indexToX(hoverDetails.localIdx, n, plotWidth) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <div className="chart-legend" aria-label="Chart legend">
        <span className="legend-item">
          <span className="legend-swatch legend-swatch--detection" />
          Model Detection ({modelIntervals.length})
        </span>
        <span className="legend-item">
          <span className="legend-swatch legend-swatch--threshold" />
          Threshold ({threshold.toFixed(4)})
        </span>
        <span className="legend-item">
          <span className="legend-swatch legend-swatch--ground-truth" />
          Ground Truth{" "}
          {groundTruthAvailable
            ? `(${groundTruthIntervals.length})`
            : "(Unavailable)"}
        </span>
      </div>

      {telemetryPlot ? (
        <div className="chart-block">
          <div className="telemetry-plot-header">
            <div>
              <h3 className="chart-section-title">
                Spacecraft Telemetry{" "}
                <span className="chart-section-meta mono">
                  ·{" "}
                  {telemetryPlot.series.length === 1
                    ? telemetryPlot.series[0].label
                    : `${telemetryPlot.series.length} Features`}{" "}
                  ({n} timesteps)
                  {telemetryPlot.normalized ? " · Normalized (0–1)" : ""}
                </span>
              </h3>
              <p className="chart-section-desc">
                Observed sensor values over time, with detected anomaly intervals
                highlighted.
              </p>
            </div>
            {telemetryPlot.series.length > 1 ? (
              <div className="chart-legend" aria-label="Telemetry feature legend">
                {telemetryPlot.series.map((s) => (
                  <span key={s.index} className="legend-item mono">
                    <span
                      className="legend-swatch legend-swatch--line"
                      style={{ borderTopColor: s.color }}
                    />
                    {s.label} [{formatAxisNumber(s.minVal)},{" "}
                    {formatAxisNumber(s.maxVal)}]
                  </span>
                ))}
              </div>
            ) : null}
          </div>
          <svg
            viewBox={`0 0 ${WIDTH} ${TELEMETRY_HEIGHT}`}
            className="chart-svg"
            role="img"
            aria-label={`Spacecraft telemetry (${telemetryPlot.series.map((s) => s.label).join(", ")}) across ${n} timesteps`}
            onMouseMove={handleSvgMouseMove}
            onMouseLeave={() => setHoverIdx(null)}
          >
            {[0, 0.5, 1].map((frac) => {
              const y =
                PAD_TOP +
                (TELEMETRY_HEIGHT - PAD_TOP - PAD_BOTTOM) * frac;
              return (
                <line
                  key={`tel-grid-${frac}`}
                  x1={PAD_LEFT}
                  y1={y}
                  x2={PAD_LEFT + plotWidth}
                  y2={y}
                  stroke="rgba(255, 255, 255, 0.06)"
                  strokeWidth="1"
                />
              );
            })}
            {modelIntervals.map((interval, idx) => {
              const x1 = indexToX(interval.start_idx, n, plotWidth);
              const x2 = indexToX(interval.end_idx, n, plotWidth);
              const w = Math.max(2, x2 - x1);
              const isSelected = selectedIntervalIndex === idx;
              return (
                <g key={`tel-det-${idx}-${interval.start_idx}`}>
                  <rect
                    x={x1}
                    y={PAD_TOP}
                    width={w}
                    height={TELEMETRY_HEIGHT - PAD_TOP - PAD_BOTTOM}
                    fill={
                      isSelected
                        ? "rgba(242, 92, 56, 0.26)"
                        : "rgba(242, 92, 56, 0.11)"
                    }
                    stroke={isSelected ? "#f25c38" : "none"}
                    strokeWidth={isSelected ? "1.2" : "0"}
                  />
                  {isSelected ? (
                    <rect
                      x={x1}
                      y={PAD_TOP - 4}
                      width={w}
                      height={4}
                      fill="#f25c38"
                    />
                  ) : null}
                </g>
              );
            })}
            <text
              x={8}
              y={PAD_TOP + 10}
              fill="#8a8a96"
              fontSize="10"
              fontFamily="monospace"
            >
              {formatAxisNumber(telemetryPlot.maxVal)}
            </text>
            <text
              x={8}
              y={
                PAD_TOP +
                (TELEMETRY_HEIGHT - PAD_TOP - PAD_BOTTOM) / 2 +
                3
              }
              fill="#8a8a96"
              fontSize="10"
              fontFamily="monospace"
            >
              {formatAxisNumber(
                (telemetryPlot.maxVal + telemetryPlot.minVal) / 2
              )}
            </text>
            <text
              x={8}
              y={TELEMETRY_HEIGHT - PAD_BOTTOM}
              fill="#8a8a96"
              fontSize="10"
              fontFamily="monospace"
            >
              {formatAxisNumber(telemetryPlot.minVal)}
            </text>
            {telemetryPlot.series.map((s) => (
              <polyline
                key={s.index}
                fill="none"
                stroke={s.color}
                strokeWidth="1.4"
                points={s.points}
              />
            ))}
            {hoverX !== null ? (
              <line
                x1={hoverX}
                y1={PAD_TOP}
                x2={hoverX}
                y2={TELEMETRY_HEIGHT - PAD_BOTTOM}
                stroke="#8a8a96"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            ) : null}
            <text
              x={PAD_LEFT}
              y={TELEMETRY_HEIGHT - 8}
              fill="#8a8a96"
              fontSize="10"
              fontFamily="monospace"
            >
              {indexOffset}
            </text>
            <text
              x={PAD_LEFT + plotWidth / 2 - 24}
              y={TELEMETRY_HEIGHT - 8}
              fill="#8a8a96"
              fontSize="10"
              fontFamily="monospace"
            >
              Timestep
            </text>
            <text
              x={PAD_LEFT + plotWidth - 40}
              y={TELEMETRY_HEIGHT - 8}
              fill="#8a8a96"
              fontSize="10"
              fontFamily="monospace"
            >
              {indexOffset + n - 1}
            </text>
          </svg>
        </div>
      ) : null}

      <div className="chart-block">
        <div className="telemetry-plot-header">
          <div>
            <h3 className="chart-section-title">Anomaly Detection Score</h3>
            <p className="chart-section-desc">
              Model-generated anomaly scores compared against the detection
              threshold and available reference intervals.
            </p>
          </div>
          <span className="chart-readout mono" aria-live="polite">
            {hoverDetails ? (
              <>
                Timestep <strong>{hoverDetails.sampleIdx}</strong> · Score{" "}
                <strong>{formatReadoutScore(hoverDetails.scoreVal)}</strong>{" "}
                <span
                  className={
                    hoverDetails.exceeds ? "text-anomaly" : "text-muted"
                  }
                >
                  ({hoverDetails.exceeds ? "above threshold" : "within threshold"})
                </span>
                {hoverDetails.matchedDet
                  ? ` · Interval #${hoverDetails.matchedDetIdx + 1} [${indexOffset + hoverDetails.matchedDet.start_idx}, ${indexOffset + hoverDetails.matchedDet.end_idx}]`
                  : ""}
                {hoverDetails.matchedGt
                  ? ` · Ref [${indexOffset + hoverDetails.matchedGt.start_idx}, ${indexOffset + hoverDetails.matchedGt.end_idx}]`
                  : ""}
              </>
            ) : onSelectInterval && modelIntervals.length > 0 ? (
              "Hover to inspect scores · Click any highlighted band to investigate"
            ) : (
              "Hover chart to inspect timestep scores"
            )}
          </span>
        </div>
        <svg
          viewBox={`0 0 ${WIDTH} ${SCORE_HEIGHT}`}
          className="chart-svg"
          role="img"
          aria-label={`Anomaly score timeline across ${n} timesteps with ${modelIntervals.length} model-detected intervals`}
          onMouseMove={handleSvgMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {[0, 0.5, 1].map((frac) => {
            const y = PAD_TOP + scorePlotHeight * frac;
            return (
              <line
                key={`score-grid-${frac}`}
                x1={PAD_LEFT}
                y1={y}
                x2={PAD_LEFT + plotWidth}
                y2={y}
                stroke="rgba(255, 255, 255, 0.06)"
                strokeWidth="1"
              />
            );
          })}
          {/* Model-detected interval bands */}
          {modelIntervals.map((interval, idx) => {
            const x1 = indexToX(interval.start_idx, n, plotWidth);
            const x2 = indexToX(interval.end_idx, n, plotWidth);
            const w = Math.max(4, x2 - x1);
            const isSelected = selectedIntervalIndex === idx;
            const globalStart = indexOffset + interval.start_idx;
            const globalEnd = indexOffset + interval.end_idx;
            return (
              <g key={`det-${idx}-${interval.start_idx}`}>
                <rect
                  x={x1}
                  y={PAD_TOP}
                  width={w}
                  height={scorePlotHeight}
                  fill={
                    isSelected
                      ? "rgba(242, 92, 56, 0.36)"
                      : "rgba(242, 92, 56, 0.20)"
                  }
                  stroke={isSelected ? "#f4f4f6" : "rgba(242, 92, 56, 0.78)"}
                  strokeWidth={isSelected ? "1.6" : "0.9"}
                  style={onSelectInterval ? { cursor: "pointer" } : undefined}
                  role={onSelectInterval ? "button" : undefined}
                  tabIndex={onSelectInterval ? 0 : undefined}
                  aria-label={
                    onSelectInterval
                      ? `Investigate detected interval #${idx + 1} [${globalStart}, ${globalEnd}]`
                      : undefined
                  }
                  onClick={
                    onSelectInterval ? () => onSelectInterval(idx) : undefined
                  }
                  onKeyDown={(e) => handleIntervalKeyDown(e, idx)}
                />
                {isSelected ? (
                  <rect
                    x={x1}
                    y={PAD_TOP - 4}
                    width={w}
                    height={4}
                    fill="#f25c38"
                  />
                ) : null}
              </g>
            );
          })}

          {/* Ground-truth reference track along bottom axis */}
          {groundTruthAvailable
            ? groundTruthIntervals.map((gt, idx) => {
                const x1 = indexToX(gt.start_idx, n, plotWidth);
                const x2 = indexToX(gt.end_idx, n, plotWidth);
                const w = Math.max(3, x2 - x1);
                return (
                  <rect
                    key={`gt-${idx}-${gt.start_idx}`}
                    x={x1}
                    y={SCORE_HEIGHT - PAD_BOTTOM + 4}
                    width={w}
                    height={10}
                    fill="rgba(56, 189, 248, 0.28)"
                    stroke="#38bdf8"
                    strokeWidth="1"
                  />
                );
              })
            : null}

          {/* Threshold line */}
          <line
            x1={PAD_LEFT}
            y1={thresholdY}
            x2={PAD_LEFT + plotWidth}
            y2={thresholdY}
            stroke="#f59e0b"
            strokeWidth="1.5"
            strokeDasharray="5 4"
          />
          <text
            x={PAD_LEFT + 6}
            y={Math.max(PAD_TOP + 10, thresholdY - 5)}
            fill="#f59e0b"
            fontSize="10"
            fontFamily="monospace"
          >
            thr {threshold.toFixed(4)}
          </text>

          {/* Score polyline */}
          <polyline
            fill="none"
            stroke="#f4f4f6"
            strokeWidth="1.3"
            points={scorePoints}
          />

          {/* Hover crosshair */}
          {hoverX !== null ? (
            <line
              x1={hoverX}
              y1={PAD_TOP}
              x2={hoverX}
              y2={PAD_TOP + scorePlotHeight}
              stroke="#8a8a96"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          ) : null}

          {/* Axis labels */}
          <text
            x={8}
            y={PAD_TOP + 10}
            fill="#8a8a96"
            fontSize="10"
            fontFamily="monospace"
          >
            {formatAxisNumber(maxScore)}
          </text>
          <text
            x={8}
            y={PAD_TOP + scorePlotHeight}
            fill="#8a8a96"
            fontSize="10"
            fontFamily="monospace"
          >
            {formatAxisNumber(minScore)}
          </text>
          <text
            x={PAD_LEFT}
            y={SCORE_HEIGHT - 4}
            fill="#8a8a96"
            fontSize="10"
            fontFamily="monospace"
          >
            {indexOffset}
          </text>
          <text
            x={PAD_LEFT + plotWidth / 2 - 36}
            y={SCORE_HEIGHT - 4}
            fill="#8a8a96"
            fontSize="10"
            fontFamily="monospace"
          >
            Sample Index
          </text>
          <text
            x={PAD_LEFT + plotWidth - 40}
            y={SCORE_HEIGHT - 4}
            fill="#8a8a96"
            fontSize="10"
            fontFamily="monospace"
          >
            {indexOffset + n - 1}
          </text>
        </svg>
      </div>
    </div>
  );
}
