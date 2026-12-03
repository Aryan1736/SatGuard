import type { HealthStatusState } from "../../hooks/useHealthStatus";

interface ApiHealthCardProps {
  health: HealthStatusState & {
    baseUrl: string;
    retry: () => void;
  };
}

export function ApiHealthCard({ health }: ApiHealthCardProps) {
  const isLoading = health.status === "loading";

  return (
    <section className="card" aria-labelledby="api-health-heading">
      <div className="card-header">
        <div>
          <h2 id="api-health-heading" className="card-title">
            Inference API Status
          </h2>
          <p className="card-subtitle">
            Live check against <code className="mono">GET /health</code> at{" "}
            <code className="mono">{health.baseUrl}</code>
          </p>
        </div>

        <button
          type="button"
          className="btn"
          onClick={health.retry}
          disabled={isLoading}
        >
          {isLoading ? "Checking..." : "Refresh"}
        </button>
      </div>

      {health.status === "loading" ? (
        <div className="alert" role="status">
          <div className="alert-title">Checking backend availability...</div>
          <p className="alert-body">
            Requesting health status from{" "}
            <code className="mono">{health.baseUrl}/health</code>.
          </p>
        </div>
      ) : null}

      {health.status === "error" ? (
        <div className="alert alert--error" role="alert">
          <div className="alert-title">Backend unavailable</div>
          <p className="alert-body">{health.error.message}</p>
          {health.error.detail ? (
            <p className="alert-body">
              Detail: <code className="mono">{health.error.detail}</code>
            </p>
          ) : null}
          <p className="muted-note">
            Verify that the FastAPI service is running (for example,{" "}
            <code className="mono">uvicorn satguard.api.app:app --reload</code>)
            and that <code className="mono">VITE_API_BASE_URL</code> is
            configured correctly.
          </p>
        </div>
      ) : null}

      {health.status === "ready" ? (
        <>
          <div className="kv-grid">
            <div className="kv-item">
              <span className="kv-label">Status</span>
              <span className="kv-value mono">{health.data.status}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Service</span>
              <span className="kv-value mono">{health.data.service}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Version</span>
              <span className="kv-value mono">{health.data.version}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Runs Root</span>
              <span className="kv-value mono">{health.data.runs_root}</span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Runs Root Exists</span>
              <span className="kv-value mono">
                {health.data.runs_root_exists ? "true" : "false"}
              </span>
            </div>
            <div className="kv-item">
              <span className="kv-label">Available Runs</span>
              <span className="kv-value mono">
                {health.data.available_runs.length}
              </span>
            </div>
          </div>

          {!health.data.runs_root_exists ? (
            <div className="alert alert--warn">
              <div className="alert-title">Runs directory not found</div>
              <p className="alert-body">
                The API is reachable, but{" "}
                <code className="mono">{health.data.runs_root}</code> does not
                exist on the backend host.
              </p>
            </div>
          ) : null}

          <p className="muted-note">
            Last checked: {health.checkedAt.toLocaleTimeString()}
          </p>
        </>
      ) : null}
    </section>
  );
}
