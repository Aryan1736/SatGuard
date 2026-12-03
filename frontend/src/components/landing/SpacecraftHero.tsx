import { Component, Suspense, lazy, useCallback, useState, type ReactNode } from "react";

const LazySmapModelCanvas = lazy(() => import("./SmapModelCanvas"));

class WebGLErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function SpacecraftFallbackSvg() {
  return (
    <div className="ts-spacecraft-fallback">
      <svg
        className="ts-spacecraft-svg"
        viewBox="0 0 540 380"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <polygon
          points="46,126 184,162 172,216 34,180"
          fill="#121217"
          stroke="#3A3A46"
          strokeWidth="1.2"
        />
        <polygon
          points="356,192 496,228 484,282 344,246"
          fill="#121217"
          stroke="#3A3A46"
          strokeWidth="1.2"
        />
        <polygon
          points="266,136 322,158 274,186 218,164"
          fill="#18181F"
          stroke="#A1A1AA"
          strokeWidth="1.2"
        />
        <polygon
          points="218,164 274,186 274,254 218,232"
          fill="#121217"
          stroke="#F25C38"
          strokeOpacity="0.65"
          strokeWidth="1.2"
        />
        <polygon
          points="274,186 322,158 322,226 274,254"
          fill="#0B0B0E"
          stroke="#3A3A46"
          strokeWidth="1.2"
        />
        <ellipse
          cx="274"
          cy="106"
          rx="42"
          ry="16"
          transform="rotate(-14 274 106)"
          fill="rgba(244, 244, 246, 0.08)"
          stroke="#A1A1AA"
          strokeWidth="1.1"
        />
      </svg>
    </div>
  );
}

export function SpacecraftHero() {
  const [useFallback, setUseFallback] = useState(false);

  const handleError = useCallback(() => {
    setUseFallback(true);
  }, []);

  return (
    <div className="ts-spacecraft-stage">
      {useFallback ? (
        <SpacecraftFallbackSvg />
      ) : (
        <WebGLErrorBoundary fallback={<SpacecraftFallbackSvg />}>
          <Suspense fallback={<SpacecraftFallbackSvg />}>
            <LazySmapModelCanvas onError={handleError} />
          </Suspense>
        </WebGLErrorBoundary>
      )}
    </div>
  );
}
