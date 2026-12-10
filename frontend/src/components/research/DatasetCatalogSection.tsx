import { DATASET_CATALOG } from "../../utils/researchCatalog";
import { Panel, StatusBadge } from "../ui";

export function DatasetCatalogSection() {
  return (
    <Panel
      title="Dataset Catalog"
      subtitle="Official NASA SMAP/MSL benchmark provenance separated from SatGuard preprocessing and split policies."
      ariaLabelledBy="dataset-catalog-heading"
    >
      <div className="research-dataset-grid">
        {DATASET_CATALOG.map((dataset) => (
          <article
            key={dataset.id}
            className="research-dataset-card"
            aria-label={dataset.name}
          >
            <div className="research-model-head">
              <h3 className="research-model-title">{dataset.name}</h3>
              <StatusBadge
                tone={dataset.id === "SYNTHETIC" ? "warn" : "neutral"}
              >
                {dataset.provenanceBadge}
              </StatusBadge>
            </div>

            <div className="ov-summary-meta">
              <strong>Official Source:</strong> {dataset.officialSource}
            </div>
            <div className="ov-summary-meta">
              <strong>Channel Coverage:</strong> {dataset.channelStructure}
            </div>
            <div className="ov-summary-meta">
              <strong>Split Policy:</strong> {dataset.splitPolicy}
            </div>
            <div className="ov-summary-meta">
              <strong>Ground Truth:</strong> {dataset.groundTruthAvailability}
            </div>
            <div className="ov-summary-meta">
              <strong>Preprocessing:</strong> {dataset.preprocessingDecisions}
            </div>

            <div>
              <span className="ov-kv-label">Known Caveats</span>
              <ul className="research-caveat-list">
                {dataset.caveats.map((caveat) => (
                  <li key={caveat}>{caveat}</li>
                ))}
              </ul>
            </div>
          </article>
        ))}
      </div>
    </Panel>
  );
}
