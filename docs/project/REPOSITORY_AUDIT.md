# SatGuard 2.0 — Repository Audit (Phase 1 — Historical Snapshot)

> **Historical Snapshot:** This audit records the verified repository state at the end of SatGuard 2.0 Phase 1 (prior to Phases 2–7). The frontend, API, and Docker gaps identified below (`TelemetryPage` decomposition, `AppShell` unification, `RunMetadataResponse.feature_indices`, Demo Mode, Research Dashboard, and full-stack Docker Compose) were subsequently resolved in [`SATGUARD_2.0_ROADMAP.md`](SATGUARD_2.0_ROADMAP.md) Phases 2–7.

**Audit Scope:** Documentation-and-repository audit only. No application source code, ML pipeline, dataset, experiment configuration, or UI behavior was modified.

Throughout this report, **Verified Facts** are established directly from repository files (`src/satguard/`, `frontend/`, `Dockerfile`, `docker-compose.yml`, `pyproject.toml`, and Markdown specifications), and **Recommendations** are clearly separated as proposed next steps.

---

## 1. Actual Repository Structure

### Verified Facts

```text
SatGuard/
├── AGENTS.md                       # AI development rules, research-integrity constraints, doc precedence
├── README.md                       # GitHub project landing page & setup guide
├── Dockerfile                      # CPU-only FastAPI backend container image
├── docker-compose.yml              # Single-service Compose config (`api` on :8000)
├── pyproject.toml                  # Python >=3.10 package metadata & dependencies
├── configs/                        # 14 YAML configs (SMAP, MSL, sensitivity, leaderboard, ablation)
├── data/                           # Raw SMAP/MSL & processed manifest (gitignored)
│   └── processed/smap_msl_manifest.json
├── artifacts/                      # Saved experiment runs & leaderboards (gitignored)
├── docs/                           # Consolidated documentation hub
│   ├── README.md                   # Central documentation index & reading orders
│   ├── getting-started/            # DEVELOPMENT.md
│   ├── architecture/               # ARCHITECTURE.md, API_REFERENCE.md
│   ├── research/                   # DATASET.md, EXPERIMENTS.md, reports/ (5 reports)
│   ├── design/                     # DESIGN.md, PRODUCT_VISION.md, USER_WORKFLOWS.md, FRONTEND_GUIDELINES.md
│   ├── project/                    # FEATURES.md, PROJECT_PLAN.md, SATGUARD_2.0_ROADMAP.md, REPOSITORY_AUDIT.md
│   └── development/                # ANTIGRAVITY_PLAYBOOK.md, CONTRIBUTING.md
├── src/satguard/                   # Core Python package
│   ├── api/                        # app.py, schemas.py
│   ├── data/                       # ingest.py, validate.py, manifest.py, preprocess.py, windows.py, upload.py
│   ├── evaluation/                 # metrics.py, threshold.py
│   ├── inference/                  # artifacts.py, intervals.py, batch.py, streaming.py, investigation.py
│   ├── models/                     # baselines.py, autoencoder.py, forecasting.py
│   └── training/                   # experiment.py, leaderboard.py, sensitivity.py, ablation.py
├── frontend/                       # React 19 + TypeScript 5.7 + Vite 6 application (39 Vitest tests)
│   ├── public/models/smap.glb      # NASA/JPL-Caltech SMAP 3D model
│   └── src/
│       ├── api/                    # client.ts, types.ts, client.test.ts
│       ├── components/             # landing/, layout/, runs/, status/, telemetry/
│       ├── config/                 # env.ts
│       ├── hooks/                  # useHealthStatus.ts, useRunsMetadata.ts
│       ├── pages/                  # LandingPage, OverviewPage, RunsPage, TelemetryPage, NotFoundPage
│       ├── styles/                 # tokens.css, global.css, landing.css, overview.css, runs.css, telemetry.css
│       ├── test/                   # setup.ts
│       └── utils/                  # exportIntervals.ts, exportIntervals.test.ts
└── tests/                          # 17 pytest test modules (126 passed, 2 skipped)
```

---

## 2. Existing Frontend Routes and Responsibilities

### Verified Facts

Routes are registered in [`frontend/src/App.tsx`](../../frontend/src/App.tsx):

| Route | Component | Shell / Wrapper | Current Responsibilities |
|---|---|---|---|
| `/` | `LandingPage` | `ts-landing-root` + `StarfieldCanvas` + `LandingNavbar` (`mode="landing"`) + `SiteFooter` | Editorial landing page: hero with lazy-loaded 3D SMAP model (`SpacecraftHero` -> `SmapModelCanvas` + SVG fallback), workflow primer, `E1`–`E4` model summary, SMAP/MSL scope, visual epistemology key, and non-operational disclaimer. |
| `/overview` | `OverviewPage` | `ts-landing-root` + `StarfieldCanvas` + `LandingNavbar` (`mode="workspace"`) + `SiteFooter` | Displays API reachability, service/version, `runs_root` status, discovered run count, `DiscoveredRunsCard`, `ApiHealthCard`, a hardcoded `"Active Backend Endpoints"` list, and research-integrity note. |
| `/runs` | `RunsPage` | `ts-landing-root` + `StarfieldCanvas` + `LandingNavbar` (`mode="workspace"`) + `SiteFooter` | Run selector (`?run=`), `RunFilterControls`, run metadata (`GET /runs/{run_id}`), window/threshold config, `EvaluationSummaryCard`, and searchable channel chips linking to `/telemetry?run=...&channel=...`. |
| `/telemetry` | `TelemetryPage` | `ts-landing-root` + `StarfieldCanvas` + `LandingNavbar` (`mode="workspace"`) + `SiteFooter` | Monolithic analysis workspace: `Single` vs `Compare` mode (`?run=`, `?runB=`, `?channel=`), dataset vs `.npy`/`.csv` upload source, channel/feature selection, `POST /score` execution, `ScoreTimelineChart`, `IntervalsTableCard` (with CSV/JSON export), `RunComparisonView`, `IntervalInvestigationPanel` (`POST /investigate`), and `StreamReplayPlayer` (`POST /stream/replay`). |
| `*` | `NotFoundPage` | `AppShell` | 404 fallback with a `"Return to Overview"` link pointing to `/`. |

---

## 3. Existing Frontend Component Architecture

### Verified Facts

- **Dependencies (`frontend/package.json`):**
  - Runtime: `react` (`^19.0.0`), `react-dom` (`^19.0.0`), `react-router-dom` (`^7.4.0`), `three` (`^0.187.0`), `@types/three` (`^0.187.0`). No UI component library or CSS framework.
  - Dev/Test: `vite` (`^6.2.0`), `typescript` (`~5.7.2`), `vitest` (`^3.0.8`), `@testing-library/react` (`^16.2.0`), `@testing-library/jest-dom` (`^6.6.3`), `jsdom` (`^26.0.0`).
- **API Client & Types (`frontend/src/api/`):**
  - `types.ts` defines TypeScript interfaces matching `src/satguard/api/schemas.py`.
  - `client.ts` (`SatGuardApiClient`) centralizes `fetch` calls with timeout handling, `AbortSignal` support, `ApiError` (`network | timeout | http | invalid_response`), and runtime type-guard validation for all 10 endpoints.
  - `config/env.ts` resolves `VITE_API_BASE_URL` (default `/api`).
- **Hooks (`frontend/src/hooks/`):**
  - `useHealthStatus.ts`: fetches `GET /health` on mount and exposes `status`, `data`, `error`, `checkedAt`, `baseUrl`, `retry`.
  - `useRunsMetadata.ts`: fetches `GET /runs` when `health.status === "ready"` and provides `runsById`, `modelTypes`, `datasets`, and `filterRunIds()`.
- **Components (`frontend/src/components/`):**
  - `landing/`: `LandingNavbar.tsx`, `SiteFooter.tsx`, `SpacecraftHero.tsx`, `SmapModelCanvas.tsx`, `StarfieldCanvas.tsx`.
  - `layout/`: `AppShell.tsx` (151 lines; top bar + left sidebar).
  - `runs/`: `EvaluationSummaryCard.tsx`, `RunFilterControls.tsx`.
  - `status/`: `ApiHealthCard.tsx`, `DiscoveredRunsCard.tsx`.
  - `telemetry/`: `TelemetryUploadPanel.tsx`, `ScoreTimelineChart.tsx` (~394 lines), `IntervalsTableCard.tsx`, `RunComparisonView.tsx`, `IntervalInvestigationPanel.tsx` (~541 lines), `StreamReplayPlayer.tsx` (~465 lines).
- **Styles (`frontend/src/styles/`):**
  - `tokens.css` defines **two parallel token sets**: legacy workspace tokens (`--bg-canvas: #0b0f14`, `--accent-primary: #58a6ff`) and `DESIGN.md` editorial tokens (`--sg-canvas: #050506`, `--sg-primary: #f25c38`).
  - `global.css`, `landing.css`, `overview.css`, `runs.css`, `telemetry.css`.

### Architectural Problems Identified (Verified Facts)

1. **Oversized `TelemetryPage.tsx` (~1,579 lines):** Combines URL query sync, run/channel filtering, dataset loading, file upload handling, single-run scoring, two-run comparison, interval investigation, streaming replay orchestration, abort/generation refs, and full page JSX in one component.
2. **Orphaned `AppShell.tsx`:** `AppShell` is only rendered for the `*` (`NotFoundPage`) route in `App.tsx`. `OverviewPage`, `RunsPage`, and `TelemetryPage` each duplicate the `ts-landing-root` + `StarfieldCanvas` + `LandingNavbar` + `SiteFooter` wrapper and import `landing.css` + `overview.css`.
3. **Animated `StarfieldCanvas` on all pages:** `StarfieldCanvas.tsx` (drawing constellation filaments) is rendered on `/`, `/overview`, `/runs`, and `/telemetry`, even though `DESIGN.md` specifies retiring `ConstellationCanvas` in favor of a static backdrop.
4. **Developer-oriented content on `/overview`:** `OverviewPage.tsx` renders an `"Active Backend Endpoints"` card listing raw FastAPI routes rather than user-facing mission status.
5. **Dual CSS token systems:** `tokens.css` maintains both `--bg-*`/`--accent-primary` and `--sg-*` tokens, creating visual inconsistency between legacy components and editorial landing/overview styles.
6. **Large child components:** `IntervalInvestigationPanel.tsx` (~541 lines) and `StreamReplayPlayer.tsx` (~465 lines) bundle state, data transformation, and presentation.

---

## 4. API Endpoint Inventory

### Verified Facts

All endpoints verified against [`src/satguard/api/app.py`](../../src/satguard/api/app.py) and [`src/satguard/api/schemas.py`](../../src/satguard/api/schemas.py):

| Method & Path | Request / Query | Response Schema | Error / Availability Behavior |
|---|---|---|---|
| `GET /health` | — | `HealthResponse` | Returns `status`, `service`, `version`, `runs_root`, `runs_root_exists`, `available_runs`. |
| `GET /runs` | `model_type?`, `dataset?`, `q?` | `RunsListResponse` | Lists valid runs under `runs_root`; skips corrupt run dirs with warning log. |
| `GET /runs/{run_id}` | Path `run_id` | `RunMetadataResponse` | `400` unsafe ID, `404` missing run, `500` corrupt `run_summary.json`. |
| `GET /datasets/smap-msl/channels` | `included_only` (bool, default `false`) | `DatasetChannelsResponse` | `503` if manifest missing, `500` if manifest unreadable/invalid. |
| `GET /datasets/smap-msl/channels/{channel_id}/telemetry` | Path `channel_id` | `DatasetTelemetryResponse` | Held-out `test` split `.npy`; `400` unsafe ID, `404` missing, `500` invalid array, `503` missing manifest/data dir. |
| `GET /datasets/smap-msl/channels/{channel_id}/ground-truth` | Path `channel_id` | `DatasetGroundTruthResponse` | Returns `available: false` with `reason` for missing/ambiguous/mismatched labels; `503` if manifest/data/labels file missing. |
| `POST /telemetry/upload` | Multipart `file`, optional `run_id` + `channel_id` (paired) | `TelemetryUploadResponse` | `.npy` (`allow_pickle=False`) or `.csv`, non-persisted. `413` > `MAX_UPLOAD_BYTES`, `422` parse/dimension/length mismatch, `404`/`500` artifact issues. |
| `POST /score` | `ScoreRequest` | `ScoreResponse` | Batch scoring without retraining. `400` unsafe ID, `404` missing artifact, `422` invalid payload, `500` corrupt artifact. |
| `POST /investigate` | `InvestigateRequest` | `InvestigateResponse` | Interval investigation reports (`provenance`, `channel_evidence`, `context_window`, `ground_truth_overlap`). `400`/`404`/`422`/`500`. |
| `POST /stream/replay` | `StreamReplayRequest` | `StreamReplayResponse` | Stateless chronological replay via `StreamingTelemetrySession`. `400`/`404`/`422`/`500`. |

---

## 5. Backend/Frontend Integration Overview

### Verified Facts

- All 10 FastAPI endpoints in `src/satguard/api/app.py` have matching TypeScript types in `frontend/src/api/types.ts` and guarded client methods in `frontend/src/api/client.ts`.
- Local development uses Vite's `/api` proxy (`frontend/vite.config.ts`) forwarding to `VITE_DEV_PROXY_TARGET` (`http://localhost:8000` default), while `CORSMiddleware` in `app.py` also allows `http://localhost:5173` and `http://127.0.0.1:5173` by default.
- **Known API/UI feature-subset gap (resolved in Phase 4):** `RunMetadataResponse` (`GET /runs`, `GET /runs/{run_id}`) now exposes optional `feature_indices` and `expected_input_n_features`, and `POST /telemetry/upload` validates uploaded telemetry width using `select_model_features` so M1 `feature_indices` runs match `POST /score`.

---

## 6. Existing Docker and Setup Limitations

### Verified Facts

- `docker-compose.yml` defines **only the `api` service** (`Dockerfile`, port `8000:8000`, read-only `./artifacts:/app/artifacts:ro` and `./data:/app/data:ro` mounts). There is **no frontend Docker service**.
- `artifacts/` and `data/` are gitignored and absent in a fresh clone, and no bundled demo run or sample telemetry dataset is checked into the repository.
- Consequently, running `docker compose up` on a fresh clone starts an API where `GET /health` reports `available_runs: []` and `GET /datasets/smap-msl/channels` returns `503` ("Bundled dataset manifest is unavailable on this server.").
- `SATGUARD_CORS_ORIGINS` defaults to `http://localhost:5173,http://127.0.0.1:5173`; a future containerized frontend on another origin/port will require either reverse-proxy routing or updated `SATGUARD_CORS_ORIGINS`.

### Recommendations

- **Phase 2:** Bundle or reproducibly generate a verified demo scenario + compatible model artifact so Demo Mode works without manual dataset download or training.
- **Phase 7:** Add a `frontend` service to `docker-compose.yml` (with `/api` proxy or CORS config) so `docker compose up --build` starts the full stack.

---

## 7. Documentation Discrepancies

### Verified Facts (Found & Reconciled in Phase 1)

1. **`README.md` (outdated post-Phase-3 notes & missing `/docs` link):** Previously stated "no FastAPI replay endpoints yet", "no FastAPI `/investigate` endpoint yet", and "UI/UX & React Parity Work (Deferred)", and lacked links to `docs/README.md`. **Fixed** in Phase 1.
2. **`AGENTS.md` (outdated status & precedence clarity):** Section 14 previously listed React parity extras and UI/UX work as deferred; Section 5.1 needed explicit precedence between root technical docs and `/docs`. **Fixed** in Phase 1.
3. **`FEATURES.md` (stale Section 5 & summary table):** Previously marked React parity as partial and `U1`–`U4` as `[ ]` not started despite `IntervalInvestigationPanel`, `StreamReplayPlayer`, and `feature_names` propagation already existing in `frontend/src/`. **Fixed** in Phase 1.
4. **`DESIGN.md` vs `docs/FRONTEND_GUIDELINES.md`:** `DESIGN.md` specifies near-black `#050506` + warm orange-red `#F25C38` and retiring `ConstellationCanvas` (implemented as `StarfieldCanvas.tsx`), whereas `docs/FRONTEND_GUIDELINES.md` mentions "Deep navy / near-black foundations. Controlled cyan/blue accents...". **Recommendation:** Align `FRONTEND_GUIDELINES.md` with `DESIGN.md` during Phase 3 (Frontend design system and navigation).
5. **`NotFoundPage.tsx` link label:** Renders `"Return to Overview"` while linking to `"/"` (Home). **Recommendation:** Fix in Phase 3.

---

## 8. Frontend Refactoring Recommendations

*Note: All items below are Recommendations for Phases 3–5; no code changes were made in Phase 1.*

1. **Unify workspace shell (Phase 3):** Replace per-page `ts-landing-root` + `LandingNavbar` + `SiteFooter` duplication on `/overview`, `/runs`, and `/telemetry` with a shared workspace layout (evolving `AppShell` or a unified editorial shell) and remove `StarfieldCanvas` from operational workspace pages.
2. **Consolidate CSS tokens (Phase 3):** Merge the dual token sets in `tokens.css` into one canonical `DESIGN.md`-aligned palette.
3. **Decompose `TelemetryPage.tsx` (Phase 4–5):** Extract custom hooks (`useDatasetChannels`, `useTelemetryScoring`, `useIntervalInvestigation`, `useStreamReplay`) and step-focused subcomponents (`DataSourceSelector`, `AnalysisConfigForm`, `ScoringResultsSection`) so `TelemetryPage.tsx` acts as a thin workflow orchestrator.
4. **Separate beginner defaults from advanced controls (Phase 2 & 4):** Hide `merge_gap_steps`, `min_interval_steps`, `context_before_steps`, `context_after_steps`, and `top_k_channels` behind progressive disclosure on the default analysis path.

---

## 9. Risks and Potential Regressions

- **API contract drift:** Refactoring `TelemetryPage.tsx` or `IntervalInvestigationPanel.tsx` must preserve exact `ScoreRequest`, `InvestigateRequest`, and `StreamReplayRequest` payloads and `ApiError` handling.
- **Abort/race-condition regressions:** `TelemetryPage.tsx` currently uses generation refs (`scoringGenRef`, `investigationGenRef`, `replayGenRef`) and `AbortController`s; extracting hooks must preserve stale-response cancellation.
- **Research-integrity regressions:** UI simplification must never hide the distinction between model detections and ground-truth labels, nor imply fault root-cause diagnosis or operational readiness.
- **`feature_indices` upload validation mismatch:** Until `RunMetadataResponse` and `/telemetry/upload` handle `expected_input_n_features`, M1 `feature_0`-only runs may confuse custom-upload validation.

---

## 10. Recommendations Before Phase 2

1. **Decide Demo Mode artifact & data provenance:** Confirm whether Phase 2 will use a small checked-in synthetic demo artifact/dataset (clearly labeled synthetic) or a reproducibly generated script/artifact for a single channel.
2. **Keep Phase 2 bounded:** Implement Demo Mode and onboarding states without starting the full Phase 3 shell redesign or Phase 4 `TelemetryPage` decomposition simultaneously.
3. **Commit Phase 1 documentation updates:** Review `git diff` across `README.md`, `AGENTS.md`, `FEATURES.md`, `docs/README.md`, and `docs/REPOSITORY_AUDIT.md` before creating `feat/demo-mode-onboarding`.
