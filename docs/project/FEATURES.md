# SatGuard — Feature Specification

> A prioritized, implementation-oriented checklist for SatGuard. This document tracks intended product behavior; it does not imply that a feature is implemented or validated.

## Status legend

- [ ] Not started
- [x] Complete (only mark after acceptance criteria are met)
- [~] In progress
- [!] Blocked / needs a decision

## Guiding principles

- Start with a small, reproducible end-to-end research pipeline before adding UI or deployment complexity.
- Keep statistical/classical baselines as meaningful comparisons for learned models.
- Use time-aware splits and fit preprocessing only on training data to prevent leakage.
- Report false alarms as well as detection quality; do not optimize only for headline F1.
- Treat SatGuard as a research prototype, not a flight-qualified or operational spacecraft safety system.

## Phase 0 — Dataset feasibility and project foundation

- [x] **Inspect the NASA SMAP/MSL telemetry dataset**
  - Acceptance: document the source, available files, channel/sequence structure, labels or anomaly intervals, licensing/usage notes, and any access or format issues in `DATASET.md`.
  - Acceptance: produce a small feasibility report with dataset dimensions, missing/invalid values, label coverage, and a decision on the first usable subset.
  - Status note (`2026-12-02`): Completed on `feat/dataset-feasibility`. All `82` train/test `.npy` arrays and `labeled_anomalies.csv` were inspected (`DATASET.md`, `reports/dataset_feasibility.md`), and the initial subset decision (`53` unambiguous `SMAP` channels, excluding `P-2` and `T-10` while keeping raw files unmodified; `27` labeled `MSL` channels kept as a separate possible group) was recorded. Dataset manifest, validation split, windowing/stride, and preprocessing decisions remain deferred.
- [x] **Establish reproducible project setup**
  - Acceptance: documented environment/setup commands work on the development machine.
  - Acceptance: dependencies are declared and a basic test command is available.
  - Status note (`2026-12-02`): Completed on `feat/project-setup`. Added `pyproject.toml` with Phase 0–1 core dependencies (`numpy`, `pandas`, `scikit-learn`, `pyyaml`, and `pytest` under `dev`), `src/satguard/__init__.py`, `tests/test_smoke.py`, `.gitignore` rules, and `README.md` setup/test instructions; verified `.venv` creation, `pip install -e ".[dev]"`, and `pytest -v` (`2 passed`).
- [x] **Create data validation and loading utilities**
  - Acceptance: validate required columns/shapes, timestamps or ordering where present, and finite numeric values; report actionable errors rather than silently discarding data.
  - Status note (`2026-12-02`): Completed on `feat/data-validation`. Added `src/satguard/data/` (`ingest.py`, `validate.py`, `manifest.py`, `__init__.py`) and synthetic-fixture tests in `tests/test_data_validation.py` (`9 passed` total with `tests/test_smoke.py`). Validates 2D numeric arrays, train/test feature parity, finite values, `num_values` vs test length, interval bounds, duplicate/missing label rows (`P-2`, `T-10`), unsorted intervals (`P-1`, `E-12`, `P-11` as warnings preserving source order), and zero-variance `train[:, 0]` (as warnings/metadata). Generates `data/processed/smap_msl_manifest.json` (`82` total, `53` included `SMAP` channels, `29` excluded) under Git-ignored `data/processed/`.

## Phase 1 — Minimum viable research pipeline

- [x] **Preprocessing and time-aware splitting**
  - Acceptance: split by time/sequence according to the dataset structure; do not randomly split overlapping windows.
  - Acceptance: scalers/normalizers are fitted on training data only and reused unchanged for validation/test.
  - Acceptance: window generation records its configuration and preserves the mapping to source timestamps/indices.
  - Status note (`2026-12-02`): Completed on `feat/phase1-mvp-pipeline`. Implemented `split_train_validation` (chronological tail from `train/`, keeping `test/` untouched), `TelemetryScaler` (train-only fit with effective std `1.0` for zero-variance features), and `generate_windows` (`window_length=100`, `stride=10` defaults, `overlap_any` labeling, source-index preservation) in `src/satguard/data/preprocess.py` and `src/satguard/data/windows.py`.
- [x] **Simple anomaly baseline**
  - Acceptance: implement a documented rolling-statistics or robust z-score baseline.
  - Acceptance: scores and thresholded detections can be produced for held-out data.
  - Status note (`2026-12-02`): Completed on `feat/phase1-mvp-pipeline`. Implemented `RobustZScoreBaseline` in `src/satguard/models/baselines.py` with training-fitted median/MAD scaling, causal rolling mean option, and per-channel score contributions.
- [x] **Classical machine-learning baseline**
  - Acceptance: implement Isolation Forest with explicit, reproducible configuration and train-only fitting.
  - Status note (`2026-12-02`): Completed on `feat/phase1-mvp-pipeline`. Implemented `IsolationForestBaseline` in `src/satguard/models/baselines.py` using deterministic window summary features and `random_state`-controlled `IsolationForest`.
- [x] **Common evaluation pipeline**
  - Acceptance: compute precision, recall, and F1 where labels support them.
  - Acceptance: report false alarms per time unit or evaluation interval, detection delay where measurable, and event-level detection where labels provide event intervals.
  - Acceptance: support per-channel results when the dataset structure permits it.
  - Acceptance: threshold selection uses validation data only; final test results are not used to tune thresholds.
  - Status note (`2026-12-02`): Completed on `feat/phase1-mvp-pipeline`. Implemented validation-only unsupervised `select_threshold` (`quantile`, `target_far`, `mean_std`) in `src/satguard/evaluation/threshold.py` and point/event evaluation (including unsorted-interval handling, detection delay, false alarms per 1k steps, and micro/macro aggregation) in `src/satguard/evaluation/metrics.py`.
- [x] **Reproducible experiment outputs**
  - Acceptance: save configuration, dataset/split identifiers, metrics, and model/scaler artifacts for each run.
  - Acceptance: a run can be repeated from documented commands with the same configuration and seed, subject to hardware/library nondeterminism.
  - Status note (`2026-12-02`): Completed on `feat/phase1-mvp-pipeline`. Implemented `configs/phase1_baseline.yaml` and `src/satguard/training/experiment.py` (supporting both manifest-backed datasets and `--synthetic` CPU demo runs), saving `run_summary.json` and per-channel `scaler.json`, `threshold.json`, and `model.pkl` under Git-ignored `artifacts/`. Verified with `pytest -v` (`18 passed`).

## Phase 2 — Learned models and research comparison

- [x] **Compact reconstruction autoencoder**
  - Acceptance: train on the designated normal training data (or the documented training protocol), score by reconstruction error, and evaluate using the common pipeline.
  - Acceptance: document architecture, training settings, threshold-selection method, and limitations.
  - Status note (`2026-12-02`): Completed `ReconstructionAutoencoder` (`src/satguard/models/autoencoder.py`), `configs/phase2_autoencoder.yaml`, `build_detector()` integration in `src/satguard/training/experiment.py`, and full CPU evaluation on the `52` eligible SMAP channels (`D-12` excluded: `val_len=63 < 100`; `artifacts/runs/e3_reconstruction_autoencoder_smap52/`). Achieved micro `P=0.170`, `R=0.326`, `F1=0.223`, `event_recall=0.545` (`36/66`), `fa_events_per_1k=0.338` (`20/52` channels with `0` detected events); documented in `EXPERIMENTS.md`.
- [x] **Optional 1D CNN forecasting model**
  - Acceptance: implement only after the baselines and autoencoder run end-to-end.
  - Acceptance: forecasting-error scores use the same held-out evaluation and reporting conventions.
  - Status note (`2026-12-03`): Completed `ForecastingCNN` (`src/satguard/models/forecasting.py`), `configs/phase2_forecasting.yaml`, `configs/msl_forecasting.yaml`, `build_detector()` integration in `src/satguard/training/experiment.py`, unit/causality/round-trip tests in `tests/test_phase2_models.py`, and CPU evaluations on SMAP (`52/53` channels, `D-12` excluded: micro `F1=0.234`, `event_recall=0.652` [`43/66`], `fa_events_per_1k=0.898`) and MSL (`26/27` channels, `T-9` excluded: micro `F1=0.218`, `event_recall=0.706` [`24/34`], `fa_events_per_1k=1.501`, `mean_delay=27.917`).
- [x] **Model comparison report**
  - Acceptance: compare models on the same split and metrics, including false-alarm behavior and relevant event/channel breakdowns.
  - Acceptance: describe trade-offs and uncertainty; do not claim superiority unsupported by the held-out results.
  - Status note (`2026-12-02`): Completed on `docs/phase2-model-comparison` in `reports/model_comparison.md`. Compared `E1` (`RobustZScoreBaseline`), `E2` (`IsolationForestBaseline`), and `E3` (`ReconstructionAutoencoder`) on the same `52` eligible SMAP channels (`419,699` timesteps, `66` events); recommended carrying `E1` forward as the default Phase 3 model (with `E3` optionally selectable for lower false-alarm event rate) and deferring `E4`.

## Phase 3 — Usable demonstration

- [x] **Batch scoring and anomaly-interval generation**
  - Acceptance: convert point/window scores into documented anomaly intervals using configurable threshold and grouping rules.
  - Acceptance: output includes timestamps/indices, score, threshold, and source channel/sequence where available.
  - Status note (`2026-12-02`): Implemented on `feat/phase3-inference` in `src/satguard/inference/` (`artifacts.py`, `intervals.py`, `batch.py`, `__init__.py`) with tests in `tests/test_phase3_inference.py`. Loads `(run_dir, channel_id)` artifacts (`run_summary.json`, `scaler.json`, `threshold.json`, `model.pkl`) with cross-artifact consistency checks, uses the saved validation-selected threshold without overrides, maps overlapping windows to timestep scores via elementwise maximum, and groups inclusive `[start_idx, end_idx]` intervals with configurable `merge_gap_steps` (default `0`) and `min_interval_steps` (default `1`), optional timestamps, and per-feature evidence where supported (`None` for `E2`).
- [x] **Inference API (FastAPI)**
  - Acceptance: expose a documented health/status route and a scoring route with validated input/output schemas.
  - Acceptance: load a selected, versioned model artifact; return clear validation errors and avoid retraining during requests.
  - Acceptance: add API tests for valid input, invalid input, and model-loading/scoring behavior.
  - Status note (`2026-12-02`): Implemented on `feat/phase3-api` in `src/satguard/api/` (`schemas.py`, `app.py`, `__init__.py`) with tests in `tests/test_phase3_api.py` and `fastapi`/`uvicorn` (plus `httpx` in `dev`) added to `pyproject.toml`. Exposes `GET /health` and `POST /score`, delegates all preprocessing, windowing, scoring, thresholding, and interval generation to `satguard.inference.score_channel_from_run` without retraining, resolves `(run_id, channel_id)` beneath configurable `runs_root` (default `artifacts/runs`, overridable via `SATGUARD_RUNS_ROOT` or `create_app(runs_root=...)`) with path-traversal protection (`400`), validates payloads/timestamps/extra fields (`422`), maps missing (`404`) and corrupt/inconsistent (`500`) artifacts, and logs inference timing and error events.
- [x] **Streamlit dashboard (historical — removed, superseded by React frontend)**
  - Acceptance: allow selection of a dataset sequence/channel and display telemetry, anomaly scores, threshold, and detected intervals.
  - Acceptance: clearly distinguish ground-truth labels from model predictions and show the model/experiment version.
  - Acceptance: handle empty or unavailable data with a clear message.
  - Status note (`2026-12-02`): Implemented on `feat/phase3-dashboard` in `app/dashboard.py` and `app/dashboard_helpers.py` with tests in `tests/test_phase3_dashboard.py` and `streamlit`/`plotly` added to `pyproject.toml`. Discovers valid runs under `SATGUARD_RUNS_ROOT` (default `artifacts/runs`) while skipping incomplete directories, loads dataset test telemetry or uploaded `.npy`/`.csv` files, runs in-process scoring via `satguard.inference.score_channel_from_run` without overriding the saved validation threshold, plots observed telemetry, timestep anomaly scores, threshold, and visually distinct model-detected vs. ground-truth intervals with Plotly, and displays per-interval channel-level evidence where supported.

## Optional enhancements — only after the core pipeline is reliable

- [x] **Compare additional robust/statistical baselines.**
  - Status note (`2026-12-03`): Implemented `EWMABaseline` (`feat/ewma-baseline`) and evaluated it on `52` SMAP channels (`configs/phase1_ewma.yaml`, `D-12` excluded) and `26` MSL channels (`configs/msl_ewma.yaml`, `T-9` excluded) on `feat/ewma-evaluation-comparison`. Registered `E1-EWMA` and `E1-EWMA-MSL` in `configs/leaderboard.yaml` and documented measured results in `EXPERIMENTS.md`, `reports/model_comparison.md`, and `reports/msl_comparison.md`.
- [x] **Add configuration-driven experiments and a compact results leaderboard.**
  - Status note (`2026-12-03`): Implemented on `feat/experiment-leaderboard` in `src/satguard/training/leaderboard.py` and `configs/leaderboard.yaml` with tests in `tests/test_leaderboard.py`. Aggregates saved `run_summary.json` runs into deterministic `leaderboard.md`, `leaderboard.csv`, and `leaderboard.json` outputs under `artifacts/runs/leaderboard/`, ranks runs per benchmark, and validates protocol compatibility (dataset/subset, channel/exclusion lists, split/windowing, threshold rule, aggregation settings, and seed).
- [x] **Add model/threshold sensitivity analysis and ablation studies.**
  - Status note (`2026-12-03`): Completed on `feat/threshold-sensitivity-analysis` (`src/satguard/training/sensitivity.py`, `configs/threshold_sensitivity.yaml`, `tests/test_threshold_sensitivity.py`, `reports/threshold_sensitivity.md`). Evaluated `E1` and `E3` across validation-only `quantile` (`0.95`, `0.99`, `0.995`) and `mean_std` (`2.0`, `3.0`, `4.0`) on the `52` eligible SMAP channels using saved artifacts without retraining, including explicit analysis of `A-5`, `A-6`, `A-8`, and `A-9`.
- [x] **Improve dashboard filtering, export, and visual comparison.**
  - Status note (`2026-12-03`): Completed on `feat/dashboard-comparison-export` in `app/dashboard.py` and `app/dashboard_helpers.py` with tests in `tests/test_phase3_dashboard.py`. Added run filtering (model type, subset, synthetic flag), channel filtering (ID substring and saved evaluation status), preliminary and post-inference-validated two-run score/interval comparison, a `Discovered Runs Summary` table, and deterministic CSV (primary run) and JSON (with provenance and optional comparison) interval exports.
- [x] **Add containerization or deployment after local setup and tests are stable.**
  - Status note (`2026-12-03`): Completed on `feat/containerization` (`Dockerfile`, `.dockerignore`, `docker-compose.yml`, and `README.md` Docker instructions). Packages the CPU-only FastAPI inference service (`8000`) and Streamlit dashboard (`8501`) with read-only `./artifacts` and `./data` mounts configured via `SATGUARD_RUNS_ROOT` and `SATGUARD_DATA_ROOT`; verified with `docker compose config`, `docker compose build`, `docker compose up -d`, `GET /health` (`200`), `POST /score` (`200` on `synthetic_demo`/`SYN-1`), Streamlit `:8501` (`200`), and `pytest -q` (`84 passed, 1 skipped`).
- [x] **React frontend foundation and dashboard shell**
  - Acceptance: React + Vite + TypeScript app shell with responsive navigation, centralized typed API client, live `GET /health` status and discovered-runs integration, and explicit loading/empty/error/unavailable states without fabricated data.
  - Status note (`2026-12-03`): Implemented on `feat/react-frontend-foundation` under `frontend/` (`src/api/`, `src/hooks/useHealthStatus.ts`, `src/components/`, `src/pages/`), with backend API-readiness routes (`CORSMiddleware`, `GET /runs/{run_id}`, `GET /datasets/smap-msl/channels*`) integrated from `feat/react-api-readiness` and typed in `frontend/src/api/client.ts`. `/runs` and `/telemetry` remain explicitly labeled placeholder views pending interactive UI wiring.
- [x] **React frontend run inspection and telemetry scoring views**
  - Acceptance: build interactive `/runs` metadata inspection and `/telemetry` channel browsing + `POST /score` visualization using the integrated backend API-readiness routes.
  - Status note (`2026-12-03`): Implemented on `feat/react-frontend-foundation` in `frontend/src/pages/RunsPage.tsx`, `frontend/src/components/runs/EvaluationSummaryCard.tsx`, `frontend/src/pages/TelemetryPage.tsx`, and `frontend/src/components/telemetry/ScoreTimelineChart.tsx`. Supports `GET /runs/{run_id}` (with structured Micro/Macro evaluation summary table and collapsible raw JSON), `GET /datasets/smap-msl/channels`, `GET .../telemetry`, `GET .../ground-truth`, and `POST /score` with `merge_gap_steps` / `min_interval_steps` controls and visually separated model detections vs. reference ground-truth intervals. Live desktop (`1280x800`) and mobile (`390x844`) browser QA completed against real SMAP/MSL runs, including post-fix live browser verification on `/telemetry` (`e1_ewma_msl26` + `C-1` MSL pairing, no mismatch warning, `POST /score` `200 OK`) alongside `tsc`, `vitest`, and `vite build`.

- [x] **React UI parity gaps (capabilities from the retired Streamlit dashboard now implemented in React)**
  - Custom `.npy` / `.csv` telemetry file upload (`POST /telemetry/upload` + `src/satguard/data/upload.py` + `TelemetryUploadPanel`)
  - Side-by-side two-run comparison on a channel (`RunComparisonView` with aligned timestep agreement & overlap metrics)
  - CSV / JSON export of detected anomaly intervals (`exportIntervals.ts` + `IntervalsTableCard`)
  - Simultaneous multi-feature telemetry plotting (`ScoreTimelineChart` multi-series support + per-feature `0–1` scale normalization toggle)
  - Run-level filtering by model type, dataset, and search query (`GET /runs` + `useRunsMetadata` + `RunFilterControls`)
  - Status note (`2026-12-04`): Completed on `feat/react-dashboard-parity`. Added `GET /runs` and `POST /telemetry/upload` (`allow_pickle=False`, `10 MiB` / `200,000` timestep caps, finite numeric validation, `python-multipart` in `pyproject.toml`), synchronized TypeScript API contracts (`types.ts`, `client.ts`), and full React UI + unit/API/UI tests across backend (`pytest`) and frontend (`tsc`, `vitest`, `vite build`).

---

## Revised Post-Phase-3 Roadmap (Current Priority Order)

> **Development Decision:** Core capabilities and empirical understanding take priority over additional model architectures. With Steps 1–3 (`StreamingTelemetrySession`, `IntervalInvestigationReport`, and M1/M2 multichannel ablations, plus `POST /investigate`, `POST /stream/replay`, and `feature_indices` API support) implemented and verified, the current active milestone exposes those capabilities in the React UI (`feat/ui-investigation-replay`). Transformer/attention models and M3 cross-feature modeling remain explicitly deferred.

### Implementation Status Summary

| Category | Status | Scope in Repository |
|---|---|---|
| Phases 0–3 core pipeline, API, React workspace, Docker | **Implemented & verified** | Data ingestion/validation/manifest, preprocessing/windowing, `E1` (`robust_zscore`), `E1-EWMA`, `E2` (`isolation_forest`), `E3` (`reconstruction_autoencoder`), `E4` (`forecasting_cnn`), evaluation/thresholding, batch inference (`src/satguard/inference/`), FastAPI (`src/satguard/api/`), React UI (`frontend/`), `Dockerfile` / `docker-compose.yml` |
| Per-channel anomaly evidence & React UI parity | **Implemented** | `AnomalyInterval.channel_scores` is populated for `E1`, `E1-EWMA`, `E3`, and `E4` (and `None` for `E2`); React UI includes `/overview`, `/runs`, `/telemetry` with upload, two-run comparison, CSV/JSON export, multi-feature plotting, and run filtering |
| Streaming telemetry simulation | **Implemented & verified** | Pure Python `StreamingTelemetrySession` (`src/satguard/inference/streaming.py`) replaying stored telemetry chronologically with artifact `window_length`/`stride`, provisional/finalized intervals, `pause`/`resume`/`reset`, pacing-only `replay_speed`, and evaluation-only ground-truth comparison (`8` streaming tests, `85 passed, 2 skipped` full suite) |
| Anomaly investigation & evidence-based explanations | **Implemented & verified** | Pure Python `src/satguard/inference/investigation.py` (`IntervalInvestigationReport`, `investigate_interval`, `investigate_inference_result`) supporting both `BatchInferenceResult` and `StreamingReplaySummary`, model/run provenance, ranked channel evidence (`top_k_channels=5` default or `None`; `available=False` for `E2`), bounded raw telemetry context windows, and evaluation-only ground-truth overlap (`6` investigation tests, `91 passed, 2 skipped` full suite) |
| Multichannel anomaly detection (M1/M2) | **Implemented & verified (M1/M2 complete; M3 deferred)** | `src/satguard/training/ablation.py` + `configs/multichannel_ablation.yaml` (`4` ablation tests); SMAP `52` & MSL `26` M1/M2 findings in `reports/multichannel_investigation.md` (`feature_0`-only strong on SMAP, mixed on MSL; `all_max` no consistent gain; M3 deferred) |
| Model upgrade (e.g., attention / Transformer) | **Deferred** | Requires post-investigation evidence of a concrete limitation and a documented decision gate |
| UI/UX & React investigation/replay milestone (`U1`–`U4`) | **Implemented** | `types.ts`/`client.ts` contracts (`U1`), `IntervalInvestigationPanel` (`U2`), `StreamReplayPlayer` (`U3`), and `feature_names` propagation (`U4`) are implemented in `frontend/src/`; see Section 5 for remaining `RunMetadataResponse` API gap |

### 1. Streaming Telemetry Simulation — **Implemented & Verified**

- [x] **Implement chronological streaming telemetry simulation**
  - **Scope & disclaimer:** Pure Python chronological replay simulator (`src/satguard/inference/streaming.py`, exported via `satguard.inference`) for stored telemetry sequences. No FastAPI replay endpoints or UI/UX controls are included, and this does **not** claim live spacecraft connectivity or real-time operations.
  - **Public API & controls:** `StreamingConfig`, `ReplayState` (`"idle" | "running" | "paused" | "completed"`), `StreamingStepResult`, `StreamingGroundTruthComparison`, `StreamingReplaySummary`, and `StreamingTelemetrySession` (`load_sequence`, `ingest_sample`, `step`, `run`, `pause`, `resume`, `reset`, `finalize`). Calling `step()`, `run()`, or `ingest_sample()` while paused raises `RuntimeError`; `run()` stops cleanly on `pause()`, and `resume()` continues from the exact next sample.
  - **Windowing, scoring, & timestep mapping:** Uses `artifacts.window_config.window_length` and `artifacts.window_config.stride` directly (no window emitted while `n_samples_received < window_length`; emits window `[w_start, w_start + window_length)` when `w_start % stride == 0`, without accessing future samples). Each emitted `window_score` and `window_prediction` (`> threshold`) updates all timesteps in `[w_start, w_end)` via elementwise maximum and logical-OR, matching `windows_to_timestep_predictions` and achieving exact end-of-stream parity with `score_telemetry_batch`.
  - **Provisional vs. finalized intervals:** Reuses `build_anomaly_intervals` with `IntervalConfig(merge_gap_steps, min_interval_steps)`. Intervals shorter than `min_interval_steps` are not exposed as provisional alerts; qualifying intervals remain in `provisional_intervals` while `next_w_start <= end_idx + 1 + merge_gap_steps`, move to `finalized_intervals` once `next_w_start > end_idx + 1 + merge_gap_steps`, and all remaining qualifying intervals finalize on `finalize()` / end-of-stream.
  - **Replay speed, validation, & ground truth:** `replay_speed` and `step_interval_seconds` control wall-clock sleep pacing in `run()` only and never alter sample order, scores, or intervals. Invalid/non-finite samples or timestamps raise `ValueError`. Optional `ground_truth_intervals` are used strictly for post-hoc evaluation (`evaluate_channel` and interval overlap counts in `StreamingReplaySummary.ground_truth_comparison`) and never influence inference.
  - **Verification (`2026-12-08`):** `tests/test_phase4_streaming.py` (`8 passed`, covering `robust_zscore` and `isolation_forest` batch parity, startup/stride cadence, short sequences, provisional-to-finalized lifecycle, `pause`/`resume`/`reset`, `replay_speed` invariance, invalid/non-finite inputs, and ground-truth isolation); full suite `pytest -q` (`85 passed, 2 skipped`).

### 2. Anomaly Investigation and Evidence-Based Explanations — **Implemented & Verified**

- [x] **Implement anomaly investigation and evidence-based explanations**
  - **Scope & disclaimer:** Pure Python investigation module (`src/satguard/inference/investigation.py`, exported via `satguard.inference`) operating over `BatchInferenceResult` and `StreamingReplaySummary` without FastAPI endpoints or UI/UX changes. `CHANNEL_EVIDENCE_DISCLAIMER` explicitly states that channel scores reflect model anomaly contributions only and do **not** diagnose physical root causes.
  - **Public API:** `InvestigationConfig` (`context_before_steps=50`, `context_after_steps=50`, `top_k_channels=5`), `ModelProvenance`, `ChannelEvidenceItem`, `ChannelEvidenceSummary`, `TelemetryContextWindow`, `GroundTruthOverlapItem`, `GroundTruthOverlapSummary`, `IntervalInvestigationReport`, `build_model_provenance`, `rank_channel_evidence`, `extract_telemetry_context`, `compute_ground_truth_overlap`, `investigate_interval`, and `investigate_inference_result`.
  - **Channel evidence:** Ranks per-feature scores already supplied on `AnomalyInterval.channel_scores` deterministically (`(-score, feature_index)`), defaulting feature names to `feature_0`, `feature_1`, ... (or validating supplied names), computing `relative_share` when non-negative and non-zero, and returning `available=False` with an explicit reason for models without per-feature scores (`E2` `IsolationForestBaseline`).
  - **Context & ground truth:** `TelemetryContextWindow` clamps `[start_idx - before, end_idx + after]` to `[0, n_timesteps - 1]` and aligns raw observed telemetry, sample indices, timestamps, `timestep_scores`, and `timestep_predictions`. `GroundTruthOverlapSummary` uses `sort_and_merge_intervals` for evaluation-only comparison, distinguishing `unavailable` (`None`), supplied empty labels (`()`), `false_positive_no_overlap`, and `true_positive_overlap` (with `iou` and `detection_delay_steps`) without affecting inference.
  - **Verification (`2026-12-08`):** `tests/test_phase4_investigation.py` (`6 passed`) and full suite `pytest -q` (`91 passed, 2 skipped`).

### 3. Multichannel Anomaly Detection Investigation — **M1/M2 Complete (M3 Deferred)**

- [x] **Investigate multichannel anomaly detection (M1 & M2 ablations)**
  - **Implemented & verified:** `src/satguard/training/ablation.py` (`configs/multichannel_ablation.yaml`, `tests/test_phase4_ablation.py`: `4 passed`) executed M1 (`feature_0`-only vs. all features) and M2 (`channel_agg="max"` vs. `"mean"`) for `E1`, `E1-EWMA`, `E3`, and `E4` on SMAP (`52`) and MSL (`26`) under the `EXPERIMENTS.md` protocol (`0` failures). `E2` (`IsolationForestBaseline`) was excluded from M2 because it has no `channel_agg` or `channel_scores`.
  - **Measured findings (`reports/multichannel_investigation.md`):** On SMAP, `feature_0`-only improved micro/macro `F1` and `event_recall` across all 4 models (`E1-EWMA` `f0_mean`: `micro_f1=0.409` vs. `0.261`, `31W/4L/17T` per-channel F1). On MSL, `feature_0`-only improved `event_recall` and reduced `mean_delay` across all 4 models, while `micro_f1` and `FAR` were mixed. `channel_agg="max"` showed no consistent advantage.
  - **Decision:** M3 (cross-feature residual modeling) and any model architecture upgrade remain **deferred** pending stronger empirical evidence.

### 4. Model Upgrade Review — **Deferred Decision**

- [ ] **Review results and decide whether a new model architecture is justified (Deferred)**
  - A compact attention-based or Transformer-style model is **not** approved for implementation yet.
  - Before any new architecture is scheduled, document: (a) the specific empirical limitation in current results, (b) the hypothesis being tested, (c) the baseline(s) it must beat, (d) the datasets/splits/metrics, (e) CPU/laptop compute and memory constraints, and (f) an explicit keep-or-reject decision rule.

### 5. UI Investigation, Streaming Replay & UX Milestone — **Implemented**

- **Goals & user workflows:**
  - Expose SatGuard's implemented backend investigation (`POST /investigate`), chronological streaming replay (`POST /stream/replay`), and multichannel/`feature_indices` evidence in `frontend/` without moving any preprocessing, scoring, or interval logic to the browser.
  - **Workflow 1 — Interval investigation & evidence inspection (`/telemetry`):** After scoring a dataset or uploaded channel, selecting any detected interval in `IntervalsTableCard` triggers an on-demand `POST /investigate` request (`interval_index`) to display ranked channel contributions (`relative_share`, `CHANNEL_EVIDENCE_DISCLAIMER`, or explicit `available: false` notice for `E2`), a zoomed `TelemetryContextWindow` chart, `ModelProvenance` (including `feature_indices`), and evaluation-only `GroundTruthOverlapSummary` (classification, IoU, detection delay).
  - **Workflow 2 — Chronological streaming replay (`/telemetry` Replay mode):** Selecting `Replay` mode alongside `Single` and `Compare` submits `POST /stream/replay` and provides client-side Play/Pause, Step Forward/Back, Reset, Speed (`1x`–`10x`), and Jump-to-End controls over `emitted_window_steps`, visualizing window-by-window score buildup, `n_provisional_intervals` vs. `n_finalized_intervals`, finalized intervals, and optional evaluation-only `ground_truth_comparison`.
  - **Workflow 3 — Multichannel & `feature_indices` UX:** Propagate uploaded `feature_names` into charts and investigation requests, allow clicking a ranked evidence channel to highlight/toggle that feature in `ScoreTimelineChart`, and surface `feature_indices` provenance when present.
- **Implemented feature sequence:**
  - [x] **U1 — Frontend API contracts & client methods for `/investigate` and `/stream/replay`**
    - Added TypeScript interfaces in `frontend/src/api/types.ts` and `investigateChannel` / `streamReplayChannel` (with runtime response guards) in `frontend/src/api/client.ts` matching `src/satguard/api/schemas.py`, with unit tests in `frontend/src/api/client.test.ts`.
  - [x] **U2 — Interval investigation panel & multichannel evidence (`POST /investigate`)**
    - Implemented selectable `IntervalsTableCard` rows and `frontend/src/components/telemetry/IntervalInvestigationPanel.tsx` wired into `TelemetryPage.tsx` with configurable `context_before_steps`/`context_after_steps`, `top_k_channels`, and `include_ground_truth`.
  - [x] **U3 — Chronological streaming replay player (`POST /stream/replay`)**
    - Implemented `Replay` mode in `TelemetryPage.tsx` and `frontend/src/components/telemetry/StreamReplayPlayer.tsx` stepping through `emitted_window_steps`.
  - [x] **U4 — Multichannel & `feature_indices` UX polish**
    - Propagated `TelemetryUploadResponse.feature_names` to `ScoreTimelineChart` labels and `InvestigateRequest.feature_names`, linked ranked evidence items in `IntervalInvestigationPanel` to feature toggles, and displayed `provenance.feature_indices` where set.
- **API contracts & key response fields (`src/satguard/api/schemas.py`):**
  - `POST /investigate` (`InvestigateRequest` -> `InvestigateResponse`): `reports[]` containing `interval` (`AnomalyIntervalSchema`), `provenance` (`run_id`, `model_type`, `n_features`, `feature_indices`, `threshold`, `threshold_method`, `window_config`, `interval_config`), `channel_evidence` (`available`, `evidence_type`, `unavailable_reason`, `ranked_channels[]` with `feature_index`, `feature_name`, `contribution_score`, `rank`, `relative_share`, `disclaimer`), `context_window` (`context_start_idx`, `context_end_idx`, `sample_indices`, `telemetry`, `timestep_scores`, `timestep_predictions`, `threshold`), and `ground_truth_overlap` (`available`, `classification`, `total_overlap_steps`, `matched_ground_truth[]` with `iou`, `detection_delay_steps`).
  - `POST /stream/replay` (`StreamReplayRequest` -> `StreamReplayResponse`): `n_timesteps`, `n_windows`, `threshold`, `window_config`, `interval_config`, `window_scores`, `timestep_scores`, `timestep_predictions`, `finalized_intervals[]`, `emitted_window_steps[]` (`sample_idx`, `window_start_idx`, `window_end_idx`, `window_score`, `window_prediction`, `window_channel_scores`, `n_provisional_intervals`, `n_finalized_intervals`), and optional `ground_truth_comparison` (`finalized_interval_gt_overlaps`, `finalized_interval_false_alarms`, `channel_evaluation`).
  - **Known API/UI gaps to track:** (a) `RunMetadataResponse` (`GET /runs`, `GET /runs/{run_id}`) does not yet expose `feature_indices` or `expected_input_n_features`, and `POST /telemetry/upload` checks `parsed.n_features != artifacts.n_features` rather than `expected_input_n_features` when `run_id`+`channel_id` are supplied; (b) `TelemetryPage.tsx` currently validates uploaded feature counts against `channel_feature_counts` (post-slice count). Keep U1–U4 scoped to existing endpoints unless a minimal, separately approved API fix is scheduled.
- **Demo Mode (`GET /demo/scenario`, `/demo` route):** Added `GET /demo/scenario` (`DemoScenarioResponse`) to resolve an artifact-backed demo without fabricating predictions: prefers verified NASA SMAP `P-1` (`e4_forecasting_cnn_smap52`, `e1_robust_zscore_smap52`, or `e3_reconstruction_autoencoder_smap52`), falls back to deterministic `synthetic_demo` (`SYN-1`), or returns `available: false` with recovery instructions. Frontend `/demo` (`DemoPage.tsx` + `GuidedOnboarding.tsx`) executes real `POST /score` and `POST /investigate` calls and handles loading, unavailable-prerequisite, empty-interval, network, `404`, `422`, and `500` states.
- **Unified Application Shell & Design System (`AppShell.tsx`, `tokens.css`, `components/ui/`):** Consolidated `tokens.css`/`global.css` around `DESIGN.md` (`#050506` canvas, `#F25C38` primary accent), unified all routes under `AppShell.tsx`, retired `StarfieldCanvas` from operational workspace pages, and added reusable UI primitives (`Button`, `LinkButton`, `PageHeader`, `Panel`, `StatusBadge`, `StateNotice`).
- **Research & Models Dashboard (`GET /research/artifacts`, `GET /runs/{run_id}/evaluation`, `/research` route):** Read-only endpoints expose recorded leaderboard, threshold-sensitivity, M1/M2 ablation, and per-channel evaluation artifacts without loading models; `/research` (`ResearchPage.tsx`) presents implemented models, SMAP/MSL dataset provenance, protocol-separated comparisons, per-channel breakdowns, sensitivity/ablation charts, and Research Mode methodology disclosure with explicit unavailable states for uncomputed Point-Adjusted and ROC-AUC/PR-AUC metrics.
- **Verification & checks (required per feature):** `npm run typecheck`, `npm test`, and `npm run build` in `frontend/` (plus `pytest -q` if any backend contract is touched).
- **Explicitly deferred work:** Transformer / attention model experiments, M3 cross-feature residual modeling, WebSockets or server-side persistent streaming sessions, and unrelated backend changes.

## Out of scope for the initial prototype

- Flight-qualified or safety-critical deployment.
- Claims of real-time spacecraft operations or guaranteed anomaly detection.
- Automated spacecraft control, command generation, or remediation.
- Large-scale distributed training or complex infrastructure before dataset feasibility is established.
- Adding models solely for novelty without a clear evaluation question.

## Definition of done for a feature

A feature may be marked complete only when:

1. Its acceptance criteria above are satisfied or explicitly revised with rationale.
2. Relevant tests pass and the change has been reviewed.
3. Data leakage, validation behavior, and failure cases have been considered where applicable.
4. Documentation and reproducible commands are updated.
5. The feature is committed on its own feature branch and merged according to the project workflow.

## Current status

Phases 0, 1, 2 (`E3`, `E3-max`, `E4` 1D CNN forecaster, and `docs/research/reports/model_comparison.md`), 3 (**Batch scoring and anomaly-interval generation**, **Inference API (FastAPI)**, and the **React frontend** which superseded the removed Streamlit dashboard), **Feature 1 (Streaming Telemetry Simulation)** in `src/satguard/inference/streaming.py` + `POST /stream/replay`, **Feature 2 (Anomaly Investigation and Evidence-Based Explanations)** in `src/satguard/inference/investigation.py` + `POST /investigate`, **Feature 3 M1/M2 Multichannel Ablations** (`src/satguard/training/ablation.py`, `docs/research/reports/multichannel_investigation.md`), and the **UI Investigation, Streaming Replay & UX Milestone (`U1`–`U4`)** (`FEATURES.md` Section 5) are complete, along with threshold sensitivity analysis (`docs/research/reports/threshold_sensitivity.md`) and labeled MSL evaluation (`docs/research/reports/msl_comparison.md`, `26/27` eligible MSL channels with `T-9` excluded). **M3 (cross-feature modeling)**, new model architectures (e.g., attention/Transformer), WebSocket/server-side streaming, and unrelated backend changes remain explicitly **deferred**. Update this checklist as work is implemented and verified. Keep `PROJECT_PLAN.md` as the project-level plan and `ARCHITECTURE.md` as the design reference; use this file for feature scope and acceptance criteria.

## SatGuard 2.0 Product Redesign

The product/UX redesign is tracked separately from the technical ML/backend feature checklist above. Its phase order, branch names, scope, and exit criteria are maintained in [`SATGUARD_2.0_ROADMAP.md`](SATGUARD_2.0_ROADMAP.md). The product vision, intended user journeys, frontend guidelines, and Antigravity workflow are indexed in [`docs/README.md`](../README.md).

Do not mark product redesign phases complete in this technical checklist, and do not treat planned UI capabilities as implemented technical features. Keep the two status tracks separate.
