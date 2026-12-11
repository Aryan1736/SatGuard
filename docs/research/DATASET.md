# SatGuard Dataset Guide

## Purpose

This document defines the dataset strategy and the checks required before SatGuard trains or evaluates an anomaly detector. The initial target is the **NASA SMAP/MSL telemetry benchmark**, using the public data associated with the [Telemanom repository](https://github.com/khundman/telemanom).

The dataset was inspected before its file layout, labels, sampling cadence, or channel coverage were assumed. See [Current status](#current-status) below and [reports/dataset_feasibility.md](reports/dataset_feasibility.md) for the verified feasibility findings.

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

Window size (`100`), stride (`10`), label aggregation (`overlap_any`), and zero-variance handling (`1.0` std fallback) were decided after feasibility inspection and are recorded in [Current status](#current-status) below.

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

- [x] Primary benchmark downloaded
- [x] Source files and label metadata inspected
- [x] Feasibility report completed
- [x] Dataset manifest created
- [x] Split and label semantics documented
- [x] Preprocessing/windowing decisions recorded
- [x] Dataset validation tests added

**Current status: downloaded, inspected, and validated with machine-readable manifest (`data/processed/smap_msl_manifest.json`) and synthetic-fixture tests; Phase 1 split (`train/` chronological tail for `val`, `test/` untouched), `overlap_any` window labeling, zero-variance `1.0` std fallback, and `100`/`10` window/stride defaults documented.**

### Verified feasibility findings (`2026-12-02`)

- **Local location:** `data/raw/smap_msl/` (excluded from Git via root `.gitignore` rule `data/`).
- **Download source & license:** Downloaded via `kagglehub` from [`patrickfleith/nasa-anomaly-detection-dataset-smap-msl`](https://www.kaggle.com/datasets/patrickfleith/nasa-anomaly-detection-dataset-smap-msl) (version `1`), mirroring `khundman/telemanom` (**Apache 2.0 License**, Caltech/JPL copyright). Original S3 URL (`https://s3-us-west-2.amazonaws.com/telemanom/data.zip`) returned `HTTP 403 Forbidden`.
- **Arrays (`train/` and `test/`):** `82` `.npy` files each with exact filename parity; all `164` arrays are non-empty `2D` `float64` with `0` `NaN`/`+Inf`/`-Inf` values and matching train/test feature dimensions (`54` channels with `25` features; `28` channels with `55` features). Column `0` is continuous and columns `1..D-1` are `{0.0, 1.0}`; `14` channels have `std(train[:, 0]) == 0.0`.
- **Labels (`labeled_anomalies.csv`):** Matches upstream `khundman/telemanom` byte-for-byte (`SHA256: 057ce2d6c8875982bf4e5404aefea14efdcbce413d80826d2b737c95b59b7539`). `82` rows (`55` `SMAP`, `27` `MSL`), `num_values == test_len` for `82/82` rows, `105` intervals all within `[0, test_len - 1]`. `class` uses unquoted bracketed tokens (`point`, `contextual`). Three channels (`P-1`, `E-12`, `P-11`) have unsorted (disjoint) intervals.
- **Unresolved discrepancies:** `P-2` appears twice in `labeled_anomalies.csv` with conflicting overlapping intervals (`[[5350, 6575]]` vs `[[5300, 6420]]`); `T-10` (`55` features) exists in `train/` and `test/` with no row in `labeled_anomalies.csv`.
- **Sampling cadence:** Unknown (no timestamps or cadence metadata in `.npy` or CSV files).
- **Initial analysis subset (decided):** Use the `53` unambiguous `SMAP` channels (`25` features). Exclude `P-2` (duplicate CSV rows with conflicting anomaly intervals) and `T-10` (missing from `labeled_anomalies.csv`), while retaining the raw `.npy` files for both unmodified. Keep the `27` labeled `MSL` channels (`55` features) as a separate possible analysis group, not part of this initial subset. Preserve the caveats that `12` channels in the `53`-channel `SMAP` subset (`B-1`, `C-2`, `D-12`, `D-13`, `D-14`, `D-2`, `D-7`, `D-8`, `D-9`, `G-2`, `P-4`, `S-2`) have `std(train[:, 0]) == 0.0` and that `P-1`, `E-12`, and `P-11` have unsorted `anomaly_sequences`. See [reports/dataset_feasibility.md](reports/dataset_feasibility.md) for full details.
- **Fallback status:** Not switching to ESA telemetry; SMAP/MSL is feasible.
