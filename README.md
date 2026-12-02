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

## Documentation

- [AGENTS.md](AGENTS.md) — AI development rules, scope boundaries, and research-integrity requirements
- [PROJECT_PLAN.md](PROJECT_PLAN.md) — research question, scope, and milestone plan
- [FEATURES.md](FEATURES.md) — feature checklist, acceptance criteria, and current status
- [DATASET.md](DATASET.md) — NASA SMAP/MSL dataset feasibility, rules, and verification status
- [EXPERIMENTS.md](EXPERIMENTS.md) — experiment protocol, metrics, and run records
- [ARCHITECTURE.md](ARCHITECTURE.md) — system architecture and component boundaries
- [DEVELOPMENT.md](DEVELOPMENT.md) — Git workflow and testing conventions
