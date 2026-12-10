export interface ModelCatalogEntry {
  modelType: string;
  displayName: string;
  family: string;
  experimentTag: string;
  description: string;
  supportedDatasets: string[];
  defaultConfigSummary: string;
  channelEvidenceSupport: string;
  sourceModule: string;
}

export interface DatasetCatalogEntry {
  id: string;
  name: string;
  provenanceBadge: string;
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
    displayName: "Robust Z-Score Baseline",
    family: "Statistical Baseline",
    experimentTag: "E1",
    description:
      "Computes rolling or point-wise median/MAD robust z-scores over standardized telemetry and aggregates |z| across time and features.",
    supportedDatasets: ["SMAP (52)", "MSL (26)", "Synthetic Demo"],
    defaultConfigSummary:
      "rolling_window=20, window=100, stride=10, time_agg=max, channel_agg=mean",
    channelEvidenceSupport: "Per-feature |z| contributions supported",
    sourceModule: "src/satguard/models/baselines.py",
  },
  {
    modelType: "ewma",
    displayName: "Causal EWMA Residual Baseline",
    family: "Statistical Baseline",
    experimentTag: "E1-EWMA",
    description:
      "Strictly causal exponentially weighted moving average residual detector (|x_t - ewma_{t-1}| / scale) fitted on training statistics.",
    supportedDatasets: ["SMAP (52)", "MSL (26)"],
    defaultConfigSummary:
      "alpha=0.2, window=100, stride=10, time_agg=max, channel_agg=mean",
    channelEvidenceSupport: "Per-feature EWMA residual contributions supported",
    sourceModule: "src/satguard/models/baselines.py",
  },
  {
    modelType: "isolation_forest",
    displayName: "Isolation Forest Baseline",
    family: "Classical ML",
    experimentTag: "E2",
    description:
      "scikit-learn Isolation Forest trained on per-window summary statistics (mean, std, min, max, delta) across all input features.",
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
    family: "Self-Supervised Neural (PyTorch)",
    experimentTag: "E3",
    description:
      "Compact symmetric MLP autoencoder (W*F -> 32 -> 8 -> 32 -> W*F) trained with MSE loss on normal-only windows; scores squared reconstruction error.",
    supportedDatasets: ["SMAP (52)", "MSL (26)"],
    defaultConfigSummary:
      "hidden_dim=32, latent_dim=8, epochs=20, batch_size=32, window=100, stride=10, time_agg=mean",
    channelEvidenceSupport: "Per-feature squared reconstruction error supported",
    sourceModule: "src/satguard/models/autoencoder.py",
  },
  {
    modelType: "forecasting_cnn",
    displayName: "Causal 1D CNN Forecaster",
    family: "Self-Supervised Neural (PyTorch)",
    experimentTag: "E4",
    description:
      "Two-layer causal 1D CNN predicting the next horizon step from W - horizon context steps; scores squared forecast error.",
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
    name: "NASA SMAP Telemetry",
    provenanceBadge: "NASA Public Benchmark",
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
    name: "NASA MSL Telemetry",
    provenanceBadge: "NASA Public Benchmark",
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
    name: "Synthetic Demo Fixture",
    provenanceBadge: "Synthetic / Simulated",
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
