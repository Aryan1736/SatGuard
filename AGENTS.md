# AGENTS.md — SatGuard AI Development Instructions

## 1. Project Identity

**SatGuard** is a research-driven AI engineering prototype for spacecraft telemetry anomaly detection. It learns normal temporal patterns from public NASA SMAP/MSL telemetry, compares statistical, classical ML, and compact PyTorch detectors, and surfaces interval-level detections and channel evidence through a FastAPI service and React + TypeScript workspace.

SatGuard is **not** flight-qualified, **not** suitable for operational or real-time spacecraft monitoring, and anomaly scores do **not** diagnose physical fault root causes.

---

## 2. Documentation Map & Precedence

- **Root entry points:** [README.md](README.md) (project overview) and `AGENTS.md` (mandatory agent rules).
- **Documentation hub:** [docs/README.md](docs/README.md).
- **Getting started:** [docs/getting-started/DEVELOPMENT.md](docs/getting-started/DEVELOPMENT.md)
- **Architecture & API:** [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md), [docs/architecture/API_REFERENCE.md](docs/architecture/API_REFERENCE.md)
- **Research & dataset:** [docs/research/DATASET.md](docs/research/DATASET.md), [docs/research/EXPERIMENTS.md](docs/research/EXPERIMENTS.md), [docs/research/reports/](docs/research/reports/)
- **Design & product:** [docs/design/DESIGN.md](docs/design/DESIGN.md), [docs/design/PRODUCT_VISION.md](docs/design/PRODUCT_VISION.md), [docs/design/USER_WORKFLOWS.md](docs/design/USER_WORKFLOWS.md), [docs/design/FRONTEND_GUIDELINES.md](docs/design/FRONTEND_GUIDELINES.md)
- **Project tracking:** [docs/project/FEATURES.md](docs/project/FEATURES.md), [docs/project/PROJECT_PLAN.md](docs/project/PROJECT_PLAN.md), [docs/project/SATGUARD_2.0_ROADMAP.md](docs/project/SATGUARD_2.0_ROADMAP.md), [docs/project/REPOSITORY_AUDIT.md](docs/project/REPOSITORY_AUDIT.md)
- **Agent playbook:** [docs/development/ANTIGRAVITY_PLAYBOOK.md](docs/development/ANTIGRAVITY_PLAYBOOK.md)

### Precedence Rules

1. **`AGENTS.md` mandatory restrictions and research-integrity rules** always take highest precedence.
2. **Root/technical specifications** govern ML, data, evaluation, backend architecture, and design tokens:
   - `docs/project/FEATURES.md` — technical feature scope, acceptance criteria, and implementation status.
   - `docs/research/DATASET.md` — dataset provenance, manifest schema, split/preprocessing rules, and exclusions.
   - `docs/research/EXPERIMENTS.md` — experiment design (`E0`–`E4`), evaluation protocol, metrics, and recorded outcomes.
   - `docs/architecture/ARCHITECTURE.md` — component boundaries, data flow, and repository layout.
   - `docs/getting-started/DEVELOPMENT.md` — branching, testing, and workflow conventions.
   - `docs/design/DESIGN.md` — authoritative visual design tokens and accessibility rules.
   - `docs/project/PROJECT_PLAN.md` — overarching project vision and milestones.
3. **SatGuard 2.0 product docs** (`PRODUCT_VISION.md`, `SATGUARD_2.0_ROADMAP.md`, `USER_WORKFLOWS.md`, `FRONTEND_GUIDELINES.md`, `ANTIGRAVITY_PLAYBOOK.md`) govern the SatGuard 2.0 product direction and UI redesign sequence. Do not merge `FEATURES.md` (technical status) with `SATGUARD_2.0_ROADMAP.md` (product redesign status).
4. **Live code authority:** `src/satguard/api/app.py` and `src/satguard/api/schemas.py` are authoritative for API contracts (`API_REFERENCE.md` is a navigation map only).

If a task conflicts with these documents, **stop before implementing**, explain the conflict, cite the relevant document, and request clarification.

---

## 3. Technical Stack & Boundaries

- **Backend & ML:** Python `>=3.10`, NumPy, pandas, scikit-learn, PyTorch (CPU-compatible), PyYAML, FastAPI, Uvicorn, python-multipart, pytest, httpx.
- **Frontend:** React 19, TypeScript 5.7, Vite 6, React Router 7, Three.js, Vitest, Testing Library, jsdom.
- **Boundaries:** Keep data ingestion/validation, preprocessing, models, training, evaluation, inference, API, and frontend presentation cleanly separated. Do not introduce Transformers, new frameworks, or new dependencies without explicit approval.

---

## 4. Mandatory Development Restrictions

- Implement **only** what is explicitly requested, one feature or task at a time.
- Do **not** implement unrequested features or begin deferred research tracks (e.g., M3, Transformers, persistent WebSocket sessions) without explicit approval.
- Do **not** create Git branches, commit, push, merge, or install dependencies unless explicitly requested.
- Do **not** make unrelated refactoring changes or rewrite the frontend from scratch.
- Do **not** commit credentials, secrets, raw datasets (`data/`), or generated model artifacts (`artifacts/`) unless explicitly approved.

---

## 5. Research Integrity & Inference Rules

- **Data integrity:** Keep `data/raw/` immutable; never modify original labels; never silently discard channels or samples.
- **Prevent data leakage:** Never randomly split overlapping time-series windows; use chronological or benchmark splits; fit `TelemetryScaler` and models on training data only; tune thresholds on validation data only; never use test data for model or threshold selection; never let future observations influence past predictions.
- **Consistent inference:** Keep training and inference preprocessing, windowing, and scoring identical; persist required configuration and preprocessing metadata with model artifacts.
- **Honest reporting:** Never fabricate metrics, detections, or test results. Distinguish ground-truth labels from model detections. Never claim fault root-cause diagnosis or operational flight readiness. Label synthetic/demo data visibly.

---

## 6. Testing & Documentation Maintenance

Before reporting any task complete:
1. Run relevant backend tests (`pytest -q`) and/or frontend checks (`npm run typecheck`, `npm test`, `npm run build`), plus browser QA for UI changes.
2. Report exact commands run, actual outcomes, skipped checks, and known limitations.
3. Update `docs/project/FEATURES.md` (technical features), `docs/project/SATGUARD_2.0_ROADMAP.md` (product phases), `docs/research/EXPERIMENTS.md` (experiments), or `docs/architecture/API_REFERENCE.md` (endpoints) only after verification.

---

## 7. Current Project Status

- **Implemented technical capabilities:** Phases 0–3 (dataset feasibility & manifest, `E1`/`E1-EWMA`/`E2`/`E3`/`E4` models and evaluations, batch inference, FastAPI service, React workspace), `StreamingTelemetrySession` + `POST /stream/replay`, `IntervalInvestigationReport` + `POST /investigate`, M1/M2 multichannel ablations, React UI parity (upload, comparison, CSV/JSON export, multi-feature plotting, run filtering), and React investigation/replay UI (`IntervalInvestigationPanel`, `StreamReplayPlayer`).
- **SatGuard 2.0 roadmap status:** All 7 phases (`docs/project/SATGUARD_2.0_ROADMAP.md`) are **Complete** on `main` (Phase 1 audit & docs, Phase 2 Demo Mode & onboarding `/demo`, Phase 3 unified `AppShell` & `DESIGN.md` tokens, Phase 4 decomposed `/telemetry` workflow & `feature_indices` upload alignment, Phase 5 `AnalysisSummary` & investigation UI, Phase 6 `/research` dashboard & read-only research APIs, Phase 7 full-stack Docker Compose + Nginx + CI).
- **Explicitly deferred:** M3 cross-feature modeling, Transformer/attention architectures, and server-side persistent streaming sessions.
