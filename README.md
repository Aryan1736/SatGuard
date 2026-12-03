# SatGuard

SatGuard is a research-driven AI engineering prototype for spacecraft telemetry anomaly detection. It is intended for reproducible experimentation and portfolio demonstration, not for operational spacecraft monitoring or fault diagnosis.

## Setup

### Prerequisites

- Python 3.10 or newer

### Create a virtual environment and install dependencies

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

### Run tests

With the virtual environment activated:

```bash
pytest
```

### Run the Streamlit dashboard

With the virtual environment activated and saved experiment runs under `artifacts/runs`:

```bash
streamlit run app/dashboard.py
```

Optional environment variables: `SATGUARD_RUNS_ROOT` (default `artifacts/runs`) and `SATGUARD_DATA_ROOT` (default `data/raw/smap_msl`).

### Run the FastAPI inference API

With the virtual environment activated:

```bash
uvicorn satguard.api.app:app --host 127.0.0.1 --port 8000
```

- **Environment variables:** `SATGUARD_RUNS_ROOT` (default `artifacts/runs`), `SATGUARD_DATA_ROOT` (default `data/raw/smap_msl`), `SATGUARD_MANIFEST_PATH` (default `data/processed/smap_msl_manifest.json`), and `SATGUARD_CORS_ORIGINS` (default `http://localhost:5173,http://127.0.0.1:5173`; credentials disabled).
- **Endpoints:** `GET /health`, `POST /score`, `GET /runs/{run_id}`, `GET /datasets/smap-msl/channels`, `GET /datasets/smap-msl/channels/{channel_id}/telemetry`, and `GET /datasets/smap-msl/channels/{channel_id}/ground-truth`.

### Run the React frontend

Prerequisites: Node.js 20+ and npm.

The React frontend (`frontend/`) provides a responsive mission-control dashboard shell with live `GET /health` status (`/`), run metadata inspection (`/runs` via `GET /runs/{run_id}`), and held-out channel telemetry scoring (`/telemetry` via `GET /datasets/smap-msl/*` and `POST /score`, visually separating model detections from reference ground-truth intervals). The existing Streamlit dashboard (`app/dashboard.py`) remains intact.

1. Start the FastAPI inference service from the repository root (with the Python virtual environment activated):

```bash
uvicorn satguard.api.app:app --reload --port 8000
```

2. Configure and launch the React frontend:

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

- **Default URL:** `http://localhost:5173`
- **Backend URL configuration:** Set `VITE_API_BASE_URL` in `frontend/.env.local` (defaults to `/api`, which Vite proxies to `VITE_DEV_PROXY_TARGET`, defaulting to `http://localhost:8000`, so local development works without CORS configuration). When the backend enables CORS or sits behind a shared origin, you can set `VITE_API_BASE_URL` directly (for example, `http://localhost:8000`).
- **Frontend checks:**

```bash
cd frontend
npm run typecheck
npm test
npm run build
```

### Run with Docker (CPU)

Build and start both the FastAPI inference service and the Streamlit dashboard with Docker Compose (requires a running Docker daemon):

```bash
docker compose build
docker compose up -d
```

- **Ports:** FastAPI inference API on `http://localhost:8000`, Streamlit dashboard on `http://localhost:8501`.
- **Mounts:** `./artifacts` is mounted read-only at `/app/artifacts` (both services), and `./data` is mounted read-only at `/app/data` (dashboard). Raw datasets, `.venv`, and local artifacts are excluded from the image via `.dockerignore`.
- **Environment variables:** `SATGUARD_RUNS_ROOT=/app/artifacts/runs` (API and dashboard) and `SATGUARD_DATA_ROOT=/app/data/raw/smap_msl` (dashboard).
- **Health checks:**
  - API: `curl http://localhost:8000/health` (or `GET /health`)
  - Dashboard: `curl http://localhost:8501/_stcore/health`

Stop the services with:

```bash
docker compose down
```

## Documentation

- [AGENTS.md](AGENTS.md) — AI development rules, scope boundaries, and research-integrity requirements
- [PROJECT_PLAN.md](PROJECT_PLAN.md) — research question, scope, and milestone plan
- [FEATURES.md](FEATURES.md) — feature checklist, acceptance criteria, and current status
- [DATASET.md](DATASET.md) — NASA SMAP/MSL dataset feasibility, rules, and verification status
- [EXPERIMENTS.md](EXPERIMENTS.md) — experiment protocol, metrics, and run records
- [ARCHITECTURE.md](ARCHITECTURE.md) — system architecture and component boundaries
- [DEVELOPMENT.md](DEVELOPMENT.md) — Git workflow and testing conventions
