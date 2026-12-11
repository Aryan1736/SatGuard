# SatGuard Architecture

## 1. Purpose

SatGuard is a research-driven prototype for detecting unusual patterns in spacecraft telemetry. This document defines the system's component boundaries and data flow.

The system supports fair comparison of statistical, classical-ML, and compact time-series detectors, then exposes selected model results through a FastAPI inference service and React + TypeScript dashboard. It is not flight-ready and does not diagnose physical root causes.

For scope, feature phases, and acceptance criteria, see [`PROJECT_PLAN.md`](../project/PROJECT_PLAN.md) and [`FEATURES.md`](../project/FEATURES.md). For dataset rules and experiment protocols, see [`DATASET.md`](../research/DATASET.md) and [`EXPERIMENTS.md`](../research/EXPERIMENTS.md).

## 2. High-Level Data Flow

```text
Public telemetry + labels
          |
          v
  Ingestion and manifest
          |
          v
  Validation and inspection
          |
          v
 Preprocessing and windowing
          |
          +-------------------------------+
          |               |               |
          v               v               v
 Statistical         Classical ML     Neural models
 baseline            baseline         (AE / optional 1D CNN)
          |               |               |
          +---------------+---------------+
                          |
                          v
              Scoring and evaluation
                          |
                          v
             Validation thresholding
                          |
                          v
             Versioned model artifact
                          |
                          v
                Inference service
                          |
                          v
               Dashboard / review
```

The training/evaluation path and deployed inference path must share the same preprocessing, windowing, and scoring implementations wherever applicable.

## 3. Component Responsibilities

### 3.1 Data

See `DATASET.md` for dataset selection, manifest schema, and data-handling rules.

- **Ingestion:** read the selected public benchmark files without modifying originals.
- **Manifest:** record channel identifiers, source files, sample counts, label source, and relevant dataset metadata.
- **Validation:** check expected shapes, missing or invalid values, timestamps/cadence where available, duplicate samples, and label consistency.
- **Preprocessing:** apply documented transformations; fit scaling parameters on training data only.
- **Windowing:** create fixed-length time-series windows using time-aware splits. Avoid random splitting of overlapping windows.

Raw data is immutable and should remain outside version control. Processed data is generated output and should also be excluded from Git unless explicitly approved.

### 3.2 Models

Model implementations should be isolated behind small, consistent interfaces so they can be trained and scored by shared pipeline code.

- **Statistical baseline:** rolling statistics and/or robust z-score.
- **Classical baseline:** Isolation Forest or another selected classical detector.
- **Reconstruction model:** compact autoencoder trained on normal windows.
- **Optional forecasting model:** compact 1D CNN that predicts future telemetry from prior context.

Start with baselines. Select one primary neural model based on measured results; the other remains optional. Do not introduce a Transformer without an explicit scope decision and evidence that added complexity is justified.

Each detector should produce a documented anomaly score. Where supported, retain channel-level score contributions for inspection.

### 3.3 Training and Experiment Configuration

Training code is responsible for:

- loading the approved dataset split;
- applying training-fitted preprocessing;
- training the requested detector;
- recording configuration and random seed;
- writing model artifacts and run metadata.

Runs should be configuration-driven. At minimum, record dataset/source version, channel selection, split, window parameters, model configuration, seed, preprocessing parameters, and output artifact location. Begin with simple JSON/CSV or equivalent structured records; add a tracking framework only if justified.

### 3.4 Evaluation and Thresholding

See `EXPERIMENTS.md` for experiment stages (`E0`–`E4`), evaluation metrics, and run-recording requirements.

Evaluation code should apply the same scoring and metric logic to every detector. Report precision, recall, F1, false alarms per unit of time or evaluated interval, detection delay, event-level detection, and per-channel results where applicable.

Choose alert thresholds using validation data only. Keep the final test set separate from model selection and threshold tuning. Clearly distinguish labels, scores, thresholds, and predictions.

### 3.5 Alert Post-processing

Convert point/window scores into alert intervals using a documented method. Keep this logic separate from model scoring so it can be tested independently. Preserve the relationship between an interval and the underlying scores and channel evidence. Do not silently alter benchmark labels.

### 3.6 Model Artifacts

An artifact should include, or reference in a traceable metadata file:

- model type and configuration;
- trained weights or fitted baseline state;
- preprocessing/scaling parameters;
- window and scoring configuration;
- selected alert threshold and how it was selected;
- dataset/source version, split, and channel selection;
- code/run identifier and relevant evaluation results.

Artifacts must be reproducible and must not be committed to Git unless explicitly approved.

### 3.7 Inference API

The API loads a selected artifact and accepts validated telemetry input. It uses the same preprocessing, windowing, scoring, and alert post-processing logic as the evaluation pipeline. It returns anomaly scores and alert intervals, with channel-level evidence when available.

The API validates malformed input, returns clear errors, and logs relevant inference failures and timing without exposing secrets. Implemented with FastAPI in `src/satguard/api/app.py` and `schemas.py` (see [`API_REFERENCE.md`](API_REFERENCE.md)).

### 3.8 Dashboard

The React + Vite + TypeScript frontend (`frontend/`) is the primary presentation and exploration layer, not a separate source of model logic. It is a browser-based client over the FastAPI inference API (`GET /health`, `GET /demo/scenario`, `GET /runs`, `GET /runs/{run_id}`, `GET /runs/{run_id}/evaluation`, `GET /research/artifacts`, `GET /datasets/smap-msl/*`, `POST /telemetry/upload`, `POST /score`, `POST /investigate`, `POST /stream/replay`, with configurable `SATGUARD_CORS_ORIGINS`), keeping all preprocessing, scoring, and interval logic on the backend. In Docker Compose (`docker-compose.yml`), `frontend` is served by Nginx (`frontend/Dockerfile`, `frontend/nginx.conf`) on port `3000` and proxies `/api/*` to `http://api:8000/` on the Compose network. It should show:

1. observed telemetry;
2. detected anomaly intervals;
3. anomaly scores and threshold;
4. channel contributions/evidence where available;
5. ground-truth labels separately from model detections.

False positives and missed events should be inspectable. Any synthetic or illustrative data must be clearly labeled.

*(Historical note: the earlier Streamlit dashboard under `app/` has been removed and superseded by `frontend/`.)*

### 3.9 Implemented: Streaming Telemetry Simulation

> **Status: Implemented & verified (`src/satguard/inference/streaming.py`, exposed via stateless `POST /stream/replay` in `src/satguard/api/app.py`).** Pure Python chronological replay over saved artifacts (with stateless HTTP replay summary support); does not include WebSockets, server-side streaming sessions, or claim live spacecraft connectivity.

- **Public API:** `StreamingConfig`, `ReplayState`, `StreamingStepResult`, `StreamingGroundTruthComparison`, `StreamingReplaySummary`, and `StreamingTelemetrySession` (`load_sequence`, `ingest_sample`, `step`, `run`, `pause`, `resume`, `reset`, `finalize`), exported from `satguard.inference`.
- **Reused components:** `LoadedChannelArtifacts`, `_validate_2d_finite` / `_validate_timestamps`, `TelemetryScaler.transform`, `AnomalyDetector.score_windows`, saved validation `threshold`, `build_anomaly_intervals` (`IntervalConfig`), and `evaluate_channel` (for optional ground-truth comparison).
- **Windowing & timestep mapping:** Uses `artifacts.window_config.window_length` and `artifacts.window_config.stride` directly. No windows are emitted while `n_samples_received < window_length`; thereafter, window `[w_start, w_start + window_length)` is scored when `w_start % stride == 0` using only buffered historical samples. Each emitted `window_score` and `window_prediction` (`> threshold`) updates all timesteps in `[w_start, w_end)` via maximum / logical-OR, matching `windows_to_timestep_predictions` and yielding exact end-of-stream parity with `score_telemetry_batch`.
- **Interval lifecycle & controls:** Reuses `build_anomaly_intervals` (`min_interval_steps` and `merge_gap_steps` applied consistently). Qualifying intervals remain in `provisional_intervals` while `next_w_start <= end_idx + 1 + merge_gap_steps`, move to `finalized_intervals` once `next_w_start > end_idx + 1 + merge_gap_steps`, and all remaining qualifying intervals finalize on `finalize()` / end-of-stream. `pause()`/`resume()`/`reset()` preserve determinism (`step()`/`run()`/`ingest_sample()` raise `RuntimeError` while paused); `replay_speed` and `step_interval_seconds` control wall-clock pacing in `run()` only. `ground_truth_intervals` are evaluation-only and never influence inference.

### 3.10 Implemented: Anomaly Investigation and Evidence-Based Explanations

> **Status: Implemented & verified (`src/satguard/inference/investigation.py`, exposed via `POST /investigate` in `src/satguard/api/app.py`).** Does not claim physical root-cause diagnosis.

- **Public API:** `InvestigationConfig` (`context_before_steps=50`, `context_after_steps=50`, `top_k_channels=5`), `ModelProvenance`, `ChannelEvidenceItem`, `ChannelEvidenceSummary`, `TelemetryContextWindow`, `GroundTruthOverlapItem`, `GroundTruthOverlapSummary`, `IntervalInvestigationReport`, `build_model_provenance`, `rank_channel_evidence`, `extract_telemetry_context`, `compute_ground_truth_overlap`, `investigate_interval`, and `investigate_inference_result`, exported from `satguard.inference`.
- **Connections to existing data structures:**
  - **Interval & provenance:** Combines `AnomalyInterval` with `LoadedChannelArtifacts` (`run_id`, `model_type`, `threshold`, `threshold_method`, `window_config`, `interval_config`, `run_config`, `timestamp_utc`) for both `BatchInferenceResult` and `StreamingReplaySummary`.
    - **Channel-level evidence:** Deterministically ranks `AnomalyInterval.channel_scores` (`(-score, feature_index)`) using `feature_0..` defaults or validated custom names when supported (`E1`, `E1-EWMA`, `E3`, `E4`), and returns `available=False` with an explicit reason when `None` (`E2` `IsolationForestBaseline`), accompanied by `CHANNEL_EVIDENCE_DISCLAIMER`.
  - **Artifact-backed feature subsets (`feature_indices`):** `load_channel_artifacts` parses optional `feature_indices` from `run_summary.json` (`None` / `"all"` for full-feature runs). When `feature_indices` is set (e.g., `[0]` from M1 ablations), `select_model_features` requires full-dimensional telemetry (`25` for SMAP, `55` for MSL, or un-sliced width) and slices internally before scaling/scoring in both `score_telemetry_batch` and `StreamingTelemetrySession`, while `IntervalInvestigationReport` preserves full raw telemetry in `TelemetryContextWindow` and maps ranked `ChannelEvidenceItem` indices/names back to original source-feature indices.
  - **Context & ground truth:** Clamps raw observed telemetry, timestamps, `timestep_scores`, and `timestep_predictions` to `[0, n_timesteps - 1]`, and computes evaluation-only overlap (`sort_and_merge_intervals`, `iou`, `detection_delay_steps`) distinguishing `unavailable`, supplied empty labels, `false_positive_no_overlap`, and `true_positive_overlap`.

### 3.11 Research Note: Multichannel Modeling Scope

> **Status:** M1 (`feature_0`-only vs. all features) and M2 (`channel_agg="max"` vs. `"mean"`) completed (`docs/research/reports/multichannel_investigation.md`); **M3 (cross-channel / cross-feature residual modeling) remains deferred.**

In the current implementation, each SMAP/MSL `channel_id` (e.g., `P-1` with `25` features or `C-1` with `55` features) is trained, scaled, and thresholded independently (`artifacts/runs/<run_id>/<channel_id>/`). Within a single `(T, D)` sequence, `E2`, `E3`, and `E4` consume all `D` features jointly while `E1` and `E1-EWMA` score each feature independently before aggregating. Cross-channel modeling across multiple `channel_id`s and M3 cross-feature residual modeling are **not** implemented.

## 4. Repository Layout

Current repository layout:

```text
SatGuard/
├── AGENTS.md
├── README.md
├── pyproject.toml
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── .github/workflows/ci.yml
├── configs/                 # experiment, leaderboard, ablation, and sensitivity YAMLs
├── data/
│   ├── raw/                 # ignored by Git; immutable source data
│   └── processed/           # ignored generated manifest
├── artifacts/               # ignored saved runs & leaderboard
├── docs/                    # documentation hub (architecture, design, development, project, research)
├── scripts/                 # Docker entrypoint & Windows PowerShell Compose helper
├── src/
│   └── satguard/
│       ├── data/            # ingest.py, validate.py, manifest.py, preprocess.py, windows.py, upload.py
│       ├── models/          # baselines.py, autoencoder.py, forecasting.py
│       ├── training/        # experiment.py, leaderboard.py, sensitivity.py, ablation.py
│       ├── evaluation/      # metrics.py, threshold.py
│       ├── inference/       # artifacts.py, intervals.py, batch.py, streaming.py, investigation.py
│       └── api/             # app.py, schemas.py
├── frontend/                # React 19 + TypeScript + Vite 6 + Nginx frontend
└── tests/                   # pytest backend & API test suite
```

## 5. Technology Boundaries

Implemented stack:

- Python `>=3.10` for the application and ML pipeline
- NumPy and pandas for data processing
- scikit-learn for classical methods (`IsolationForest`)
- PyTorch (CPU-compatible) for neural models (`ReconstructionAutoencoder`, `ForecastingCNN`)
- FastAPI, Uvicorn, and python-multipart for inference endpoints
- React 19, TypeScript 5.7, Vite 6, React Router 7, and Three.js for the frontend dashboard
- pytest and httpx for backend/API tests; Vitest, Testing Library, and jsdom for frontend tests
- YAML (`PyYAML`) for experiment, leaderboard, ablation, and sensitivity configuration

Keep the core workflow laptop-compatible and runnable without a GPU. Do not add frameworks or dependencies without a clear technical reason and approval where required by `AGENTS.md`.

## 6. Cross-Cutting Design Rules

- **One source of truth:** reusable preprocessing, windowing, scoring, thresholding, and alert logic belongs in tested modules—not duplicated in notebooks, API routes, or dashboard code.
- **No leakage:** use time-aware or benchmark-provided splits; fit transforms on training data only; tune thresholds on validation data only.
- **Reproducibility:** preserve configuration, seed, split, and artifact metadata for every experiment.
- **Traceability:** every displayed result should be traceable to its data, model artifact, and evaluation/inference run.
- **Honest interpretation:** an anomaly score means unusual behavior, not a confirmed fault or root cause.
- **Incremental implementation:** follow `AGENTS.md` and `DEVELOPMENT.md` when extending or maintaining the system.

## 7. Initial Architecture Milestone (Historical — Completed)

The first implementation milestone was dataset feasibility and inspection (Phase 0 in `FEATURES.md`, `E0` in `EXPERIMENTS.md`), which established channel counts, label structure, exclusions (`P-2`, `T-10`), and split semantics in `docs/research/reports/dataset_feasibility.md` before model training or dashboard development began.
