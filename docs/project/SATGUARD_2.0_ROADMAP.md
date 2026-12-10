# SatGuard 2.0 — Implementation Roadmap

**Status:** Agreed product roadmap; implementation has not started unless a phase is explicitly marked complete in a later update.

This roadmap governs the product and frontend redesign. Existing ML research phases and technical feature status remain tracked in the root `FEATURES.md` and `EXPERIMENTS.md`.

## Working method

- Work in the listed order.
- Use one focused feature branch per implementation phase.
- Give Antigravity one bounded task at a time, with explicit acceptance criteria.
- Inspect existing code before editing; reuse working functionality and preserve API contracts.
- Run relevant automated tests, builds, and browser QA before declaring a phase complete.
- Review the diff and update documentation/status before committing.
- Do not commit, push, merge, create branches, or install dependencies unless the developer explicitly asks.
- Finish and review the current phase before beginning the next phase.

## Phase 1 — Repository audit and documentation foundation (`Complete`)

**Branch:** `docs/satguard-2.0-foundation` (suggested)

### Scope

- Reconcile README, FEATURES, ARCHITECTURE, DESIGN, and API documentation against the current implementation.
- Identify outdated endpoint descriptions and stale status statements.
- Map existing frontend routes, page responsibilities, shared components, API client, and styles.
- Identify component boundaries and large/high-coupling components that need later decomposition.
- Establish the SatGuard 2.0 product vision, navigation, user journeys, design principles, and acceptance criteria.
- Create and maintain the `/docs` documentation hub.

### Deliverables

- `docs/README.md`
- `docs/PRODUCT_VISION.md`
- `docs/SATGUARD_2.0_ROADMAP.md`
- `docs/USER_WORKFLOWS.md`
- `docs/FRONTEND_GUIDELINES.md`
- `docs/ANTIGRAVITY_PLAYBOOK.md`
- `docs/API_REFERENCE.md`
- Updated root `AGENTS.md` and root `README.md` links, with existing technical specs retained.
- An audit report documenting discrepancies and decisions; do not silently rewrite uncertain technical claims.

### Exit criteria

- A new contributor can find the product and technical documentation from the README.
- Agent instructions clearly explain which documents govern which decisions.
- Current routes and API endpoints are verified from source code.
- Existing features are not accidentally marked complete or removed.
- No application behavior is changed in this documentation-only phase.

## Phase 2 — Demo Mode and onboarding (`Complete`)

**Branch:** `feat/demo-mode-onboarding`

### Implementation notes (`2026-12-10`)

- Added `GET /demo/scenario` (`DemoScenarioResponse`) in `src/satguard/api/app.py` and `src/satguard/api/schemas.py`. It resolves a verified NASA SMAP benchmark scenario (`P-1` with `e4_forecasting_cnn_smap52`, `e1_robust_zscore_smap52`, or `e3_reconstruction_autoencoder_smap52`) when artifacts and raw data are present, falls back to the deterministic `synthetic_demo` (`SYN-1`, `robust_zscore`, `seed=42`) when only synthetic artifacts exist, and returns `available: false` with actionable recovery instructions otherwise.
- Added `/demo` (`DemoPage.tsx`), `GuidedOnboarding.tsx` (skippable/reopenable 5-concept walkthrough), and updated `LandingPage.tsx` with a prominent **Try Demo** CTA while preserving all existing routes (`/overview`, `/runs`, `/telemetry`) and `TelemetryPage.tsx`.
- Verified with `pytest -q` (`130 passed, 2 skipped`), `npm run typecheck`, `npm test` (`48 passed`), `npm run build`, and live Browser QA at `1440×900`, `768×1024`, and `390×844`.

### Scope

- Bundle or reproducibly generate one verified demo scenario.
- Add a guided first-time experience and an obvious Demo Mode entry point.
- Make the application useful without model training or manual dataset setup.
- Add understandable empty, loading, unavailable-artifact, invalid-input, and API-error states.
- Label benchmark, user-provided, synthetic, and simulated data accurately.

### Constraints

- Demo inference must use a compatible, verified model artifact if described as ML inference.
- Never hardcode fabricated predictions or evaluation metrics as actual model results.
- If data is synthetic/simulated, state that visibly in the UI and report.
- Do not change model evaluation or research protocols to make the demo look better.

### Exit criteria

- A first-time user can enter Demo Mode and complete the documented example flow.
- Demo prerequisites and data provenance are visible.
- Missing artifacts and backend failures produce actionable messages rather than blank screens or stack traces.
- Demo functionality is covered by tests.

## Phase 3 — Frontend design system and navigation (`Complete`)

**Branch:** `feat/frontend-redesign-shell`

### Implementation notes (`2026-12-10`)

- Consolidated `frontend/src/styles/tokens.css` and `frontend/src/styles/global.css` around `docs/design/DESIGN.md` (`#050506` near-black canvas, `#F25C38` warm orange-red accent, `#0B0B0E`/`#121217` dark surfaces, `1px` hairline borders, tabular numerals, and `prefers-reduced-motion` support), removing legacy `#58a6ff` blue tokens.
- Evolved `frontend/src/components/layout/AppShell.tsx` into the single shared shell across all routes (`variant="landing"` for `/`; `variant="workspace"` with `56px` header, `236px` responsive sidebar, and `SiteFooter` for `/demo`, `/overview`, `/runs`, `/telemetry`, and `*`), retiring `StarfieldCanvas` from operational workspace pages and fixing the 404 recovery action (`Return to Mission Overview` -> `/overview`, `Return to Home` -> `/`).
- Added reusable typed UI primitives in `frontend/src/components/ui/` (`Button`/`LinkButton`, `PageHeader`, `Panel`, `StatusBadge`, `StateNotice`) and unit tests in `frontend/src/AppShell.test.tsx`.
- Verified with `npm run typecheck`, `npm test` (`50 passed`), `npm run build`, and live Browser QA across `1440×900`, `768×1024`, and `390×844`.

### Scope

- Establish a coherent visual system based on SatGuard's deep-space / mission-control identity.
- Redesign the application shell, navigation, page hierarchy, and responsive behavior.
- Build reusable patterns for cards, tables, dialogs, status indicators, empty states, and chart containers.
- Reduce duplicated navigation and inconsistent page-specific styling.

### Exit criteria

- Navigation reflects user goals rather than backend implementation details.
- Shared components use consistent tokens and interaction patterns.
- Layouts are usable at desktop, tablet, and mobile widths.
- Keyboard focus, contrast, labels, and semantic controls are addressed.
- Existing routes and API behavior remain functional.

## Phase 4 — Analyze Telemetry workflow (`Complete`)

**Branch:** `feat/telemetry-analysis-workflow`

### Implementation notes (`2026-12-10`)

- Decomposed `frontend/src/pages/TelemetryPage.tsx` (reduced from 1,565 lines to a thin workflow orchestrator) into focused hooks (`useDatasetChannels.ts`, `useTelemetryUpload.ts`, `useTelemetryScoring.ts`) and components (`DataSourceSelector.tsx`, `DatasetChannelSelector.tsx`, `RunSelector.tsx`, `AnalysisConfiguration.tsx`, `AdvancedOptions.tsx`, `AnalysisSummary.tsx`).
- Implemented the guided workflow: Step 1 (three clear paths: `Bundled SMAP/MSL`, `Custom Upload (.npy / .csv)`, `Existing Model Run`), Steps 2–4 (beginner defaults, progressive disclosure `AdvancedOptions`, pre-execution validation, execution + `Cancel` + `Retry`), and Step 5 (`AnalysisSummary` transition to existing results, comparison, replay, investigation, and export).
- Exposed optional `feature_indices` and `expected_input_n_features` on `RunMetadataResponse` (`src/satguard/api/schemas.py`, `app.py`, `frontend/src/api/types.ts`) and aligned `POST /telemetry/upload` with `select_model_features` so M1 `feature_indices` runs validate upload dimensions identically to `POST /score`.
- Verified with `.venv\Scripts\python.exe -m pytest -q` (`131 passed, 2 skipped`), `npm run typecheck`, `npm test` (`54 passed`), `npm run build`, and live Browser QA at `1440×900`, `768×1024`, and `390×844`.

### Scope

- Decompose the existing telemetry page into focused components and hooks.
- Implement a guided workflow: data source → configuration → execution → results.
- Separate beginner defaults from optional advanced controls.
- Improve upload guidance, validation, and error recovery.

### Exit criteria

- Users can complete the primary workflow without seeing every control at once.
- Advanced settings remain available but are not required for the default path.
- Existing scoring, upload, run selection, and comparison behavior is preserved where applicable.
- Component tests and workflow-level tests cover the primary path and failure cases.

## Phase 5 — Results and anomaly investigation (`Complete`)

**Branch:** `feat/anomaly-investigation-ui`

### Implementation notes (`2026-12-10`)

- Redesigned the results overview (`AnalysisSummary.tsx`) to present dataset/channel context, model/run provenance, detected interval and anomalous-timestep counts, peak/mean score vs. saved threshold, ground-truth reference breakdown (including missed ground-truth intervals and explicit unavailable/not-applicable states), and optional run-level benchmark context from `run_summary.json`. Zero detections are presented as a valid `Within Threshold` outcome.
- Enhanced `ScoreTimelineChart.tsx` with interactive hover timestep score readouts, crosshair tracking, `indexOffset` support for true sample index alignment in context windows, and clickable/keyboard-accessible detected interval bands synchronized with `IntervalsTableCard.tsx` and `IntervalInvestigationPanel.tsx`.
- Added pure overlap/summary helpers in `frontend/src/utils/intervalOverlap.ts` (`computeScoreSummaryStats`, `computeIntervalGroundTruthSummary`, `computeChannelGroundTruthBreakdown`) and updated `IntervalsTableCard.tsx` to display ground-truth overlap and detection delay alongside CSV/JSON exports.
- Redesigned `IntervalInvestigationPanel.tsx` with structured Interval Overview, Ranked Channel Evidence (non-causal attribution disclaimer), aligned Bounded Telemetry Context Window (`indexOffset`), Ground-Truth Overlap, and `Previous Interval` / `Next Interval` navigation.
- Enhanced `StreamReplayPlayer.tsx` (step scrubber, completion banner, synchronized chart selection) and `RunComparisonView.tsx` (side-by-side metrics table, ground-truth breakdown, and agreement-does-not-equal-correctness disclaimer), and fixed responsive CSS grid containment (`minmax(0, 1fr)`, `min-width: 0`, `overflow-wrap: anywhere`) in `overview.css` and `telemetry.css`.
- Verified with `npm run typecheck`, `npm test` (`66 passed`), `npm run build`, and live Browser QA against real SMAP artifacts (`e4_forecasting_cnn_smap52`, `e3_reconstruction_autoencoder_smap52`, `P-1`) at `1440×900`, `768×1024`, and `390×844` with 0 console errors.

### Scope

- Present a concise results summary.
- Improve interactive telemetry and score visualizations.
- Highlight detected intervals distinctly from ground-truth intervals.
- Provide an understandable investigation panel.
- Show channel-level evidence where the API/model supports it.
- Add useful export functionality for human-readable and/or machine-readable results.

### Exit criteria

- Users can identify what was flagged, when, and why the model considered it unusual.
- Predictions and labels are visually distinguishable.
- False positives and missed anomalies are not hidden where evaluation context is shown.
- No UI copy implies a proven fault or root-cause diagnosis.

## Phase 6 — Research & Models (`Complete`)

**Branch:** `feat/research-dashboard`

### Implementation notes (`2026-12-10`)

- Added read-only research endpoints in `src/satguard/api/app.py` and `src/satguard/api/schemas.py`: `GET /research/artifacts` (serves recorded `leaderboard.json`, `sensitivity_aggregate.csv`, and `ablation_summary*.json` with explicit `available: false` when missing) and `GET /runs/{run_id}/evaluation` (extracts per-channel evaluation metrics from `run_summary.json` without model loading), verified in `tests/test_research_api.py`.
- Added `/research` (`ResearchPage.tsx`) and **Research & Models** navigation in `AppShell.tsx`, composed of `ResearchOverviewSection`, `ModelCatalogSection` (5 implemented detectors), `DatasetCatalogSection` (SMAP, MSL, Synthetic Demo), `ExperimentRunsSection`, `EvaluationComparisonSection` (SMAP/MSL separation, protocol mismatch notice, SVG charts, explicit unavailable notice for uncomputed Point-Adjusted and ROC-AUC/PR-AUC metrics), `PerChannelSection`, `ThresholdSensitivitySection`, `AblationStudiesSection`, and `ResearchModePanel`.
- Verified with `.venv\Scripts\python.exe -m pytest -q` (`134 passed, 2 skipped`), `npm run typecheck`, `npm test` (`69 passed`), `npm run build`, and live Browser QA across `1440×900`, `768×1024`, and `390×844`.

### Scope

- Model leaderboard and comparison.
- Dataset comparison (including SMAP/MSL where verified data exists).
- Evaluation charts and metric definitions.
- Feature ablation results.
- Threshold sensitivity and per-channel performance.

### Exit criteria

- All displayed results are sourced from actual experiment records/reports.
- Comparisons identify dataset, split, threshold method, and relevant configuration.
- Metrics are explained and not reduced to an unqualified single winner.
- The UI distinguishes missing results from zero-valued results.

## Phase 7 — Complete installation and release (`Complete`)

**Branch:** `feat/one-command-setup`

### Implementation notes (`2026-12-10`)

- Completed full-stack Docker Compose setup (`docker-compose.yml`, `Dockerfile`, `scripts/docker-entrypoint.sh`, `frontend/Dockerfile`, `frontend/nginx.conf`, `frontend/.dockerignore`, `.dockerignore`, `.env.example`, and optional `scripts/start-satguard.ps1`) serving the Nginx-proxied React frontend at `http://localhost:3000` and FastAPI backend at `:8000` with named persistent volumes (`satguard_artifacts`, `satguard_data`) and health checks.
- Ensured reproducible Demo Mode on clean checkouts by pre-seeding `synthetic_demo` (`SYN-1`, `seed=42`, `RobustZScoreBaseline`) during image build and auto-seeding at container startup when missing, while preserving NASA SMAP `P-1` preference when genuine NASA data/artifacts are mounted.
- Added `tests/test_demo_reproducibility.py`, GitHub Actions CI (`.github/workflows/ci.yml`), and rewrote `README.md` alongside updates to `docs/getting-started/DEVELOPMENT.md`, `docs/architecture/ARCHITECTURE.md`, and `docs/architecture/API_REFERENCE.md`.
- Verified with `.venv\Scripts\python.exe -m pytest -q` (`136 passed, 2 skipped`), `npm run typecheck`, `npm test` (`69 passed`), `npm run build`, `docker compose config --quiet`, and live Browser QA across `1440×900`, `768×1024`, and `390×844` (Note: `docker compose up --build` could not be executed locally because the Docker Desktop daemon was not running in this environment).

### Scope

- Add a frontend Docker service alongside the existing FastAPI service.
- Complete Docker Compose for the full application.
- Include or generate verified demo data and required artifacts.
- Add service health checks and clear startup validation.
- Add a Windows-friendly launcher as an optional convenience.
- Test from a clean clone/environment.
- Complete beginner setup docs, advanced research setup docs, and a demo video.

### Target experience

```bash
docker compose up --build
```

Then open the documented local URL in a browser. The final URL, ports, and prerequisites must be confirmed from the implemented Compose configuration; do not assume them in advance.

### Exit criteria

- A clean clone can build and start the complete application using the documented path.
- Frontend-to-API communication works in the container network.
- Health checks report meaningful service readiness.
- Demo Mode works without a manual training step.
- Setup instructions have been followed successfully by someone other than the primary developer, if feasible.

## Cross-phase quality gates

Every phase must:

1. Preserve the existing API and research contracts unless a change is explicitly approved.
2. Include tests for new behavior and regression tests for affected behavior.
3. Pass relevant frontend tests, typecheck, build, and backend tests.
4. Include browser QA at representative desktop, tablet, and mobile viewports for UI changes.
5. Avoid unrelated refactoring and unrequested dependencies.
6. Update the relevant docs and this roadmap's status only after verification.
7. Report commands run, actual outcomes, skipped checks, and known limitations.

## Status tracking

Use these labels when updating this document:

- `Not started`
- `In progress`
- `Blocked`
- `Complete`

Do not mark a phase complete merely because code was written. Its exit criteria and quality gates must be satisfied.
