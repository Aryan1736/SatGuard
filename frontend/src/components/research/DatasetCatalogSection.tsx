import { DATASET_CATALOG } from "../../utils/researchCatalog";
import { StatusBadge } from "../ui";

export function DatasetCatalogSection() {
  return (
    <section
      className="research-section"
      aria-labelledby="benchmark-datasets-heading"
    >
      <div className="research-section-header">
        <h2
          id="benchmark-datasets-heading"
          className="research-section-title"
        >
          Benchmark Datasets
        </h2>
        <p className="research-section-subtitle">
          Public NASA SMAP and MSL spacecraft benchmarks evaluated separately
          from the synthetic pipeline test fixture.
        </p>
      </div>

      <div className="research-dataset-grid">
        {DATASET_CATALOG.map((dataset) => {
          const isSynthetic = dataset.id === "SYNTHETIC";
          return (
            <article
              key={dataset.id}
              className={`research-dataset-card${isSynthetic ? " research-dataset-card--synthetic" : ""}`}
              aria-label={dataset.name}
            >
              <div className="research-model-head">
                <div>
                  <h3 className="research-model-title">{dataset.name}</h3>
                  <span className="research-dataset-type">
                    {dataset.datasetType}
                  </span>
                </div>
                <StatusBadge tone={isSynthetic ? "warn" : "neutral"}>
                  {dataset.provenanceBadge}
                </StatusBadge>
              </div>

              <p className="research-model-desc">{dataset.shortDescription}</p>

              <div className="research-dataset-facts">
                <div className="research-fact-row">
                  <span className="research-fact-label">Channels</span>
                  <span className="research-fact-value mono">
                    {dataset.evaluatedChannelsLabel}
                  </span>
                </div>
                <div className="research-fact-row">
                  <span className="research-fact-label">Coverage</span>
                  <span className="research-fact-value">
                    {dataset.coverageSummary}
                  </span>
                </div>
                <div className="research-fact-row">
                  <span className="research-fact-label">Ground Truth</span>
                  <span className="research-fact-value">
                    {dataset.groundTruthShort}
                  </span>
                </div>
              </div>

              <details className="research-disclosure">
                <summary className="research-disclosure-summary">
                  <span>Dataset Details &amp; Caveats</span>
                  <span className="research-disclosure-meta mono">
                    {dataset.caveats.length} note
                    {dataset.caveats.length === 1 ? "" : "s"}
                  </span>
                </summary>
                <div className="research-disclosure-body">
                  <div className="research-detail-row">
                    <span className="research-detail-label">
                      Official Source
                    </span>
                    <span>{dataset.officialSource}</span>
                  </div>
                  <div className="research-detail-row">
                    <span className="research-detail-label">Split Policy</span>
                    <span>{dataset.splitPolicy}</span>
                  </div>
                  <div className="research-detail-row">
                    <span className="research-detail-label">Preprocessing</span>
                    <span>{dataset.preprocessingDecisions}</span>
                  </div>
                  <div className="research-detail-row">
                    <span className="research-detail-label">Known Caveats</span>
                    <ul className="research-caveat-list">
                      {dataset.caveats.map((caveat) => (
                        <li key={caveat}>{caveat}</li>
                      ))}
                    </ul>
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
