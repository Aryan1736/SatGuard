import type { RunFilterValues } from "../../hooks/useRunsMetadata";

interface RunFilterControlsProps {
  filters: RunFilterValues;
  onChange: (next: RunFilterValues) => void;
  modelTypes: string[];
  datasets: string[];
  totalCount: number;
  filteredCount: number;
  idPrefix?: string;
}

export function RunFilterControls({
  filters,
  onChange,
  modelTypes,
  datasets,
  totalCount,
  filteredCount,
  idPrefix = "runs-filter",
}: RunFilterControlsProps) {
  const hasActiveFilter =
    Boolean(filters.modelType) ||
    Boolean(filters.dataset) ||
    Boolean(filters.query.trim());

  return (
    <div className="run-filter-bar" role="search" aria-label="Filter experiment runs">
      <div className="run-filter-fields">
        <div className="field">
          <label htmlFor={`${idPrefix}-model`} className="field-label">
            Model Type
          </label>
          <select
            id={`${idPrefix}-model`}
            className="field-select mono"
            value={filters.modelType}
            disabled={modelTypes.length === 0}
            onChange={(event) =>
              onChange({ ...filters, modelType: event.target.value })
            }
          >
            <option value="">All models</option>
            {modelTypes.map((mt) => (
              <option key={mt} value={mt}>
                {mt}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor={`${idPrefix}-dataset`} className="field-label">
            Dataset
          </label>
          <select
            id={`${idPrefix}-dataset`}
            className="field-select mono"
            value={filters.dataset}
            disabled={datasets.length === 0}
            onChange={(event) =>
              onChange({ ...filters, dataset: event.target.value })
            }
          >
            <option value="">All datasets</option>
            {datasets.map((ds) => (
              <option key={ds} value={ds}>
                {ds}
              </option>
            ))}
          </select>
        </div>

        <div className="field run-filter-search-field">
          <label htmlFor={`${idPrefix}-query`} className="field-label">
            Search Runs
          </label>
          <input
            id={`${idPrefix}-query`}
            type="search"
            className="field-input mono"
            value={filters.query}
            onChange={(event) =>
              onChange({ ...filters, query: event.target.value })
            }
            placeholder="Filter by run ID, model, dataset..."
            aria-label="Filter discovered runs"
          />
        </div>

        <div className="run-filter-actions">
          <span className="muted-note mono" aria-live="polite">
            {filteredCount} / {totalCount} runs
          </span>
          {hasActiveFilter ? (
            <button
              type="button"
              className="btn btn--sm"
              onClick={() =>
                onChange({ modelType: "", dataset: "", query: "" })
              }
            >
              Clear Filters
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
