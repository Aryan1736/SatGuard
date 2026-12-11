# SatGuard — Dataset Feasibility Report (NASA SMAP/MSL)

**Status:** Historical Phase 0 report (`2026-12-02`). Feasibility inspection and initial subset decision were recorded here; manifest generation, chronological validation split, and preprocessing/windowing decisions were subsequently completed in Phase 1 (see [`DATASET.md`](../DATASET.md)).

**Branch:** `feat/dataset-feasibility`

**Stage:** Phase 0 (`FEATURES.md`) / `E0` (`EXPERIMENTS.md`)

---

## 1. Source, Licensing & Local Setup

- **Primary benchmark:** NASA SMAP and MSL spacecraft telemetry benchmark associated with [`khundman/telemanom`](https://github.com/khundman/telemanom) (**Apache 2.0 License**, Caltech/JPL copyright).
- **Download source:** Downloaded via `kagglehub` from [`patrickfleith/nasa-anomaly-detection-dataset-smap-msl`](https://www.kaggle.com/datasets/patrickfleith/nasa-anomaly-detection-dataset-smap-msl) (version `1`) because the original S3 URL (`https://s3-us-west-2.amazonaws.com/telemanom/data.zip`) returned `HTTP 403 Forbidden`.
- **Local directory:** `data/raw/smap_msl/` (ignored by root `.gitignore` rule `data/`):
  - `labeled_anomalies.csv` (`3,956` bytes; matches upstream `khundman/telemanom` byte-for-byte, `SHA256: 057ce2d6c8875982bf4e5404aefea14efdcbce413d80826d2b737c95b59b7539`)
  - `train/` (`82` `.npy` files)
  - `test/` (`82` `.npy` files; exact filename parity with `train/`)

---

## 2. Array Inspection (`train/` and `test/` `.npy` Files)

All `164` `.npy` files (`82` train, `82` test) were loaded with `numpy` (`allow_pickle=False`):

- **Shape & dtype:** Every file is a non-empty `2D` `float64` array (`(N, D)`). No empty, 1D, >2D, or malformed arrays were found.
- **Train/test compatibility:** Every channel has matching `ndim=2`, matching feature dimension `D`, and matching `float64` dtype between `train/` and `test/`.
- **Finite values:** All `164` arrays are **100% finite** (`0` `NaN`, `0` `+Inf`, `0` `-Inf` across all files).
- **Feature dimensions (`D`):**
  - `54` channels have `D = 25` features (all `SMAP` channels).
  - `28` channels have `D = 55` features (`27` labeled `MSL` channels + unlabeled `T-10`).
  - Across all `82` channels, column `0` is continuous-valued and columns `1..D-1` take only `{0.0, 1.0}` in both `train/` and `test/`.
  - **Zero-variance training warning:** `14` channels (`B-1`, `C-2`, `D-12`, `D-13`, `D-14`, `D-2`, `D-7`, `D-8`, `D-9`, `G-2`, `M-6`, `P-4`, `S-2`, `T-5`) have `std(train[:, 0]) == 0.0` while `std(test[:, 0]) > 0`.
- **Sample counts (`N`):**
  - `train/`: min `312`, median `2,669`, max `4,308`, total `196,746` samples.
  - `test/`: min `670`, median `7,879`, max `8,640`, total `510,225` samples.

---

## 3. Label Inspection (`labeled_anomalies.csv`)

- **Schema & rows:** `82` rows with columns `['chan_id', 'spacecraft', 'anomaly_sequences', 'class', 'num_values']` (`55` `SMAP` rows, `27` `MSL` rows), covering `81` unique `chan_id`s.
- **Format notes:**
  - `anomaly_sequences` parses as a Python list of `[start, end]` integer pairs.
  - `class` uses unquoted bracketed tokens (e.g., `[point]`, `[contextual]`), which are not valid JSON or Python string literals (`ast.literal_eval` fails). Unique tokens observed: `contextual`, `point`.
- **Bounds & consistency:**
  - `num_values == test_len` for all `82/82` rows.
  - `105` total anomaly intervals (`69` in `SMAP` rows, `36` in `MSL` rows); all satisfy `0 <= start <= end < test_len` and `len(anomaly_sequences) == len(class)`.
  - **Unsorted intervals:** `P-1`, `E-12`, and `P-11` list `anomaly_sequences` out of chronological order; all three are disjoint once sorted.
- **Unresolved discrepancies (preserved without guessing):**
  1. **Duplicate `P-2`:** Row `17` (`[[5350, 6575]]`, `[point]`, `num_values=8209`) and Row `51` (`[[5300, 6420]]`, `[point]`, `num_values=8209`) both reference `P-2` (`SMAP`, `(8209, 25)` test array) with different, overlapping intervals.
  2. **Missing `T-10`:** `T-10.npy` exists in `train/` `(425, 55)` and `test/` `(670, 55)` (`55` features, matching `MSL`), but has no row in `labeled_anomalies.csv`.

---

## 4. Split Semantics & Sampling Cadence

- **What the inspected files establish:**
  - `data/raw/smap_msl/` contains separate `train/` and `test/` directories with `82` matching `.npy` filenames.
  - `labeled_anomalies.csv` provides `num_values` matching `test/<chan_id>.npy` row counts (`82/82` rows) and `anomaly_sequences` indices within `[0, test_len - 1]`.
  - No label file accompanies `train/`, and no separate validation split is supplied.
- **Unresolved from local files:** Whether `train/` contains exclusively normal (anomaly-free) telemetry is **unresolved** from the inspected files alone (and was not directly verified from upstream Telemanom paper/README text in this inspection). A chronological validation split must also be designed before threshold tuning.
- **Sampling cadence:** **Unknown.** Neither the `.npy` arrays nor `labeled_anomalies.csv` contain timestamps or sampling-interval metadata.

---

## 5. Initial Analysis Subset Decision

- **Approved initial subset:** The **`53` unambiguous `SMAP` channels** (`D = 25` features).
- **Exclusions & raw-data retention:**
  - **Exclude `P-2`** from the initial subset because its duplicate rows in `labeled_anomalies.csv` (rows `17` and `51`) contain conflicting overlapping anomaly intervals (`[[5350, 6575]]` vs. `[[5300, 6420]]`).
  - **Exclude `T-10`** from the initial subset because it has no corresponding row in `labeled_anomalies.csv`.
  - **Retain raw files:** Keep the raw `.npy` files for both `P-2` and `T-10` unmodified under `data/raw/smap_msl/`; do not delete or alter them.
  - **MSL channels:** Keep the `27` labeled `MSL` channels (`D = 55`) as a separate possible analysis group, not part of this initial `SMAP` subset.
- **Count reconciliation (`82` total channels):** `53` (unambiguous `SMAP`) + `1` (`P-2`, excluded) + `27` (labeled `MSL`, separate group) + `1` (`T-10`, excluded) = `82` channels.
- **Preserved caveats for the selected `53` `SMAP` channels:**
  - **Zero-variance training feature:** `12` of the `53` `SMAP` channels (`B-1`, `C-2`, `D-12`, `D-13`, `D-14`, `D-2`, `D-7`, `D-8`, `D-9`, `G-2`, `P-4`, `S-2`) have `std(train[:, 0]) == 0.0` while `std(test[:, 0]) > 0` (`2` `MSL` channels, `M-6` and `T-5`, also have `std(train[:, 0]) == 0.0`, `14` total across all `82` channels). Downstream scalers must handle zero-variance features without division by zero.
  - **Unsorted intervals:** `P-1`, `E-12`, and `P-11` list `anomaly_sequences` out of chronological order in `labeled_anomalies.csv` and require sorting (all three are disjoint once sorted).

---

## 6. Deferred Decisions

- Dataset manifest generation (`DATASET.md` checklist).
- Chronological validation split boundary definition.
- Window size, stride, label aggregation, and zero-variance scaling policy.
