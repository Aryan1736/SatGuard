# Contributing to SatGuard

Thank you for contributing to **SatGuard**. Please follow the conventions below so research integrity, testability, and documentation stay consistent.

---

## 1. Before You Start

1. Read [README.md](../../README.md) and [AGENTS.md](../../AGENTS.md).
2. Review [DEVELOPMENT.md](../getting-started/DEVELOPMENT.md) for environment setup and Git workflow.
3. Check [FEATURES.md](../project/FEATURES.md) for technical status and [SATGUARD_2.0_ROADMAP.md](../project/SATGUARD_2.0_ROADMAP.md) for the active SatGuard 2.0 product phase.

---

## 2. Branching & Commits

- Keep `main` clean; develop features on focused branches (`feat/...`, `fix/...`, `docs/...`, `test/...`, `refactor/...`).
- Keep changes scoped to one feature or phase at a time.
- Never commit raw datasets (`data/`), generated artifacts (`artifacts/`), local `.env` files, or secrets.

---

## 3. Code & Research Integrity

- Keep data, models, training, evaluation, inference, API, and frontend responsibilities separated ([ARCHITECTURE.md](../architecture/ARCHITECTURE.md)).
- Preserve leakage-free chronological splitting, train-only scaling, and validation-only thresholding ([DATASET.md](../research/DATASET.md), [EXPERIMENTS.md](../research/EXPERIMENTS.md)).
- Never present anomaly scores as failure probabilities, channel contributions as confirmed root causes, or SatGuard as flight-ready software.

---

## 4. Required Checks

Before opening a PR or finalizing a change:

```bash
# Backend
pytest -q

# Frontend (inside frontend/)
npm run typecheck
npm test
npm run build
```

Update the relevant documentation in `/docs` only after verifying your changes.
