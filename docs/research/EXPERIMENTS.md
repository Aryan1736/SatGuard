# SatGuard Experiments

## Purpose

This document defines how SatGuard experiments are planned, run, recorded, and compared. The goal is to evaluate telemetry anomaly-detection approaches fairly and reproducibly—not to claim flight readiness.

## Research question

Can compact self-supervised time-series models detect unusual spacecraft telemetry more effectively than statistical and classical baselines on held-out time periods, while maintaining a manageable false-alarm rate?

## Current status

- [x] Dataset feasibility inspection completed
- [x] Evaluation split and label interpretation verified
- [x] Baseline experiments completed
- [x] Learned-model experiments completed
- [x] Results reviewed and documented

Do not mark an experiment complete until its configuration, outputs, and evaluation procedure are recorded.

## Experiment principles

1. Use time-ordered train, validation, and test partitions; do not randomly split overlapping windows.
2. Fit preprocessing parameters, including scalers, on training data only.
3. Use validation data to select thresholds and model settings. Keep test data for final evaluation.
4. Record dataset version/source, channels, split boundaries, preprocessing, window settings, random seeds, model configuration, and software versions.
5. Compare models on the same eligible channels and evaluation intervals wherever possible.
6. Report limitations, missing labels, class imbalance, and any deviations from the planned protocol.
7. Do not tune against the test set or present exploratory results as final results.

## Planned experiment stages

### E0 — Dataset and label feasibility

**Question:** Are the available SMAP/MSL files, telemetry channels, timestamps, and anomaly labels suitable for a defensible time-based evaluation?

Record:
- Dataset source and version/download date
- File inventory and schema
- Channel and time coverage
- Label format and interpretation
- Missing, duplicated, or irregular timestamps
- Candidate chronological split boundaries
- Known limitations or unresolved assumptions

**Exit criterion:** A feasibility report establishes what can be evaluated and identifies any blockers. Do not proceed with assumed label semantics.

### E1 — Simple statistical baseline

**Candidate:** Rolling statistics and/or robust z-score anomaly scoring.

Record the exact statistic, rolling window, minimum history, handling of missing values, and threshold-selection method. Fit or estimate any parameters using training data only.

### E2 — Classical baseline

**Candidate:** Isolation Forest.

Record feature construction, contamination/threshold handling, random seed, and all training settings. Ensure the model is trained only on the designated training period and that validation is used for threshold selection where applicable.

### E3 — Compact reconstruction model

**Candidate:** A small time-series autoencoder trained without anomaly labels (self-supervised reconstruction).

Record architecture, input window length, stride, loss, optimizer, learning rate, batch size, epoch/early-stopping rule, seed, and checkpoint-selection criterion. Define the anomaly score from reconstruction error and select its threshold on validation data.

### E4 — Optional forecasting model

**Candidate:** A compact 1D CNN forecasting model.

Run only if dataset feasibility and the earlier experiments leave sufficient time. Record forecast horizon, input window, loss, architecture, and scoring/threshold method.

## Evaluation metrics

Report metrics appropriate to the verified labels and evaluation protocol:

- Precision, recall, and F1
- False alarms per unit time or evaluation interval
- Detection delay, where event timing supports it
- Event-level detection rate
- Per-channel results and aggregate results

Document the exact definitions and aggregation method. Point-wise and event-level metrics are not interchangeable. If a metric cannot be computed reliably from the available labels, state why rather than estimating it.

## Experiment record template

Create one record for each run, for example in a results table or a separate run file.

| Field | Value |
|---|---|
| Experiment/run ID | |
| Date | |
| Dataset source/version | |
| Channels and time range | |
| Train/validation/test boundaries | |
| Preprocessing and scaler fit period | |
| Window length / stride | |
| Model and configuration | |
| Random seed | |
| Threshold-selection method | |
| Software/dependency versions | |
| Metrics and aggregation | |
| Artifact/checkpoint location | |
| Notes, limitations, deviations | |

## Results summary

Populate this table only after runs have been completed under the documented protocol.

| Experiment | Precision | Recall | F1 | False alarms | Detection delay | Event-level result | Notes |
|---|---:|---:|---:|---:|---:|---|---|
| Statistical baseline (`E1`) | 0.194 | 0.436 | 0.269 | 0.801 FA events / 1k steps (223.980 FP steps / 1k) | 69.846 steps (mean) | 39 / 66 events (0.591 event recall; 0.172 event precision) | `robust_zscore` on `52/53` eligible SMAP channels (`D-12` excluded: `val_len=63 < 100`); micro-pooled |
| Causal EWMA baseline (`E1-EWMA`) | 0.209 | 0.349 | 0.261 | 0.272 FA events / 1k steps (163.203 FP steps / 1k) | 77.267 steps (mean) | 30 / 66 events (0.455 event recall; 0.260 event precision) | `ewma` (`alpha=0.2`, `time_agg=max`) on `52/53` eligible SMAP channels (`D-12` excluded); micro-pooled |
| Isolation Forest (`E2`) | 0.180 | 0.403 | 0.249 | 0.655 FA events / 1k steps (226.858 FP steps / 1k) | 72.974 steps (mean) | 39 / 66 events (0.591 event recall; 0.159 event precision) | `isolation_forest` on `52/53` eligible SMAP channels (`D-12` excluded: `val_len=63 < 100`); micro-pooled |
| Reconstruction autoencoder (`E3`) | 0.170 | 0.326 | 0.223 | 0.338 FA events / 1k steps (197.108 FP steps / 1k) | 153.472 steps (mean) | 36 / 66 events (0.545 event recall; 0.215 event precision) | `reconstruction_autoencoder` (`time_agg=mean`) on `52/53` eligible SMAP channels (`D-12` excluded: `val_len=63 < 100`); micro-pooled |
| Reconstruction autoencoder ablation (`E3-max`) | 0.155 | 0.270 | 0.197 | 0.310 FA events / 1k steps (182.412 FP steps / 1k) | 164.788 steps (mean) | 33 / 66 events (0.500 event recall; 0.240 event precision) | `reconstruction_autoencoder` (`time_agg=max`, matched to `E1`) on same `52/53` eligible SMAP channels; micro-pooled |
| Optional 1D CNN forecaster (`E4`) | 0.172 | 0.365 | 0.234 | 0.898 FA events / 1k steps (217.010 FP steps / 1k) | 185.837 steps (mean) | 43 / 66 events (0.652 event recall; 0.133 event precision) | `forecasting_cnn` (`horizon=1`, `hidden_channels=32`, `kernel_size=5`) on `52/53` eligible SMAP channels (`D-12` excluded: `val_len=63 < 100`); micro-pooled |
| MSL statistical baseline (`E1-MSL`) | 0.128 | 0.535 | 0.206 | 0.950 FA events / 1k steps (385.445 FP steps / 1k) | 33.571 steps (mean) | 28 / 34 events (0.824 event recall; 0.337 event precision) | `robust_zscore` on `26/27` eligible MSL channels (`T-9` excluded: `val_len=88 < 100`); micro-pooled |
| MSL Isolation Forest (`E2-MSL`) | 0.125 | 0.417 | 0.192 | 1.060 FA events / 1k steps (308.000 FP steps / 1k) | 87.000 steps (mean) | 20 / 34 events (0.588 event recall; 0.238 event precision) | `isolation_forest` on `26/27` eligible MSL channels (`T-9` excluded: `val_len=88 < 100`); micro-pooled |
| MSL reconstruction AE (`E3-MSL`) | 0.151 | 0.634 | 0.244 | 0.551 FA events / 1k steps (374.472 FP steps / 1k) | 40.172 steps (mean) | 29 / 34 events (0.853 event recall; 0.412 event precision) | `reconstruction_autoencoder` (`time_agg=mean`) on `26/27` eligible MSL channels (`T-9` excluded: `val_len=88 < 100`); micro-pooled |
| MSL 1D CNN forecaster (`E4-MSL`) | 0.135 | 0.562 | 0.218 | 1.501 FA events / 1k steps (379.180 FP steps / 1k) | 27.917 steps (mean) | 24 / 34 events (0.706 event recall; 0.238 event precision) | `forecasting_cnn` (`horizon=1`, `hidden_channels=32`, `kernel_size=5`) on `26/27` eligible MSL channels (`T-9` excluded: `val_len=88 < 100`); micro-pooled |
| MSL causal EWMA baseline (`E1-EWMA-MSL`) | 0.136 | 0.497 | 0.214 | 0.661 FA events / 1k steps (331.227 FP steps / 1k) | 62.609 steps (mean) | 23 / 34 events (0.676 event recall; 0.342 event precision) | `ewma` (`alpha=0.2`, `time_agg=max`) on `26/27` eligible MSL channels (`T-9` excluded: `val_len=88 < 100`); micro-pooled |

### Threshold & Scoring Sensitivity Sweep (`2026-12-03`)

A validation-only sensitivity sweep (`configs/threshold_sensitivity.yaml`, `python -m satguard.training.sensitivity`) evaluated `E1` and `E3` across `quantile` (`0.95`, `0.99`, `0.995`) and `mean_std` (`std_multiplier` `2.0`, `3.0`, `4.0`) using saved artifacts without retraining. Across all settings, `mean_std_4.0` achieved the lowest false-alarm burden (`E1`: `FAR=0.186`, `0.422` FA events/1k, `F1=0.279`, `34/66` events; `E3`: `FAR=0.162`, `0.186` FA events/1k, `F1=0.249`, `31/66` events), while `E1` `quantile_0.95` reached `0.818` event recall (`54/66`) at `FAR=0.420`. See [reports/threshold_sensitivity.md](reports/threshold_sensitivity.md) for the full table and small-validation-tail (`A-5`, `A-6`, `A-8`, `A-9`) analysis.

## Recorded Experiment Runs (Phase 1)

### E1 — Statistical Baseline (`robust_zscore`, `2026-12-02`)

| Field | Value |
|---|---|
| Experiment/run ID | `e1_robust_zscore_smap52` |
| Date | `2026-12-02` |
| Dataset source/version | NASA SMAP/MSL (`patrickfleith/nasa-anomaly-detection-dataset-smap-msl` v1), manifest `data/processed/smap_msl_manifest.json` |
| Channels and time range | `52` of `53` included `SMAP` channels (`419,699` total test timesteps; `66` ground-truth anomaly events). `D-12` excluded (`train_len=312` yields `val_len=63 < window_length=100`). |
| Train/validation/test boundaries | Per-channel chronological split: first `80%` of `train/` for `train_fit`, final `20%` tail of `train/` for `val`; `test/` kept untouched. |
| Preprocessing and scaler fit period | `TelemetryScaler` fitted on `train_fit` only; zero-variance features use effective std `1.0`. |
| Window length / stride | `100` / `10` (`overlap_any` label rule; source indices preserved). |
| Model and configuration | `configs/phase1_baseline.yaml` (`RobustZScoreBaseline`, `rolling_window=20`, `time_agg=max`, `channel_agg=mean`). |
| Random seed | `42` |
| Threshold-selection method | Unsupervised validation-only (`val_scores` `0.99` quantile; no test scores or labels used). |
| Software/dependency versions | Python `3.13.5`, NumPy `2.5.5`, scikit-learn `1.9.1` |
| Metrics and aggregation | Micro: `P=0.194`, `R=0.436`, `F1=0.269`, `FAR=0.256`, `event_recall=0.591` (`39/66`), `event_precision=0.172`, `fa_events_per_1k=0.801`, `mean_delay=69.846`. Macro: `P=0.132`, `R=0.455`, `F1=0.154`, `FAR=0.275`, `event_recall=0.670`. |
| Artifact/checkpoint location | `artifacts/runs/e1_robust_zscore_smap52/` (Git-ignored; `run_summary.json` + per-channel `scaler.json`, `threshold.json`, `model.pkl`) |
| Notes, limitations, deviations | `16/52` channels had `0` detected events; `D-12` excluded due to short `train/` sequence under `val_fraction=0.2, window_length=100`. |

### E2 — Classical Baseline (`isolation_forest`, `2026-12-02`)

| Field | Value |
|---|---|
| Experiment/run ID | `e2_isolation_forest_smap52` |
| Date | `2026-12-02` |
| Dataset source/version | NASA SMAP/MSL (`patrickfleith/nasa-anomaly-detection-dataset-smap-msl` v1), manifest `data/processed/smap_msl_manifest.json` |
| Channels and time range | Same `52` eligible `SMAP` channels (`419,699` total test timesteps; `66` ground-truth anomaly events; `D-12` excluded). |
| Train/validation/test boundaries | Per-channel chronological split: first `80%` of `train/` for `train_fit`, final `20%` tail of `train/` for `val`; `test/` kept untouched. |
| Preprocessing and scaler fit period | `TelemetryScaler` fitted on `train_fit` only; zero-variance features use effective std `1.0`. |
| Window length / stride | `100` / `10` (`overlap_any` label rule; source indices preserved). |
| Model and configuration | `configs/phase1_isolation_forest.yaml` (`IsolationForestBaseline`, `n_estimators=100`, `max_samples=auto`, `contamination=auto`, `random_state=42` on `mean`/`std`/`min`/`max`/`delta` window features). |
| Random seed | `42` |
| Threshold-selection method | Unsupervised validation-only (`val_scores` `0.99` quantile; no test scores or labels used). |
| Software/dependency versions | Python `3.13.5`, NumPy `2.5.5`, scikit-learn `1.9.1` |
| Metrics and aggregation | Micro: `P=0.180`, `R=0.403`, `F1=0.249`, `FAR=0.259`, `event_recall=0.591` (`39/66`), `event_precision=0.159`, `fa_events_per_1k=0.655`, `mean_delay=72.974`. Macro: `P=0.153`, `R=0.439`, `F1=0.175`, `FAR=0.267`, `event_recall=0.593`. |
| Artifact/checkpoint location | `artifacts/runs/e2_isolation_forest_smap52/` (Git-ignored; `run_summary.json` + per-channel `scaler.json`, `threshold.json`, `model.pkl`) |
| Notes, limitations, deviations | `19/52` channels had `0` detected events; `D-12` excluded due to short `train/` sequence under `val_fraction=0.2, window_length=100`. |

### Observed Limitations and Interpretation

- **Measured comparison:** Both baselines achieved identical micro event recall (`39/66 = 0.591`) on the `52` eligible SMAP channels. `RobustZScoreBaseline` achieved slightly higher micro F1 (`0.269` vs `0.249`) and slightly lower mean detection delay (`69.8` vs `73.0` steps), while `IsolationForestBaseline` produced fewer false-alarm events per 1k steps (`0.655` vs `0.801`).
- **Short-channel limitation (`D-12`):** Running the full `smap_53` subset with `val_fraction=0.2` and `window_length=100` failed on `D-12` (`train_len=312` yields `val_len=63 < 100`). Rather than silently dropping `D-12` or tuning window length on test results, `D-12` is explicitly recorded as excluded for `E1`–`E2`.
- **False-alarm burden:** Under the `0.99` validation-quantile rule, both baselines produce high timestep false-alarm rates (`~0.256`–`0.259`), partly because flagging any `100`-step window marks all `100` overlapping timesteps anomalous and partly because non-stationary normal shifts in `test/` exceed the `train/` tail quantile.
- **Per-channel gaps:** `16/52` channels (`E1`) and `19/52` channels (`E2`) had zero detected events, confirming that aggregate metrics alone mask weak channels.

### E1-EWMA — Causal EWMA Residual Baseline (`ewma`, `2026-12-03`)

| Field | Value |
|---|---|
| Experiment/run ID | `e1_ewma_smap52` |
| Date | `2026-12-03` |
| Dataset source/version | NASA SMAP/MSL (`patrickfleith/nasa-anomaly-detection-dataset-smap-msl` v1), manifest `data/processed/smap_msl_manifest.json` |
| Channels and time range | Same `52` eligible `SMAP` channels (`419,699` total test timesteps; `66` ground-truth anomaly events; `D-12` excluded). |
| Train/validation/test boundaries | Per-channel chronological split: first `80%` of `train/` for `train_fit`, final `20%` tail of `train/` for `val`; `test/` kept untouched. |
| Preprocessing and scaler fit period | `TelemetryScaler` fitted on `train_fit` only; zero-variance features use effective std `1.0`. |
| Window length / stride | `100` / `10` (`overlap_any` label rule; source indices preserved). |
| Model and configuration | `configs/phase1_ewma.yaml` (`EWMABaseline`, `alpha=0.2`, `time_agg=max`, `channel_agg=mean`). |
| Random seed | `42` |
| Threshold-selection method | Unsupervised validation-only (`val_scores` `0.99` quantile; no test scores or labels used). |
| Software/dependency versions | Python `3.13.5`, NumPy `2.5.5`, scikit-learn `1.9.1`, PyTorch `2.15.0+cpu` |
| Metrics and aggregation | Micro: `P=0.209`, `R=0.349`, `F1=0.261`, `FAR=0.186` (`163.203` FP steps / 1k), `event_recall=0.455` (`30/66`), `event_precision=0.260`, `fa_events_per_1k=0.272`, `mean_delay=77.267`. Macro: `P=0.177`, `R=0.397`, `F1=0.151`, `FAR=0.197`, `event_recall=0.535`. |
| Artifact/checkpoint location | `artifacts/runs/e1_ewma_smap52/` (Git-ignored; `run_summary.json` + per-channel `scaler.json`, `threshold.json`, `model.pkl`) |
| Notes, limitations, deviations | `23/52` channels had `0` detected events and `5/52` channels had `FAR >= 0.90`; `D-12` excluded (`val_len=63 < 100`). Achieved the lowest false-alarm burden of all evaluated SMAP models (`0.272` FA events / 1k steps; `FAR=0.186`) and highest micro/event precision (`0.209` / `0.260`), while trading off event recall (`30/66` vs `39/66` for `E1`/`E2`). |

## Recorded Experiment Runs (Phase 2)

### E3 — Compact Reconstruction Autoencoder (`reconstruction_autoencoder`, `2026-12-02`)

| Field | Value |
|---|---|
| Experiment/run ID | `e3_reconstruction_autoencoder_smap52` |
| Date | `2026-12-02` |
| Dataset source/version | NASA SMAP/MSL (`patrickfleith/nasa-anomaly-detection-dataset-smap-msl` v1), manifest `data/processed/smap_msl_manifest.json` |
| Channels and time range | Same `52` eligible `SMAP` channels (`419,699` total test timesteps; `66` ground-truth anomaly events; `D-12` excluded). |
| Train/validation/test boundaries | Per-channel chronological split: first `80%` of `train/` for `train_fit`, final `20%` tail of `train/` for `val`; `test/` kept untouched. |
| Preprocessing and scaler fit period | `TelemetryScaler` fitted on `train_fit` only; zero-variance features use effective std `1.0`. |
| Window length / stride | `100` / `10` (`overlap_any` label rule; source indices preserved). |
| Model and configuration | `configs/phase2_autoencoder.yaml` (`ReconstructionAutoencoder`, `_MLPAutoencoder` `2500 -> 32 -> 8 -> 32 -> 2500`, `MSELoss`, `Adam`, `epochs=20`, `batch_size=32`, `learning_rate=0.001`, `weight_decay=0.0`, `time_agg=mean`, `channel_agg=mean`, `random_state=42`, CPU). |
| Random seed | `42` |
| Threshold-selection method | Unsupervised validation-only (`val_scores` `0.99` quantile; no test scores or labels used). |
| Software/dependency versions | Python `3.13.5`, NumPy `2.5.5`, scikit-learn `1.9.1`, PyTorch `2.15.0+cpu` |
| Metrics and aggregation | Micro: `P=0.170`, `R=0.326`, `F1=0.223`, `FAR=0.225`, `event_recall=0.545` (`36/66`), `event_precision=0.215`, `fa_events_per_1k=0.338`, `mean_delay=153.472`. Macro: `P=0.154`, `R=0.451`, `F1=0.151`, `FAR=0.236`, `event_recall=0.615`. |
| Artifact/checkpoint location | `artifacts/runs/e3_reconstruction_autoencoder_smap52/` (Git-ignored; `run_summary.json` + per-channel `scaler.json`, `threshold.json`, `model.pkl`) |
| Notes, limitations, deviations | `20/52` channels had `0` detected events; `D-12` excluded due to short `train/` sequence under `val_fraction=0.2, window_length=100`. Compared with `E1` and `E2`, `E3` reduced false-alarm events per 1k steps (`0.338` vs `0.801`/`0.655`) and improved event precision (`0.215` vs `0.172`/`0.159`), at the cost of lower micro F1 (`0.223`), lower event recall (`36/66` vs `39/66`), and higher mean detection delay (`153.5` steps). |

### E3-max — Controlled Aggregation-Matched Autoencoder Ablation (`reconstruction_autoencoder`, `2026-12-03`)

| Field | Value |
|---|---|
| Experiment/run ID | `e3_reconstruction_autoencoder_max_smap52` |
| Date | `2026-12-03` |
| Dataset source/version | NASA SMAP/MSL (`patrickfleith/nasa-anomaly-detection-dataset-smap-msl` v1), manifest `data/processed/smap_msl_manifest.json` |
| Channels and time range | Same `52` eligible `SMAP` channels (`419,699` total test timesteps; `66` ground-truth anomaly events; `D-12` excluded). |
| Train/validation/test boundaries | Per-channel chronological split: first `80%` of `train/` for `train_fit`, final `20%` tail of `train/` for `val`; `test/` kept untouched. |
| Preprocessing and scaler fit period | `TelemetryScaler` fitted on `train_fit` only; zero-variance features use effective std `1.0`. |
| Window length / stride | `100` / `10` (`overlap_any` label rule; source indices preserved). |
| Model and configuration | `configs/phase2_autoencoder_max.yaml` (`ReconstructionAutoencoder`, `_MLPAutoencoder` `2500 -> 32 -> 8 -> 32 -> 2500`, `MSELoss`, `Adam`, `epochs=20`, `batch_size=32`, `learning_rate=0.001`, `weight_decay=0.0`, `time_agg=max`, `channel_agg=mean`, `random_state=42`, CPU). |
| Random seed | `42` |
| Threshold-selection method | Unsupervised validation-only (`val_scores` `0.99` quantile; no test scores or labels used). |
| Software/dependency versions | Python `3.13.5`, NumPy `2.5.5`, scikit-learn `1.9.1`, PyTorch `2.15.0+cpu` |
| Metrics and aggregation | Micro: `P=0.155`, `R=0.270`, `F1=0.197`, `FAR=0.208`, `event_recall=0.500` (`33/66`), `event_precision=0.240`, `fa_events_per_1k=0.310`, `mean_delay=164.788`. Macro: `P=0.175`, `R=0.399`, `F1=0.147`, `FAR=0.202`, `event_recall=0.583`. |
| Artifact/checkpoint location | `artifacts/runs/e3_reconstruction_autoencoder_max_smap52/` (Git-ignored; `run_summary.json` + per-channel `scaler.json`, `threshold.json`, `model.pkl`) |
| Notes, limitations, deviations | Controlled ablation changing only `time_agg` from `mean` to `max` (matching `E1`). `21/52` channels had `0` detected events; `D-12` excluded identically. Under the `0.99` validation-quantile rule, `time_agg=max` amplified validation reconstruction spikes and produced a more conservative threshold than `E3` (`mean`), further reducing false-alarm events (`0.310` vs `0.338`) and raising event precision (`0.240` vs `0.215`), while lowering micro F1 (`0.197` vs `0.223`) and event recall (`33/66` vs `36/66`). Confirms `E1`'s recall/F1 advantage over `E3` is not solely due to `time_agg=max`. |

### E4 — Compact Causal 1D CNN Forecaster (`forecasting_cnn`, `2026-12-03`)

| Field | Value |
|---|---|
| Experiment/run ID | `e4_forecasting_cnn_smap52` |
| Date | `2026-12-03` |
| Dataset source/version | NASA SMAP/MSL (`patrickfleith/nasa-anomaly-detection-dataset-smap-msl` v1), manifest `data/processed/smap_msl_manifest.json` |
| Channels and time range | Same `52` eligible `SMAP` channels (`419,699` total test timesteps; `66` ground-truth anomaly events; `D-12` excluded). |
| Train/validation/test boundaries | Per-channel chronological split: first `80%` of `train/` for `train_fit`, final `20%` tail of `train/` for `val`; `test/` kept untouched. |
| Preprocessing and scaler fit period | `TelemetryScaler` fitted on `train_fit` only; zero-variance features use effective std `1.0`. |
| Window length / stride | `100` / `10` (`overlap_any` label rule; source indices preserved). |
| Model and configuration | `configs/phase2_forecasting.yaml` (`ForecastingCNN`, `_CausalCNNForecaster` two-layer causal `Conv1d`, `horizon=1`, `hidden_channels=32`, `kernel_size=5`, `MSELoss`, `Adam`, `epochs=20`, `batch_size=32`, `learning_rate=0.001`, `weight_decay=0.0`, `time_agg=mean`, `channel_agg=mean`, `random_state=42`, CPU). |
| Random seed | `42` |
| Threshold-selection method | Unsupervised validation-only (`val_scores` `0.99` quantile; no test scores or labels used). |
| Software/dependency versions | Python `3.13.5`, NumPy `2.5.5`, scikit-learn `1.9.1`, PyTorch `2.15.0+cpu` |
| Metrics and aggregation | Micro: `P=0.172`, `R=0.365`, `F1=0.234`, `FAR=0.248`, `event_recall=0.652` (`43/66`), `event_precision=0.133`, `fa_events_per_1k=0.898`, `mean_delay=185.837`. Macro: `P=0.146`, `R=0.414`, `F1=0.156`, `FAR=0.251`, `event_recall=0.699`. |
| Artifact/checkpoint location | `artifacts/runs/e4_forecasting_cnn_smap52/` (Git-ignored; `run_summary.json` + per-channel `scaler.json`, `threshold.json`, `model.pkl`) |
| Notes, limitations, deviations | `15/52` channels had `0` detected events (fewest among SMAP models); `4/52` channels had `FAR >= 0.90`; `D-12` excluded (`val_len=63 < 100`). Achieved highest SMAP micro and macro event recall (`43/66 = 0.652` and `0.699`) and outperformed `E3` on micro F1 (`0.234` vs `0.223`), at the cost of higher false-alarm events (`0.898` vs `0.338`) and higher mean detection delay (`185.8` steps). |

- **Scope & deviations:** `E3-max` (`time_agg=max`) was run as a controlled ablation on SMAP; `E4` (`ForecastingCNN`) was evaluated on both SMAP (`52`) and MSL (`26`).

## Recorded Experiment Runs (MSL Extension, `2026-12-03`)

All `27` labeled MSL channels (`55` features) were accounted for under the shared SMAP protocol (`val_fraction=0.2`, `window_length=100`, `stride=10`, `overlap_any`, `quantile=0.99`, `seed=42`). `T-9` was excluded (`train_len=439` yields `val_len=88 < 100`), leaving `26` eligible MSL channels (`72,633` test timesteps, `34` ground-truth events). See [reports/msl_comparison.md](reports/msl_comparison.md) for per-channel results and SMAP comparison.

- **`e1_robust_zscore_msl26` (`configs/msl_baseline.yaml`):** Micro `P=0.128`, `R=0.535`, `F1=0.206`, `FAR=0.431`, `event_recall=0.824` (`28/34`), `event_precision=0.337`, `fa_events_per_1k=0.950`, `mean_delay=33.571`; Macro `F1=0.235`, `event_recall=0.865` (`3/26` zero-detection channels).
- **`e2_isolation_forest_msl26` (`configs/msl_isolation_forest.yaml`):** Micro `P=0.125`, `R=0.417`, `F1=0.192`, `FAR=0.344`, `event_recall=0.588` (`20/34`), `event_precision=0.238`, `fa_events_per_1k=1.060`, `mean_delay=87.000`; Macro `F1=0.171`, `event_recall=0.635` (`8/26` zero-detection channels).
- **`e3_reconstruction_autoencoder_msl26` (`configs/msl_autoencoder.yaml`):** Micro `P=0.151`, `R=0.634`, `F1=0.244`, `FAR=0.419`, `event_recall=0.853` (`29/34`), `event_precision=0.412`, `fa_events_per_1k=0.551`, `mean_delay=40.172`; Macro `F1=0.273`, `event_recall=0.872` (`3/26` zero-detection channels).
- **`e4_forecasting_cnn_msl26` (`configs/msl_forecasting.yaml`):** Micro `P=0.135`, `R=0.562`, `F1=0.218`, `FAR=0.424`, `event_recall=0.706` (`24/34`), `event_precision=0.238`, `fa_events_per_1k=1.501`, `mean_delay=27.917`; Macro `F1=0.186`, `event_recall=0.769` (`6/26` zero-detection channels; lowest mean detection delay among MSL models).
- **`e1_ewma_msl26` (`configs/msl_ewma.yaml`):** Micro `P=0.136`, `R=0.497`, `F1=0.214`, `FAR=0.370` (`331.227` FP steps / 1k), `event_recall=0.676` (`23/34`), `event_precision=0.342`, `fa_events_per_1k=0.661`, `mean_delay=62.609`; Macro `F1=0.202`, `event_recall=0.731` (`7/26` zero-detection channels; `3/26` channels with `FAR >= 0.90`).

## Multichannel Anomaly Detection Investigation (M1 / M2 Completed; M3 Deferred)

> **Status:** M1 (`feature_0`-only vs. all features) and M2 (`channel_agg="max"` vs. `"mean"`) completed (`2026-12-08`) via `src/satguard/training/ablation.py` (`configs/multichannel_ablation.yaml`) across `E1`, `E1-EWMA`, `E3`, and `E4` on SMAP (`52`) and MSL (`26`). **M3 and model architecture upgrades remain deferred.** See [reports/multichannel_investigation.md](reports/multichannel_investigation.md) for full tables, paired per-channel win/loss counts, and caveats.

- **Measured M1/M2 findings:** On SMAP (`52` channels), `feature_0`-only (`M1`) improved micro/macro `F1` and `event_recall` across all 4 models (`E1-EWMA` `f0_mean`: `micro_f1=0.409` vs `0.261`, `event_recall=0.697` vs `0.455`, `31W/4L/17T` per-channel F1). On MSL (`26` channels), `feature_0`-only improved `event_recall` and cut `mean_delay` across all 4 models, while `micro_f1` and `FAR` were mixed (`E3`: `11W/13L/2T`, `E4`: `12W/12L/2T`). `channel_agg="max"` (`M2`) showed no consistent advantage over `"mean"`.
- **Decision:** Defer M3 (cross-feature residual modeling) and defer any model upgrade until stronger empirical justification exists.

### Current Baseline Context
- Within each `(T, D)` SMAP/MSL channel (`D=25` for SMAP, `D=55` for MSL), `E1` (`RobustZScoreBaseline`) and `E1-EWMA` (`EWMABaseline`) score each feature independently and aggregate (`mean`/`max`), whereas `E2` (`IsolationForestBaseline`), `E3` (`ReconstructionAutoencoder`), and `E4` (`ForecastingCNN`) consume all `D` features jointly.
- Across distinct SMAP/MSL `channel_id`s (e.g., `P-1`, `E-1`), all current models train, scale, threshold, and evaluate independently per channel.

### Research Questions
1. Can the current pipeline preserve cross-channel/cross-feature relationships without introducing train/test leakage or breaking per-channel alignment?
2. Does joint multichannel information improve detection of subtle anomalies that are weak in individual features/channels?
3. Does multichannel modeling introduce additional false positives (for example, from sparse binary command features `1..D-1` or non-stationary channel interactions)?
4. How do results compare fairly against existing baselines (`E1`, `E1-EWMA`, `E2`, `E3`, `E4`) across both SMAP and MSL?

### Required Evaluation Protocol
- Use the same chronological train/validation/test splits, eligible channel sets (`52` SMAP with `D-12` excluded; `26` MSL with `T-9` excluded), and evaluation code (`src/satguard/evaluation/`).
- Fit scalers and preprocessing parameters on training data only; keep anomalous labels out of normal-only training windows where required; tune thresholds on validation data only.
- Report point-level (`P`, `R`, `F1`), event-level (`event_recall`, `event_precision`), false alarms (`FAR`, `fa_events_per_1k`), `mean_delay`, per-channel breakdowns, computational cost, and consistency across datasets/channels.
- Compare directly against existing baselines, not solely against another new model.

### Running M1 / M2 Ablations (`src/satguard/training/ablation.py`)
- **M1 (`feature_0`-only vs. all features):** Slices each channel to `(T, 1)` (`feature_indices: [0]`) before train-only scaling, windowing, training, validation thresholding, and evaluation.
- **M2 (`channel_agg="max"` vs. `"mean"`):** Supported for `robust_zscore` (aggregates per-feature `|z|`), `ewma` (aggregates per-feature causal EWMA residuals), `reconstruction_autoencoder` (aggregates per-feature squared reconstruction error), and `forecasting_cnn` (aggregates per-feature squared forecast error). Explicitly **not** supported for `isolation_forest`, which scores concatenated summary features without per-feature `channel_scores`.
- **Command (bounded smoke run first, then full suite):**
  - Smoke run (`2` channels): `python -m satguard.training.ablation --config configs/multichannel_ablation.yaml --variants e1_smap52_f0_mean e1_smap52_all_max --max-channels 2`
  - Full suite: `python -m satguard.training.ablation --config configs/multichannel_ablation.yaml`

## Deferred Decision: Model Upgrade Evaluation Gate

> **Status: Deferred.** Features 1–3 (streaming telemetry simulation, interval investigation, and M1/M2 multichannel ablations) are completed and reviewed; a compact attention-based or Transformer-style detector remains **deferred** pending a documented empirical justification.

Before proposing or implementing any new model architecture, record a decision proposal containing:
1. **Observed limitation:** The specific empirical gap in current `E1`–`E4` results that the model is intended to address.
2. **Hypothesis:** Why the proposed architecture should address that gap without excessive false alarms.
3. **Baselines to beat:** The exact existing models (`E1`, `E1-EWMA`, `E2`, `E3`, `E4`) and metrics it must outperform.
4. **Evaluation scope:** Datasets, eligible channels, chronological splits, and threshold-selection rules.
5. **Resource constraints:** CPU/laptop training and inference time and memory bounds.
6. **Decision rule:** Explicit criteria for keeping or rejecting the model (a simpler improvement or no new model remains an acceptable outcome).

## Interpretation and reporting

- Compare performance alongside false-alarm burden; do not optimize F1 alone.
- Include per-channel variation and discuss whether aggregate scores hide weak channels.
- Explain the thresholding procedure and its operational implications.
- Separate observed results from hypotheses and future work.
- Avoid claims of real-world spacecraft safety, operational deployment, or flight readiness.

## Completion checklist

- [x] Dataset and label assumptions verified and documented
- [x] Time-based split fixed before final evaluation
- [x] Baselines implemented and evaluated
- [x] Learned model evaluated with the same protocol
- [x] Metrics and aggregation definitions documented
- [x] Run configurations and artifacts reproducible
- [x] Results, limitations, and deviations written up
