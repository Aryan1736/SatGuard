import { IMPLEMENTED_MODELS } from "./researchCatalog";

export interface ModelPresentation {
  modelType: string;
  label: string;
  shortName: string;
  summary: string;
  compatibility: string;
}

const MODEL_PRESENTATION_MAP: Record<string, ModelPresentation> = {
  ewma: {
    modelType: "ewma",
    label: "EWMA — Statistical Pattern Detection",
    shortName: "EWMA",
    summary:
      "Tracks smoothed historical telemetry trends and flags sudden deviations from expected values.",
    compatibility: "SMAP & MSL (per-channel attribution supported)",
  },
  robust_zscore: {
    modelType: "robust_zscore",
    label: "Robust Z-Score — Statistical Anomaly Detection",
    shortName: "Robust Z-Score",
    summary:
      "Compares incoming readings against median and MAD baseline statistics learned from normal data.",
    compatibility: "SMAP, MSL & Synthetic Demo (per-channel attribution supported)",
  },
  isolation_forest: {
    modelType: "isolation_forest",
    label: "Isolation Forest — Unusual Pattern Detection",
    shortName: "Isolation Forest",
    summary:
      "Identifies unusual combinations of window summary statistics using an ensemble of isolation trees.",
    compatibility: "SMAP & MSL (window-level scoring only)",
  },
  reconstruction_autoencoder: {
    modelType: "reconstruction_autoencoder",
    label: "Autoencoder — Neural Reconstruction",
    shortName: "Autoencoder",
    summary:
      "Learns to reconstruct normal telemetry windows and flags intervals with high reconstruction error.",
    compatibility: "SMAP & MSL (per-channel attribution supported)",
  },
  autoencoder: {
    modelType: "autoencoder",
    label: "Autoencoder — Neural Reconstruction",
    shortName: "Autoencoder",
    summary:
      "Learns to reconstruct normal telemetry windows and flags intervals with high reconstruction error.",
    compatibility: "SMAP & MSL (per-channel attribution supported)",
  },
  forecasting_cnn: {
    modelType: "forecasting_cnn",
    label: "Forecasting CNN — Telemetry Forecasting",
    shortName: "Forecasting CNN",
    summary:
      "Predicts upcoming sensor steps from prior context and flags unexpectedly large prediction errors.",
    compatibility: "SMAP & MSL (per-channel attribution supported)",
  },
};

export function getModelPresentation(modelType: string): ModelPresentation {
  const key = modelType.trim().toLowerCase();
  if (MODEL_PRESENTATION_MAP[key]) {
    return MODEL_PRESENTATION_MAP[key];
  }
  const catalogMatch = IMPLEMENTED_MODELS.find(
    (entry) => entry.modelType.toLowerCase() === key
  );
  if (catalogMatch) {
    return {
      modelType,
      label: `${catalogMatch.displayName} (${catalogMatch.experimentTag})`,
      shortName: catalogMatch.displayName,
      summary: catalogMatch.description,
      compatibility: catalogMatch.supportedDatasets.join(", "),
    };
  }
  return {
    modelType,
    label: modelType,
    shortName: modelType,
    summary: "Trained anomaly detector artifact.",
    compatibility: "See run metadata for supported channels",
  };
}

export function getModelFamily(modelType: string): string {
  const key = modelType.trim().toLowerCase();
  if (key === "ewma" || key === "robust_zscore") {
    return "Statistical Baseline";
  }
  if (key === "isolation_forest") {
    return "Classical ML";
  }
  if (
    key === "reconstruction_autoencoder" ||
    key === "autoencoder" ||
    key === "forecasting_cnn"
  ) {
    return "Neural (PyTorch)";
  }
  const catalogMatch = IMPLEMENTED_MODELS.find(
    (entry) => entry.modelType.toLowerCase() === key
  );
  return catalogMatch?.family ?? "Other";
}

const DATASET_LABELS: Record<string, string> = {
  smap: "SMAP",
  msl: "MSL",
  smap_msl: "SMAP / MSL",
  synthetic_demo: "Synthetic Demo",
};

export function formatDatasetName(raw: string | null | undefined): string {
  if (!raw) return "Unspecified";
  const key = raw.trim().toLowerCase();
  return DATASET_LABELS[key] ?? raw;
}
