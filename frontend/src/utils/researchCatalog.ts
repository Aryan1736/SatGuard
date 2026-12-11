export interface ModelCatalogEntry {
  modelType: string;
  displayName: string;
  shortTitle: string;
  family: string;
  experimentTag: string;
  description: string;
  approachSummary: string;
  supportedDatasets: string[];
  defaultConfigSummary: string;
  channelEvidenceSupport: string;
  sourceModule: string;
}

export interface DatasetCatalogEntry {
  id: string;
  name: string;
  datasetType: string;
  evaluatedChannelsLabel: string;
  provenanceBadge: string;
  shortDescription: string;
  coverageSummary: string;
  groundTruthShort: string;
  officialSource: string;
  channelStructure: string;
  splitPolicy: string;
  groundTruthAvailability: string;
  preprocessingDecisions: string;
  caveats: string[];
}

export const IMPLEMENTED_MODELS: ModelCatalogEntry[] = [
  {
    modelType: "robust_zscore",
    displayName: "Robust Z-Score",
    shortTitle: "E1 — Robust Z-Score",
    family: "Statistical Baseline",
    experimentTag: "E1",
    description:
      "Detects sudden spikes or level shifts by measuring how far each telemetry reading deviates from its recent rolling median and median absolute deviation.",
    approachSummary:
      "Aggregates absolute robust z-scores across time and sensor features without requiring neural training.",
    supportedDatasets: ["SMAP (52)", "MSL (26)", "Synthetic Demo"],
    defaultConfigSummary:
      "rolling_window=20, window=100, stride=10, time_agg=max, channel_agg=mean",
    channelEvidenceSupport: "Per-feature |z| contributions supported",
    sourceModule: "src/satguard/models/baselines.py",
  },
  {
    modelType: "ewma",
    displayName: "Causal EWMA Residual",
    shortTitle: "E1-EWMA — Causal EWMA Residual",
    family: "Statistical Baseline",
    experimentTag: "E1-EWMA",
    description:
      "Tracks a strictly causal exponentially weighted moving average of normal telemetry and flags timesteps where new readings diverge sharply from the smoothed trend.",
    approachSummary:
      "Scores normalized causal residuals (|x_t - ewma_{t-1}| / scale) using training-fitted feature scales.",
    supportedDatasets: ["SMAP (52)", "MSL (26)"],
    defaultConfigSummary:
      "alpha=0.2, window=100, stride=10, time_agg=max, channel_agg=mean",
    channelEvidenceSupport: "Per-feature EWMA residual contributions supported",
    sourceModule: "src/satguard/models/baselines.py",
  },
  {
    modelType: "isolation_forest",
    displayName: "Isolation Forest",
    shortTitle: "E2 — Isolation Forest",
    family: "Classical ML",
    experimentTag: "E2",
    description:
      "Partitions telemetry windows using random decision trees so unusual combinations of summary statistics are isolated in fewer splits than normal behavior.",
    approachSummary:
      "Operates on per-window summary statistics (mean, std, min, max, delta) across all input features.",
    supportedDatasets: ["SMAP (52)", "MSL (26)"],
    defaultConfigSummary:
      "n_estimators=100, max_samples=auto, contamination=auto, window=100, stride=10",
    channelEvidenceSupport:
      "Not supported (scores concatenated summary features without per-feature channel_scores)",
    sourceModule: "src/satguard/models/baselines.py",
  },
  {
    modelType: "reconstruction_autoencoder",
    displayName: "Reconstruction Autoencoder",
    shortTitle: "E3 — Reconstruction Autoencoder",
    family: "Self-Supervised Neural (PyTorch)",
    experimentTag: "E3",
    description:
      "Learns a compressed representation of normal telemetry windows and attempts to reconstruct each window back to its original shape.",
    approachSummary:
      "Flags windows with high squared reconstruction error when unseen patterns cannot be reproduced accurately.",
    supportedDatasets: ["SMAP (52)", "MSL (26)"],
    defaultConfigSummary:
      "hidden_dim=32, latent_dim=8, epochs=20, batch_size=32, window=100, stride=10, time_agg=mean",
    channelEvidenceSupport: "Per-feature squared reconstruction error supported",
    sourceModule: "src/satguard/models/autoencoder.py",
  },
  {
    modelType: "forecasting_cnn",
    displayName: "Causal 1D CNN Forecaster",
    shortTitle: "E4 — Causal 1D CNN Forecaster",
    family: "Self-Supervised Neural (PyTorch)",
    experimentTag: "E4",
    description:
      "Reads recent historical context using causal 1D convolutions to predict the next telemetry step, without looking ahead at future observations.",
    approachSummary:
      "Measures squared forecasting error between predicted and observed readings to surface unexpected temporal shifts.",
    supportedDatasets: ["SMAP (52)", "MSL (26)"],
    defaultConfigSummary:
      "hidden_channels=32, kernel_size=5, horizon=1, epochs=20, window=100, stride=10, time_agg=mean",
    channelEvidenceSupport: "Per-feature squared forecast error supported",
    sourceModule: "src/satguard/models/forecasting.py",
  },
];

export const DATASET_CATALOG: DatasetCatalogEntry[] = [
  {
    id: "SMAP",
    name: "NASA SMAP",
    datasetType: "Earth-orbiting spacecraft telemetry (25 features/channel)",
    evaluatedChannelsLabel: "52 evaluated channels",
    provenanceBadge: "NASA Public Benchmark",
    shortDescription:
      "Public telemetry from NASA's Soil Moisture Active Passive mission pairing one continuous sensor channel with 24 binary command/status flags.",
    coverageSummary: "419,699 held-out test steps across 52 eligible channels",
    groundTruthShort: "66 labeled anomaly intervals (point & contextual)",
    officialSource:
      "NASA Soil Moisture Active Passive (SMAP) subset from khundman/telemanom (Apache 2.0). 55 raw channels with 25 features each (feature_0 continuous; features 1-24 binary command/status flags).",
    channelStructure:
      "53 unambiguous channels included (52 eligible for window_length=100, val_fraction=0.2). 419,699 held-out test timesteps across 52 channels.",
    splitPolicy:
      "SatGuard decision: chronological 80% train_fit / 20% val split on train/; benchmark test/ split kept untouched.",
    groundTruthAvailability:
      "66 ground-truth anomaly intervals in labeled_anomalies.csv across the 52 eligible channels (point and contextual classes).",
    preprocessingDecisions:
      "TelemetryScaler fitted on train_fit only with 1.0 std fallback for zero-variance features. Window length 100, stride 10, overlap_any label rule.",
    caveats: [
      "Sampling cadence is unknown (no timestamps in source .npy or CSV files).",
      "P-2 excluded from manifest due to conflicting duplicate rows in labeled_anomalies.csv.",
      "D-12 excluded from 52-channel runs because train_len=312 yields val_len=63 < window_length=100.",
      "12 included SMAP channels have zero-variance feature_0 in train/.",
    ],
  },
  {
    id: "MSL",
    name: "NASA MSL",
    datasetType: "Mars rover telemetry (55 features/channel)",
    evaluatedChannelsLabel: "26 evaluated channels",
    provenanceBadge: "NASA Public Benchmark",
    shortDescription:
      "Public telemetry from NASA's Mars Science Laboratory (Curiosity) rover with higher feature dimensionality and distinct operational regimes.",
    coverageSummary: "72,633 held-out test steps across 26 eligible channels",
    groundTruthShort: "34 labeled anomaly intervals",
    officialSource:
      "NASA Mars Science Laboratory (Curiosity) subset from khundman/telemanom (Apache 2.0). 27 labeled channels + 1 unlabeled channel (T-10), 55 features each (feature_0 continuous; features 1-54 binary flags).",
    channelStructure:
      "26 eligible channels under window_length=100, val_fraction=0.2. 72,633 held-out test timesteps across 26 channels.",
    splitPolicy:
      "SatGuard decision: chronological 80% train_fit / 20% val split on train/; benchmark test/ split kept untouched.",
    groundTruthAvailability:
      "34 ground-truth anomaly intervals in labeled_anomalies.csv across the 26 eligible channels.",
    preprocessingDecisions:
      "Evaluated separately from SMAP (different feature dimensionality D=55 vs D=25 and mission regime) using identical windowing and validation-only quantile=0.99 thresholding.",
    caveats: [
      "Sampling cadence is unknown (no timestamps in source .npy or CSV files).",
      "T-10 excluded from manifest because it has no row in labeled_anomalies.csv.",
      "T-9 excluded from 26-channel runs because train_len=439 yields val_len=88 < window_length=100.",
    ],
  },
  {
    id: "SYNTHETIC",
    name: "Synthetic Demo",
    datasetType: "CPU-generated test fixture (3 features/channel)",
    evaluatedChannelsLabel: "3 synthetic channels",
    provenanceBadge: "Synthetic / Simulated",
    shortDescription:
      "Deterministic synthetic telemetry generated locally for smoke testing, UI verification, and offline pipeline checks—never real spacecraft data.",
    coverageSummary: "SYN-1, SYN-2, SYN-3 (seed=42)",
    groundTruthShort: "Synthetic injected anomaly intervals only",
    officialSource:
      "Deterministic CPU-generated 3-channel telemetry (SYN-1, SYN-2, SYN-3, seed=42) created by satguard.training.experiment.generate_synthetic_channels.",
    channelStructure:
      "3 synthetic channels with 3 continuous features each; injected anomalies in the test split.",
    splitPolicy:
      "Chronological train_fit / val / test fixture for end-to-end pipeline and UI verification.",
    groundTruthAvailability:
      "Synthetic injected anomaly intervals only (not real spacecraft telemetry).",
    preprocessingDecisions:
      "Same TelemetryScaler and validation-only thresholding pipeline as benchmark runs.",
    caveats: [
      "Not NASA benchmark data; must never be compared against SMAP/MSL evaluation metrics.",
    ],
  },
];

export function formatResearchMetric(
  value: number | null | undefined,
  decimals = 3
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unavailable";
  }
  return value.toFixed(decimals);
}

export function formatResearchInt(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unavailable";
  }
  return Math.round(value).toLocaleString();
}

export function formatModelDisplayName(modelType: string): string {
  const match = IMPLEMENTED_MODELS.find((m) => m.modelType === modelType);
  return match ? `${match.displayName} (${match.experimentTag})` : modelType;
}

const MODEL_COLORS: Record<string, string> = {
  robust_zscore: "#A1A1AA",
  ewma: "#38BDF8",
  isolation_forest: "#F59E0B",
  reconstruction_autoencoder: "#818CF8",
  forecasting_cnn: "#F25C38",
};

export function getModelColor(modelType: string): string {
  return MODEL_COLORS[modelType] ?? "#94A3B8";
}

export function getModelTag(modelType: string): string {
  const match = IMPLEMENTED_MODELS.find((m) => m.modelType === modelType);
  return match ? match.experimentTag : modelType;
}
