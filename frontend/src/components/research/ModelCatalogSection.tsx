import { Link } from "react-router-dom";
import type { RunMetadataResponse } from "../../api/types";
import { IMPLEMENTED_MODELS, getModelColor } from "../../utils/researchCatalog";
import { StatusBadge } from "../ui";

interface ModelCatalogSectionProps {
  runs: RunMetadataResponse[];
}

export function ModelCatalogSection({ runs }: ModelCatalogSectionProps) {
  return (
    <section
      className="research-section"
      aria-labelledby="implemented-models-heading"
    >
      <div className="research-section-header">
        <h2 id="implemented-models-heading" className="research-section-title">
          Implemented Models
        </h2>
        <p className="research-section-subtitle">
          Five anomaly-detection approaches implemented in SatGuard, spanning
          statistical baselines, classical ML, and compact PyTorch networks.
        </p>
      </div>

      <div className="research-model-grid">
        {IMPLEMENTED_MODELS.map((model) => {
          const matchingRuns = runs.filter(
            (r) => r.model_type === model.modelType
          );
          const color = getModelColor(model.modelType);

          return (
            <article
              key={model.modelType}
              className="research-model-card"
              aria-label={model.shortTitle}
            >
              <div className="research-model-head">
                <div className="research-model-title-group">
                  <span
                    className="research-model-dot"
                    style={{ backgroundColor: color }}
                    aria-hidden="true"
                  />
                  <h3 className="research-model-title">{model.shortTitle}</h3>
                </div>
                <StatusBadge tone="neutral">{model.family}</StatusBadge>
              </div>

              <p className="research-model-desc">
                {model.description} {model.approachSummary}
              </p>

              <details className="research-disclosure">
                <summary className="research-disclosure-summary">
                  <span>Technical Details</span>
                  <span className="research-disclosure-meta mono">
                    {matchingRuns.length} run
                    {matchingRuns.length === 1 ? "" : "s"}
                  </span>
                </summary>
                <div className="research-disclosure-body">
                  <div className="research-detail-row">
                    <span className="research-detail-label">Identifier</span>
                    <span className="mono">{model.modelType}</span>
                  </div>
                  <div className="research-detail-row">
                    <span className="research-detail-label">Source</span>
                    <span className="mono">{model.sourceModule}</span>
                  </div>
                  <div className="research-detail-row">
                    <span className="research-detail-label">Datasets</span>
                    <div className="research-chip-row">
                      {model.supportedDatasets.map((ds) => (
                        <span key={ds} className="research-chip">
                          {ds}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="research-detail-row">
                    <span className="research-detail-label">Configuration</span>
                    <span className="mono">{model.defaultConfigSummary}</span>
                  </div>
                  <div className="research-detail-row">
                    <span className="research-detail-label">
                      Channel Evidence
                    </span>
                    <span>{model.channelEvidenceSupport}</span>
                  </div>
                  <div className="research-detail-row">
                    <span className="research-detail-label">
                      Recorded Runs ({matchingRuns.length})
                    </span>
                    {matchingRuns.length > 0 ? (
                      <div className="research-action-links">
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
                      </div>
                    ) : (
                      <span className="research-unavailable-cell">
                        No matching runs discovered
                      </span>
                    )}
                  </div>
                </div>
              </details>
            </article>
          );
        })}
      </div>
    </section>
  );
}
