# SatGuard

[![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)
[![Python](https://img.shields.io/badge/Python-%3E%3D3.10-3776AB?logo=python&logoColor=white)](pyproject.toml)
[![FastAPI](https://img.shields.io/badge/FastAPI-Inference_API-009688?logo=fastapi&logoColor=white)](src/satguard/api/app.py)
[![React](https://img.shields.io/badge/React-19_%2B_TypeScript_5.7-61DAFB?logo=react&logoColor=black)](frontend/package.json)
[![Docker](https://img.shields.io/badge/Docker-Compose_Ready-2496ED?logo=docker&logoColor=white)](docker-compose.yml)

**Research-driven spacecraft telemetry anomaly detection prototype** combining a leakage-safe Python ML pipeline, a FastAPI inference service, and a React + TypeScript monitoring, investigation, and research workspace.

> **Research Prototype Disclaimer:** SatGuard is developed for reproducible ML research and engineering demonstration. It is **not** flight-qualified, **not** suitable for operational or real-time spacecraft monitoring, and anomaly scores indicate unusual temporal behavior rather than diagnosing physical fault root causes.

---

## 1. Project Overview

SatGuard learns normal temporal behavior from spacecraft telemetry, compares statistical, classical ML, and compact CPU-compatible PyTorch detectors under a shared validation-only thresholding protocol, and serves interval-level anomaly detections and channel evidence through a FastAPI backend and a React + TypeScript workspace.

---

## 2. Problem Statement

Spacecraft subsystems emit multivariate, heavily imbalanced time-series telemetry where faults are rare, operating modes shift across mission phases, and anomalies may appear as subtle temporal deviations rather than simple out-of-range spikes.

SatGuard investigates a focused research question:

> *Can compact, self-supervised time-series models detect anomalous telemetry more effectively than statistical and classical ML baselines on held-out time periods, while maintaining a manageable false-alarm rate?*

---

## 3. Why Traditional Threshold-Based Monitoring Is Insufficient

- **Static min/max limits miss temporal anomalies:** Values can remain within nominal bounds while exhibiting abnormal ramps, oscillations, or flatlines.
- **Channel relationships matter:** Spacecraft telemetry often pairs continuous sensor measurements with binary command/status flags; context-free limits ignore sequence history.
- **Alert fatigue:** Naive point-wise thresholds fire on isolated noise spikes instead of grouping contiguous anomalous episodes, overwhelming human reviewers.

---

## 4. SatGuard's Approach

1. **Leakage-Safe Data & Split Discipline:** Enforces chronological `train_fit` / `val` / `test` separation, fits `TelemetryScaler` strictly on `train_fit`, and selects alert thresholds strictly on `val` without peeking at `test` labels.
2. **Fair Baseline-to-Neural Comparison:** Evaluates five detectors (`RobustZScoreBaseline`, `EWMABaseline`, `IsolationForestBaseline`, `ReconstructionAutoencoder`, and `ForecastingCNN`) on the same eligible channels, windowing (`window_length=100`, `stride=10`), and point/event metrics.
3. **Artifact-Backed Parity:** Training, batch scoring, chronological streaming replay, and interval investigation all share the exact same preprocessing, windowing, scoring, and interval post-processing modules in `src/satguard/`.
4. **Honest Visual Epistemology:** Visually separates model-detected intervals, validation thresholds, and benchmark ground-truth labels, and explicitly labels synthetic Demo Mode fixtures.

---

## 5. Key Features

- **One-Command Docker Compose Stack:** Starts the FastAPI backend (`:8000`) and Nginx-served React frontend (`:3000`), automatically seeding a deterministic `synthetic_demo` run (`SYN-1`, `seed=42`) on clean checkouts.
- **Guided Demo Mode (`/demo`):** Interactive 5-concept onboarding and real backend inference (`POST /score` + `POST /investigate`) without manual dataset downloads or model training.
- **Five Implemented Detectors:** Statistical (`E1` Robust Z-Score, `E1-EWMA`), classical ML (`E2` Isolation Forest), and compact PyTorch (`E3` Reconstruction Autoencoder, `E4` Causal 1D CNN Forecaster).
- **Batch Scoring & Chronological Streaming Replay:** Reproducible batch inference (`POST /score`) and stateless chronological replay (`POST /stream/replay`) with provisional vs. finalized interval lifecycles and end-of-stream batch parity.
- **Evidence-Based Anomaly Investigation:** `POST /investigate` returns model provenance, ranked per-feature contributions (where supported), bounded raw-telemetry context windows, and evaluation-only ground-truth overlap.
- **Custom Telemetry Upload & Comparison:** Supports non-persisted `.npy` (`allow_pickle=False`) and `.csv` uploads up to `10 MiB` / `200,000` timesteps (`POST /telemetry/upload`), side-by-side two-run comparison, multi-feature plotting, and CSV/JSON export.
- **Research & Models Dashboard (`/research`):** Displays recorded SMAP/MSL leaderboards, per-channel evaluations, threshold sensitivity sweeps, and M1/M2 multichannel ablations.

---

## 6. Application Screenshots

Explore the SatGuard interface, from its spacecraft monitoring experience to model evaluation and telemetry anomaly investigation.

### A. Platform Overview

<p align="center">
  <img src="docs/assests/screenshots/landing-page.png" alt="SatGuard Landing Page" width="860" />
</p>

**SatGuard Landing Page** — The main landing page introduces spacecraft telemetry monitoring, the anomaly detection approach, and the platform's core capabilities.

---

### B. Guided Demonstration

<p align="center">
  <img src="docs/assests/screenshots/demo.png" alt="Interactive Demo Mode" width="860" />
</p>

**Interactive Demo Mode** — A guided walkthrough demonstrating how SatGuard identifies unusual telemetry patterns and helps users investigate detected intervals. In this view, the scenario is visibly badged as **`NASA SMAP Public Benchmark (Held-Out Test Split)`**; when NASA benchmark artifacts are absent on a clean checkout, Demo Mode falls back to `synthetic_demo` (`SYN-1`) and labels it explicitly as synthetic demo data.

---

### C. Telemetry Analysis

<p align="center">
  <img src="docs/assests/screenshots/telemetry.png" alt="Telemetry Analysis Workspace" width="860" />
</p>

**Telemetry Analysis Workspace** — The analysis interface allows users to select NASA benchmark channels, upload custom `.npy`/`.csv` telemetry, and select trained anomaly detectors.

<p align="center">
  <img src="docs/assests/screenshots/telemetry-graph.png" alt="Telemetry & Anomaly Score Timeline" width="860" />
</p>

**Telemetry & Anomaly Score Timeline** — Visualizes observed telemetry, model-generated anomaly scores, detection thresholds (`1.0656`), and reference ground-truth intervals as separate visual layers.

---

### D. Research and Model Evaluation

<p align="center">
  <img src="docs/assests/screenshots/research-models.png" alt="Research & Models Dashboard" width="860" />
</p>

**Research & Models Dashboard** — An overview of SatGuard's experimental setup, benchmark datasets (`SMAP` & `MSL`), evaluated channels (`78` total), and recorded research runs (`12`).

<p align="center">
  <img src="docs/assests/screenshots/model-comparison.png" alt="Model Performance Comparison" width="860" />
</p>

**Model Performance Comparison** — Compares detector performance using pointwise Micro F1, event-level recall, false-alarm burden, and detection delay, highlighting that different metrics represent different operational trade-offs rather than a single universal winner.

---

### E. Experiment Management

<p align="center">
  <img src="docs/assests/screenshots/experiment-runs.png" alt="Experiment Runs Library" width="860" />
</p>

**Experiment Runs Library** — Provides access to recorded experiments, model configurations, datasets, and evaluation metrics.

---

## 7. System Architecture

```mermaid
flowchart LR
    Dataset["Telemetry Dataset<br/>(NASA SMAP/MSL or Synthetic)"] --> Validation["Data Validation & Manifest<br/>(src/satguard/data/)"]
    Validation --> Preprocessing["Chronological Split, Scaling & Windows<br/>(TelemetryScaler · window=100, stride=10)"]
    Preprocessing --> Training["Model Training<br/>(E1, E1-EWMA, E2, E3, E4)"]
    Training --> Evaluation["Evaluation & Validation Thresholding<br/>(select_threshold on val only)"]
    Evaluation --> Artifacts["Model Artifacts<br/>(run_summary.json, scaler.json, threshold.json, model.pkl)"]
    Artifacts --> Inference["Inference Engine<br/>(Batch · Streaming Replay · Investigation)"]
    Inference --> API["FastAPI Service<br/>(src/satguard/api/ · :8000)"]
    API --> Proxy["Nginx Reverse Proxy (/api/*)<br/>or Vite Dev Proxy"]
    Proxy --> Frontend["React + TypeScript Dashboard<br/>(frontend/ · :3000)"]
```

All preprocessing, windowing, scoring, thresholding, and interval post-processing reside exclusively in the Python backend (`src/satguard/`). The React frontend (`frontend/`) is a typed presentation client over the FastAPI API.

---

## 8. Technology Stack

| Layer | Technologies |
|---|---|
| **ML & Data Pipeline** | Python `>=3.10` (`3.11` in Docker), NumPy, pandas, scikit-learn, PyTorch (CPU-compatible), PyYAML |
| **Inference & Research API** | FastAPI, Uvicorn, Pydantic, python-multipart |
| **Frontend Workspace** | React 19, TypeScript 5.7, Vite 6, React Router 7, Three.js (`smap.glb` 3D hero) |
| **Testing & CI** | pytest, httpx; Vitest, Testing Library, jsdom; GitHub Actions |
| **Containerization** | Docker, Docker Compose (FastAPI `api` + Nginx 1.27 `frontend`) |

---

## 9. ML Model Comparison

All models below were evaluated under the shared chronological `80/20` `train_fit`/`val` split, `window_length=100`, `stride=10`, `overlap_any` labeling, validation-only `quantile=0.99` thresholding, and `seed=42` (recorded in [`docs/research/EXPERIMENTS.md`](docs/research/EXPERIMENTS.md) and [`docs/research/reports/`](docs/research/reports/)).

### NASA SMAP (`52` eligible channels, `419,699` test timesteps, `66` events; `D-12` excluded)

| Stage | Model | Micro P | Micro R | Micro F1 | Timestep FAR | FA Events / 1k | Event Recall | Mean Delay |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `E1` | `RobustZScoreBaseline` (`time_agg=max`) | 0.194 | **0.436** | **0.269** | 0.256 | 0.801 | 0.591 (39/66) | **69.8** |
| `E1-EWMA` | `EWMABaseline` (`alpha=0.2`, `time_agg=max`) | **0.209** | 0.349 | 0.261 | **0.186** | **0.272** | 0.455 (30/66) | 77.3 |
| `E2` | `IsolationForestBaseline` | 0.180 | 0.403 | 0.249 | 0.259 | 0.655 | 0.591 (39/66) | 73.0 |
| `E4` | `ForecastingCNN` (`horizon=1`, `time_agg=mean`) | 0.172 | 0.365 | 0.234 | 0.248 | 0.898 | **0.652 (43/66)** | 185.8 |
| `E3` | `ReconstructionAutoencoder` (`time_agg=mean`) | 0.170 | 0.326 | 0.223 | 0.225 | 0.338 | 0.545 (36/66) | 153.5 |
| `E3-max` | `ReconstructionAutoencoder` (`time_agg=max`) | 0.155 | 0.270 | 0.197 | 0.208 | 0.310 | 0.500 (33/66) | 164.8 |

### NASA MSL (`26` eligible channels, `72,633` test timesteps, `34` events; `T-9` excluded)

| Stage | Model | Micro P | Micro R | Micro F1 | Timestep FAR | FA Events / 1k | Event Recall | Mean Delay |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `E3-MSL` | `ReconstructionAutoencoder` (`time_agg=mean`) | **0.151** | **0.634** | **0.244** | 0.419 | **0.551** | **0.853 (29/34)** | 40.2 |
| `E4-MSL` | `ForecastingCNN` (`horizon=1`, `time_agg=mean`) | 0.135 | 0.562 | 0.218 | 0.424 | 1.501 | 0.706 (24/34) | **27.9** |
| `E1-EWMA-MSL` | `EWMABaseline` (`alpha=0.2`, `time_agg=max`) | 0.136 | 0.497 | 0.214 | 0.370 | 0.661 | 0.676 (23/34) | 62.6 |
| `E1-MSL` | `RobustZScoreBaseline` (`time_agg=max`) | 0.128 | 0.535 | 0.206 | 0.431 | 0.950 | 0.824 (28/34) | 33.6 |
| `E2-MSL` | `IsolationForestBaseline` | 0.125 | 0.417 | 0.192 | **0.344** | 1.060 | 0.588 (20/34) | 87.0 |

*Note:* `E1`, `E1-EWMA`, and `E2` vs. `E3`/`E4` differ in `time_agg` (`max` vs. `mean`), flagged as a protocol difference in `leaderboard.md`. In M1/M2 ablations ([`multichannel_investigation.md`](docs/research/reports/multichannel_investigation.md)), restricting input to `feature_0` (continuous telemetry without binary command flags) improved SMAP micro F1 across all four tested models (reaching `0.409` for `E1-EWMA` `f0_mean`), while MSL results were mixed.

---

## 10. Dataset & Preprocessing

### Real Benchmark Telemetry (NASA SMAP / MSL)

- **Source:** Public NASA SMAP and MSL benchmark associated with [`khundman/telemanom`](https://github.com/khundman/telemanom) (Apache 2.0, Caltech/JPL).
- **Raw structure:** `82` train/test `.npy` pairs (`54` SMAP channels with `25` features; `28` MSL channels with `55` features; column `0` is continuous telemetry and columns `1..D-1` are binary `{0.0, 1.0}` command/status flags) plus `labeled_anomalies.csv`. Sampling cadence is `unknown`.
- **Manifest exclusions (`data/processed/smap_msl_manifest.json`):** `P-2` (conflicting duplicate CSV rows) and `T-10` (missing label row), plus `D-12` (SMAP) and `T-9` (MSL) for `window_length=100` runs (`val_len < 100`), leaving **`52` eligible SMAP channels** and **`26` eligible MSL channels**.

### Synthetic Demo Mode Fixture (`synthetic_demo`)

- On a clean checkout without NASA raw files, SatGuard seeds a deterministic 3-channel synthetic run (`SYN-1`, `seed=42`, `500` train / `500` test timesteps, `RobustZScoreBaseline`) during Docker image build and container startup.
- **Clear Provenance Separation:** Both the API (`is_synthetic=True`, `provenance="synthetic_demo"`) and the UI (`Synthetic / Simulated Demo Data — Not NASA Benchmark`) visibly distinguish synthetic demo fixtures from NASA SMAP/MSL benchmark runs.

---

## 11. Training & Evaluation Methodology

- **Chronological Splitting:** Each channel's `train/` sequence is split chronologically into the first `80%` (`train_fit`) and trailing `20%` (`val`). `test/` is held out untouched.
- **Train-Only Scaling:** `TelemetryScaler` computes feature means and standard deviations on `train_fit` only (using an effective std of `1.0` for zero-variance features).
- **Validation-Only Thresholding:** `select_threshold` supports `quantile` (default `0.99`), `target_far`, and `mean_std` computed strictly on `val` window scores.
- **Metrics:** Reports point-wise precision, recall, F1, false-alarm rate (`FAR`), false alarms per 1k steps, event-level recall/precision, false-alarm events per 1k steps, mean detection delay, and per-channel breakdowns (micro and macro pooled).

---

## 12. Batch & Streaming Inference

- **Batch Inference (`src/satguard/inference/batch.py`):** `score_channel_from_run` loads saved `run_summary.json`, `scaler.json`, `threshold.json`, and `model.pkl`, slices `feature_indices` if configured, generates sliding windows, maps window scores to timesteps via elementwise maximum, and groups contiguous detections into inclusive `[start_idx, end_idx]` intervals (`merge_gap_steps`, `min_interval_steps`).
- **Chronological Streaming Replay (`src/satguard/inference/streaming.py`):** `StreamingTelemetrySession` ingests one sample at a time without future lookahead, emits windows on the artifact's `stride` cadence, tracks `provisional_intervals` vs. `finalized_intervals`, and achieves exact end-of-stream parity with batch scoring. Exposed statelessly via `POST /stream/replay`.

---

## 13. Anomaly Investigation & Channel-Level Evidence

`src/satguard/inference/investigation.py` (`POST /investigate`) generates structured `IntervalInvestigationReport` payloads for any detected interval:

- **Model Provenance:** Links the interval to `run_id`, `model_type`, `threshold`, `threshold_method`, `window_config`, `interval_config`, and `feature_indices`.
- **Ranked Channel Evidence:** Deterministically ranks per-feature anomaly contributions (`E1`, `E1-EWMA`, `E3`, `E4`) with `relative_share` and `CHANNEL_EVIDENCE_DISCLAIMER` (explicitly noting `available=False` for `IsolationForestBaseline` `E2`).
- **Bounded Telemetry Context:** Extracts raw telemetry, timestamps, `timestep_scores`, and `timestep_predictions` around `[start_idx - context_before_steps, end_idx + context_after_steps]`.
- **Ground-Truth Overlap (Evaluation Only):** Computes `true_positive_overlap`, `false_positive_no_overlap`, or `unavailable`, along with IoU and `detection_delay_steps`.

---

## 14. Application Walkthrough

| Route | Page | Purpose |
|---|---|---|
| `/` | `LandingPage` | Editorial deep-space landing page with lazy-loaded 3D SMAP model (`smap.glb`), workflow primer, detector overview, and **Try Demo** CTA. |
| `/demo` | `DemoPage` | Guided 5-concept onboarding (`GuidedOnboarding`) and real backend inference on NASA SMAP `P-1` (when present) or `synthetic_demo` (`SYN-1`). |
| `/overview` | `OverviewPage` | Live API readiness (`GET /health`), artifact-root status, and discovered model runs. |
| `/telemetry` | `TelemetryPage` | Guided 4-stage analysis workflow: source selection (`Bundled SMAP/MSL`, `.npy`/`.csv` upload, or `Existing Model Run`), scoring, two-run comparison, CSV/JSON export, chronological stream replay, and interval investigation. |
| `/runs` | `RunsPage` | Filterable experiment run inspector (`model_type`, `dataset`, search query), configuration/threshold metadata, and per-channel evaluation metrics. |
| `/research` | `ResearchPage` | Model and dataset catalogs, SMAP/MSL benchmark comparisons, threshold sensitivity sweeps, M1/M2 ablation results, and Research Mode methodology caveats. |

---

## 15. Docker Quick Start

Docker Compose is the primary supported way to run the full SatGuard stack on a clean checkout.

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) with Docker Compose v2 (`docker compose version`)
- At least `4 GB` RAM allocated to Docker

### Launch

```bash
git clone <repository-url>
cd SatGuard
docker compose up --build
```

Optional Windows PowerShell helper (verifies Docker daemon and runs `docker compose up --build -d`):

```powershell
.\scripts\start-satguard.ps1
```

### Local URLs & Health Checks

- **Frontend UI:** `http://localhost:3000`
- **Guided Demo Mode:** `http://localhost:3000/demo`
- **API Health:** `http://localhost:8000/health` (or `http://localhost:3000/api/health`)
- **OpenAPI Docs:** `http://localhost:8000/docs`

### Storage & Reset

- Copy `.env.example` to `.env` to customize ports (`SATGUARD_FRONTEND_PORT`, `SATGUARD_API_PORT`), CORS origins (`SATGUARD_CORS_ORIGINS`), or volumes (`SATGUARD_ARTIFACTS_VOLUME=./artifacts`, `SATGUARD_DATA_VOLUME=./data`).
- Stop services: `docker compose down` (or `docker compose down -v` to reset named volumes).

---

## 16. Local Development Setup

Requires Python `>=3.10` and Node.js `20+`.

### Backend

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
```

Seed the deterministic synthetic demo fixture locally (optional, if `artifacts/runs/` is empty):

```bash
python -m satguard.training.experiment \
  --config configs/phase1_baseline.yaml \
  --synthetic \
  --output-dir artifacts/runs/synthetic_demo
```

Start the FastAPI server:

```bash
uvicorn satguard.api.app:app --host 127.0.0.1 --port 8000
```

### Frontend

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Vite serves the UI at `http://localhost:5173` and proxies `/api/*` to `http://localhost:8000`.

---

## 17. API Documentation

Authoritative route handlers and Pydantic schemas live in [`src/satguard/api/app.py`](src/satguard/api/app.py) and [`src/satguard/api/schemas.py`](src/satguard/api/schemas.py). See [`docs/architecture/API_REFERENCE.md`](docs/architecture/API_REFERENCE.md) for the navigation map.

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/health` | Service readiness, version, and available `run_id` list |
| `GET` | `/demo/scenario` | Resolve verified NASA SMAP `P-1` or `synthetic_demo` (`SYN-1`) scenario |
| `GET` | `/runs` | List valid experiment runs (`model_type`, `dataset`, `q` filters) |
| `GET` | `/runs/{run_id}` | Read run metadata, window/threshold config, and `feature_indices` |
| `GET` | `/runs/{run_id}/evaluation` | Read per-channel evaluation metrics from `run_summary.json` |
| `GET` | `/research/artifacts` | Read recorded leaderboard, sensitivity, and ablation summaries |
| `GET` | `/datasets/smap-msl/channels` | List manifest-validated SMAP/MSL channels |
| `GET` | `/datasets/smap-msl/channels/{channel_id}/telemetry` | Read held-out test telemetry for a channel |
| `GET` | `/datasets/smap-msl/channels/{channel_id}/ground-truth` | Read ground-truth anomaly intervals for a channel |
| `POST` | `/telemetry/upload` | Validate `.npy` / `.csv` upload (non-persisted, `10 MiB` max) |
| `POST` | `/score` | Run batch inference and interval grouping on telemetry |
| `POST` | `/investigate` | Return `IntervalInvestigationReport` evidence for detected intervals |
| `POST` | `/stream/replay` | Stateless chronological replay via `StreamingTelemetrySession` |

---

## 18. Repository Structure

```text
SatGuard/
├── AGENTS.md                       # AI development rules, research integrity & doc precedence
├── README.md                       # Project overview, setup, and architecture
├── pyproject.toml                  # Python >=3.10 package metadata and dependencies
├── Dockerfile                      # CPU-only FastAPI backend container image
├── docker-compose.yml              # Full-stack Compose (api + frontend)
├── .env.example                    # Environment variable template
├── .github/workflows/ci.yml        # GitHub Actions CI (backend, frontend, docker)
├── configs/                        # 14 YAML configs (SMAP, MSL, sensitivity, leaderboard, ablation)
├── docs/                           # Documentation hub (architecture, design, development, project, research)
├── scripts/                        # docker-entrypoint.sh & start-satguard.ps1
├── src/satguard/
│   ├── data/                       # ingest, validate, manifest, preprocess, windows, upload
│   ├── models/                     # baselines (E1, E1-EWMA, E2), autoencoder (E3), forecasting (E4)
│   ├── training/                   # experiment, leaderboard, sensitivity, ablation
│   ├── evaluation/                 # metrics, validation-only threshold selection
│   ├── inference/                  # artifacts, intervals, batch, streaming, investigation
│   └── api/                        # FastAPI app and Pydantic schemas
├── frontend/                       # React 19 + TypeScript 5.7 + Vite 6 + Nginx app
├── tests/                          # pytest backend, pipeline, and API tests
├── data/                           # Raw SMAP/MSL & manifest (gitignored)
└── artifacts/                      # Saved experiment runs & leaderboards (gitignored)
```

---

## 19. Testing & CI

GitHub Actions (`.github/workflows/ci.yml`) validates three jobs on pushes and pull requests to `main`:

1. **Backend:** `pytest -q` and deterministic synthetic demo generation (`python -m satguard.training.experiment --config configs/phase1_baseline.yaml --synthetic --output-dir /tmp/satguard_ci_demo`).
2. **Frontend (inside `frontend/`):** `npm run typecheck`, `npm test`, and `npm run build`.
3. **Docker:** `docker compose config --quiet` and `docker compose build`.

---

## 20. Research Documentation

- [`docs/README.md`](docs/README.md) — Central documentation index
- [`docs/research/DATASET.md`](docs/research/DATASET.md) — SMAP/MSL provenance, manifest schema, and exclusions
- [`docs/research/EXPERIMENTS.md`](docs/research/EXPERIMENTS.md) — Experiment protocols (`E0`–`E4`) and recorded metrics
- [`docs/research/reports/dataset_feasibility.md`](docs/research/reports/dataset_feasibility.md) — Phase 0 inspection of all 82 SMAP/MSL files
- [`docs/research/reports/model_comparison.md`](docs/research/reports/model_comparison.md) — SMAP 52-channel comparison (`E1`, `E2`, `E3`, `E3-max`)
- [`docs/research/reports/msl_comparison.md`](docs/research/reports/msl_comparison.md) — MSL 26-channel comparison (`E1`–`E3`)
- [`docs/research/reports/threshold_sensitivity.md`](docs/research/reports/threshold_sensitivity.md) — Validation-only `quantile` vs. `mean_std` sweep
- [`docs/research/reports/multichannel_investigation.md`](docs/research/reports/multichannel_investigation.md) — M1 (`feature_0`-only) and M2 (`channel_agg="max"`) ablations

---

## 21. Known Limitations

- **Not flight-qualified:** Research prototype only; anomaly scores do not diagnose physical spacecraft fault root causes.
- **No `E2` channel evidence:** `IsolationForestBaseline` operates on concatenated window summary features and returns `available=False` for per-feature channel evidence.
- **Non-stationary regime shifts & window inflation:** Across SMAP and MSL, `4`–`7` channels hit `FAR >= 0.90` under validation-only thresholding due to `train/`-to-`test/` distribution shifts, and marking all `100` timesteps of an anomalous window inflates point-wise FP counts.
- **Upload limits:** Custom uploads are capped at `10 MiB` and `200,000` timesteps and are not persisted across requests.
- **Synthetic demo scope:** `synthetic_demo` is a 3-channel deterministic fixture (`seed=42`, `500` train / `500` test timesteps) for CPU demonstration, not benchmark evaluation.

---

## 22. Future Directions

- **M3 Cross-Feature Residual Modeling:** Explicitly deferred until empirical justification outweighs simpler `feature_0` selection.
- **Model Architecture Upgrade Gate:** Attention or Transformer detectors remain deferred behind documented empirical criteria in [`docs/research/EXPERIMENTS.md`](docs/research/EXPERIMENTS.md).
- **Persistent Streaming Sessions:** WebSockets or server-side stateful streaming sessions remain deferred (`POST /stream/replay` is stateless).

---

## 23. License & Acknowledgements

- **Repository License:** No repository-level `LICENSE` file is currently included in this repository.
- **Benchmark Dataset:** NASA SMAP/MSL anomaly detection dataset via [`khundman/telemanom`](https://github.com/khundman/telemanom) (Apache 2.0 License, Caltech/JPL) and [`patrickfleith/nasa-anomaly-detection-dataset-smap-msl`](https://www.kaggle.com/datasets/patrickfleith/nasa-anomaly-detection-dataset-smap-msl).
- **3D Spacecraft Asset:** NASA/JPL-Caltech SMAP `.glb` model (Public Domain under NASA Media Usage Guidelines), used for research illustration without NASA endorsement.
