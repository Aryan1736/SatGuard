# SatGuard — Threshold & Scoring Sensitivity Analysis (`E1`, `E3`)

**Date:** `2026-12-03`  
**Branch:** `feat/threshold-sensitivity-analysis`  
**Stage:** Optional Enhancement ([FEATURES.md](../../project/FEATURES.md)) / Sensitivity Analysis ([EXPERIMENTS.md](../EXPERIMENTS.md))  
**Scope:** Validation-only threshold sensitivity sweep over saved `E1` (`RobustZScoreBaseline`) and `E3` (`ReconstructionAutoencoder`, `time_agg=mean`) artifacts on the `52` eligible NASA SMAP channels (`D-12` excluded).

---

## 1. Objective & Protocol

All previous SatGuard comparisons (`E1`, `E2`, `E3`, `E3-max`) used a single fixed validation-only `0.99` quantile (`threshold.method=quantile, quantile=0.99`), resulting in high timestep false-alarm rates (`FAR` `0.208`–`0.259`). This analysis measures how validation-only threshold rules affect detection sensitivity, false-alarm burden, and detection delay without retraining models or leaking test data.

**Reproducibility command:**
```powershell
.\.venv\Scripts\python.exe -m satguard.training.sensitivity --config configs/threshold_sensitivity.yaml
```

**Protocol guarantees:**
- **Artifact reuse (no retraining):** Loads saved per-channel `scaler.json` and `model.pkl` from `artifacts/runs/e1_robust_zscore_smap52` (`E1`) and `artifacts/runs/e3_reconstruction_autoencoder_smap52` (`E3`) via `satguard.inference.artifacts.load_channel_artifacts`.
- **Shared split & windowing:** Chronological `80/20` `train_fit`/`val` split on `train/`, `window_length=100`, `stride=10`, `label_rule=overlap_any`, `seed=42`, `52` eligible SMAP channels (`419,699` test timesteps, `66` events; `D-12` excluded because `val_len=63 < 100`).
- **Strict validation-only thresholding:** Every threshold is computed via `satguard.evaluation.threshold.select_threshold(val_scores, cfg)` using `val` window scores only. Test scores and test labels are never passed to threshold selection.
- **Settings evaluated:**
  - `quantile`: `0.95`, `0.99`, `0.995`
  - `mean_std`: `std_multiplier` `2.0`, `3.0`, `4.0`
- **Generated outputs (Git-ignored):** `artifacts/runs/threshold_sensitivity/` (`sensitivity_summary.json`, `sensitivity_aggregate.csv`, `sensitivity_per_channel.csv`, `sensitivity_focus_channels.csv`, `sensitivity_summary.md`).

---

## 2. Measured Aggregate Results (`52` Channels, `419,699` Timesteps, `66` Events)

| Run | Threshold | Micro P | Micro R | Micro F1 | Macro P | Macro R | Macro F1 | Timestep FAR | FA / 1k steps | FA events / 1k | Event recall | Mean delay | Median delay | Zero-det ch | FAR >= 0.90 ch |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `E1` | `quantile_0.95` | 0.150 | 0.526 | 0.234 | 0.120 | 0.586 | 0.162 | 0.420 | 368.4 | 1.363 | 0.818 (54/66) | 17.4 | 0.0 | 6/52 | 6/52 |
| `E1` | `quantile_0.99` | 0.194 | 0.436 | 0.269 | 0.132 | 0.455 | 0.154 | 0.256 | 224.0 | 0.801 | 0.591 (39/66) | 69.8 | 0.0 | 16/52 | 6/52 |
| `E1` | `quantile_0.995` | 0.206 | 0.431 | **0.279** | 0.140 | 0.454 | 0.160 | 0.235 | 206.3 | 0.672 | 0.576 (38/66) | 69.3 | 0.0 | 17/52 | 6/52 |
| `E1` | `mean_std_2.0` | 0.152 | 0.538 | 0.237 | 0.124 | 0.562 | **0.168** | 0.424 | 371.2 | 1.399 | 0.788 (52/66) | 21.3 | 0.0 | 7/52 | 7/52 |
| `E1` | `mean_std_3.0` | 0.188 | 0.435 | 0.262 | 0.128 | 0.451 | 0.157 | 0.266 | 233.2 | 0.889 | 0.606 (40/66) | 99.7 | 0.0 | 15/52 | 6/52 |
| `E1` | `mean_std_4.0` | **0.222** | 0.376 | **0.279** | 0.140 | 0.387 | 0.151 | **0.186** | **163.1** | **0.422** | 0.515 (34/66) | 41.1 | 0.0 | 21/52 | 6/52 |
| `E3` | `quantile_0.95` | 0.157 | 0.352 | 0.218 | 0.137 | 0.470 | 0.145 | 0.266 | 233.3 | 0.524 | 0.576 (38/66) | 129.1 | 0.0 | 18/52 | 6/52 |
| `E3` | `quantile_0.99` | 0.170 | 0.326 | 0.223 | 0.154 | 0.451 | 0.151 | 0.225 | 197.1 | 0.338 | 0.545 (36/66) | 153.5 | 0.0 | 20/52 | 6/52 |
| `E3` | `quantile_0.995` | 0.170 | 0.321 | 0.223 | 0.160 | 0.444 | 0.148 | 0.220 | 193.2 | 0.319 | 0.530 (35/66) | 158.7 | 0.0 | 21/52 | 6/52 |
| `E3` | `mean_std_2.0` | 0.173 | 0.346 | 0.230 | 0.145 | 0.466 | 0.156 | 0.234 | 205.3 | 0.467 | 0.561 (37/66) | 148.5 | 0.0 | 19/52 | 5/52 |
| `E3` | `mean_std_3.0` | 0.193 | 0.313 | 0.239 | 0.155 | 0.446 | 0.159 | 0.185 | 162.2 | 0.248 | 0.500 (33/66) | 158.6 | 0.0 | 22/52 | 5/52 |
| `E3` | `mean_std_4.0` | **0.211** | 0.306 | **0.249** | **0.161** | 0.431 | **0.161** | **0.162** | **141.9** | **0.186** | 0.470 (31/66) | 128.2 | 0.0 | 24/52 | **4/52** |

*Note:* `quantile_0.99` rows match the original `E1` (`run_summary.json`) and `E3` (`run_summary.json`) metrics identically.

---

## 3. Small-Validation-Tail Channels (`A-5`, `A-6`, `A-8`, `A-9`)

Four SMAP channels have only `4`–`6` validation windows (`n_val_windows`), which severely constrains empirical quantile estimation:

| Run | Channel | Val windows | `quantile_0.95` | `quantile_0.99` | `quantile_0.995` | `mean_std_2.0` | `mean_std_3.0` | `mean_std_4.0` |
|---|---|---:|---|---|---|---|---|---|
| `E1` | `A-5` | 5 | thr `0.057` (=max), FAR `0.999`, `1/1` | thr `0.057` (=max), FAR `0.999`, `1/1` | thr `0.057` (=max), FAR `0.999`, `1/1` | thr `0.068`, FAR `0.999`, `1/1` | thr `0.082`, FAR `0.999`, `1/1` | thr `0.097`, FAR `0.999`, `1/1` |
| `E1` | `A-6` | 4 | thr `0.496`, FAR `0.449`, F1 `0.040`, `1/1` | thr `0.544`, FAR `0.449`, F1 `0.040`, `1/1` | thr `0.550`, FAR `0.449`, F1 `0.040`, `1/1` | thr `0.618`, FAR `0.041`, F1 `0.314`, `1/1` | thr `0.823`, FAR `0.036`, F1 `0.340`, `1/1` | thr `1.029`, FAR `0.034`, F1 `0.355`, `1/1` |
| `E1` | `A-8` | 6 | thr `0.039`, FAR `1.000`, `1/1` | thr `0.040` (=max), FAR `1.000`, `1/1` | thr `0.040` (=max), FAR `1.000`, `1/1` | thr `0.040`, FAR `1.000`, `1/1` | thr `0.041`, FAR `1.000`, `1/1` | thr `0.042`, FAR `1.000`, `1/1` |
| `E1` | `A-9` | 6 | thr `0.015` (=max), FAR `1.000`, `1/1` | thr `0.015` (=max), FAR `1.000`, `1/1` | thr `0.015` (=max), FAR `1.000`, `1/1` | thr `0.016`, FAR `1.000`, `1/1` | thr `0.017`, FAR `1.000`, `1/1` | thr `0.019`, FAR `1.000`, `1/1` |
| `E3` | `A-5` | 5 | thr `0.216`, FAR `0.999`, `1/1` | thr `0.229`, FAR `0.999`, `1/1` | thr `0.231`, FAR `0.999`, `1/1` | thr `0.258`, FAR `0.999`, `1/1` | thr `0.336`, FAR `0.999`, `1/1` | thr `0.414`, FAR `0.999`, `1/1` |
| `E3` | `A-6` | 4 | thr `1.349`, FAR `0.999`, `1/1` | thr `1.476`, FAR `0.999`, `1/1` | thr `1.492`, FAR `0.999`, `1/1` | thr `1.704`, FAR `0.999`, `1/1` | thr `2.294`, FAR `0.999`, `1/1` | thr `2.885`, FAR `0.449`, `1/1` |
| `E3` | `A-8` | 6 | thr `0.040` (=max), FAR `0.278`, `0/1` | thr `0.040` (=max), FAR `0.278`, `0/1` | thr `0.040` (=max), FAR `0.278`, `0/1` | thr `0.040`, FAR `0.278`, `0/1` | thr `0.040`, FAR `0.278`, `0/1` | thr `0.040`, FAR `0.278`, `0/1` |
| `E3` | `A-9` | 6 | thr `0.038` (=max), FAR `0.278`, `1/1` | thr `0.038` (=max), FAR `0.278`, `1/1` | thr `0.038` (=max), FAR `0.278`, `1/1` | thr `0.038`, FAR `0.278`, `1/1` | thr `0.038`, FAR `0.278`, `1/1` | thr `0.038`, FAR `0.278`, `1/1` |

**Why high quantiles break down on 4–6 validation windows:**
- With `n_val_windows = 4..6`, `quantile >= 0.95` interpolates between the top two order statistics and cannot exceed `max(val_scores)`. On `A-5`, `A-8`, and `A-9`, `quantile_0.99` and `quantile_0.995` collapse to `val_max`.
- By contrast, `mean_std` can extrapolate above `val_max`. On `A-6` (`E1`), moving from `quantile_0.99` (`0.544`) to `mean_std_4.0` (`1.029`) drops timestep FAR from `0.449` to `0.034` and raises F1 from `0.040` to `0.355` while preserving `1/1` event detection.
- However, on `A-5`, `A-8`, and `A-9`, test scores sit far above `train/` validation levels (distribution/regime shift), so even `mean_std_4.0` leaves `E1` at `FAR = 0.999`–`1.000`.

---

## 4. Key Takeaways & Limitations

1. **Precision–recall / FAR trade-off:** Lowering `E1`'s quantile to `0.95` lifts event recall to `0.818` (`54/66`) and cuts zero-detection channels from `16/52` to `6/52`, but raises timestep FAR to `0.420` (`1.363` FA events/1k). Raising to `mean_std_4.0` cuts `E1` FA events/1k in half (`0.422` vs `0.801`) and achieves `F1=0.279` (`FAR=0.186`), at the cost of `0.515` event recall (`34/66`).
2. **`mean_std` improves `E3` across the board on F1 and FAR:** `E3` with `mean_std_3.0` (`F1=0.239`, `FAR=0.185`, `0.248` FA events/1k) and `mean_std_4.0` (`F1=0.249`, `FAR=0.162`, `0.186` FA events/1k) outperforms all tested `E3` quantiles on micro/macro F1 and false-alarm burden, though event recall drops (`33/66` and `31/66` vs `36/66`).
3. **Persistent structural floor (`4`–`7` channels with `FAR >= 0.90`):** Across every threshold setting for both `E1` and `E3`, `4`–`7` channels still hit `FAR >= 0.90`, confirming that threshold tuning alone cannot fix non-stationary `train/`-to-`test/` regime shifts.
4. **Scope limitations:** Only `E1` and `E3` on the `52` SMAP channels were swept; `E2`, `E3-max`, `D-12`, `MSL` (`27` channels), and alert-interval post-processing parameters (`merge_gap_steps`, `min_interval_steps`) were not part of this sweep.
