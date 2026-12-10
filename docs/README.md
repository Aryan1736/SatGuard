# SatGuard Documentation Hub

Welcome to the central documentation index for **SatGuard**. All project, architecture, research, design, and contributor documentation is organized under `/docs`, while [README.md](../README.md) and [AGENTS.md](../AGENTS.md) remain at the repository root for immediate discovery.

---

## Documentation Directory

### Getting Started
| Document | Description | Audience |
|---|---|---|
| [DEVELOPMENT.md](getting-started/DEVELOPMENT.md) | Day-to-day Git workflow, Python/Node setup commands, testing expectations, and definition of done. | Developers, Contributors |

### Architecture & API
| Document | Description | Audience |
|---|---|---|
| [ARCHITECTURE.md](architecture/ARCHITECTURE.md) | System data flow, component boundaries (`data`, `models`, `training`, `evaluation`, `inference`, `api`, `frontend`), and technology stack. | Developers, Architects |
| [API_REFERENCE.md](architecture/API_REFERENCE.md) | Route-level inventory of all 10 FastAPI endpoints; `src/satguard/api/app.py` and `schemas.py` remain authoritative. | Backend & Frontend Developers |

### Research & Dataset
| Document | Description | Audience |
|---|---|---|
| [DATASET.md](research/DATASET.md) | NASA SMAP/MSL provenance, manifest schema, leakage-prevention rules, and channel exclusions (`P-2`, `T-10`). | Researchers, ML Engineers |
| [EXPERIMENTS.md](research/EXPERIMENTS.md) | Experiment stages (`E0`–`E4`), evaluation metrics, chronological split protocol, and recorded SMAP/MSL results. | Researchers, Evaluators |
| [Dataset Feasibility Report](research/reports/dataset_feasibility.md) | Phase 0 inspection of all 82 SMAP/MSL train/test arrays and `labeled_anomalies.csv`. | Researchers |
| [Model Comparison Report](research/reports/model_comparison.md) | Controlled comparison of `E1`, `E2`, `E3`, `E3-max`, and `E4` on 52 eligible SMAP channels. | Researchers, Evaluators |
| [MSL Comparison Report](research/reports/msl_comparison.md) | Evaluation of `E1`–`E4` and `E1-EWMA` across 26 eligible MSL channels. | Researchers, Evaluators |
| [Threshold Sensitivity Report](research/reports/threshold_sensitivity.md) | Validation-only `quantile` vs. `mean_std` threshold sweep on `E1` and `E3`. | Researchers |
| [Multichannel Investigation Report](research/reports/multichannel_investigation.md) | M1 (`feature_0`-only) and M2 (`channel_agg="max"`) ablations on SMAP and MSL. | Researchers |

### Design & Product
| Document | Description | Audience |
|---|---|---|
| [PRODUCT_VISION.md](design/PRODUCT_VISION.md) | SatGuard 2.0 product goals, target audiences, three usage levels (Demo, Custom, Research), and non-goals. | Product, Designers, Developers |
| [USER_WORKFLOWS.md](design/USER_WORKFLOWS.md) | Intended navigation model, beginner/custom/researcher journeys, and UI state requirements. | Designers, Frontend Developers |
| [DESIGN.md](design/DESIGN.md) | Authoritative editorial deep-space design system tokens, typography, layout, and accessibility rules. | Designers, Frontend Developers |
| [FRONTEND_GUIDELINES.md](design/FRONTEND_GUIDELINES.md) | Plain-language terminology, visual semantics, component organization, and frontend testing expectations. | Frontend Developers |

### Project Planning & Status
| Document | Description | Audience |
|---|---|---|
| [FEATURES.md](project/FEATURES.md) | Authoritative technical feature checklist, acceptance criteria, and current implementation status. | Developers, AI Agents |
| [PROJECT_PLAN.md](project/PROJECT_PLAN.md) | Overarching research objectives, system pipeline plan, and milestone context. | Researchers, Evaluators |
| [SATGUARD_2.0_ROADMAP.md](project/SATGUARD_2.0_ROADMAP.md) | Phased SatGuard 2.0 product and UX redesign roadmap, branch names, and exit criteria. | Product, Developers, AI Agents |
| [REPOSITORY_AUDIT.md](project/REPOSITORY_AUDIT.md) | Phase 1 repository, frontend, API, Docker, and documentation audit findings. | Developers, AI Agents |

### Development & AI Guidelines
| Document | Description | Audience |
|---|---|---|
| [AGENTS.md](../AGENTS.md) | Mandatory AI-agent rules, research-integrity constraints, and documentation precedence. | AI Coding Agents, Reviewers |
| [ANTIGRAVITY_PLAYBOOK.md](development/ANTIGRAVITY_PLAYBOOK.md) | Step-by-step implementation, QA, and completion-reporting playbook for AI agents. | AI Coding Agents |
| [CONTRIBUTING.md](development/CONTRIBUTING.md) | Contributor checklist, branching/commit rules, and documentation update expectations. | Contributors |

---

## Recommended Reading Orders

- **New Users & Evaluators:**
  1. [README.md](../README.md) → 2. [PRODUCT_VISION.md](design/PRODUCT_VISION.md) → 3. [EXPERIMENTS.md](research/EXPERIMENTS.md)
- **Developers:**
  1. [README.md](../README.md) → 2. [DEVELOPMENT.md](getting-started/DEVELOPMENT.md) → 3. [ARCHITECTURE.md](architecture/ARCHITECTURE.md) → 4. [API_REFERENCE.md](architecture/API_REFERENCE.md) → 5. [REPOSITORY_AUDIT.md](project/REPOSITORY_AUDIT.md)
- **Researchers:**
  1. [DATASET.md](research/DATASET.md) → 2. [EXPERIMENTS.md](research/EXPERIMENTS.md) → 3. [Model Comparison Report](research/reports/model_comparison.md) → 4. [Multichannel Investigation Report](research/reports/multichannel_investigation.md)
- **AI Coding Agents:**
  1. [AGENTS.md](../AGENTS.md) → 2. [ANTIGRAVITY_PLAYBOOK.md](development/ANTIGRAVITY_PLAYBOOK.md) → 3. [FEATURES.md](project/FEATURES.md) → 4. [SATGUARD_2.0_ROADMAP.md](project/SATGUARD_2.0_ROADMAP.md)

---

## Documentation Governance

- `AGENTS.md` and `README.md` remain at the repository root.
- `docs/project/FEATURES.md` tracks **technical implementation status**; `docs/project/SATGUARD_2.0_ROADMAP.md` tracks **SatGuard 2.0 product redesign progress**. Keep these two status tracks separate.
- Update this index whenever documents are added, moved, or removed.
