# SatGuard

**Research-driven spacecraft telemetry anomaly detection prototype** combining a modular Python ML pipeline, a FastAPI inference service, and a React + TypeScript mission-control UI.

> **Research Prototype Disclaimer:** SatGuard is developed for reproducible ML research and portfolio demonstration. It is **not** flight-qualified, **not** intended for operational spacecraft monitoring, and anomaly scores do not diagnose physical fault root causes.

---

## Overview

Spacecraft telemetry is multivariate, imbalanced, and prone to false alarms when monitored with naive thresholds. SatGuard investigates:

> *Can compact, self-supervised time-series models detect anomalous telemetry more effectively than simple statistical and classical ML baselines, especially on held-out time periods, while maintaining a manageable false-alarm rate?*

### Key Capabilities

- **Leakage-Safe Data Pipeline:** Manifest-driven ingestion, validation, split-isolated scaling (fitted on training data only), and fixed-length sliding-window generation for NASA SMAP and MSL telemetry (`src/satguard/data/`).
- **Incremental Model Suite:** Statistical baselines (`RobustZScoreBaseline`, `EWMABaseline`), classical ML (`IsolationForestBaseline`), and compact PyTorch models (`ReconstructionAutoencoder`, `ForecastingCNN`) evaluated under a unified protocol (`src/satguard/models/`, `src/satguard/training/`).
- **Artifact-Backed Batch, Streaming, & Investigation Inference:** Reproducible batch scoring (`src/satguard/inference/batch.py`), chronological streaming replay (`src/satguard/inference/streaming.py` — `StreamingTelemetrySession`), evidence-based interval investigation (`src/satguard/inference/investigation.py`), `feature_indices` subset support, validation-selected thresholding, and contiguous interval grouping without retraining (`src/satguard/inference/`).
- **FastAPI Inference Service:** Read-only run discovery (`GET /health`, `GET /runs`, `GET /runs/{run_id}`), manifest-validated SMAP/MSL channel & ground-truth retrieval, validated custom `.npy`/`.csv` telemetry parsing (`POST /telemetry/upload`), `/score` batch inference, `/investigate` interval evidence, and stateless `/stream/replay` (`src/satguard/api/`).
- **React + TypeScript Workspace:** Interactive landing page (`/` with lazy-loaded 3D NASA SMAP model), API health & filterable run overview (`/overview`), run metadata & evaluation summary inspection (`/runs`), and held-out or custom-uploaded telemetry scoring with multi-feature plotting, side-by-side two-run comparison, CSV/JSON interval export, and visually separated model detections vs. ground-truth intervals (`/telemetry`).

---

## Architecture

All preprocessing, windowing, scoring, thresholding, and interval post-processing live in the Python backend (`satguard`), keeping the React frontend a pure presentation and exploration layer.

```mermaid
flowchart LR
    Data["NASA SMAP/MSL Data & Manifest<br/>(data/raw, data/processed)"] --> Pipeline["Python ML Pipeline<br/>(ingest, validate, preprocess, train, eval)"]
    Pipeline --> Artifacts["Saved Run Artifacts<br/>(artifacts/runs/<run_id>)"]
    Artifacts --> API["FastAPI Inference API<br/>(uvicorn · :8000)"]
    Data --> API
    API <-->|"JSON over HTTP / Vite proxy"| UI["React + Vite Frontend<br/>(frontend/ · :5173)"]
```

### Technology Stack

| Layer | Technologies |
|---|---|
| **ML & Data** | Python `>=3.10`, NumPy, pandas, scikit-learn, PyTorch, PyYAML |
| **Inference API** | FastAPI, Uvicorn |
| **Frontend** | React 19, TypeScript 5.7, Vite 6, React Router 7, Three.js (lazy-loaded 3D hero) |
| **Testing** | pytest, httpx (backend); Vitest, Testing Library, jsdom (frontend) |
| **Containerization** | Docker, Docker Compose (CPU-only FastAPI service) |

---

## Repository Structure

```text
SatGuard/
├── AGENTS.md                 # AI development rules & research-integrity constraints
├── ARCHITECTURE.md           # Component boundaries, data flow, and layout
├── DATASET.md                # NASA SMAP/MSL feasibility, manifest schema, and exclusions
├── DESIGN.md                 # Editorial deep-space UI design system specification
├── DEVELOPMENT.md            # Branching, testing, and workflow conventions
├── EXPERIMENTS.md            # Experiment stages (E0–E4), protocol, and run records
├── FEATURES.md               # Prioritized feature checklist and completion status
├── PROJECT_PLAN.md           # Research objectives, roadmap, and milestones
├── Dockerfile                # CPU-only container image for the FastAPI API
├── docker-compose.yml        # Local Docker Compose setup for the API service
├── pyproject.toml            # Python package metadata and dependencies
├── configs/                  # Experiment and leaderboard YAML configurations
├── data/                     # Immutable raw SMAP/MSL data & processed manifest (gitignored)
├── artifacts/                # Saved experiment runs & model artifacts (gitignored)
├── reports/                  # Dataset feasibility, model comparison, & sensitivity reports
├── src/satguard/             # Core Python package
│   ├── data/                 # Ingestion, validation, manifest, preprocessing, windowing
│   ├── models/               # Baselines, autoencoder, and 1D CNN forecaster
│   ├── training/             # Experiment runner, leaderboard, threshold sensitivity
│   ├── evaluation/           # Metrics and validation-only threshold selection
│   ├── inference/            # Artifact loader, batch scoring, interval post-processing
│   └── api/                  # FastAPI app and Pydantic schemas
├── frontend/                 # React + TypeScript + Vite web application
│   ├── public/models/        # NASA/JPL-Caltech SMAP .glb 3D asset (Public Domain)
│   └── src/                  # Pages, components, typed API client, hooks, styles, tests
└── tests/                    # Backend pytest suite
```

---

## Local Setup & Running the App

### Prerequisites

- **Python:** 3.10 or newer
- **Node.js & npm:** Node.js 20+ and npm (for the React frontend)

### 1. Backend Setup (Python + FastAPI)

On Windows (PowerShell):

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -e ".[dev]"
```

On macOS / Linux:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -e ".[dev]"
```

Start the FastAPI inference server:

```bash
uvicorn satguard.api.app:app --host 127.0.0.1 --port 8000
```

Interactive OpenAPI docs are available at `http://127.0.0.1:8000/docs`.

### 2. Frontend Setup (React + Vite)

In a separate terminal:

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:5173` (or `http://127.0.0.1:5173`). In Vite dev mode, `/api/*` requests are proxied to `VITE_DEV_PROXY_TARGET` (`http://localhost:8000` by default) to avoid CORS issues.

---

## Configuration & Data Locations

### Backend Environment Variables

| Variable | Default | Description |
|---|---|---|
| `SATGUARD_RUNS_ROOT` | `artifacts/runs` | Directory containing saved experiment run directories |
| `SATGUARD_DATA_ROOT` | `data/raw/smap_msl` | Directory containing raw SMAP/MSL `.npy` files and `labeled_anomalies.csv` |
| `SATGUARD_MANIFEST_PATH` | `data/processed/smap_msl_manifest.json` | Path to the validated dataset manifest JSON |
| `SATGUARD_CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed CORS origins (`allow_credentials=False`) |

### Frontend Environment Variables (`frontend/.env.local`)

| Variable | Default | Description |
|---|---|---|
| `VITE_API_BASE_URL` | `/api` | API base URL (`/api` for Vite dev proxy, or full backend URL) |
| `VITE_DEV_PROXY_TARGET` | `http://localhost:8000` | Target backend URL for Vite's `/api` dev proxy |

### Dataset & Model Artifacts

- Raw NASA SMAP/MSL telemetry and `labeled_anomalies.csv` are expected under `data/raw/smap_msl` (see [DATASET.md](DATASET.md) for manifest generation and channel exclusions).
- Trained run artifacts are stored under `artifacts/runs/<run_id>/` (each valid run directory contains `run_summary.json` and per-channel artifact subdirectories).

---

## API Overview

The FastAPI service (`src/satguard/api/app.py`) validates identifiers against path traversal (`400`), missing artifacts (`404`), malformed payloads (`422`), and corrupt/inconsistent artifacts (`500`).

| Method & Path | Description |
|---|---|
| `GET /health` | Service status, configured `runs_root`, and list of valid `available_runs` |
| `GET /runs` | List metadata summaries for valid runs with optional `model_type`, `dataset`, and `q` filters |
| `GET /runs/{run_id}` | Run metadata, model type, channel list, window/threshold config, and evaluation summary |
| `GET /datasets/smap-msl/channels?included_only=false` | Manifest-validated SMAP/MSL channels and metadata |
| `GET /datasets/smap-msl/channels/{channel_id}/telemetry` | Held-out `test` split telemetry array for a manifest-validated channel |
| `GET /datasets/smap-msl/channels/{channel_id}/ground-truth` | Reference anomaly intervals (or `available: false` with `reason` when excluded/ambiguous) |
| `POST /telemetry/upload` | Parse and validate a user-uploaded `.npy` (`allow_pickle=False`) or `.csv` telemetry file |
| `POST /score` | Score a telemetry batch against saved `(run_id, channel_id)` artifacts |
| `POST /investigate` | Score a telemetry batch and return evidence-based `IntervalInvestigationReport` payloads |
| `POST /stream/replay` | Statelessly replay telemetry chronologically through `StreamingTelemetrySession` |

### Example Requests

Check API health and available runs:

```bash
curl http://127.0.0.1:8000/health
```

Inspect run metadata:

```bash
curl http://127.0.0.1:8000/runs/e1_robust_zscore_smap52
```

Fetch held-out test telemetry and ground truth:

```bash
curl http://127.0.0.1:8000/datasets/smap-msl/channels/A-1/telemetry
curl http://127.0.0.1:8000/datasets/smap-msl/channels/A-1/ground-truth
```

Score a telemetry batch:

```bash
curl -X POST http://127.0.0.1:8000/score \
  -H "Content-Type: application/json" \
  -d '{
    "run_id": "synthetic_demo",
    "channel_id": "SYN-1",
    "telemetry": [[0.1, 0.2], [0.0, -0.1]],
    "merge_gap_steps": 5,
    "min_interval_steps": 1
  }'
```

---

## Testing & Build

### Backend (from repository root)

```bash
pytest
```

### Frontend (from `frontend/`)

```bash
npm test
npm run typecheck
npm run build
```

---

## Docker (CPU Inference API)

Build and start the CPU-only FastAPI inference service with Docker Compose:

```bash
docker compose build
docker compose up -d
```

- **Port:** `http://localhost:8000`
- **Read-only mounts:** `./artifacts:/app/artifacts:ro` and `./data:/app/data:ro`
- **Health check:** `curl http://localhost:8000/health`
- **Stop:** `docker compose down`

*(Note: `docker-compose.yml` packages the FastAPI backend; run the React frontend locally via `npm run dev` or serve the static `frontend/dist` build.)*

---

## Research Methodology & Reports

- **Protocol & Splits:** Time-ordered splits without random window shuffling; scalers and thresholds are fitted on training/validation data only, never on the test set.
- **Metrics:** Point-wise precision/recall/F1, event-level recall, false-alarm events per 1,000 steps, and mean detection delay.
- **Reports & Records:**
  - [EXPERIMENTS.md](EXPERIMENTS.md) — Experiment stages (`E0`–`E4`) and recorded results
  - [reports/dataset_feasibility.md](reports/dataset_feasibility.md) — SMAP/MSL inspection and channel exclusions
  - [reports/model_comparison.md](reports/model_comparison.md) — Baseline vs. learned model comparison on SMAP
  - [reports/msl_comparison.md](reports/msl_comparison.md) — Labeled MSL subset evaluation
  - [reports/threshold_sensitivity.md](reports/threshold_sensitivity.md) — Validation threshold sensitivity analysis

---

## Known Limitations & Roadmap Priorities

### Limitations
- **Not operational software:** Scores indicate unusual temporal behavior relative to training data, not physical fault diagnosis or root-cause analysis.
- **Channel-evidence availability:** Per-feature channel scores are provided by `RobustZScoreBaseline`, `EWMABaseline`, `ReconstructionAutoencoder`, and `ForecastingCNN`, and are `None` for `IsolationForestBaseline`.
- **CPU-oriented prototype:** Large custom uploads are capped (`10 MiB`, `200,000` timesteps) to keep browser and API memory bounded; custom uploads are session-scoped and never persisted to `data/` or `artifacts/`.

### Revised Development Roadmap (Post-Phase 3)
Phases 0–3 (dataset feasibility, baselines, learned models, batch inference, FastAPI service, and React workspace), **Streaming Telemetry Simulation** (`src/satguard/inference/streaming.py`, `tests/test_phase4_streaming.py`: `8 passed`), and **Anomaly Investigation & Evidence-Based Explanations** (`src/satguard/inference/investigation.py`, `tests/test_phase4_investigation.py`: `6 passed`; full suite: `91 passed, 2 skipped`) are implemented and verified. Remaining priorities focus on core investigation before model expansion or UI polish:

1. **Streaming Telemetry Simulation (*Implemented & Verified*):** Pure Python chronological replay (`StreamingTelemetrySession`) using artifact `window_length`/`stride`, provisional vs. finalized intervals, `pause`/`resume`/`reset`, pacing-only `replay_speed`, and evaluation-only ground-truth comparison (not live spacecraft connectivity; no FastAPI replay endpoints yet).
2. **Anomaly Investigation & Evidence-Based Explanations (*Implemented & Verified*):** Pure Python interval reports (`IntervalInvestigationReport`) covering interval boundaries/scores, model/run provenance, ranked channel contributions where supported (`available=False` for `E2`), bounded raw-telemetry context windows, and evaluation-only ground-truth overlap (no physical root-cause claims; no FastAPI `/investigate` endpoint yet).
3. **Multichannel Anomaly Detection Investigation (*M1/M2 Complete; M3 Deferred*):** `src/satguard/training/ablation.py` (`configs/multichannel_ablation.yaml`) evaluated `feature_0`-only (`M1`) and `channel_agg="max"` (`M2`) on SMAP (`52`) and MSL (`26`) ([reports/multichannel_investigation.md](reports/multichannel_investigation.md)); `feature_0`-only improved SMAP but was mixed on MSL, and `all_max` showed no consistent gain. M3 is deferred.
4. **Model Upgrade Review (*Deferred*):** Any new architecture (e.g., attention/Transformer) is deferred until concrete empirical limitations justify it.
5. **UI/UX & React Parity Work (*Deferred*):** Frontend styling, parity items, and interactive streaming/investigation controls wait until core backend behavior is stable.

---

## Documentation & Contributing

- [AGENTS.md](AGENTS.md) — Research-integrity rules and AI development constraints
- [PROJECT_PLAN.md](PROJECT_PLAN.md) — Research question, roadmap, and milestones
- [FEATURES.md](FEATURES.md) — Feature checklist, acceptance criteria, and current status
- [DATASET.md](DATASET.md) — Dataset rules, manifest schema, and exclusions
- [EXPERIMENTS.md](EXPERIMENTS.md) — Experiment protocol and run records
- [ARCHITECTURE.md](ARCHITECTURE.md) — System architecture and component boundaries
- [DESIGN.md](DESIGN.md) — UI design system specification
- [DEVELOPMENT.md](DEVELOPMENT.md) — Git branching, commit conventions, and testing expectations
