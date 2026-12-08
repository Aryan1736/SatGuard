import { useMemo } from "react";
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
}

const WIDTH = 920;
const SCORE_HEIGHT = 220;
const TELEMETRY_HEIGHT = 150;
const PAD_LEFT = 64;
const PAD_RIGHT = 18;
const PAD_TOP = 16;
const PAD_BOTTOM = 28;
const MAX_POINTS = 1000;

function formatAxisNumber(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e4 || (value !== 0 && abs < 1e-2)) {
    return value.toExponential(1);
  }
  return value.toFixed(2);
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
}: ScoreTimelineChartProps) {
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

  if (n === 0) {
    return null;
  }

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
        <div>
          <div className="telemetry-plot-header">
            <span className="kv-label">
              Observed Telemetry —{" "}
              {telemetryPlot.series.length === 1
                ? telemetryPlot.series[0].label
                : `${telemetryPlot.series.length} Features`}{" "}
              ({n} timesteps)
              {telemetryPlot.normalized ? " · Normalized (0–1)" : ""}
            </span>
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
            aria-label={`Observed telemetry (${telemetryPlot.series.map((s) => s.label).join(", ")}) across ${n} timesteps`}
          >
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
                strokeWidth="1.3"
                points={s.points}
              />
            ))}
          </svg>
        </div>
      ) : null}

      <div>
        <div className="kv-label" style={{ marginBottom: "6px" }}>
          Timestep Anomaly Score vs. Threshold
        </div>
        <svg
          viewBox={`0 0 ${WIDTH} ${SCORE_HEIGHT}`}
          className="chart-svg"
          role="img"
          aria-label={`Anomaly score timeline across ${n} timesteps with ${modelIntervals.length} model-detected intervals`}
        >
          {/* Model-detected interval bands */}
          {modelIntervals.map((interval, idx) => {
            const x1 = indexToX(interval.start_idx, n, plotWidth);
            const x2 = indexToX(interval.end_idx, n, plotWidth);
            const w = Math.max(2, x2 - x1);
            return (
              <rect
                key={`det-${idx}-${interval.start_idx}`}
                x={x1}
                y={PAD_TOP}
                width={w}
                height={scorePlotHeight}
                fill="rgba(242, 92, 56, 0.22)"
                stroke="rgba(242, 92, 56, 0.72)"
                strokeWidth="0.8"
              />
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

          {/* Score polyline */}
          <polyline
            fill="none"
            stroke="#f4f4f6"
            strokeWidth="1.3"
            points={scorePoints}
          />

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
            0
          </text>
          <text
            x={PAD_LEFT + plotWidth - 36}
            y={SCORE_HEIGHT - 4}
            fill="#8a8a96"
            fontSize="10"
            fontFamily="monospace"
          >
            {n - 1}
          </text>
        </svg>
      </div>
    </div>
  );
}
