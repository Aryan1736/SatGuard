# SatGuard — Feature 3: Multichannel Anomaly Detection Investigation (M1 / M2)

> **Status:** M1 (`feature_0`-only vs. all features) and M2 (`channel_agg="max"` vs. `"mean"`) completed (`2026-12-08`) on CPU. **M3 and model architecture upgrades remain deferred.**

---

## 1. Purpose & Hypotheses Tested

Each SMAP (`D=25`) and MSL (`D=55`) channel array is multivariate: column `0` (`feature_0`) is continuous telemetry, while columns `1..D-1` are binary `{0.0, 1.0}` command/status flags (`DATASET.md`). This investigation tested two hypotheses without adding new model architectures:

- **H1 (M1 — `feature_0`-only vs. all features):** Whether equal-weight averaging across `24` (SMAP) or `54` (MSL) binary command features dilutes anomalies in `feature_0` or inflates false alarms.
- **H2 (M2 — `channel_agg="max"` vs. `"mean"`):** Whether taking the maximum across per-feature scores/errors instead of the mean improves detection of single-feature anomalies without excessive false alarms.

---

## 2. Experiment Protocol & Exact Variants

All 16 ablation variants were executed via `python -m satguard.training.ablation --config configs/multichannel_ablation.yaml` in two controlled stages using the `EXPERIMENTS.md` protocol:

- **Datasets & eligible channels:**
  - **SMAP (`52` channels):** `53` included SMAP channels minus `D-12` (`val_len=63 < 100`).
  - **MSL (`26` channels):** `27` labeled MSL channels minus `T-9` (`val_len=88 < 100`).
- **Splits, windowing, & thresholding:** Chronological `80/20` `train_fit`/`val` split on `train/` (`test/` untouched), `TelemetryScaler` fitted on `train_fit` only, `window_length=100`, `stride=10`, `label_rule="overlap_any"`, validation-only `quantile=0.99` threshold selection, `seed=42`.
- **Models & `channel_agg` targets:**
  - `E1` (`robust_zscore`): aggregates per-feature rolling/point `|z|`.
  - `E1-EWMA` (`ewma`): aggregates per-feature causal EWMA residuals.
  - `E3` (`reconstruction_autoencoder`): aggregates per-feature squared reconstruction error.
  - `E4` (`forecasting_cnn`): aggregates per-feature squared forecast error.
  - `E2` (`isolation_forest`): **excluded** from M2 because `IsolationForestBaseline` scores concatenated summary features without `channel_agg` or `channel_scores`.
- **Runtime & failures:**
  - **Stage 1 (`E1`, `E1-EWMA`, 8 variants):** `34.59s`, `0` failures (`artifacts/runs/multichannel_ablation/ablation_summary_stage1.json`).
  - **Stage 2 (`E3`, `E4`, 8 variants):** `905.10s`, `0` failures (`artifacts/runs/multichannel_ablation/ablation_summary.json`).

---

## 3. Results Tables

### 3.1 SMAP (`52` eligible channels, `66` events, `D-12` excluded)

| Model | Variant | Features | `channel_agg` | Micro P | Micro R | Micro F1 | FAR | Event Recall | FA Events / 1k | Mean Delay | Macro F1 |
|---|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `E1` | `e1_robust_zscore_smap52` (prior baseline) | 25 | `mean` | 0.194 | 0.436 | 0.269 | 0.256 | 0.591 | 0.801 | 69.85 | 0.154 |
| `E1` | `e1_smap52_f0_mean` (M1) | 1 | `mean` | **0.272** | **0.578** | **0.370** | **0.219** | **0.667** | **0.326** | 148.61 | **0.266** |
| `E1` | `e1_smap52_all_max` (M2) | 25 | `max` | 0.218 | 0.482 | 0.300 | 0.244 | 0.606 | 0.743 | 74.80 | 0.171 |
| `E1-EWMA` | `e1_ewma_smap52` (prior baseline) | 25 | `mean` | 0.209 | 0.349 | 0.261 | 0.186 | 0.455 | 0.272 | 77.27 | 0.151 |
| `E1-EWMA` | `e1_ewma_smap52_f0_mean` (M1) | 1 | `mean` | **0.309** | **0.604** | **0.409** | 0.190 | **0.697** | **0.238** | 82.30 | **0.306** |
| `E1-EWMA` | `e1_ewma_smap52_all_max` (M2) | 25 | `max` | 0.212 | 0.345 | 0.263 | **0.181** | 0.470 | 0.243 | 88.32 | 0.141 |
| `E3` | `e3_reconstruction_autoencoder_smap52` (prior) | 25 | `mean` | 0.170 | 0.326 | 0.223 | 0.225 | 0.545 | **0.338** | 153.47 | 0.151 |
| `E3` | `e3_smap52_f0_mean` (M1) | 1 | `mean` | **0.256** | **0.569** | **0.353** | 0.234 | **0.697** | 0.391 | **35.83** | **0.277** |
| `E3` | `e3_smap52_all_max` (M2) | 25 | `max` | 0.170 | 0.307 | 0.218 | **0.212** | 0.500 | 0.379 | 137.55 | 0.140 |
| `E4` | `e4_forecasting_cnn_smap52` (prior baseline) | 25 | `mean` | 0.172 | 0.365 | 0.234 | 0.248 | 0.652 | 0.898 | 185.84 | 0.156 |
| `E4` | `e4_smap52_f0_mean` (M1) | 1 | `mean` | **0.264** | **0.546** | **0.356** | **0.215** | **0.833** | **0.722** | **34.71** | **0.281** |
| `E4` | `e4_smap52_all_max` (M2) | 25 | `max` | 0.181 | 0.388 | 0.247 | 0.249 | 0.621 | 0.905 | 137.56 | 0.166 |

### 3.2 MSL (`26` eligible channels, `34` events, `T-9` excluded)

| Model | Variant | Features | `channel_agg` | Micro P | Micro R | Micro F1 | FAR | Event Recall | FA Events / 1k | Mean Delay | Macro F1 |
|---|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `E1` | `e1_robust_zscore_msl26` (prior baseline) | 55 | `mean` | 0.128 | 0.535 | 0.206 | 0.431 | 0.824 | 0.950 | 33.57 | 0.235 |
| `E1` | `e1_msl26_f0_mean` (M1) | 1 | `mean` | 0.127 | 0.616 | 0.211 | 0.498 | **0.912** | **0.592** | 18.55 | **0.250** |
| `E1` | `e1_msl26_all_max` (M2) | 55 | `max` | **0.146** | **0.633** | **0.238** | 0.435 | 0.794 | 1.088 | **16.30** | 0.239 |
| `E1-EWMA` | `e1_ewma_msl26` (prior baseline) | 55 | `mean` | **0.136** | 0.497 | 0.214 | 0.370 | 0.676 | 0.661 | 62.61 | 0.202 |
| `E1-EWMA` | `e1_ewma_msl26_f0_mean` (M1) | 1 | `mean` | 0.136 | **0.702** | **0.228** | 0.526 | **0.941** | 0.812 | **14.69** | **0.274** |
| `E1-EWMA` | `e1_ewma_msl26_all_max` (M2) | 55 | `max` | 0.114 | 0.366 | 0.173 | **0.336** | 0.559 | **0.592** | 58.68 | 0.167 |
| `E3` | `e3_reconstruction_autoencoder_msl26` (prior) | 55 | `mean` | **0.151** | 0.634 | 0.244 | **0.419** | 0.853 | **0.551** | 40.17 | **0.273** |
| `E3` | `e3_msl26_f0_mean` (M1) | 1 | `mean` | 0.149 | **0.690** | **0.245** | 0.464 | **0.882** | 0.854 | **8.00** | 0.247 |
| `E3` | `e3_msl26_all_max` (M2) | 55 | `max` | 0.129 | 0.612 | 0.213 | 0.486 | 0.824 | 0.812 | 30.18 | 0.202 |
| `E4` | `e4_forecasting_cnn_msl26` (prior baseline) | 55 | `mean` | 0.135 | **0.562** | 0.218 | 0.424 | 0.706 | 1.501 | 27.92 | 0.186 |
| `E4` | `e4_msl26_f0_mean` (M1) | 1 | `mean` | 0.129 | 0.478 | 0.203 | **0.381** | **0.735** | **0.950** | **9.80** | **0.195** |
| `E4` | `e4_msl26_all_max` (M2) | 55 | `max` | **0.138** | 0.559 | **0.221** | 0.412 | 0.706 | 1.514 | 27.92 | 0.191 |

---

## 4. Paired Per-Channel Comparisons (`W / L / Tie`)

Denominator is `52` channels on SMAP and `26` channels on MSL (`W + L + Tie = N`). Because `evaluate_channel` uses `_safe_div` (returning `0.0` when precision/recall denominators are zero), all per-channel `f1` and `event_recall` values are finite; ties include channels where both variants had `0` detections (`0.0 == 0.0`).

| Comparison Group | `N` | `f0_mean` vs Baseline F1 (W/L/T) | `f0_mean` vs Baseline Event Recall (W/L/T) | `f0_mean` Lower FAR | `all_max` vs Baseline F1 (W/L/T) | `all_max` vs Baseline Event Recall (W/L/T) | `all_max` Lower FAR |
|---|---:|---:|---:|---:|---:|---:|---:|
| `E1` SMAP52 | 52 | **29 / 6 / 17** | **7 / 4 / 41** | 37 / 52 | 17 / 5 / 30 | 2 / 1 / 49 | 25 / 52 |
| `E1-EWMA` SMAP52 | 52 | **31 / 4 / 17** | **15 / 2 / 35** | 23 / 52 | 8 / 7 / 37 | 2 / 1 / 49 | 13 / 52 |
| `E3` SMAP52 | 52 | **29 / 9 / 14** | **11 / 4 / 37** | 25 / 52 | 10 / 11 / 31 | 1 / 4 / 47 | 14 / 52 |
| `E4` SMAP52 | 52 | **34 / 10 / 8** | **13 / 3 / 36** | 28 / 52 | 11 / 11 / 30 | 0 / 2 / 50 | 16 / 52 |
| `E1` MSL26 | 26 | 12 / 10 / 4 | 3 / 2 / 21 | 11 / 26 | 11 / 9 / 6 | 1 / 2 / 23 | 9 / 26 |
| `E1-EWMA` MSL26 | 26 | **16 / 7 / 3** | **7 / 1 / 18** | 8 / 26 | 6 / 11 / 9 | 2 / 6 / 18 | 8 / 26 |
| `E3` MSL26 | 26 | 11 / 13 / 2 | 3 / 3 / 20 | 10 / 26 | 5 / 16 / 5 | 0 / 1 / 25 | 6 / 26 |
| `E4` MSL26 | 26 | 12 / 12 / 2 | 5 / 6 / 15 | 17 / 26 | 6 / 4 / 16 | 0 / 0 / 26 | 8 / 26 |

---

## 5. Limitations & Protocol Caveats

1. **Prior baseline run provenance:** The `all_mean` baselines were executed on `2026-12-02` / `2026-12-03` under identical dataset splits, eligible channel lists, windowing (`100`/`10`), threshold rule (`quantile=0.99`), and `seed=42`. `e1_robust_zscore_smap52` (`2026-12-02`) omitted `torch` from its `software_versions` metadata because PyTorch was not yet used in Phase 1; all other 7 baselines match `software_versions` identically.
2. **Single-feature `channel_agg`:** In `M1` (`feature_0`-only, `n_selected_features=1`), `channel_agg="mean"` and `"max"` are identical (no-op over 1 feature).
3. **No cross-`channel_id` alignment:** SMAP/MSL lacks timestamps/cadence across separate `channel_id` files, so M1/M2 investigates within-channel multivariate features (`D=25` / `D=55`) rather than cross-`channel_id` coupling.

---

## 6. Conclusions & Next Decision

- **M1 (`feature_0`-only) is strongly beneficial on SMAP, but mixed on MSL:** On SMAP (`52` channels), `feature_0`-only improved `micro_f1`, `macro_f1`, and `event_recall` across all 4 models (`E1-EWMA` `f0_mean` reached `micro_f1=0.409`, `event_recall=0.697`, `fa_events_per_1k=0.238`, winning `31/35` non-tied F1 comparisons). On MSL (`26` channels), `feature_0`-only improved `event_recall` and cut `mean_delay` across all 4 models, but `micro_f1` and `FAR` were mixed (`11W/13L` for `E3`, `12W/12L` for `E4`).
- **M2 (`channel_agg="max"`) shows no consistent advantage:** Across both SMAP and MSL, switching from `mean` to `max` over all features yielded small or negative changes (`E3` and `E1-EWMA` on MSL degraded; SMAP `E3`/`E4` were flat or mixed).
- **Decision:** **Defer M3 (cross-feature residual modeling) and defer any model architecture upgrade (e.g., attention/Transformer).** Current evidence shows that feature selection/weighting (`feature_0` vs. binary command flags `1..D-1`) dominates architecture complexity on SMAP, while MSL remains mixed without clear justification for a new model family.
