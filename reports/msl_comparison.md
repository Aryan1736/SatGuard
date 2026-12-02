# SatGuard — MSL Evaluation & Comparison Report (`E1`, `E2`, `E3`)

**Date:** `2026-12-03`  
**Branch:** `feat/msl-evaluation`  
**Stage:** MSL Benchmark Extension ([DATASET.md](../DATASET.md), [EXPERIMENTS.md](../EXPERIMENTS.md))  
**Scope:** Research prototype evaluation of `E1`, `E2`, and `E3` on the `27` labeled NASA MSL telemetry channels (`55` features); not a flight-readiness or root-cause diagnostic assessment.

---

## 1. Executive Summary

This report evaluates the three existing SatGuard detectors—`E1` (`RobustZScoreBaseline`), `E2` (`IsolationForestBaseline`), and `E3` (`ReconstructionAutoencoder`)—on the `26` eligible NASA MSL channels (`72,633` test timesteps; `34` ground-truth anomaly events), accounting for all `27` labeled MSL channels in `data/processed/smap_msl_manifest.json`.

**Key measured findings:**
- **`E3` (`ReconstructionAutoencoder`, `time_agg=mean`)** led across nearly all primary MSL metrics: highest micro F1 (`0.244`), highest macro F1 (`0.273`), highest micro recall (`0.634`), highest micro precision (`0.151`), highest event recall (`29/34 = 0.853`), highest event precision (`0.412`), and lowest false-alarm event rate (`0.551` FA events / 1k steps), with `40.172` steps mean detection delay (`0.0` median).
- **`E1` (`RobustZScoreBaseline`, `time_agg=max`)** achieved the lowest mean detection delay (`33.571` steps; `0.0` median) and tied `E3` for the fewest zero-detection channels (`3/26`), detecting `28/34` events (`0.824` event recall) at micro F1 `0.206` and `0.950` FA events / 1k steps.
- **`E2` (`IsolationForestBaseline`)** achieved the lowest timestep FAR (`0.344`, `308.000` FP steps / 1k) and fewest `FAR >= 0.90` channels (`1/26`), but missed the most events (`20/34 = 0.588` event recall; `8/26` zero-detection channels) and had the lowest micro F1 (`0.192`) and highest FA event rate (`1.060` FA events / 1k steps).
- **SMAP vs. MSL reversal:** Unlike SMAP (`52` channels), where `E1` led `E3` on micro F1 (`0.269` vs `0.223`) and event recall (`0.591` vs `0.545`), on MSL (`26` channels, `55` features) `E3` outperformed both `E1` and `E2` on F1, event recall, event precision, and FA events / 1k steps.

---

## 2. Channel Accounting & Protocol

All `27` labeled MSL channels in `data/processed/smap_msl_manifest.json` are accounted for:
- **Evaluated (`26` channels):** `C-1`, `C-2`, `D-14`, `D-15`, `D-16`, `F-4`, `F-5`, `F-7`, `F-8`, `M-1`, `M-2`, `M-3`, `M-4`, `M-5`, `M-6`, `M-7`, `P-10`, `P-11`, `P-14`, `P-15`, `S-2`, `T-12`, `T-13`, `T-4`, `T-5`, `T-8` (`72,633` test timesteps: `7,654` anomalous, `64,979` normal; `34` ground-truth events).
- **Excluded (`1` channel):** `T-9` (`train_len=439` yields `val_len=88 < window_length=100` under `val_fraction=0.2`). This is the same structural short-tail exclusion applied to `D-12` on SMAP.
- **Note on `T-10`:** `T-10` (`55` features) has no entry in `labeled_anomalies.csv` and was already excluded in `data/processed/smap_msl_manifest.json`.

**Reproducibility commands:**
```powershell
.\.venv\Scripts\python.exe -m satguard.training.experiment --config configs/msl_baseline.yaml --output-dir artifacts/runs/e1_robust_zscore_msl26
.\.venv\Scripts\python.exe -m satguard.training.experiment --config configs/msl_isolation_forest.yaml --output-dir artifacts/runs/e2_isolation_forest_msl26
.\.venv\Scripts\python.exe -m satguard.training.experiment --config configs/msl_autoencoder.yaml --output-dir artifacts/runs/e3_reconstruction_autoencoder_msl26
```

All three runs used the shared SMAP baseline protocol: chronological `80/20` `train_fit`/`val` split on `train/`, train-only `TelemetryScaler`, `window_length=100`, `stride=10`, `label_rule=overlap_any`, unsupervised validation-only `quantile=0.99`, and `seed=42`.

---

## 3. Measured Aggregate Results (`26` Channels, `72,633` Timesteps, `34` Events)

### 3.1 Micro-Pooled & Event-Level Metrics

| Metric | `E1` RobustZScore (`max`) | `E2` IsolationForest | `E3` ReconstructionAE (`mean`) |
|---|---:|---:|---:|
| TP / FP / TN / FN | `4,094` / `27,996` / `36,983` / `3,560` | `3,189` / `22,371` / `42,608` / `4,465` | `4,851` / `27,199` / `37,780` / `2,803` |
| Precision | `0.128` (`0.1276`) | `0.125` (`0.1248`) | **0.151** (`0.1514`) |
| Recall | `0.535` (`0.5349`) | `0.417` (`0.4166`) | **0.634** (`0.6338`) |
| F1 | `0.206` (`0.2060`) | `0.192` (`0.1920`) | **0.244** (`0.2444`) |
| Timestep FAR | `0.431` (`0.4308`) | **0.344** (`0.3443`) | `0.419` (`0.4186`) |
| False alarms / 1k steps | `385.445` | **308.000** | `374.472` |
| Detected events (`total=34`) | `28` | `20` | **29** |
| Event recall | `0.824` (`0.8235`) | `0.588` (`0.5882`) | **0.853** (`0.8529`) |
| Predicted events | `104` | `101` | **68** |
| False-alarm events | `69` | `77` | **40** |
| Event precision | `0.337` (`0.3365`) | `0.238` (`0.2376`) | **0.412** (`0.4118`) |
| FA events / 1k steps | `0.950` (`0.9500`) | `1.060` (`1.0601`) | **0.551** (`0.5507`) |
| Mean detection delay (steps) | **33.571** | `87.000` | `40.172` |

### 3.2 Macro-Averaged & Per-Channel Distribution Metrics (`26` Channels)

| Metric | `E1` RobustZScore (`max`) | `E2` IsolationForest | `E3` ReconstructionAE (`mean`) |
|---|---:|---:|---:|
| Macro precision | `0.195` (`0.1953`) | `0.185` (`0.1847`) | **0.222** (`0.2221`) |
| Macro recall | `0.671` (`0.6715`) | `0.459` (`0.4586`) | **0.714** (`0.7144`) |
| Macro F1 | `0.235` (`0.2355`) | `0.171` (`0.1715`) | **0.273** (`0.2731`) |
| Macro false-alarm rate | `0.424` (`0.4240`) | **0.307** (`0.3074`) | `0.414` (`0.4136`) |
| Macro event recall | `0.865` (`0.8654`) | `0.635` (`0.6346`) | **0.872** (`0.8718`) |
| Channel F1 (median / max) | `0.163` / `0.736` | `0.158` / `0.565` | **0.173** / **0.922** |
| Channel FA events / 1k (median / max) | `0.907` / `3.060` | `0.920` / `2.630` | **0.451** / **1.881** |
| Detection delay (median / max) | `0.0` / `610` | `0.0` / `600` | `0.0` / **520** |
| Channels with `0` detected events | **3 / 26** (`D-15`, `F-7`, `T-5`) | `8 / 26` | **3 / 26** (`P-11`, `T-4`, `T-5`) |
| Channels with `FAR >= 0.90` | `4 / 26` (`M-6`, `P-14`, `S-2`, `T-8`) | **1 / 26** (`D-14`) | `6 / 26` (`D-14`, `D-16`, `M-6`, `P-14`, `S-2`, `T-8`) |

---

## 4. Per-Channel Results (`26` MSL Channels)

| Channel | Events | `E1` Det | `E1` F1 | `E1` FAR | `E2` Det | `E2` F1 | `E2` FAR | `E3` Det | `E3` F1 | `E3` FAR |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `C-1` | 2 | 2/2 | 0.353 | 0.491 | 1/2 | 0.195 | 0.410 | 2/2 | 0.370 | 0.384 |
| `C-2` | 2 | 2/2 | 0.160 | 0.754 | 2/2 | 0.218 | 0.514 | 2/2 | 0.177 | 0.665 |
| `D-14` | 2 | 2/2 | 0.174 | 0.836 | 2/2 | 0.156 | 0.998 | 2/2 | 0.161 | 0.965 |
| `D-15` | 1 | 0/1 | 0.000 | 0.000 | 1/1 | 0.290 | 0.316 | 1/1 | 0.271 | 0.125 |
| `D-16` | 1 | 1/1 | 0.515 | 0.740 | 1/1 | 0.565 | 0.486 | 1/1 | 0.459 | 0.908 |
| `F-4` | 1 | 1/1 | 0.019 | 0.286 | 1/1 | 0.052 | 0.773 | 1/1 | 0.163 | 0.218 |
| `F-5` | 1 | 1/1 | 0.147 | 0.466 | 1/1 | 0.153 | 0.443 | 1/1 | 0.351 | 0.148 |
| `F-7` | 3 | 0/3 | 0.000 | 0.022 | 0/3 | 0.000 | 0.097 | 2/3 | 0.113 | 0.290 |
| `F-8` | 1 | 1/1 | 0.373 | 0.395 | 1/1 | 0.451 | 0.446 | 1/1 | 0.451 | 0.236 |
| `M-1` | 1 | 1/1 | 0.139 | 0.176 | 1/1 | 0.176 | 0.000 | 1/1 | 0.225 | 0.317 |
| `M-2` | 1 | 1/1 | 0.637 | 0.088 | 1/1 | 0.348 | 0.000 | 1/1 | 0.915 | 0.166 |
| `M-3` | 1 | 1/1 | 0.259 | 0.479 | 1/1 | 0.159 | 0.181 | 1/1 | 0.202 | 0.437 |
| `M-4` | 1 | 1/1 | 0.471 | 0.279 | 1/1 | 0.330 | 0.542 | 1/1 | 0.164 | 0.430 |
| `M-5` | 1 | 1/1 | 0.356 | 0.429 | 1/1 | 0.307 | 0.180 | 1/1 | 0.922 | 0.019 |
| `M-6` | 1 | 1/1 | 0.166 | 0.974 | 0/1 | 0.000 | 0.054 | 1/1 | 0.169 | 0.952 |
| `M-7` | 1 | 1/1 | 0.388 | 0.155 | 1/1 | 0.213 | 0.282 | 1/1 | 0.276 | 0.257 |
| `P-10` | 1 | 1/1 | 0.117 | 0.332 | 1/1 | 0.102 | 0.387 | 1/1 | 0.117 | 0.332 |
| `P-11` | 2 | 1/2 | 0.196 | 0.048 | 0/2 | 0.000 | 0.000 | 0/2 | 0.000 | 0.048 |
| `P-14` | 1 | 1/1 | 0.058 | 1.000 | 1/1 | 0.086 | 0.654 | 1/1 | 0.058 | 1.000 |
| `P-15` | 1 | 1/1 | 0.019 | 0.776 | 0/1 | 0.000 | 0.596 | 1/1 | 0.019 | 0.779 |
| `S-2` | 1 | 1/1 | 0.012 | 0.980 | 0/1 | 0.000 | 0.176 | 1/1 | 0.012 | 0.963 |
| `T-12` | 1 | 1/1 | 0.604 | 0.048 | 0/1 | 0.000 | 0.043 | 1/1 | 0.561 | 0.082 |
| `T-13` | 2 | 2/2 | 0.736 | 0.018 | 1/2 | 0.468 | 0.096 | 2/2 | 0.819 | 0.037 |
| `T-4` | 1 | 1/1 | 0.098 | 0.131 | 0/1 | 0.000 | 0.056 | 0/1 | 0.000 | 0.000 |
| `T-5` | 1 | 0/1 | 0.000 | 0.137 | 0/1 | 0.000 | 0.059 | 0/1 | 0.000 | 0.000 |
| `T-8` | 2 | 2/2 | 0.127 | 0.987 | 1/2 | 0.190 | 0.204 | 2/2 | 0.127 | 0.994 |

---

## 5. Comparison with SMAP Results & Interpretation

> **Note:** Sections 3–4 report measured outputs; this section compares SMAP vs. MSL patterns and states hypotheses.

1. **Model ranking differs between SMAP and MSL:**
   - On SMAP (`52` channels, `25` features), `E1` led `E3` on micro F1 (`0.269` vs `0.223`) and event recall (`0.591` vs `0.545`), while `E3` reduced FA events/1k (`0.338` vs `0.801`).
   - On MSL (`26` channels, `55` features), **`E3` led both `E1` and `E2`** on micro F1 (`0.244` vs `0.206`/`0.192`), event recall (`0.853` vs `0.824`/`0.588`), event precision (`0.412` vs `0.337`/`0.238`), and FA events/1k (`0.551` vs `0.950`/`1.060`), with strong gains on channels such as `M-2` (`0.915` vs `0.637`), `M-5` (`0.922` vs `0.356`), and `F-7` (`2/3` vs `0/3`).
2. **Higher event recall but higher timestep FAR on MSL:**
   - Event recall for `E1` and `E3` is substantially higher on MSL (`0.824` and `0.853`) than on SMAP (`0.591` and `0.545`), and fewer channels have zero detected events (`3/26 = 11.5%` vs `16/52`–`20/52` on SMAP).
   - However, timestep FAR under `quantile=0.99` is also higher on MSL (`0.344`–`0.431`) than on SMAP (`0.225`–`0.259`), reflecting `train/`-to-`test/` regime shifts (e.g., `P-14` at `FAR=1.000`, `M-6`, `S-2`, `T-8`, `D-14`) compounded by `100`-step window-to-timestep expansion.
3. **Complementarity persists:**
   - `E1` caught events missed by `E3` on `P-11` (`1/2` vs `0/2`) and `T-4` (`1/1` vs `0/1`), while `E3` caught events missed by `E1` on `D-15` (`1/1` vs `0/1`) and `F-7` (`2/3` vs `0/3`). All three models missed `T-5` (`0/1`).

---

## 6. Limitations

1. **Short-channel exclusion (`T-9`):** `1` of `27` labeled MSL channels was excluded because `train_len=439` yields `val_len=88 < 100`.
2. **Small validation tails:** `C-2` (`6` val windows), `T-8` (`6` val windows), and `S-2` (`9` val windows) share the same empirical `0.99`-quantile saturation seen on SMAP (`A-5`, `A-6`, `A-8`, `A-9`).
3. **Single threshold rule:** Only `quantile=0.99` was evaluated here to match the primary SMAP comparison; `mean_std` sensitivity and alert-interval post-processing (`merge_gap_steps`, `min_interval_steps`) were not run on MSL.
4. **No root-cause or operational claims:** Anomaly scores indicate statistical deviation from `train_fit` patterns only, not physical fault diagnosis or flight readiness.

---

## 7. `E4` Update — Compact Causal 1D CNN Forecaster (`2026-12-03`)

`E4` (`ForecastingCNN`, `configs/msl_forecasting.yaml`, `horizon=1`, `hidden_channels=32`, `kernel_size=5`, `seed=42`) was also evaluated on the same `26` eligible MSL channels (`artifacts/runs/e4_forecasting_cnn_msl26/`):

- **Measured MSL metrics:** Micro `P=0.135`, `R=0.562`, `F1=0.218`, `FAR=0.424` (`379.180` FP steps / 1k), `event_recall=0.706` (`24/34`), `event_precision=0.238`, `fa_events_per_1k=1.501`, `mean_delay=27.917` steps (`6/26` zero-detection channels; `3/26` channels with `FAR >= 0.90`).
- **Comparison:** On MSL, `E4` outperformed `E1` (`0.206`) and `E2` (`0.192`) on micro F1 (`0.218`) and achieved the **lowest mean detection delay (`27.917` steps)** of all evaluated MSL models, while `E3` remained the strongest overall MSL detector (`F1=0.244`, `event_recall=0.853`, `fa_events_per_1k=0.551`).

---

## 8. `E1-EWMA-MSL` Update — Causal EWMA Residual Baseline (`2026-12-03`)

`E1-EWMA-MSL` (`EWMABaseline`, `configs/msl_ewma.yaml`: `alpha=0.2`, `time_agg=max`, `channel_agg=mean`, `seed=42`) was evaluated on the same `26` eligible MSL channels (`artifacts/runs/e1_ewma_msl26/`, `T-9` excluded):

- **Measured MSL metrics:** Micro `P=0.136`, `R=0.497`, `F1=0.214`, `FAR=0.370` (`331.227` FP steps / 1k), `event_recall=0.676` (`23/34`), `event_precision=0.342`, `fa_events_per_1k=0.661`, `mean_delay=62.609` steps (`7/26` zero-detection channels; `3/26` channels with `FAR >= 0.90`). Macro: `P=0.180`, `R=0.544`, `F1=0.202`, `FAR=0.363`, `event_recall=0.731`.
- **Comparison:** On MSL, `E1-EWMA-MSL` outperformed both `E1` (`0.206`) and `E2` (`0.192`) on micro F1 (`0.214`) and achieved the second-lowest false-alarm event rate (`0.661` FA events / 1k steps, behind `E3`'s `0.551`), while detecting fewer events than `E1` (`23/34 = 0.676` vs `28/34 = 0.824`) and `E3` (`29/34 = 0.853`). `E3` remains the strongest overall MSL detector across F1, event recall, event precision, and false-alarm event rate. Note that `E3-MSL` and `E4-MSL` use `time_agg=mean`, whereas `E1-MSL` and `E1-EWMA-MSL` use `time_agg=max`; this is flagged as a `protocol=MISMATCH` in the leaderboard and limits direct comparison across aggregation modes.
