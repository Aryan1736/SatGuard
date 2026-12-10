# SatGuard

**Research-driven spacecraft telemetry anomaly detection prototype** combining a leakage-safe Python ML pipeline, a FastAPI inference service, and a React + TypeScript monitoring, investigation, and research workspace.

> **Research Prototype Disclaimer:** SatGuard is developed for reproducible ML research and engineering demonstration. It is **not** flight-qualified, **not** suitable for operational or real-time spacecraft monitoring, and anomaly scores indicate unusual temporal behavior rather than diagnosing physical fault root causes.

---

## 1. Problem Statement & Motivation

Spacecraft subsystems generate multivariate, heavily imbalanced time-series telemetry where faults are rare and normal operating modes shift across mission phases. Simple static limits miss subtle temporal or multi-feature anomalies, while naive statistical thresholds can overwhelm operators with false alarms.

SatGuard investigates a focused research question:

> *Can compact, self-supervised time-series models detect anomalous telemetry more effectively than statistical and classical ML baselines on held-out time periods, while maintaining a manageable false-alarm rate?*

---

## 2. Key Capabilities

- **One-Command Docker Setup & Reproducible Demo Mode:** `docker compose up --build` starts both the FastAPI backend and the Nginx-served React frontend, automatically seeding deterministic synthetic telemetry (`synthetic_demo`, `SYN-1`, `seed=42`) so first-time users can run real backend inference immediately without downloading NASA datasets or training models manually.
- **Manifest-Driven, Leakage-Safe Data Pipeline (`src/satguard/data/`):** Validates 2D numeric arrays, enforces chronological `train_fit` / `val` / `test` separation, fits `TelemetryScaler` strictly on `train_fit`, and generates fixed-length sliding windows (`window_length=100`, `stride=10`, `overlap_any` labeling) without crossing split boundaries.
- **Incremental Detector Suite (`src/satguard/models/`, `src/satguard/training/`):** Evaluates statistical baselines (`RobustZScoreBaseline`, `EWMABaseline`), classical ML (`IsolationForestBaseline`), and compact PyTorch models (`ReconstructionAutoencoder`, `ForecastingCNN`) under a unified validation-only thresholding protocol.
- **Artifact-Backed Batch, Streaming Replay, & Investigation (`src/satguard/inference/`):**
  - Reproducible batch scoring (`score_channel_from_run`) with `feature_indices` subset support and contiguous `[start_idx, end_idx]` interval grouping.
  - Chronological streaming replay (`StreamingTelemetrySession`) with provisional vs. finalized interval tracking and end-of-stream parity with batch scoring.
  - Evidence-based interval investigation (`IntervalInvestigationReport`) providing model provenance, ranked per-feature channel contributions where supported (`available=False` for `IsolationForestBaseline`), bounded raw-telemetry context windows, and evaluation-only ground-truth overlap.
- **FastAPI Inference & Research API (`src/satguard/api/`):** Exposes `GET /health`, `GET /demo/scenario`, `GET /runs`, `GET /runs/{run_id}`, `GET /runs/{run_id}/evaluation`, `GET /research/artifacts`, `GET /datasets/smap-msl/channels`, `GET .../telemetry`, `GET .../ground-truth`, `POST /telemetry/upload` (`.npy` / `.csv`), `POST /score`, `POST /investigate`, and stateless `POST /stream/replay`.
- **React + TypeScript Workspace (`frontend/`):** Interactive landing page (`/`), guided Demo Mode (`/demo`), Mission Overview (`/overview`), Run Inspector (`/runs`), Telemetry Analysis (`/telemetry`) with two-run comparison, CSV/JSON export, interval investigation, and chronological replay, plus Research & Models (`/research`).

---

## 3. Architecture Overview

All preprocessing, windowing, scoring, thresholding, and interval post-processing live in the Python backend (`src/satguard/`). In Docker Compose, the Nginx frontend container serves the production React bundle on port `3000` and proxies `/api/*` requests to the `api` container on the internal Compose network (`http://api:8000`).

```mermaid
flowchart LR
    Browser["Browser<br/>(http://localhost:3000)"] --> Frontend["Frontend Container<br/>(Nginx + React/Vite · :3000)"]
    Frontend -->|"/api/* proxy -> http://api:8000/*"| API["Backend Container<br/>(FastAPI + Uvicorn · :8000)"]
    API <--> Artifacts["Persistent Volume<br/>(satguard_artifacts -> /app/artifacts)"]
    API <--> Data["Read-Only Volume<br/>(satguard_data -> /app/data)"]
    Pipeline["Python ML Pipeline<br/>(src/satguard/)"] --> Artifacts
```

### Tech Stack

| Layer | Technologies |
|---|---|
| **ML & Data** | Python `>=3.10` (`3.11` in Docker), NumPy, pandas, scikit-learn, PyTorch (CPU), PyYAML |
| **Inference API** | FastAPI, Uvicorn, python-multipart |
| **Frontend** | React 19, TypeScript 5.7, Vite 6, React Router 7, Three.js (lazy-loaded 3D hero) |
| **Testing & CI** | pytest, httpx; Vitest, Testing Library, jsdom; GitHub Actions |
| **Containerization** | Docker, Docker Compose (FastAPI `api` + Nginx `frontend`) |

---

## 4. Screenshots & Media Checklist

*Screenshots and demo recordings are not yet checked into the repository.* After starting the stack, capture and add the following assets if desired:

- [ ] `docs/assets/landing-page.png` — Landing page (`/`) with 3D SMAP hero and **Try Demo** CTA
- [ ] `docs/assets/demo-mode.png` — Guided Demo Mode (`/demo`) showing synthetic provenance badge, timeline chart, and interval investigation
- [ ] `docs/assets/telemetry-analysis.png` — Telemetry Analysis (`/telemetry`) with detected intervals and channel evidence
- [ ] `docs/assets/research-models.png` — Research & Models (`/research`) leaderboard, sensitivity, and ablation views

---

## 5. Quick Start (Docker Compose)

Docker Compose is the primary supported way to run SatGuard on a clean machine.

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) with Docker Compose v2 (`docker compose version`)
- At least `4 GB` RAM allocated to Docker (for building the CPU PyTorch backend and Node frontend)

### One-Command Launch

```bash
git clone <repository-url>
cd SatGuard
docker compose up --build
```

Optional Windows PowerShell helper (runs `docker compose up --build -d` after verifying Docker is running):

```powershell
.\scripts\start-satguard.ps1
```

### Expected First-Start Behavior

1. Docker builds the `api` image (Python 3.11 + CPU-only PyTorch + `satguard`) and pre-seeds `/app/artifacts/runs/synthetic_demo`.
2. Docker builds the `frontend` image (Node 20 production Vite build served by Nginx 1.27).
3. The `api` container starts via `scripts/docker-entrypoint.sh`, ensures `synthetic_demo` exists under `SATGUARD_RUNS_ROOT`, and becomes healthy at `GET /health`.
4. The `frontend` container waits for `api` health and starts serving the application.

### Local URLs & Health Checks

- **Application UI:** `http://localhost:3000`
- **Guided Demo Mode:** `http://localhost:3000/demo`
- **API Health Check:** `http://localhost:8000/health` (or via frontend proxy at `http://localhost:3000/api/health`)
- **OpenAPI Docs:** `http://localhost:8000/docs`

Check running container health:

```bash
docker compose ps
```

### Stopping Services & Resetting Demo Data

- **Stop containers (keeps persistent artifact volume):**
  ```bash
  docker compose down
  ```
- **Stop containers and reset all demo/artifact volumes:**
  ```bash
  docker compose down -v
  ```

### Configuration & Persistent Storage

- Copy `.env.example` to `.env` to customize ports (`SATGUARD_FRONTEND_PORT`, `SATGUARD_API_PORT`), CORS origins (`SATGUARD_CORS_ORIGINS`), or volume mounts (`SATGUARD_ARTIFACTS_VOLUME`, `SATGUARD_DATA_VOLUME`).
- By default, Docker stores generated runs and demo artifacts in the named volume `satguard_artifacts` (mounted at `/app/artifacts` in the `api` container) so empty host directories never overwrite seeded demo artifacts.
- To use local host directories (for example, after running NASA SMAP/MSL training locally), set `SATGUARD_ARTIFACTS_VOLUME=./artifacts` and `SATGUARD_DATA_VOLUME=./data` in `.env`.

### Troubleshooting

- **Port conflict (`3000` or `8000` already in use):** Create `.env` from `.env.example` and set `SATGUARD_FRONTEND_PORT=3001` or `SATGUARD_API_PORT=8001`.
- **Docker build runs out of memory or disk space:** Increase Docker Desktop memory to at least `4 GB` and prune unused build cache with `docker builder prune`.
- **Backend stays `unhealthy` on startup:** Check logs with `docker compose logs api`. Ensure the `SATGUARD_ARTIFACTS_VOLUME` target is writable by the container user (`satguard`) when using a custom host bind mount.
- **Demo Mode shows unavailable:** Confirm `GET http://localhost:8000/health` lists `synthetic_demo` under `available_runs`. If using a custom host volume, run `docker compose down -v && docker compose up --build` or regenerate manually with the command in Section 6.

---

## 6. Demo Mode & Reproducible Synthetic Fixture

Demo Mode (`/demo`) executes **real backend inference** (`POST /score` and `POST /investigate`) rather than browser-side mock scoring:

- **When NASA SMAP artifacts and raw files are present:** `GET /demo/scenario` prefers channel `P-1` from `e4_forecasting_cnn_smap52`, `e1_robust_zscore_smap52`, or `e3_reconstruction_autoencoder_smap52` (`provenance="nasa_smap_benchmark"`).
- **On a clean checkout (default Docker setup):** `GET /demo/scenario` resolves the deterministic `synthetic_demo` run (`SYN-1`, `RobustZScoreBaseline`, `seed=42`, `is_synthetic=True`, `provenance="synthetic_demo"`).
- **Clear labeling:** The UI and API visibly label synthetic telemetry and ground-truth intervals as **Synthetic / Simulated Demo Data (Not NASA Benchmark)** and never present synthetic results as NASA benchmark performance.

To regenerate the synthetic demo artifact manually in a local Python environment:

```bash
python -m satguard.training.experiment \
  --config configs/phase1_baseline.yaml \
  --synthetic \
  --output-dir artifacts/runs/synthetic_demo
```

---

## 7. Supported Datasets & Models

### NASA SMAP / MSL Benchmark

SatGuard evaluates against the public **NASA SMAP (Soil Moisture Active Passive) and MSL (Mars Science Laboratory)** benchmark associated with `khundman/telemanom` (Apache 2.0 License, Caltech/JPL copyright):

- **Raw structure:** `82` train/test `.npy` channel pairs (`54` SMAP with `25` features, `28` MSL with `55` features; column `0` is continuous telemetry and columns `1..D-1` are binary `{0.0, 1.0}` command/status flags) plus `labeled_anomalies.csv`. Sampling cadence is `unknown`.
- **Manifest exclusions (`data/processed/smap_msl_manifest.json`):** `P-2` (duplicate conflicting label rows), `T-10` (missing label row), plus `D-12` and `T-9` for `window_length=100` runs (`val_len < 100`), yielding **`52` eligible SMAP channels** (`419,699` test timesteps, `66` events) and **`26` eligible MSL channels** (`72,633` test timesteps, `34` events).

See [docs/research/DATASET.md](docs/research/DATASET.md) for dataset setup and provenance rules.

### Implemented Detectors

| Stage | Model | Key Characteristics |
|---|---|---|
| `E1` | `RobustZScoreBaseline` | Training median/MAD scaling with causal rolling window (`20`) and per-feature contributions |
| `E1-EWMA` | `EWMABaseline` | Causal exponentially weighted moving average (`alpha=0.2`) residual with per-feature contributions |
| `E2` | `IsolationForestBaseline` | Window summary features (`mean`, `std`, `min`, `max`, `delta`); no per-feature channel evidence |
| `E3` | `ReconstructionAutoencoder` | Compact MLP autoencoder (`MSELoss`, `Adam`, CPU-compatible) with per-feature error contributions |
| `E4` | `ForecastingCNN` | Compact two-layer causal 1D CNN forecaster (`horizon=1`) with per-feature error contributions |

---

## 8. Research Integrity & Evaluation Methodology

- **Chronological split:** `80%` `train_fit`, `20%` `val` tail from `train/`, `test/` held out untouched; `TelemetryScaler` fits on `train_fit` only.
- **Validation-only thresholding:** Alert thresholds are selected on `val` (`quantile=0.99` primary rule) without peeking at `test` labels.
- **Metrics:** Point-wise precision/recall/F1, false-alarm rate (`FAR`) and FP steps per 1,000, event-level recall/precision, false-alarm events per 1,000 steps, and mean detection delay. Full recorded results are in [docs/research/EXPERIMENTS.md](docs/research/EXPERIMENTS.md) and [docs/research/reports/](docs/research/reports/).

---

## 9. Local Development & Contributing

For local development outside Docker (requires Python `>=3.10` and Node.js `20+`):

```powershell
# Backend (Windows PowerShell)
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
uvicorn satguard.api.app:app --host 127.0.0.1 --port 8000
```

```bash
# Frontend (in a separate terminal)
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Run verification checks:

```bash
# Backend
pytest -q

# Frontend (from frontend/)
npm run typecheck
npm test
npm run build
```

See [docs/getting-started/DEVELOPMENT.md](docs/getting-started/DEVELOPMENT.md) for branching, commit, and testing conventions.

---

## 10. Documentation Links

- [docs/README.md](docs/README.md) — Central documentation index
- [docs/getting-started/DEVELOPMENT.md](docs/getting-started/DEVELOPMENT.md) — Local development workflow and quality gates
- [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) — System architecture and component boundaries
- [docs/architecture/API_REFERENCE.md](docs/architecture/API_REFERENCE.md) — FastAPI endpoint map (authoritative contracts in `src/satguard/api/app.py` and `schemas.py`)
- [docs/research/DATASET.md](docs/research/DATASET.md) & [docs/research/EXPERIMENTS.md](docs/research/EXPERIMENTS.md) — Dataset rules, evaluation protocol, and experiment records
- [docs/project/FEATURES.md](docs/project/FEATURES.md) — Technical implementation status
- [docs/project/SATGUARD_2.0_ROADMAP.md](docs/project/SATGUARD_2.0_ROADMAP.md) — SatGuard 2.0 product & UX redesign roadmap
- [AGENTS.md](AGENTS.md) — AI development rules, research integrity, and documentation precedence

---

## 11. Known Limitations

- Not flight-qualified or operational spacecraft monitoring software; anomaly scores do not diagnose physical fault root causes.
- `IsolationForestBaseline` (`E2`) does not provide per-feature channel evidence (`available=False`).
- Custom uploads are capped at `10 MiB` and `200,000` timesteps and are not persisted across requests.
- `synthetic_demo` is a small 3-channel deterministic fixture (`seed=42`, `500` train / `500` test timesteps) designed for reproducible CPU demonstration, not benchmark evaluation.
- M3 cross-feature modeling and Transformer/attention architectures remain deferred.

---

## 12. Acknowledgements

- **Benchmark Dataset:** NASA SMAP/MSL anomaly detection dataset via [`khundman/telemanom`](https://github.com/khundman/telemanom) (Apache 2.0 License, Caltech/JPL) and [`patrickfleith/nasa-anomaly-detection-dataset-smap-msl`](https://www.kaggle.com/datasets/patrickfleith/nasa-anomaly-detection-dataset-smap-msl).
- **3D Spacecraft Asset:** NASA/JPL-Caltech SMAP `.glb` model (Public Domain under NASA Media Usage Guidelines), used for research illustration without NASA endorsement.
