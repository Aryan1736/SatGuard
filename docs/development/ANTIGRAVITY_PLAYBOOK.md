# SatGuard — Antigravity Implementation Playbook

This is the operating guide for Antigravity and other AI coding agents working in this repository. Root `AGENTS.md` remains the mandatory top-level instruction file; this playbook adds product-roadmap-specific guidance.

## 1. Before touching code

1. Read root [`AGENTS.md`](../../AGENTS.md).
2. Read [`docs/README.md`](../README.md) and the relevant SatGuard 2.0 product docs under `docs/design/` and `docs/project/`.
3. Read the relevant technical docs under `docs/getting-started/`, `docs/architecture/`, and `docs/research/` as applicable.
4. Inspect the actual implementation and Git status. Do not rely on old summaries or assume the repository still matches documentation.
5. Identify the current route, components, API methods, schemas, tests, and existing styles related to the task.
6. Report discrepancies before making consequential assumptions.

## 2. Scope discipline

- Implement only the phase and feature explicitly requested by the developer.
- Do not start later roadmap phases early.
- Do not rewrite the frontend from scratch.
- Preserve existing backend behavior and API contracts unless an API change is explicitly approved.
- Do not add model architectures, datasets, LLM explanations, frameworks, or dependencies unless specifically approved.
- Do not refactor unrelated code.
- Do not create branches, commit, push, merge, or install packages unless the developer explicitly asks.
- Ask before making a consequential decision that is not covered by the docs.

## 3. Required implementation sequence

For each task:

1. **Audit:** inspect the relevant files and summarize current behavior.
2. **Plan:** propose the smallest implementation plan and list files expected to change.
3. **Implement:** make focused changes consistent with the existing architecture.
4. **Test:** add/update tests and run the relevant commands.
5. **Review:** inspect the diff for regressions, dead code, unrelated edits, accessibility, and API compatibility.
6. **QA:** for UI changes, run the application and inspect desktop/tablet/mobile layouts and primary interactions where tooling is available.
7. **Document:** update the relevant documentation and status only after verification.
8. **Report:** summarize files changed, behavior added, checks run with actual outcomes, skipped checks, and remaining limitations.

Do not stop after producing a plan if the developer explicitly asked for implementation. Conversely, do not implement when the developer only asked for an audit or plan.

## 4. Prompt contract

Every implementation prompt from the developer should be treated as a bounded task. If a prompt asks for a roadmap phase, do not interpret it as permission to implement all future phases.

A good task plan states:

- Goal and user value.
- In-scope behavior.
- Out-of-scope behavior.
- Existing code to inspect/reuse.
- API/data constraints.
- Acceptance criteria.
- Tests and browser QA expected.
- Documentation to update.

## 5. UI-specific requirements

- Follow [`USER_WORKFLOWS.md`](../design/USER_WORKFLOWS.md) and [`FRONTEND_GUIDELINES.md`](../design/FRONTEND_GUIDELINES.md).
- Build around the user's goal, not endpoint names.
- Prefer beginner-friendly defaults and progressive disclosure.
- Design loading, empty, error, unavailable, and success states.
- Preserve a clear distinction between model detections and ground-truth labels.
- Explain technical terms in context.
- Never present anomaly scores as failure probabilities or evidence contributions as confirmed root causes.
- Use real API data and verified artifacts; label synthetic/demo data honestly.

## 6. Research-integrity requirements

All rules in `AGENTS.md`, `DATASET.md`, and `EXPERIMENTS.md` remain mandatory. In particular:

- No test-set threshold tuning or model selection.
- No leakage across chronological splits or overlapping windows.
- No invented metrics, detections, channels, or experiment results.
- Preserve data provenance and artifact compatibility.
- Keep raw datasets and generated artifacts out of Git unless explicitly approved.

## 7. Completion report format

At the end of a task, report:

1. **Implemented:** concise list of actual changes.
2. **Files changed:** paths and purpose.
3. **Validation:** exact commands and pass/fail/skipped result.
4. **Browser QA:** viewports and flows checked, if applicable.
5. **Known limitations:** anything not completed or not verified.
6. **Roadmap status:** whether the current phase meets its exit criteria; do not mark complete prematurely.

Do not claim success for a command that was not executed.
