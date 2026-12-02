# SatGuard Experiments

## Purpose

This document defines how SatGuard experiments are planned, run, recorded, and compared. The goal is to evaluate telemetry anomaly-detection approaches fairly and reproducibly—not to claim flight readiness.

## Research question

Can compact self-supervised time-series models detect unusual spacecraft telemetry more effectively than statistical and classical baselines on held-out time periods, while maintaining a manageable false-alarm rate?

## Current status

- [ ] Dataset feasibility inspection completed
- [ ] Evaluation split and label interpretation verified
- [ ] Baseline experiments completed
- [ ] Learned-model experiments completed
- [ ] Results reviewed and documented

Do not mark an experiment complete until its configuration, outputs, and evaluation procedure are recorded.

## Experiment principles

1. Use time-ordered train, validation, and test partitions; do not randomly split overlapping windows.
2. Fit preprocessing parameters, including scalers, on training data only.
3. Use validation data to select thresholds and model settings. Keep test data for final evaluation.
4. Record dataset version/source, channels, split boundaries, preprocessing, window settings, random seeds, model configuration, and software versions.
5. Compare models on the same eligible channels and evaluation intervals wherever possible.
6. Report limitations, missing labels, class imbalance, and any deviations from the planned protocol.
7. Do not tune against the test set or present exploratory results as final results.

## Planned experiment stages

### E0 — Dataset and label feasibility

**Question:** Are the available SMAP/MSL files, telemetry channels, timestamps, and anomaly labels suitable for a defensible time-based evaluation?

Record:
- Dataset source and version/download date
- File inventory and schema
- Channel and time coverage
- Label format and interpretation
- Missing, duplicated, or irregular timestamps
- Candidate chronological split boundaries
- Known limitations or unresolved assumptions

**Exit criterion:** A feasibility report establishes what can be evaluated and identifies any blockers. Do not proceed with assumed label semantics.

### E1 — Simple statistical baseline

**Candidate:** Rolling statistics and/or robust z-score anomaly scoring.

Record the exact statistic, rolling window, minimum history, handling of missing values, and threshold-selection method. Fit or estimate any parameters using training data only.

### E2 — Classical baseline

**Candidate:** Isolation Forest.

Record feature construction, contamination/threshold handling, random seed, and all training settings. Ensure the model is trained only on the designated training period and that validation is used for threshold selection where applicable.

### E3 — Compact reconstruction model

**Candidate:** A small time-series autoencoder trained without anomaly labels (self-supervised reconstruction).

Record architecture, input window length, stride, loss, optimizer, learning rate, batch size, epoch/early-stopping rule, seed, and checkpoint-selection criterion. Define the anomaly score from reconstruction error and select its threshold on validation data.

### E4 — Optional forecasting model

**Candidate:** A compact 1D CNN forecasting model.

Run only if dataset feasibility and the earlier experiments leave sufficient time. Record forecast horizon, input window, loss, architecture, and scoring/threshold method.

## Evaluation metrics

Report metrics appropriate to the verified labels and evaluation protocol:

- Precision, recall, and F1
- False alarms per unit time or evaluation interval
- Detection delay, where event timing supports it
- Event-level detection rate
- Per-channel results and aggregate results

Document the exact definitions and aggregation method. Point-wise and event-level metrics are not interchangeable. If a metric cannot be computed reliably from the available labels, state why rather than estimating it.

## Experiment record template

Create one record for each run, for example in a results table or a separate run file.

| Field | Value |
|---|---|
| Experiment/run ID | |
| Date | |
| Dataset source/version | |
| Channels and time range | |
| Train/validation/test boundaries | |
| Preprocessing and scaler fit period | |
| Window length / stride | |
| Model and configuration | |
| Random seed | |
| Threshold-selection method | |
| Software/dependency versions | |
| Metrics and aggregation | |
| Artifact/checkpoint location | |
| Notes, limitations, deviations | |

## Results summary

Populate this table only after runs have been completed under the documented protocol.

| Experiment | Precision | Recall | F1 | False alarms | Detection delay | Event-level result | Notes |
|---|---:|---:|---:|---:|---:|---|---|
| Statistical baseline | — | — | — | — | — | — | Not run |
| Isolation Forest | — | — | — | — | — | — | Not run |
| Reconstruction autoencoder | — | — | — | — | — | — | Not run |
| Optional 1D CNN forecaster | — | — | — | — | — | — | Not run |

## Interpretation and reporting

- Compare performance alongside false-alarm burden; do not optimize F1 alone.
- Include per-channel variation and discuss whether aggregate scores hide weak channels.
- Explain the thresholding procedure and its operational implications.
- Separate observed results from hypotheses and future work.
- Avoid claims of real-world spacecraft safety, operational deployment, or flight readiness.

## Completion checklist

- [ ] Dataset and label assumptions verified and documented
- [ ] Time-based split fixed before final evaluation
- [ ] Baselines implemented and evaluated
- [ ] Learned model evaluated with the same protocol
- [ ] Metrics and aggregation definitions documented
- [ ] Run configurations and artifacts reproducible
- [ ] Results, limitations, and deviations written up
