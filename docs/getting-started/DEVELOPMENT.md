# SatGuard Development Guide

## 1. Purpose

This guide defines the day-to-day development workflow for SatGuard. SatGuard is a research-driven, laptop-feasible prototype for spacecraft telemetry anomaly detection—not a flight-ready monitoring system or a fault-diagnosis product.

The repository is developed incrementally: one reviewed feature-sized increment at a time, grouped on a dedicated milestone Git branch (e.g., `feat/phase1-mvp-pipeline`) with sequential commits per reviewed feature and a merge to `main` only after the full milestone is reviewed and approved.

## 2. Source-of-Truth Documents

Before making changes, read these core documents:

1. [`AGENTS.md`](../../AGENTS.md) — project-wide AI instructions, constraints, and document precedence rules.
2. [`PROJECT_PLAN.md`](../project/PROJECT_PLAN.md) — research question, high-level scope, dataset strategy, models, evaluation, and milestones.
3. [`FEATURES.md`](../project/FEATURES.md) — prioritized feature checklist, phases, acceptance criteria, and current feature status.
4. [`DATASET.md`](../research/DATASET.md) — dataset selection, feasibility checks, manifest schema, data-handling rules, and verification status.
5. [`EXPERIMENTS.md`](../research/EXPERIMENTS.md) — experiment stages (`E0`–`E4`), evaluation protocol, metrics, run-record template, and results summary.
6. [`ARCHITECTURE.md`](../architecture/ARCHITECTURE.md) — component responsibilities, data flow, and repository layout.
7. [`DEVELOPMENT.md`](DEVELOPMENT.md) — workflow and quality checks.

If implementation details conflict with these documents, stop and resolve the conflict before coding (following the precedence rule in `AGENTS.md`). Update the relevant document when an approved decision changes the plan; do not silently change scope.

## 3. Feature-by-Feature Workflow

Use this sequence for each feature:

1. **Choose one small feature.** Check `FEATURES.md` first to select the next feature, confirm its phase/dependencies, and review its acceptance criteria. Define its purpose, inputs, outputs, and avoid combining unrelated work.
2. **Use a milestone branch.** Create one dedicated branch per meaningful milestone (such as `feat/phase1-mvp-pipeline`) from the current integration branch (`main`), rather than creating a separate branch for every small feature. Implement related milestone features sequentially on that branch.
3. **Inspect the current repository.** Check existing code, configuration, tests, and Git status before editing, as well as `DATASET.md` or `EXPERIMENTS.md` when the feature touches data, models, or evaluation. Preserve working changes and do not overwrite unrelated work.
4. **Prepare the implementation prompt.** Give Antigravity the feature goal, relevant file paths, constraints from the project documents, acceptance criteria, and required tests. Ask it to implement only that feature.
5. **Review the diff.** Confirm the changes match the request, are limited in scope, and do not introduce unapproved dependencies, data, credentials, or unrelated refactors.
6. **Run appropriate checks.** Execute the focused tests and relevant project checks. Review failures rather than ignoring or masking them.
7. **Inspect the result manually.** Check outputs, edge cases, data leakage risks, and whether documentation/configuration needs updating.
8. **Commit the completed feature** with a clear, specific message on the milestone branch.
9. **Push the milestone branch** during development as features are reviewed. Merge into `main` only after the complete milestone is reviewed and approved; do not commit directly to `main`.
10. **Record the outcome.** Update feature status in `FEATURES.md` (marking `[x]` only after all acceptance criteria and checks are met, or `[~]`/`[!]` as appropriate). When applicable, update dataset verification status and decisions in `DATASET.md`, and record experiment configurations, metrics, and outcomes in `EXPERIMENTS.md`. Note what changed, checks run, and any known limitation before starting the next feature.

Do not begin the next feature while the current feature has unresolved failures or unclear behavior.

## 4. Branch and Commit Conventions

Recommended branch prefixes:

- `feat/` — new capability
- `fix/` — bug fix
- `docs/` — documentation-only change
- `test/` — test-focused change
- `refactor/` — behavior-preserving restructuring

Keep branches focused and short-lived. Use commit messages that describe the change, for example:

- `docs: add project development workflow`
- `feat: add telemetry dataset manifest`
- `test: cover telemetry validation edge cases`
- `fix: prevent windows crossing split boundary`

Do not commit raw or processed datasets, model weights, generated reports, local environment files, API keys, or other secrets unless explicitly approved. Keep Git status clean before switching branches.

## 5. Antigravity Prompt Checklist

Each implementation prompt should state:

- **Feature:** one precise outcome.
- **Context:** relevant source files and project documents to read first (including `FEATURES.md`, and `DATASET.md`/`EXPERIMENTS.md` where applicable).
- **Scope:** what may be changed and what must not be changed.
- **Acceptance criteria:** observable conditions for completion.
- **Tests:** tests to add or run, including edge cases.
- **Constraints:** preserve existing behavior, avoid unrelated refactors, and do not invent data or results.
- **Completion report:** ask for changed files, design decisions, commands run, test results, and remaining limitations.

Antigravity should implement the requested feature, not independently redefine the research plan or generate/replace project guidance documents unless explicitly asked.

## 6. Python Environment and Commands

Use the Python version and dependency manager declared by the repository. Do not assume a package manager or exact command before checking the existing setup. Keep dependencies minimal and record approved additions in the project's dependency configuration.

Once the repository has its environment and scripts configured, use the corresponding project commands for:

- installing declared dependencies;
- running focused tests and the full test suite;
- linting and formatting, if configured;
- running data inspection or pipeline scripts;
- launching the API and dashboard locally.

For the React frontend under `frontend/`, use:

- `npm install` to install Node dependencies;
- `npm run dev` to start the Vite dev server (proxies `/api/*` to `http://localhost:8000` by default; `SATGUARD_CORS_ORIGINS` also allows `http://localhost:5173` and `http://localhost:3000`);
- `npm run typecheck` (`tsc -b --noEmit`), `npm test` (`vitest run`), and `npm run build` (`vite build`) to verify TypeScript types, unit/UI tests, and production bundling.

For the full-stack containerized setup, use:

- `docker compose up --build` to build and start both `api` (FastAPI on `:8000`, auto-seeding `synthetic_demo` when absent) and `frontend` (Nginx-served React app on `:3000` proxying `/api/*` to `http://api:8000`);
- `docker compose down` to stop services (or `docker compose down -v` to reset persistent `satguard_artifacts` and `satguard_data` volumes).

If a command is not configured, do not claim it was run. Report the exact command attempted and its result. Keep core data processing, training, evaluation, and inference runnable on a CPU-capable laptop where practical.

## 7. Testing Expectations

Add tests alongside reusable behavior. Prioritize:

- data validation for missing, malformed, duplicated, or unexpected inputs;
- window generation boundaries and split isolation;
- preprocessing fit/transform behavior, ensuring test data does not affect fitted parameters;
- score aggregation and alert interval post-processing;
- threshold selection using validation data only;
- API input validation and response shape;
- deterministic behavior where a seed is supported.

Use small synthetic fixtures for unit tests. Clearly label synthetic data and never present it as benchmark evidence. Avoid tests that require downloading the full dataset unless they are explicitly designated as integration tests.

## 8. Research and Data Integrity

- Keep source dataset files immutable and outside version control.
- Record dataset provenance, channel identifiers, split boundaries, and exclusions.
- Do not randomly split overlapping time-series windows.
- Fit scalers and other learned preprocessing on training data only.
- Keep anomalous labels out of normal-only training windows.
- Select thresholds on validation data; do not tune against the final test set.
- Evaluate models on the same approved split and with the same metric implementation.
- Report measured results only. Do not fabricate scores, plots, detections, or performance claims.
- Distinguish anomaly detection from fault diagnosis: an alert indicates unusual behavior, not a confirmed cause.

## 9. Code and Repository Practices

- Put reusable logic in tested modules; use notebooks for exploration, not as the only implementation.
- Keep data, models, training, evaluation, inference, API, and dashboard responsibilities separated as described in `ARCHITECTURE.md`.
- Prefer explicit configuration and documented defaults over hidden constants.
- Handle invalid input with clear errors; do not silently discard data or labels.
- Keep logs useful and avoid logging secrets or unnecessary sensitive information.
- Update tests and relevant documentation when behavior or interfaces change.
- Avoid adding a framework, service, or deployment target without a clear need and approval.

## 10. Definition of Done

A feature is complete when:

- it satisfies the agreed acceptance criteria;
- implementation is limited to the intended scope;
- relevant tests and checks pass, or failures are explicitly documented;
- data leakage and reproducibility implications have been considered;
- configuration and documentation are updated where needed (including `FEATURES.md` status, and `DATASET.md` or `EXPERIMENTS.md` when applicable);
- the diff has been reviewed;
- it is committed and pushed on its milestone branch;
- the completion summary states changes, verification, and known limitations.

## 11. Development Order (Initial & Post-Phase-3)

**Initial Phase 0–3 order (completed):** Development began with dataset feasibility and inspection (`DATASET.md`, `reports/dataset_feasibility.md`), followed by time-aware preprocessing/windowing, baselines (`E1`, `E1-EWMA`, `E2`), learned models (`E3`, `E4`), batch inference, FastAPI, and the React frontend (`FEATURES.md`).

**Completed post-Phase-3 development order:**
1. **Streaming telemetry simulation (*implemented & verified*)** — pure Python `StreamingTelemetrySession` (`src/satguard/inference/streaming.py`, `tests/test_phase4_streaming.py`) replaying stored telemetry chronologically without future leakage.
2. **Anomaly investigation and evidence-based explanations (*implemented & verified*)** — pure Python `IntervalInvestigationReport` (`src/satguard/inference/investigation.py`, `tests/test_phase4_investigation.py`) providing provenance, ranked channel evidence where supported, bounded raw-telemetry context, and evaluation-only ground-truth overlap.
3. **Multichannel anomaly detection investigation (*M1/M2 complete; M3 deferred*)** — `src/satguard/training/ablation.py` (`configs/multichannel_ablation.yaml`, `docs/research/reports/multichannel_investigation.md`) evaluated `feature_0`-only and `channel_agg="max"` vs. baselines; M3 remains deferred.
4. **UI Investigation, Streaming Replay, & SatGuard 2.0 Product Redesign (*implemented & verified*)** — `POST /investigate`, `POST /stream/replay`, `feature_indices` inference support, Demo Mode (`/demo`), unified `AppShell`, guided `/telemetry` workflow, `/research` dashboard, and full-stack Docker Compose setup (`docs/project/SATGUARD_2.0_ROADMAP.md` Phases 1–7 complete).
5. **Deferred decisions:** Model upgrade review (e.g., attention/Transformer), M3 cross-feature modeling, WebSocket/server-side streaming sessions, and unrelated backend changes remain **explicitly deferred**.

Do not start new model architectures or unrelated backend changes ahead of the ordered tasks above without an explicit scope decision.
