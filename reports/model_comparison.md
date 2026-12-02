# SatGuard — Phase 2 Model Comparison Report (`E1`, `E2`, `E3`)

**Date:** `2026-12-02`  
**Branch:** `docs/phase2-model-comparison`  
**Stage:** Phase 2 (`FEATURES.md`) / `E1`–`E3` (`EXPERIMENTS.md`)  
**Scope:** Research prototype evaluation on the eligible NASA SMAP telemetry subset; not a flight-readiness or root-cause diagnostic assessment.

---

## 1. Executive Summary

This report compares three anomaly-detection models evaluated under a shared, leakage-free protocol on `52` eligible NASA SMAP channels (`419,699` test timesteps; `66` ground-truth anomaly events):

1. **`E1` — Statistical baseline (`RobustZScoreBaseline`)**
2. **`E2` — Classical ML baseline (`IsolationForestBaseline`)**
3. **`E3` — Compact deep learning model (`ReconstructionAutoencoder`)**

**Key measured findings:**
- **`E1` (`RobustZScoreBaseline`)** achieved the highest micro-pooled F1 (`0.269`), highest micro recall (`0.436`), highest micro precision (`0.194`), highest macro event recall (`0.670`), lowest mean detection delay (`69.846` steps), and fewest channels with zero detected events (`16/52`), while tying `E2` on micro event recall (`39/66 = 0.591`).
- **`E2` (`IsolationForestBaseline`)** matched `E1` on micro event recall (`39/66 = 0.591`), achieved the highest macro F1 (`0.175`), and reduced false-alarm events relative to `E1` (`0.655` vs `0.801` FA events / 1k steps), with slightly lower micro F1 (`0.249`) and more zero-detection channels (`19/52`).
- **`E3` (`ReconstructionAutoencoder`)** achieved lower micro F1 (`0.223`) and event recall (`36/66 = 0.545`) than `E1` and `E2`, and had the highest mean detection delay (`153.472` steps) and most channels with zero detected events (`20/52`). However, `E3` achieved the **lowest false-alarm burden** across both point-level and event-level metrics (`0.338` FA events / 1k steps; `197.108` FP steps / 1k; `FAR = 0.225`) and the **highest event precision** (`0.215`).

**Protocol caveat:** While dataset splits, windowing, and thresholding are identical across all three runs, `E1` uses `time_agg=max` whereas `E3` uses `time_agg=mean`. This aggregation mismatch limits direct comparability and makes any `E1`-vs-`E3` conclusion **provisional** rather than a conclusive test of autoencoder vs. baseline under an identical scoring rule.

**Recommendation:** Carry **`E1` (`RobustZScoreBaseline`)** forward as the primary default detector for Phase 3 based on its measured F1, event recall, and detection delay under the tested configurations, while optionally retaining **`E3` (`ReconstructionAutoencoder`)** as a selectable low-false-alarm comparison artifact. Deferring optional **`E4` (1D CNN forecasting)** is supported, though an aggregation-matched `E3` ablation (`time_agg=max`) would be a more direct next comparison than `E4`.

---

## 2. Evaluation Protocol & Comparability

All three experiments were executed using `src/satguard/training/experiment.py` and evaluated with `src/satguard/evaluation/metrics.py` against `data/processed/smap_msl_manifest.json`. Verification of `run_summary.json` across `e1_robust_zscore_smap52`, `e2_isolation_forest_smap52`, and `e3_reconstruction_autoencoder_smap52` confirms identical data, splits, windowing, thresholding, and evaluation code:

| Protocol Dimension | Shared Setting (`E1`, `E2`, `E3`) |
|---|---|
| Dataset | NASA SMAP/MSL (`patrickfleith/nasa-anomaly-detection-dataset-smap-msl` v1) |
| Channels evaluated | Same `52` of `53` included `SMAP` channels (`D-12` excluded: `train_len=312` yields `val_len=63 < 100`) |
| Test volume | `419,699` total timesteps (`51,956` anomalous, `367,743` normal); `66` ground-truth anomaly events |
| Chronological split | Per-channel first `80%` of `train/` for `train_fit`, final `20%` tail of `train/` for `val`; `test/` untouched |
| Preprocessing | `TelemetryScaler` fitted on `train_fit` only (effective std `1.0` for zero-variance features) |
| Windowing | `window_length=100`, `stride=10`, `label_rule=overlap_any`, source indices preserved |
| Thresholding | Unsupervised validation-only `quantile=0.99` on `val` scores (no test scores or labels used) |
| Random seed | `42` |
| Evaluation mapping | Window scores > threshold mark all `100` timesteps in `[w_start, w_end)` as anomalous |

### Model Configurations & Aggregation Mismatch
- **`E1` (`configs/phase1_baseline.yaml`):** `RobustZScoreBaseline` (`rolling_window=20`, `time_agg=max`, `channel_agg=mean`).
- **`E2` (`configs/phase1_isolation_forest.yaml`):** `IsolationForestBaseline` (`n_estimators=100`, `max_samples=auto`, `contamination=auto`, `random_state=42`) on per-channel `mean`/`std`/`min`/`max`/`delta` window summary features.
- **`E3` (`configs/phase2_autoencoder.yaml`):** `ReconstructionAutoencoder` (`_MLPAutoencoder` `2500 -> 32 -> 8 -> 32 -> 2500`, `MSELoss`, `Adam`, `epochs=20`, `batch_size=32`, `learning_rate=0.001`, `weight_decay=0.0`, `time_agg=mean`, `channel_agg=mean`, `random_state=42`, CPU `torch 2.15.0+cpu`).

> [!IMPORTANT]
> **Comparability Limitation (`time_agg=max` vs. `time_agg=mean`):** `E1` aggregates timestep scores within each `100`-step window using `time_agg=max`, whereas `E3` aggregates reconstruction errors using `time_agg=mean` (and `E2` scores pooled window summary statistics). Although all three produce one scalar window score under the same `0.99` validation-quantile rule, `max` aggregation reacts to the single largest spike in a window whereas `mean` aggregation averages localized errors across all `100` steps. This difference directly confounds `E1`-vs-`E3` comparisons on recall, false-alarm rate, and detection delay, making conclusions between `E1` and `E3` **provisional**—`E3` has **not** conclusively answered the autoencoder-vs-baseline question under an identical aggregation protocol.

---

## 3. Measured Results

All values below are taken directly from `artifacts/runs/e1_robust_zscore_smap52/run_summary.json`, `artifacts/runs/e2_isolation_forest_smap52/run_summary.json`, and `artifacts/runs/e3_reconstruction_autoencoder_smap52/run_summary.json` (also summarized in `EXPERIMENTS.md`).

### 3.1 Micro-Pooled Aggregate Metrics (`52` Channels, `419,699` Timesteps, `66` Events)

| Metric | `E1` RobustZScore | `E2` IsolationForest | `E3` ReconstructionAE |
|---|---:|---:|---:|
| **Point-level** | | | |
| TP / FP / TN / FN | `22,666` / `94,004` / `273,739` / `29,290` | `20,928` / `95,212` / `272,531` / `31,028` | `16,914` / `82,726` / `285,017` / `35,042` |
| Precision | **0.194** (`0.1943`) | `0.180` (`0.1802`) | `0.170` (`0.1698`) |
| Recall | **0.436** (`0.4363`) | `0.403` (`0.4028`) | `0.326` (`0.3255`) |
| F1 | **0.269** (`0.2688`) | `0.249` (`0.2490`) | `0.223` (`0.2231`) |
| False-alarm rate (FAR) | `0.256` (`0.2556`) | `0.259` (`0.2589`) | **0.225** (`0.2250`) |
| False alarms / 1k steps | `223.980` | `226.858` | **197.108** |
| **Event-level** | | | |
| Detected events (`total=66`) | **39** | **39** | `36` |
| Event recall | **0.591** (`0.5909`) | **0.591** (`0.5909`) | `0.545` (`0.5455`) |
| Predicted events | `406` | `327` | `181` |
| False-alarm events | `336` | `275` | **142** |
| Event precision | `0.172` (`0.1724`) | `0.159` (`0.1590`) | **0.215** (`0.2155`) |
| FA events / 1k steps | `0.801` (`0.8006`) | `0.655` (`0.6552`) | **0.338** (`0.3383`) |
| Mean detection delay (steps) | **69.846** | `72.974` | `153.472` |

### 3.2 Macro-Averaged & Per-Channel Distribution Metrics (`52` Channels)

| Metric | `E1` RobustZScore | `E2` IsolationForest | `E3` ReconstructionAE |
|---|---:|---:|---:|
| Macro precision | `0.132` (`0.1319`) | `0.153` (`0.1534`) | **0.154** (`0.1540`) |
| Macro recall | **0.455** (`0.4554`) | `0.439` (`0.4394`) | `0.451` (`0.4506`) |
| Macro F1 | `0.154` (`0.1542`) | **0.175** (`0.1750`) | `0.151` (`0.1507`) |
| Macro false-alarm rate | `0.275` (`0.2753`) | `0.267` (`0.2674`) | **0.236** (`0.2357`) |
| Macro event recall | **0.670** (`0.6699`) | `0.593` (`0.5929`) | `0.615` (`0.6154`) |
| Channel F1 (median / max) | `0.051` / `0.921` | `0.041` / `0.873` | `0.022` / `0.925` |
| Channel FA events / 1k (median / max) | `0.745` / `1.925` | `0.470` / `2.662` | `0.120` / `2.227` |
| Detection delay (median / min / max) | `0` / `0` / `1,401` | `0` / `0` / `1,065` | `0` / `0` / `1,901` |
| Channels with `0` detected events | **16 / 52** | `19 / 52` | `20 / 52` |
| Channels with all events detected | **34 / 52** | `29 / 52` | `32 / 52` |
| Channels with `FAR >= 0.90` | `6 / 52` | **5 / 52** | `6 / 52` |

---

## 4. Interpretation & Trade-Off Analysis

> **Note:** Section 3 reports measured outputs; this section interprets those patterns and identifies hypotheses for observed behavior.

1. **Detection sensitivity vs. false-alarm suppression:**  
   `E1` and `E2` detect `39/66` anomaly events (`0.591` event recall), whereas `E3` detects `36/66` (`0.545`). Conversely, `E3` cuts false-alarm events by `57.7%` relative to `E1` (`142` vs `336`, or `0.338` vs `0.801` FA events / 1k steps) and by `48.4%` relative to `E2` (`142` vs `275`). This explains why `E3` achieves the highest event precision (`0.215`) despite lower point-level F1 (`0.223`).

2. **Why `E3`'s mean detection delay is more than double `E1` and `E2` (provisional under `time_agg` mismatch):**  
   All three models have a **median detection delay of `0` steps** (meaning most detected events are flagged immediately upon onset). However, `E3`'s mean delay (`153.472` steps) is heavily skewed by a few late-onset detections (`A-9`: `1,901` steps, `D-2`: `1,301` steps, `F-2`: `1,051` steps, `E-3`: `426` steps). By comparison, `E1` has only one delay above `500` steps (`T-1`: `1,401`) and `E2` has one (`D-3`: `1,065`). Averaging reconstruction error across all `100` timesteps (`time_agg=mean`) in `E3` likely requires an anomaly to occupy more of a window before crossing the threshold, whereas `E1`'s `time_agg=max` reacts to the first anomalous step. Because `time_agg` was not held constant between `E1` and `E3`, how much of this delay gap comes from the autoencoder architecture versus `mean` vs. `max` aggregation remains untested.

3. **Per-channel complementarity and shared blind spots:**  
   Aggregate scores mask wide per-channel variance (median channel F1 is `0.022`–`0.051` while max channel F1 reaches `0.873`–`0.925`).  
   - `E1` detected events on `5` channels that `E3` missed completely (`A-8`, `E-2`, `E-8`, `E-13`, `P-3`), while `E3` outperformed `E1` in event count on `2` channels (`D-11`: `1` vs `0`; `T-1`: `2` vs `1`).  
   - `E2` and `E3` diverged substantially on individual channels: `E3` detected events missed by `E2` on `10` channels (`A-3`, `B-1`, `D-2`, `D-5`, `D-7`, `D-8`, `D-9`, `D-11`, `D-13`, `R-1`), while `E2` detected events missed by `E3` on `11` channels (including `P-4` where `E2` caught `3` events vs `0` for `E3`).  
   - Across all three models, `16`–`20` channels had zero detected events, indicating that a substantial fraction of SMAP test anomalies remain subtle relative to `train/` variance regardless of detector family.

4. **Structural drivers of high point-level false-alarm rates (`0.225`–`0.259`):**  
   - **Window-to-timestep expansion:** Under `windows_to_timestep_predictions`, flagging a single `100`-step window marks all `100` timesteps anomalous, inflating timestep FP counts even when an isolated spike triggers one window.
   - **Distribution shift between `train/` and `test/`:** In each run, `5`–`6` channels hit `FAR >= 0.90` (e.g., `A-1`, `A-5`, `D-5`, `R-1` in both `E1` and `E3`), indicating non-stationary level or regime shifts in `test/` that exceed the `train/` validation quantile.
   - **Small validation tails:** `4` channels (`A-5`, `A-6`, `A-8`, `A-9`) have `n_val_windows` between `4` and `6`. Estimating a `0.99` quantile from `4`–`6` validation windows effectively selects the maximum validation score, making thresholds unstable.

---

## 5. Limitations

1. **Single-benchmark subset (`52/53` SMAP channels):** `D-12` was excluded because `train_len=312` yields `val_len=63 < 100`. The `27` labeled MSL channels have not yet been evaluated.
2. **Fixed hyperparameter and thresholding regime:** All models were evaluated at a single `0.99` validation quantile without threshold-method sensitivity analysis (`target_far`, `mean_std`), window-length/stride ablation, or post-processing alert-interval smoothing.
3. **Asymmetric `time_agg` between `E1` and `E3`:** `E1` used `time_agg=max` while `E3` used `time_agg=mean`; `E3` with `time_agg=max` was not run.
4. **No root-cause or operational claims:** Anomaly scores and per-channel contributions indicate statistical deviation from `train_fit` patterns only; they do not diagnose physical spacecraft faults or establish operational flight readiness.

---

## 6. Recommendation for Phase 3 & `E4` Deferral

### 6.1 Model to Carry Forward into Phase 3
**Primary recommendation: Carry forward `E1` (`RobustZScoreBaseline`) as the default Phase 3 detector**, while keeping the Phase 3 artifact loader (`FastAPI` / `Streamlit`) model-agnostic so **`E3` (`ReconstructionAutoencoder`)** can optionally be inspected as a low-false-alarm comparison artifact.

**Justification:**
- **Best measured detection balance under tested configs:** `E1` leads on micro F1 (`0.269`), micro recall (`0.436`), micro precision (`0.194`), macro event recall (`0.670`), mean detection delay (`69.846` steps), and has the fewest channels with zero detected events (`16/52` vs `19/52` for `E2` and `20/52` for `E3`; equivalently, `36/52` channels with `>= 1` detected event vs `33/52` and `32/52`). Because `E1` uses `time_agg=max` while `E3` uses `time_agg=mean`, this advantage is provisional with respect to model family, but it reflects the actual evaluated configurations.
- **Operational simplicity & evidence clarity for Phase 3:** `E1` requires no PyTorch training loop, runs nearly instantaneously on CPU, and produces directly interpretable per-channel z-scores for the Streamlit dashboard's channel-contribution view.
- **When `E3` would be preferred:** If false-alarm event volume (`0.338` vs `0.801` FA events / 1k steps) is weighted more heavily than event recall (`0.545` vs `0.591`) and detection delay (`153.5` vs `69.8` steps), `E3` is the stronger choice. Supporting both via saved run artifacts in Phase 3 preserves this trade-off for dashboard users without delaying Phase 3 delivery.

### 6.2 Justification for Deferring `E4` (1D CNN Forecasting)
Deferring **`E4`** is supported by the current evidence, provided the remaining open questions are clearly separated:
- **What the current results support:** Under the evaluated configurations, `E3` (`time_agg=mean`) did not surpass `E1` (`time_agg=max`) or `E2` on micro F1 or event recall, though it substantially reduced false-alarm events. Moreover, the largest failure modes—high timestep FAR (`0.225`–`0.259`), `4`–`6`-window validation tails (`A-5`, `A-6`, `A-8`, `A-9`), and `16`–`20` channels with zero detected events—affect all three model families (`E1`, `E2`, `E3`). Adding a 1D CNN forecaster before building Phase 3's alert-interval grouping and inspection UI is unlikely to resolve `train/`-to-`test/` regime shifts or small-validation thresholding instability.
- **What remains untested (and why an aggregation-matched `E3` run comes before `E4`):** Because `E1` used `time_agg=max` and `E3` used `time_agg=mean`, the current runs do **not** isolate whether `E3`'s lower recall (`0.545` vs `0.591`), higher mean delay (`153.5` vs `69.8` steps), and lower false-alarm event rate (`0.338` vs `0.801`) stem from the autoencoder architecture or from `mean` vs. `max` window aggregation. A **controlled, aggregation-matched `E3` ablation** (e.g., `E3` with `time_agg=max`, or `E1` with `time_agg=mean`) is a more direct next comparison than introducing `E4`.
- **What `E4` *would* answer if revisited later:** `E4` would test whether an explicit temporal forecasting objective (predicting future steps from recent context) improves detection delay and event recall on channels where `2500`-dim window reconstruction misses or delays dynamic anomalies. That remains a valid future comparison, but not a blocker for Phase 3.
