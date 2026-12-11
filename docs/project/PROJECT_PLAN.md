# SatGuard — Project Plan

## 1. Project Overview

SatGuard is a research-driven AI engineering prototype for detecting anomalous patterns in spacecraft telemetry. It is not simply an anomaly-detection model with a dashboard: the project should demonstrate a reliable data pipeline, fair model comparisons, meaningful evaluation, failure analysis, and a usable inference system.

**Core idea:** Learn normal patterns in spacecraft telemetry and flag unusual behavior—including patterns that fixed thresholds may miss—while controlling false alarms.

**Scope:** A one-month, laptop-feasible prototype using public telemetry. SatGuard is not flight-ready and must not be presented as suitable for operational spacecraft monitoring.

**Related specifications & current status:** Feature scope, acceptance criteria, and implementation status are tracked in [`FEATURES.md`](FEATURES.md); dataset selection, inspection, and handling rules are in [`DATASET.md`](../research/DATASET.md); the research/evaluation plan and run records are in [`EXPERIMENTS.md`](../research/EXPERIMENTS.md); and the SatGuard 2.0 product/UX redesign roadmap (Phases 1–7, all complete) is in [`SATGUARD_2.0_ROADMAP.md`](SATGUARD_2.0_ROADMAP.md). The React + Vite + TypeScript frontend (`frontend/`) is the primary UI over the FastAPI API, providing the 3D SMAP landing page (`/`), guided Demo Mode (`/demo`), Mission Overview (`/overview`), Experiment Runs (`/runs`), Analyze Telemetry (`/telemetry`), and Research & Models (`/research`). *(The legacy Streamlit dashboard has been removed.)*

**Completed post-Phase-3 direction:** Development prioritized **core capabilities before adding new model architectures**: (1) streaming telemetry simulation (*implemented & verified*), (2) anomaly investigation and evidence-based explanations (*implemented & verified*), (3) multichannel anomaly detection investigation (*M1/M2 complete in `docs/research/reports/multichannel_investigation.md`; M3 deferred*), (4) a deferred review of whether any model upgrade is justified, and (5) the React UI Investigation, Streaming Replay, Demo Mode, Research Dashboard, and full-stack Docker Compose setup (*all complete*).

## 2. Problem and Research Question

Spacecraft telemetry consists of measurements from sensors and subsystems over time. Abnormal behavior may appear as:

- a value changing unusually quickly while remaining within its usual range;
- relationships between individually normal channels changing;
- gradual drift; or
- a pattern absent from training data.

The central challenge is to detect unusual temporal patterns from mostly normal telemetry without producing so many false alarms that alerts become untrustworthy.

**Research question:** Can compact, self-supervised time-series models detect anomalous telemetry more effectively than statistical and classical ML baselines on held-out time periods, while maintaining a manageable false-alarm rate?

SatGuard will identify unusual intervals and provide channel-level evidence. It will not diagnose physical root causes, predict every failure, claim generalization to every spacecraft or mission, or claim operational safety. An anomaly score is evidence of unusual behavior, not proof of a fault.

## 3. Dataset Strategy and Feasibility Gate

Use **NASA SMAP/MSL telemetry** as the primary benchmark for the first version (see `DATASET.md` for source details, manifest schema, data-handling rules, and current verification status). Inspect the actual files before committing to model development. The initial deliverable is a dataset feasibility report covering:

- channel names and sample counts;
- sampling cadence, missing and invalid values;
- label format and anomalous intervals;
- train/test files and boundaries for each channel.

Do not assume channels have equal lengths or that labels have identical semantics. Keep original files immutable and create a manifest recording each channel, file, sample count, and label source.

### Data rules

1. Keep raw data immutable and out of Git.
2. Split by time or use the benchmark-provided split; never randomly split overlapping windows.
3. Fit preprocessing and scalers on training data only.
4. Exclude anomalous labels from normal-only training windows.
5. Record excluded channels and reasons.
6. Freeze the split before model comparison.

If SMAP/MSL is unsuitable after inspection, consider an ESA telemetry dataset as a second option. Do not begin with multiple datasets; prioritize one well-understood and well-evaluated benchmark.

## 4. System Pipeline

1. Ingest and validate telemetry.
2. Preprocess and generate time-series windows.
3. Train and compare anomaly detectors.
4. Convert scores into alert intervals.
5. Serve predictions and visualize evidence.

A window contains a fixed-length sequence of observations, potentially across multiple channels. Models produce scores; post-processing groups score sequences into alert intervals rather than emitting an alert for every anomalous sample.

## 5. Model Plan

Build complexity gradually; do not begin with a Transformer.

| Stage | Model | Purpose |
|---|---|---|
| Baseline 1 | Rolling statistics / robust z-score | Simple, interpretable reference |
| Baseline 2 | Isolation Forest or another classical detector | Test whether a non-deep model is sufficient |
| Model 1 | Small reconstruction autoencoder | Learn normal windows; score reconstruction error |
| Model 2 (optional comparison) | Compact forecasting model, such as a 1D CNN | Score prediction error for future values |

Choose either the autoencoder or forecasting model as the primary deep model after baseline results. The other is a comparison model only if time permits.

### Scoring and thresholding

- Calculate reconstruction or forecasting errors as anomaly scores.
- Aggregate scores across time and channels carefully.
- Select thresholds on validation data, never on the final test set.
- Preserve per-channel error contributions for alert evidence.

## 6. Evaluation and Research Integrity

Accuracy alone is insufficient because anomalies are rare. Report:

- precision, recall, and F1 (with limitations noted);
- false alarms per unit of time or evaluated interval;
- detection delay from the start of a labelled anomaly to the first alert;
- event-level detection of labelled intervals;
- per-channel results and examples of false positives and false negatives.

Compare models using the same split and evaluation code. See `EXPERIMENTS.md` for the detailed experiment stages (`E0`–`E4`), evaluation protocol, run-record template, and results summary.

### Leakage prevention

- Do not randomly split overlapping windows.
- Do not normalize using test data.
- Do not tune thresholds on test data.
- Do not choose thresholds after inspecting test anomalies.
- Record channels and intervals used for model selection.
- Where supported, reserve a time period or anomaly interval untouched by training and threshold selection.

## 7. Engineering Design

Keep data, training, evaluation, and inference separate. Reusable logic belongs in tested modules; notebooks are for exploration.

Actual repository layout:

```text
SatGuard/
├── AGENTS.md
├── README.md
├── pyproject.toml
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── .github/workflows/ci.yml
├── data/
│   ├── raw/                 # ignored by Git; immutable SMAP/MSL source
│   └── processed/           # generated manifest, ignored by Git
├── artifacts/               # saved run artifacts & leaderboard, ignored by Git
├── configs/                 # experiment, leaderboard, ablation, and sensitivity YAMLs
├── docs/                    # architecture, design, development, project, and research reports
├── scripts/                 # Docker entrypoint & Windows PowerShell Compose helper
├── src/satguard/
│   ├── data/                # ingest, validation, manifest, preprocess, windows, upload
│   ├── models/              # baselines, autoencoder, forecasting
│   ├── training/            # experiment runner, leaderboard, sensitivity, ablation
│   ├── evaluation/          # metrics, validation-only thresholding
│   ├── inference/           # artifact loading, batch scoring, intervals, streaming, investigation
│   └── api/                 # FastAPI app and Pydantic schemas
├── frontend/                # React 19 + TypeScript 5.7 + Vite 6 + Nginx web app
└── tests/                   # backend pytest suite
```

### Engineering requirements

- Config-driven runs: dataset, channel, window size, model, seed, and threshold method.
- Reproducible training: fixed seeds and saved configuration, weights, and results.
- Data validation: missing values, invalid timestamps, duplicates, unexpected shapes, and label consistency.
- Artifact metadata: training data version, preprocessing parameters, model configuration, and threshold.
- Inference consistency: same preprocessing and windowing in training and API.
- Structured logs for inference time, invalid inputs, and errors.
- Tests for windowing, normalization, score aggregation, thresholding, and alert interval generation.
- Start run tracking with CSV/JSON; add MLflow only if useful and time allows.

## 8. Demo and User Interface

The dashboard should answer:

1. What telemetry was observed?
2. When did SatGuard flag an anomaly?
3. How unusual was the score?
4. Which channels contributed most?

Demo flow:

- Select a channel or test segment.
- Plot telemetry with anomaly scores and the selected threshold.
- Distinguish detected intervals from labelled intervals.
- Select an alert to inspect channel-level errors.
- Show a concise evaluation summary.

Show false positives and missed anomalies as well as successful detections. Do not present channel contributions as root-cause diagnosis.

### Suggested stack

Python, NumPy, pandas, scikit-learn, PyTorch, FastAPI, React (TypeScript, Vite), and pytest. Use a laptop for inspection, classical models, small CPU experiments, API, and UI; a GPU is not required for end-to-end execution.

## 9. One-Month Execution Plan

For the granular feature checklist, acceptance criteria, and current completion status across Phases 0–3, see `FEATURES.md`. The weekly milestones below align with that phased plan:

### Week 1 — Dataset and baseline
- Download and inspect the benchmark.
- Produce the data manifest and label inspection report.
- Implement time-aware splitting and window generation.
- Implement rolling-statistics baseline and evaluation.

**Exit condition:** One command loads a channel, runs the baseline, and produces an evaluation report.

### Week 2 — Model experiments
- Implement a small autoencoder.
- Add forecasting only if the first model and evaluation are stable.
- Compare models on the same split; tune thresholds on validation data only.
- Investigate false positives and false negatives.

**Exit condition:** Results table, reproducible configuration, and saved model artifact.

### Week 3 — Inference and product layer
- Build inference module and API.
- Implement alert grouping and channel-level evidence.
- Build the dashboard.
- Test preprocessing and inference consistency.

**Exit condition:** A user can inspect telemetry, score, alerts, and evaluation for a test segment.

### Week 4 — Robustness and polish
- Run final experiments from clean configurations.
- Test a held-out period or channel if supported by the data.
- Analyze failure cases and document limitations.
- Add setup guide and architecture diagram.
- Record a short demo and prepare a concise technical report.

Stretch work—second dataset, advanced model, or deployment—only after the core is complete.

### Post-Phase-3 Development Order (Completed)

With Phases 0–3 complete, the project prioritized **features and empirical understanding before adding new model architectures**:

1. **Documentation and roadmap alignment** — *Complete.*
2. **Streaming telemetry simulation** — *Implemented & verified (`src/satguard/inference/streaming.py`, `tests/test_phase4_streaming.py`).* Pure Python chronological replay of stored telemetry using artifact `window_length`/`stride`, provisional/finalized intervals, `pause`/`resume`/`reset`, pacing-only `replay_speed`, and evaluation-only ground-truth comparison (exact end-of-stream parity with `score_telemetry_batch`).
3. **Anomaly investigation and evidence-based explanations** — *Implemented & verified (`src/satguard/inference/investigation.py`, `tests/test_phase4_investigation.py`).* Pure Python investigation reports (`IntervalInvestigationReport`) combining interval boundaries/scores, model/run provenance, deterministic ranked channel contributions where supported (`available=False` for `E2`), bounded raw-telemetry context windows, and evaluation-only ground-truth overlap (never claiming physical root-cause diagnosis).
4. **Multichannel anomaly detection investigation** — *M1/M2 complete (`src/satguard/training/ablation.py`, `docs/research/reports/multichannel_investigation.md`); M3 deferred.* `feature_0`-only (`M1`) improved SMAP across all 4 models (`E1`, `E1-EWMA`, `E3`, `E4`) but was mixed on MSL; `channel_agg="max"` (`M2`) showed no consistent advantage. M3 (cross-feature modeling) is deferred pending stronger evidence.
5. **Model upgrade review** — *Deferred decision.* Any attention-based or Transformer-style model requires a documented limitation in current results, explicit hypothesis, baselines to beat, datasets/splits/metrics, compute/memory constraints, and a clear keep/reject decision rule.
6. **UI/UX Investigation, Streaming Replay & SatGuard 2.0 Product Redesign** — *Implemented & verified (`FEATURES.md` Section 5 & `SATGUARD_2.0_ROADMAP.md` Phases 1–7).* Exposes `POST /investigate`, `POST /stream/replay`, `GET /demo/scenario`, `GET /research/artifacts`, `GET /runs/{run_id}/evaluation`, and full-stack Docker Compose deployment.

## 10. Priorities

`FEATURES.md` serves as the authoritative feature scope and prioritization checklist. At a high level:

### Must have
- Verified dataset and documented split
- At least two meaningful baselines
- One compact deep model
- Fair evaluation and failure analysis
- Reproducible pipeline
- Working inference and clear demo

### Nice to have
- Second deep model
- API and dashboard polish
- Experiment tracking tool
- Additional dataset

### Cut if time is tight
- Transformers or large sequence models
- Unsupported multi-mission generalization claims
- Cloud deployment before local inference is stable
- Elaborate UI features
- Fault diagnosis or root-cause claims

## 11. First Deliverable

Before model development, create a dataset feasibility notebook reporting available channels and sample counts, label format and anomalous intervals, missing/invalid values, train/test boundaries, and plots of normal and anomalous segments for selected channels.

This report determines whether the benchmark supports the intended experiment. Once feasibility is established, freeze the split and implement the baseline.

## 12. Success Criteria

SatGuard is successful when the project can clearly answer:

- What kinds of unusual telemetry patterns does it detect?
- How does it compare with simple methods?
- At what false-alarm rate and detection delay?
- Where does it fail?
- Can another person reproduce the results?

Only report measured results. Do not invent performance numbers or describe SatGuard as deployed in spacecraft operations.
