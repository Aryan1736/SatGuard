import { Link } from "react-router-dom";
import type { RunMetadataResponse } from "../../api/types";
import { IMPLEMENTED_MODELS } from "../../utils/researchCatalog";
import { Panel, StatusBadge } from "../ui";

interface ModelCatalogSectionProps {
  runs: RunMetadataResponse[];
}

export function ModelCatalogSection({ runs }: ModelCatalogSectionProps) {
  return (
    <Panel
      title="Model Catalog"
      subtitle="Only genuinely implemented detectors in src/satguard/models/ are listed."
      ariaLabelledBy="model-catalog-heading"
    >
      <div className="research-model-grid">
        {IMPLEMENTED_MODELS.map((model) => {
          const matchingRuns = runs.filter(
            (r) => r.model_type === model.modelType
          );

          return (
            <article
              key={model.modelType}
              className="research-model-card"
              aria-label={model.displayName}
            >
              <div className="research-model-head">
                <div>
                  <h3 className="research-model-title">{model.displayName}</h3>
                  <span className="ov-summary-meta mono">
                    {model.modelType} · {model.family}
                  </span>
                </div>
                <StatusBadge tone="neutral">{model.experimentTag}</StatusBadge>
              </div>

              <p className="research-model-desc">{model.description}</p>

              <div className="research-chip-row">
                {model.supportedDatasets.map((ds) => (
                  <span key={ds} className="research-chip">
                    {ds}
                  </span>
                ))}
              </div>

              <div className="ov-summary-meta">
                <strong>Recorded config:</strong>{" "}
                <span className="mono">{model.defaultConfigSummary}</span>
              </div>

              <div className="ov-summary-meta">
                <strong>Channel evidence:</strong>{" "}
                {model.channelEvidenceSupport}
              </div>

              <div className="ov-summary-meta">
                <strong>Available runs ({matchingRuns.length}):</strong>{" "}
                {matchingRuns.length > 0 ? (
                  <span className="research-action-links">
                    {matchingRuns.slice(0, 4).map((run) => (
                      <Link
                        key={run.run_id}
                        to={`/runs?run=${encodeURIComponent(run.run_id)}`}
                        className="research-inline-link"
                      >
                        {run.run_id}
                      </Link>
                    ))}
                    {matchingRuns.length > 4 ? (
                      <span className="muted-note">
                        +{matchingRuns.length - 4} more
                      </span>
                    ) : null}
                  </span>
                ) : (
                  <span className="research-unavailable-cell">
                    No matching runs discovered on backend
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </Panel>
  );
}
