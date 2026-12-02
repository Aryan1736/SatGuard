# SatGuard Dataset Guide

## Purpose

This document defines the dataset strategy and the checks required before SatGuard trains or evaluates an anomaly detector. The initial target is the **NASA SMAP/MSL telemetry benchmark**, using the public data associated with the [Telemanom repository](https://github.com/khundman/telemanom).

The dataset must be inspected before its file layout, labels, sampling cadence, or channel coverage are assumed. This document is a plan, not a claim that the data has already been downloaded or validated.

## Initial dataset scope

- **Primary dataset:** NASA SMAP/MSL telemetry benchmark.
- **Initial task:** inspect channel files, sample counts, labels, train/test organization, missing values, and temporal structure.
- **Fallback:** consider the ESA telemetry dataset only if the primary benchmark is unsuitable after inspection. Do not begin with both datasets.
- **Intended use:** research prototype for time-series anomaly detection, not operational spacecraft monitoring.

## First deliverable: feasibility report

Before model development, create a dataset inspection report or notebook that records:

- available channels and sample counts;
- file names and file roles (train, test, labels, or other), as verified from the actual data;
- label representation and anomalous intervals;
- sampling cadence, if it can be established;
- missing, invalid, duplicate, or non-finite values;
- train/test boundaries and any supplied benchmark split;
- plots of representative normal and anomalous segments;
- channels or intervals excluded, with reasons.

Do not infer that all channels have equal lengths, identical label semantics, or identical sampling cadence. Record unknowns explicitly.

## Data handling rules

1. Keep downloaded source files immutable under `data/raw/` and exclude raw data from Git unless the project explicitly establishes otherwise.
2. Store generated or transformed data separately under `data/processed/`; exclude it from Git by default.
3. Create a manifest for each included channel with source file(s), sample count, label source, split, and validation notes.
4. Preserve the benchmark-provided split when applicable. Otherwise, split chronologically; do not randomly shuffle overlapping windows.
5. Fit scalers and any learned preprocessing using training data only. Apply the saved transform to validation and test data.
6. Keep anomalous labels out of normal-only training windows. Document how windows intersecting labeled intervals are handled.
7. Select model and alert thresholds using validation data only. Do not tune against the final test labels.
8. Keep a record of every excluded channel, interval, or sample and the reason for exclusion.
9. Do not silently repair, interpolate, or discard data. Document each transformation and its rationale.

## Dataset manifest

Create a machine-readable manifest (for example, CSV or JSON) after inspecting the source. Suggested fields:

| Field | Meaning |
|---|---|
| `channel_id` | Dataset channel identifier, preserved as provided |
| `source_files` | Original file path(s) or source identifiers |
| `sample_count` | Number of observations inspected |
| `split` | Verified train/validation/test assignment |
| `label_source` | File or metadata from which labels were obtained |
| `label_format` | Verified representation of labels |
| `sampling_cadence` | Verified cadence, or `unknown` |
| `missing_count` | Count of missing or non-finite values |
| `duplicate_count` | Count of duplicate samples/timestamps, if applicable |
| `included` | Whether the channel is used in the experiment |
| `notes` | Validation findings and exclusion rationale |

Use actual verified values; do not populate the manifest from assumptions.

## Preprocessing and windowing

- Keep channel identity and temporal order intact.
- Record the window length, stride, feature/channel selection, and label-to-window rule in configuration.
- Ensure window generation cannot cross split boundaries.
- Document whether a window is labeled anomalous when any point, a minimum fraction, or another explicitly defined condition overlaps a labeled interval.
- Ensure normal-only training windows do not overlap labeled anomalies.
- Fit normalization on training data only and persist its parameters with the model artifact.
- Keep reusable preprocessing code shared between training, evaluation, and inference.

Exact window size, stride, label aggregation, and handling of gaps are **not decided yet**; choose them after feasibility inspection and record the decision before final evaluation.

## Evaluation data policy

- Use the same documented split and evaluation implementation for every model comparison.
- Use validation data for model selection and threshold selection.
- Reserve test data for final reporting.
- Report results at both point and event/interval level where supported by the labels.
- Keep per-channel results and record the channels included in aggregate metrics.
- Document limitations in label quality, benchmark construction, and generalization.

## Dataset versioning and reproducibility

Record in each experiment:

- dataset name and source URL;
- download date and version/commit or archive identifier, when available;
- checksums for downloaded source files where practical;
- manifest version;
- split definition;
- preprocessing and windowing configuration;
- exclusions and rationale.

Do not commit credentials, private data, or large raw dataset files. Provide setup/download instructions and expected file locations in the project README once the ingestion workflow is implemented.

## Current status

- [ ] Primary benchmark downloaded
- [ ] Source files and label metadata inspected
- [ ] Feasibility report completed
- [ ] Dataset manifest created
- [ ] Split and label semantics documented
- [ ] Preprocessing/windowing decisions recorded
- [ ] Dataset validation tests added

**Current status: not yet verified.** Update this checklist only after each item is completed and checked against the actual files.
