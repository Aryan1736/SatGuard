# SatGuard 2.0 — User Workflows

This document describes the SatGuard 2.0 product journeys implemented across `/`, `/demo`, `/overview`, `/runs`, `/telemetry`, and `/research`.

## 1. Primary navigation model

The implemented navigation (`AppShell.tsx`) is organized around user goals:

- **Home (`/`)** — understand SatGuard, explore the 3D SMAP hero, and choose how to begin (`Try Demo` or `Open Workspace`).
- **Demo Mode (`/demo`)** — walk through the 5-concept guided onboarding and run a self-contained example analysis.
- **Mission Overview (`/overview`)** — see API/service readiness and discovered model runs.
- **Analyze Telemetry (`/telemetry`)** — run guided scoring, two-run comparison, chronological stream replay, and interval investigation.
- **Experiment Runs (`/runs`)** — browse, filter, and inspect saved experiment run metadata and per-channel evaluations.
- **Research & Models (`/research`)** — inspect model/dataset catalogs, SMAP/MSL comparisons, threshold sensitivity, and M1/M2 ablations.
- **How SatGuard Works (`/#telemetry-primer`)** — learn the basic concepts and research limitations on the landing page.

## 2. First-time user journey (Implemented in `/demo`)

1. Arrive at Home (`/`) and read the plain-language explanation: SatGuard analyzes spacecraft telemetry for unusual temporal patterns, and an anomaly is not proof of a physical fault.
2. Choose **Try Demo** to open `/demo`.
3. Optionally step through, skip, or reopen the 5-concept **Guided Onboarding** (`Telemetry Data`, `Anomaly Scores`, `Detection Thresholds`, `Detected Intervals`, `Investigation Evidence`).
4. Review the preconfigured scenario card, which visibly labels data provenance (`NASA SMAP Public Benchmark` vs. `Synthetic / Simulated Demo Data`) and the selected model artifact.
5. Click **Run Demo Analysis** to execute real backend inference (`POST /score`) without training models, editing YAML, or selecting IDs.
6. Review the plain-language summary, `ScoreTimelineChart`, flagged intervals table, and `IntervalInvestigationPanel` (`POST /investigate`), or see actionable recovery guidance if the backend or artifacts are unavailable.

The default journey should not require training, editing YAML, selecting thresholds, or understanding model internals.

## 3. Analyze Telemetry guided workflow (Implemented in `/telemetry`)

1. Open **Analyze Telemetry** (`/telemetry`) and follow the 4-stage progress rail (`1. Source` → `2. Configure` → `3. Execute` → `4. Results`).
2. **Step 1 — Choose a data source** via three clear paths:
   - **Path A (`Bundled SMAP/MSL`):** Browse manifest-backed NASA SMAP/MSL channels, inspect spacecraft/sample/test-split/ground-truth availability, and select a target model run.
   - **Path B (`Custom Upload (.npy / .csv)`):** Review file requirements (`.csv` or `.npy` with `allow_pickle=False`, 2D finite numeric matrix, `10 MiB` max, non-persisted session-only notice), upload & validate against the selected `(run_id, channel_id)` artifact.
   - **Path C (`Existing Model Run`):** Filter and inspect trained runs (`model_type`, dataset, window/stride, expected input features, trained channels) before selecting a compatible channel.
3. **Steps 2–4 — Configure, validate, and execute:** Review the beginner-friendly selection summary and pre-execution validation checks; optionally expand **Advanced Options** for `merge_gap_steps`, `min_interval_steps`, investigation context windows, `top_k_channels`, ground-truth overlap, or two-run comparison; execute `POST /score` (or `POST /stream/replay`) with `Cancel` and `Retry` support.
4. **Step 5 — Continue to results:** Review the completion banner, `ScoreTimelineChart`, `IntervalsTableCard` (with CSV/JSON export), `RunComparisonView`, `StreamReplayPlayer`, and `IntervalInvestigationPanel`.

Never imply that an arbitrary CSV is compatible until the actual upload parser and model artifact constraints have been checked.

## 4. Researcher journey (Implemented in `/research`)

1. Open **Research & Models** (`/research`).
2. Review the Research Overview, 5-model catalog (`RobustZScoreBaseline`, `EWMABaseline`, `IsolationForestBaseline`, `ReconstructionAutoencoder`, `ForecastingCNN`), and dataset catalog (`SMAP`, `MSL`, `Synthetic Demo`).
3. Browse and filter discovered runs (`GET /runs`) and jump directly to `/runs?run=...` or `/telemetry?run=...&channel=...`.
4. Compare benchmark metrics separately for `SMAP` and `MSL` (`GET /research/artifacts`), inspecting protocol compatibility notices, pointwise vs. event-level metrics, false-alarm burden, detection delay, and explicit unavailable notices for uncomputed Point-Adjusted and ROC-AUC/PR-AUC metrics.
5. Inspect per-channel evaluation (`GET /runs/{run_id}/evaluation`), validation-selected threshold sensitivity (`E1`/`E3`), M1/M2 multichannel ablations, and toggle **Research Mode** for split, scaling, and comparability caveats.

Do not synthesize missing experiment records. If data is unavailable, say so.

## 5. Mission Overview content hierarchy

The overview should prioritize:

1. API/service readiness in understandable terms.
2. Current dataset or demo context.
3. Recent analyses or available runs.
4. A small anomaly summary when a real result exists.
5. A prominent next action.

Avoid turning the overview into a wall of metric cards or a duplicate of Research & Models.

## 6. Results page content hierarchy (Implemented in `/telemetry` & `/demo`)

The results experience answers, in order:

1. **What happened?** Plain-language completion summary (`AnalysisSummary`) presenting zero detections as a valid `Within Threshold` result rather than an error.
2. **Where and when?** Dataset/channel context, timestep/window counts, and `ScoreTimelineChart` with interactive hover score readout and clickable detected interval bands.
3. **What did the model observe?** Telemetry plot with detected intervals (`#F25C38`) visually separated from validation threshold (`#F59E0B`) and reference ground-truth intervals (`#38BDF8`), plus `IntervalsTableCard` (with GT overlap, detection delay, missed GT coverage, and CSV/JSON export) and `StreamReplayPlayer` (chronological playback with step scrubber and completion state).
4. **How unusual was it?** Peak and mean anomaly scores compared against the saved validation threshold, plus optional run-level benchmark context (`run_summary.json`) and two-run `RunComparisonView`.
5. **What evidence is available?** Structured `IntervalInvestigationPanel` with Interval Overview, Ranked Channel Evidence, aligned Bounded Telemetry Context Window, Ground-Truth Overlap, and `Previous Interval` / `Next Interval` navigation.
6. **What are the limitations?** Explicit research-integrity notices: anomaly scores are not failure probabilities, channel contributions do not establish physical root causes, model agreement does not establish correctness, and missing ground truth is never treated as normal telemetry.

## 7. State design requirements

Every major workflow must intentionally design:

- Initial / not yet configured.
- Loading / processing.
- Success / results available.
- Empty / no runs or no intervals.
- Unavailable / missing dataset or artifact.
- Validation error / user input needs correction.
- Service error / API unavailable or request failed.

Error messages should say what happened, what the user can do next, and whether retrying is safe. Technical details may be available behind an expandable diagnostic section.
