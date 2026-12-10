# SatGuard

**Research-driven spacecraft telemetry anomaly detection prototype** combining a leakage-safe Python ML pipeline, a FastAPI inference service, and a React + TypeScript monitoring and investigation workspace.

> **Research Prototype Disclaimer:** SatGuard is developed for reproducible ML research and portfolio demonstration. It is **not** flight-qualified, **not** intended for real-time or operational spacecraft monitoring, and anomaly scores indicate unusual temporal behavior rather than diagnosing physical fault root causes.

---

## 1. What SatGuard Does & Why It Matters

Spacecraft subsystems generate multivariate, heavily imbalanced time-series telemetry where faults are rare and normal operating modes shift across mission phases. Simple static limits miss subtle temporal or multi-feature anomalies, while naive statistical thresholds can overwhelm operators with false alarms.

SatGuard investigates the central research question:

> *Can compact, self-supervised time-series models detect anomalous telemetry more effectively than statistical and classical ML baselines on held-out time periods, while maintaining a manageable false-alarm rate?*

---

## 2. Core Capabilities (Implemented)

- **Manifest-Driven, Leakage-Safe Data Pipeline (`src/satguard/data/`):** Validates 2D numeric arrays, enforces chronological `train_fit`/`val`/`test` separation, fits `TelemetryScaler` strictly on `train_fit`, and generates fixed-length sliding windows (`window_length=100`, `stride=10`, `overlap_any` labeling) without crossing split boundaries.
- **Incremental Detector Suite (`src/satguard/models/`, `src/satguard/training/`):** Evaluates statistical baselines (`RobustZScoreBaseline`, `EWMABaseline`), classical ML (`IsolationForestBaseline`), and compact PyTorch models (`ReconstructionAutoencoder`, `ForecastingCNN`) under a unified evaluation and validation-only thresholding protocol.
- **Artifact-Backed Batch, Streaming Replay, & Investigation (`src/satguard/inference/`):**
  - Reproducible batch scoring (`score_channel_from_run`) with `feature_indices` subset support and contiguous `[start_idx, end_idx]` interval grouping.
  - Chronological streaming replay (`StreamingTelemetrySession`) with provisional vs. finalized interval tracking and exact end-of-stream parity with batch scoring.
  - Evidence-based interval investigation (`IntervalInvestigationReport`) providing model provenance, ranked per-feature channel contributions where supported (`available=False` for `IsolationForestBaseline`), bounded raw-telemetry context windows, and evaluation-only ground-truth overlap.
- **FastAPI Inference Service (`src/satguard/api/`):** Exposes `GET /health`, `GET /runs`, `GET /runs/{run_id}`, `GET /datasets/smap-msl/channels`, `GET .../telemetry`, `GET .../ground-truth`, `POST /telemetry/upload` (`.npy` / `.csv`), `POST /score`, `POST /investigate`, and stateless `POST /stream/replay`.
- **React + TypeScript Workspace (`frontend/`):** Interactive landing page (`/`, lazy-loaded 3D NASA/JPL-Caltech SMAP model), live API & run overview (`/overview`), run metadata & evaluation inspection (`/runs`), and telemetry analysis (`/telemetry`) supporting held-out or custom-uploaded data, multi-feature plotting, two-run comparison, CSV/JSON interval export, interval investigation, and chronological replay.

---

## 3. NASA SMAP / MSL Benchmark

SatGuard uses the public **NASA SMAP (Soil Moisture Active Passive) and MSL (Mars Science Laboratory)** spacecraft telemetry benchmark associated with `khundman/telemanom` (Apache 2.0 License, Caltech/JPL copyright).

- **Raw structure:** `82` train/test `.npy` channel pairs (`54` SMAP with `25` features, `28` MSL with `55` features; column `0` is continuous telemetry and columns `1..D-1` are binary `{0.0, 1.0}` command/status flags) plus `labeled_anomalies.csv`. Sampling cadence is `unknown` (no timestamps in the raw files).
- **Manifest & exclusions (`data/processed/smap_msl_manifest.json`):**
  - `P-2` is excluded due to duplicate conflicting rows in `labeled_anomalies.csv`.
  - `T-10` is excluded because it has no row in `labeled_anomalies.csv`.
  - `D-12` (`SMAP`) and `T-9` (`MSL`) are excluded from `window_length=100` runs because their `20%` validation tails are shorter than `100` timesteps (`val_len=63` and `88`).
  - This yields **`52` eligible SMAP channels** (`419,699` test timesteps, `66` events) and **`26` eligible MSL channels** (`72,633` test timesteps, `34` events).

See [docs/research/DATASET.md](docs/research/DATASET.md) and [docs/research/reports/dataset_feasibility.md](docs/research/reports/dataset_feasibility.md).

---

## 4. Technical Architecture & Stack

All preprocessing, windowing, scoring, thresholding, and interval post-processing live in the Python backend (`src/satguard/`), keeping `frontend/` a presentation and exploration layer.

```mermaid
flowchart LR
    Data["NASA SMAP/MSL Data & Manifest<br/>(data/raw, data/processed)"] --> Pipeline["Python ML Pipeline<br/>(ingest, validate, preprocess, train, eval)"]
    Pipeline --> Artifacts["Saved Run Artifacts<br/>(artifacts/runs/<run_id>)"]
    Artifacts --> API["FastAPI Inference API<br/>(uvicorn · :8000)"]
    Data --> API
    API <-->|"JSON over HTTP / Vite proxy"| UI["React + Vite Frontend<br/>(frontend/ · :5173)"]
```

| Layer | Technologies |
|---|---|
| **ML & Data** | Python `>=3.10`, NumPy, pandas, scikit-learn, PyTorch, PyYAML |
| **Inference API** | FastAPI, Uvicorn, python-multipart |
| **Frontend** | React 19, TypeScript 5.7, Vite 6, React Router 7, Three.js (lazy-loaded 3D hero) |
| **Testing** | pytest, httpx (`126 passed, 2 skipped`); Vitest, Testing Library, jsdom (`39 passed`) |
| **Containerization** | Docker, Docker Compose (CPU-only `api` service on `:8000`) |

---

## 5. Implemented ML Approaches & Evaluation Methodology

Models are built and compared incrementally under a shared chronological split (`80%` `train_fit`, `20%` `val` tail from `train/`, `test/` untouched) and unsupervised validation-only thresholding (`quantile=0.99` primary rule):

| Stage | Model | Key Characteristics |
|---|---|---|
| `E1` | `RobustZScoreBaseline` | Training median/MAD scaling with causal rolling window (`20`) and per-feature contributions |
| `E1-EWMA` | `EWMABaseline` | Causal exponentially weighted moving average (`alpha=0.2`) residual with per-feature contributions |
| `E2` | `IsolationForestBaseline` | Window summary features (`mean`, `std`, `min`, `max`, `delta`); no per-feature channel evidence |
| `E3` | `ReconstructionAutoencoder` | Compact MLP autoencoder (`MSELoss`, `Adam`, CPU-compatible) with per-feature error contributions |
| `E4` | `ForecastingCNN` | Compact two-layer causal 1D CNN forecaster (`horizon=1`) with per-feature error contributions |

**Evaluation metrics:** Point-wise precision/recall/F1, false-alarm rate (`FAR`) and FP steps per 1,000, event-level recall/precision, false-alarm events per 1,000 steps, and mean detection delay. Full recorded results and sensitivity/ablation studies are in [docs/research/EXPERIMENTS.md](docs/research/EXPERIMENTS.md) and [docs/research/reports/](docs/research/reports/).

---

## 6. Screenshots

*Screenshots are not yet checked into the repository.* Run the local frontend (`http://localhost:5173`) to inspect the landing page (`/`), overview (`/overview`), run inspector (`/runs`), and telemetry workspace (`/telemetry`).

---

## 7. Installation & Local Development

### Prerequisites

- **Python:** `>=3.10`
- **Node.js & npm:** Node.js `20+` and npm (for `frontend/`)

### Backend (FastAPI Inference Service)

On Windows (PowerShell):

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -e ".[dev]"
uvicorn satguard.api.app:app --host 127.0.0.1 --port 8000
```

On macOS / Linux:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -e ".[dev]"
uvicorn satguard.api.app:app --host 127.0.0.1 --port 8000
```

OpenAPI docs are served at `http://127.0.0.1:8000/docs`.

### Frontend (React + Vite)

In a separate terminal:

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api/*` requests to `VITE_DEV_PROXY_TARGET` (`http://localhost:8000` by default).

### Docker (Backend API Only)

```bash
docker compose build
docker compose up -d
curl http://localhost:8000/health
```

`docker-compose.yml` mounts `./artifacts:/app/artifacts:ro` and `./data:/app/data:ro`. On a fresh clone without local data/artifacts, `GET /health` reports `available_runs: []`. A containerized frontend service is planned for SatGuard 2.0 Phase 7.

### Tests & Verification

```bash
# Backend (from repository root)
pytest -q

# Frontend (from frontend/)
npm run typecheck
npm test
npm run build
```

---

## 8. Documentation & API Links

Start at the **[Documentation Hub](docs/README.md)** for full navigation, reading orders, and contributor guides:

- [docs/README.md](docs/README.md) — Central documentation index
- [docs/architecture/API_REFERENCE.md](docs/architecture/API_REFERENCE.md) — FastAPI endpoint map (authoritative contracts in `src/satguard/api/app.py` and `schemas.py`)
- [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) — System architecture and component boundaries
- [docs/research/DATASET.md](docs/research/DATASET.md) & [docs/research/EXPERIMENTS.md](docs/research/EXPERIMENTS.md) — Dataset rules, evaluation protocol, and experiment records
- [docs/project/FEATURES.md](docs/project/FEATURES.md) — Technical implementation status
- [docs/project/SATGUARD_2.0_ROADMAP.md](docs/project/SATGUARD_2.0_ROADMAP.md) — SatGuard 2.0 product & UX redesign roadmap
- [AGENTS.md](AGENTS.md) — AI development rules, research integrity, and documentation precedence

---

## 9. Limitations & Roadmap

- **Limitations:** Not flight-qualified or operational software; `IsolationForestBaseline` (`E2`) does not provide per-feature channel evidence; custom uploads are capped (`10 MiB`, `200,000` timesteps) and session-scoped; `RunMetadataResponse` does not yet expose `feature_indices`.
- **Technical & Research Status:** Phases 0–3, streaming replay, interval investigation, React UI parity, and M1/M2 multichannel ablations are complete. M3 cross-feature modeling and Transformer/attention architectures remain deferred.
- **SatGuard 2.0 Product Roadmap:** Phase 1 (Repository Audit & Documentation Consolidation) is complete; next phase is **`feat/demo-mode-onboarding`** (Phase 2) as defined in [docs/project/SATGUARD_2.0_ROADMAP.md](docs/project/SATGUARD_2.0_ROADMAP.md).

---

## 10. Acknowledgements

- **Benchmark Dataset:** NASA SMAP/MSL anomaly detection dataset via [`khundman/telemanom`](https://github.com/khundman/telemanom) (Apache 2.0 License, Caltech/JPL) and [`patrickfleith/nasa-anomaly-detection-dataset-smap-msl`](https://www.kaggle.com/datasets/patrickfleith/nasa-anomaly-detection-dataset-smap-msl).
- **3D Spacecraft Asset:** NASA/JPL-Caltech SMAP `.glb` model (Public Domain under NASA Media Usage Guidelines), used for research illustration without NASA endorsement.
