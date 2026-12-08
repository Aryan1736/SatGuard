# AGENTS.md

# SatGuard — AI Development Instructions

## 1. Project Identity

**Project Name:** SatGuard

**Project Type:** Research-driven AI engineering project

**Project Goal:** Develop a spacecraft telemetry anomaly detection system that learns normal telemetry patterns and identifies unusual temporal behavior.

SatGuard is intended to demonstrate sound machine learning research practices, reliable AI engineering, and software engineering principles through a reproducible end-to-end system.

The project is being developed as a portfolio and research prototype. It is not intended for deployment in operational spacecraft systems.

## 2. Project Objectives

SatGuard aims to:
1. Investigate anomaly detection in spacecraft telemetry using public datasets.
2. Establish statistical and classical machine learning baselines.
3. Develop and evaluate compact deep learning models for time-series anomaly detection.
4. Compare models using consistent and reproducible evaluation procedures.
5. Detect and localize unusual telemetry intervals.
6. Provide evidence about which telemetry channels contributed to an anomaly score.
7. Build a reliable inference pipeline and monitoring dashboard.
8. Demonstrate practical AI engineering through modular architecture, testing, reproducibility, and documentation.

The central research question is:

> Can compact, self-supervised time-series models detect anomalous telemetry more effectively than simple statistical and classical ML baselines, especially on held-out time periods, while maintaining a manageable false-alarm rate?

## 3. Project Scope

### 3.1 Primary Dataset

The initial dataset is NASA SMAP/MSL spacecraft telemetry. The dataset must first undergo feasibility analysis before model development begins.

The dataset inspection must establish:
- Available telemetry channels.
- Sample counts and data formats.
- Sampling cadence, where available.
- Missing and invalid values.
- Label format and anomalous intervals.
- Training and testing boundaries.
- Any channel exclusions and their justification.

The project must not assume that all channels have identical lengths, formats, or label semantics.

### 3.2 Planned Machine Learning Approaches

The project will develop models incrementally:
1. Rolling statistics or robust z-score baseline.
2. Isolation Forest or another suitable classical detector.
3. A compact reconstruction autoencoder.
4. An optional compact forecasting model, such as a 1D CNN.

The primary deep learning model will be selected based on experimental results and project feasibility. Do not introduce Transformers or other complex architectures without an explicit decision to expand the project scope.

### 3.3 Planned System Components

The intended system consists of:
- Data ingestion and validation.
- Time-series preprocessing and window generation.
- Model training and comparison.
- Anomaly scoring and threshold selection.
- Alert interval generation.
- Model artifact management.
- Inference service or API.
- Monitoring dashboard.
- Testing and reproducibility infrastructure.

These components are planned functionality, not necessarily implemented functionality.

## 4. Technical Stack

Use the following technologies unless a documented decision changes the stack.

| Area | Technology |
|---|---|
| Language | Python |
| Data processing | NumPy, pandas |
| Classical ML | scikit-learn |
| Deep learning | PyTorch |
| Inference API | FastAPI |
| Dashboard / Frontend | React (TypeScript, Vite) |
| Visualization | Matplotlib (offline research plots) |
| Testing | pytest |
| Configuration | YAML or another explicitly approved format |
| Version control | Git and GitHub |

Do not introduce additional frameworks or dependencies without a clear technical reason. Prefer lightweight, laptop-compatible implementations. The core system must not require a GPU to run end-to-end. Google Colab may be used for deep learning experiments if local training is impractical.

## 5. Source of Truth

Before making any changes, inspect the existing repository and read the relevant project documentation.

The documentation files have the following responsibilities:
- **AGENTS.md:** instructions, research-integrity rules, and restrictions governing AI-assisted development.
- **PROJECT_PLAN.md:** overall research objectives, high-level scope, model roadmap, priorities, and one-month milestones.
- **FEATURES.md:** prioritized feature checklist, implementation phases, acceptance criteria, and current feature completion status.
- **DATASET.md:** dataset selection, feasibility inspection requirements, data-handling and leakage-prevention rules, manifest schema, and dataset verification status.
- **EXPERIMENTS.md:** experiment stages (`E0`–`E4`), evaluation protocol, metrics, run-record template, and recorded experiment results.
- **ARCHITECTURE.md:** system architecture, component responsibilities, data flow, technology boundaries, and proposed repository structure.
- **DEVELOPMENT.md:** day-to-day Git workflow, feature-by-feature implementation process, testing expectations, and commit/status-update conventions.

### Precedence Rule

`AGENTS.md` mandatory restrictions, research-integrity rules, and scope boundaries always apply. When resolving details across project documents, the most specific document for that subject takes precedence:
1. **FEATURES.md** governs feature scope, phase ordering, acceptance criteria, and completion status.
2. **DATASET.md** governs dataset selection, feasibility checks, manifest fields, splitting/preprocessing rules, and dataset verification status.
3. **EXPERIMENTS.md** governs experiment design, evaluation protocol, metrics, and recorded experimental outcomes.
4. **ARCHITECTURE.md** governs component boundaries, data flow, and repository layout.
5. **DEVELOPMENT.md** governs branching, prompt preparation, testing workflow, and commit conventions.
6. **PROJECT_PLAN.md** provides the overarching project vision and milestone context.

If a task conflicts with these documents:
1. Stop before implementing the conflicting behavior.
2. Explain the conflict.
3. Identify the relevant documentation.
4. Request clarification or an explicit scope change.

Do not silently change project requirements. If documentation conflicts with other documentation, report the inconsistency rather than choosing an arbitrary interpretation.

## 6. Development Workflow

The project is developed one feature at a time. For every feature:
1. The developer creates a dedicated Git branch.
2. The developer provides a feature-specific implementation prompt.
3. Inspect the relevant existing code and documentation, including checking `FEATURES.md` for feature scope and acceptance criteria, and following `DATASET.md` and `EXPERIMENTS.md` requirements where applicable.
4. Implement only the requested feature.
5. Add or update tests.
6. Run the relevant checks.
7. Review the changes and report the results.
8. The developer reviews the implementation.
9. The developer commits and pushes the completed feature.
10. The feature is merged before the next feature begins.

### Mandatory Restrictions
- Do not implement multiple unrelated features in one task.
- Do not begin future features without explicit instructions.
- Do not create Git branches unless explicitly requested.
- Do not commit or push unless explicitly requested.
- Do not merge branches unless explicitly requested.
- Do not make unrelated refactoring changes.
- Do not modify project documentation unnecessarily during feature implementation.
- Do not install dependencies without explicit approval.
- Do not change the project's technology stack without approval.

The developer is responsible for reviewing and approving changes before committing.

## 7. Coding Principles

### 7.1 General Principles
- Write clean, readable, maintainable Python.
- Prefer small, focused modules with clear responsibilities.
- Follow the established architecture.
- Avoid unnecessary abstractions and duplicated logic.
- Use descriptive names.
- Add type hints where they improve clarity.
- Document non-obvious algorithms and important design decisions.
- Handle invalid inputs and expected failure conditions explicitly.
- Avoid hardcoded paths, thresholds, and configuration values where configuration is appropriate.

### 7.2 Architecture
Keep these responsibilities separate: data ingestion, data validation, preprocessing, model implementation, training, evaluation, inference, API, and dashboard.

Do not place the entire pipeline in a single script or notebook. Reusable functionality must be implemented in appropriate Python modules. Notebooks are for exploration and experimentation; reusable logic should be moved into tested modules.

### 7.3 Dependencies
- Prefer the existing project dependencies.
- Avoid adding dependencies for functionality already available in the current stack.
- Do not upgrade packages unnecessarily.
- Do not modify dependency versions without justification.
- Explain the purpose of any proposed new dependency.

## 8. Testing Requirements

Every feature must include appropriate testing. Depending on the feature, tests should cover valid inputs, invalid inputs, edge cases, expected outputs, error handling, and regression behavior.

For machine learning components, test data shapes and dimensionality, preprocessing behavior, window generation, score calculation, threshold handling, and reproducibility where applicable.

For inference components, verify that preprocessing and scoring behavior is consistent with training.

Before reporting a feature as complete:
1. Run the relevant tests.
2. Run applicable linting or formatting checks if configured.
3. Run relevant build or integration checks.
4. Report the actual results.

Never claim that tests passed if they were not executed. If a check cannot be run, explain why.

## 9. Research Integrity

SatGuard is a research prototype. Experimental accuracy and credibility take priority over impressive but unsupported claims.

### 9.1 Data Integrity
- Keep original dataset files immutable.
- Do not modify original labels.
- Document preprocessing and exclusions.
- Preserve dataset provenance.
- Record the data split used for each experiment.
- Do not silently discard problematic channels or samples.

### 9.2 Prevent Data Leakage
- Do not randomly split overlapping time-series windows.
- Use time-aware or benchmark-provided splits.
- Fit normalization and preprocessing parameters using training data only.
- Keep anomalous labels out of normal-only training windows.
- Do not tune thresholds using the final test set.
- Do not use test results to select models or hyperparameters.
- Do not allow future observations to influence past predictions in forecasting or inference.
- Keep validation and test data separate.

Any potential leakage must be investigated and documented.

### 9.3 Evaluation
Use appropriate metrics for imbalanced anomaly detection. Planned metrics include precision, recall, F1 score, false alarms per unit of time or evaluated interval, detection delay, event-level detection, and per-channel performance.

All models must be evaluated using the same evaluation procedures and appropriate data splits. Accuracy alone is not sufficient.

### 9.4 Experimental Reproducibility
For every experiment, preserve relevant information such as dataset version or source, channel selection, data split, model configuration, random seed, preprocessing parameters, threshold selection method, and evaluation results.

Use configuration files and structured experiment outputs where appropriate.

### 9.5 Honest Reporting
Never invent model performance metrics, dataset statistics, experimental results, completed features, deployment status, or scientific conclusions.

Distinguish clearly between ground-truth labels, model predictions, anomaly scores, thresholds, and actual experimental results.

An anomaly score indicates unusual behavior. It does not establish a physical fault or its root cause. Do not claim that SatGuard is flight-ready or suitable for operational spacecraft monitoring.

## 10. Model and Inference Requirements
- Keep training and inference preprocessing consistent.
- Save required model configuration and preprocessing metadata with model artifacts.
- Use the same scoring logic during evaluation and inference.
- Ensure anomaly thresholds are selected using the approved validation procedure.
- Preserve channel-level evidence where supported by the model.
- Do not introduce model complexity without demonstrating its value.
- Do not claim that an anomaly detector diagnoses the underlying cause of an anomaly.

Model artifacts must be reproducible and traceable to their training configuration.

## 11. Dashboard Requirements

The dashboard should help users understand:
1. What telemetry was observed?
2. When was an anomaly detected?
3. How unusual was the observed behavior?
4. Which telemetry channels contributed to the anomaly score?

The dashboard must distinguish model detections from ground-truth labels and make false positives and missed anomalies inspectable.

Do not display fabricated predictions, performance metrics, or anomaly intervals as real experimental results. Demo data, if used, must be clearly identified as synthetic or illustrative.

## 12. Security and Reliability
- Do not commit credentials, API keys, or secrets.
- Do not commit raw datasets or generated model artifacts unless explicitly approved.
- Use appropriate input validation.
- Handle invalid telemetry and malformed requests safely.
- Avoid silently suppressing errors.
- Use structured logging where appropriate.
- Keep the application usable on a standard development machine.

## 13. Completion Criteria

A feature is complete only when:
- The requested functionality is implemented.
- The implementation follows the project architecture.
- Appropriate tests have been added or updated.
- Relevant checks have been executed.
- No unrelated changes have been introduced.
- Documentation has been updated when necessary.
- Known limitations are reported.
- The developer has received a clear summary of the changes.

Do not automatically proceed to another feature after completing a task.

## 14. Current Project Status

Phases 0–3 of SatGuard, **Feature 1 (Streaming Telemetry Simulation)** (`src/satguard/inference/streaming.py`), **Feature 2 (Anomaly Investigation and Evidence-Based Explanations)** (`src/satguard/inference/investigation.py`), and **Feature 3 M1/M2 Multichannel Ablations** (`src/satguard/training/ablation.py`, `reports/multichannel_investigation.md`) are implemented (dataset feasibility and manifest, time-aware preprocessing/windowing, `E1`/`E1-EWMA`/`E2`/`E3`/`E4` models and evaluations, batch inference, pure Python chronological streaming replay, pure Python interval investigation, FastAPI service, React frontend, and Docker Compose). The repository's actual contents determine which components are implemented.

Under the revised post-Phase-3 roadmap (`FEATURES.md`, `PROJECT_PLAN.md`), **M3 (cross-feature modeling)**, UI/UX work (including React parity extras), and new model architectures (such as attention/Transformer models) are **explicitly deferred** until core capabilities and empirical evidence justify them.

Do not assume that a planned feature has already been developed. Before every task, inspect the current repository state and identify what already exists.

## 15. Final Instruction

**Implement only what the developer explicitly requests, one feature at a time.**

Follow the project documentation, preserve research integrity, write tests, and report actual results.

When requirements are unclear, ask for clarification instead of making consequential assumptions.

Do not expand the scope independently.
