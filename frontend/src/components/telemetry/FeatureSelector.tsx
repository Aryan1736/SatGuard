import { useMemo, useState } from "react";

interface FeatureSelectorProps {
  featureCount: number;
  selectedFeatures: number[];
  featureNames?: string[] | null;
  normalizeTelemetry: boolean;
  onChangeNormalize: (value: boolean) => void;
  onToggleFeature: (index: number) => void;
  onSelectFirstN: (count: number) => void;
  onResetFeatures: () => void;
}

function getFeatureLabel(
  idx: number,
  featureNames?: string[] | null
): string {
  const custom = featureNames?.[idx];
  return custom && custom.trim().length > 0 ? `${custom} (F${idx})` : `F${idx}`;
}

export function FeatureSelector({
  featureCount,
  selectedFeatures,
  featureNames = null,
  normalizeTelemetry,
  onChangeNormalize,
  onToggleFeature,
  onSelectFirstN,
  onResetFeatures,
}: FeatureSelectorProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const allFeatures = useMemo(
    () =>
      Array.from({ length: featureCount }, (_, idx) => ({
        index: idx,
        label: getFeatureLabel(idx, featureNames),
      })),
    [featureCount, featureNames]
  );

  const filteredFeatures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allFeatures;
    return allFeatures.filter((item) => item.label.toLowerCase().includes(q));
  }, [allFeatures, searchQuery]);

  const firstN = Math.min(4, featureCount);

  return (
    <section className="card" aria-label="Multi-feature telemetry selection">
      <div className="card-header">
        <div>
          <h2 className="card-title">Telemetry Feature Selection</h2>
          <p className="card-subtitle">
            {featureCount} {featureCount === 1 ? "feature" : "features"} available
            {" · "}
            {selectedFeatures.length} selected for plotting
          </p>
        </div>

        <div className="feature-quick-actions">
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={normalizeTelemetry}
              onChange={(event) => onChangeNormalize(event.target.checked)}
            />
            Normalize scales (0–1)
          </label>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => onSelectFirstN(firstN)}
          >
            First {firstN}
          </button>
          <button
            type="button"
            className="btn btn--sm"
            onClick={onResetFeatures}
          >
            Reset (F0)
          </button>
          <button
            type="button"
            className={`btn btn--sm${dropdownOpen ? " btn--active" : ""}`}
            aria-expanded={dropdownOpen}
            aria-controls="telemetry-feature-picker"
            onClick={() => setDropdownOpen((open) => !open)}
          >
            {dropdownOpen ? "Done" : "Select Features"}
          </button>
        </div>
      </div>

      <div className="feature-selected-row" aria-label="Selected telemetry features">
        {selectedFeatures.map((idx) => {
          const label = getFeatureLabel(idx, featureNames);
          const canRemove = selectedFeatures.length > 1;
          return (
            <span key={idx} className="feature-selected-chip mono">
              <span>{label}</span>
              {canRemove ? (
                <button
                  type="button"
                  className="feature-chip-remove"
                  aria-label={`Remove ${label}`}
                  onClick={() => onToggleFeature(idx)}
                >
                  ×
                </button>
              ) : null}
            </span>
          );
        })}
      </div>

      {dropdownOpen ? (
        <div
          id="telemetry-feature-picker"
          className="feature-picker-panel"
          role="region"
          aria-label="Search and toggle telemetry features"
        >
          <div className="feature-picker-search">
            <input
              type="search"
              className="field-input mono"
              placeholder={`Search ${featureCount} features (e.g. F0)...`}
              aria-label="Search telemetry features"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
            <span className="muted-note mono">
              {filteredFeatures.length} / {featureCount} shown
            </span>
          </div>

          {filteredFeatures.length === 0 ? (
            <p className="muted-note">No features match &ldquo;{searchQuery}&rdquo;.</p>
          ) : (
            <div
              className="feature-chips-bar"
              role="group"
              aria-label="Telemetry features"
            >
              {filteredFeatures.map((item) => {
                const active = selectedFeatures.includes(item.index);
                return (
                  <button
                    key={item.index}
                    type="button"
                    className={`feature-chip mono${active ? " feature-chip--active" : ""}`}
                    aria-pressed={active}
                    onClick={() => onToggleFeature(item.index)}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
