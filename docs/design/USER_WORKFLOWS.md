# SatGuard 2.0 — User Workflows

This document describes the intended product journeys. It does not assert that all journeys are implemented yet.

## 1. Primary navigation model

The proposed navigation is organized around user goals:

- **Home** — understand SatGuard and choose how to begin.
- **Mission Overview** — see system readiness, selected analysis context, and recent activity.
- **Analyze Telemetry** — start a guided analysis.
- **Anomaly Reports** — browse and inspect detected intervals.
- **Research & Models** — inspect experiments and evaluation evidence.
- **How SatGuard Works** — learn the basic concepts and limitations.
- **Settings** — configuration that is genuinely user-facing.

Do not create a navigation item unless it has a meaningful user task and implemented content. Route names can be adapted after the Phase 1 route audit.

## 2. First-time user journey (Implemented in `/demo`)

1. Arrive at Home (`/`) and read the plain-language explanation: SatGuard analyzes spacecraft telemetry for unusual temporal patterns, and an anomaly is not proof of a physical fault.
2. Choose **Try Demo** to open `/demo`.
3. Optionally step through, skip, or reopen the 5-concept **Guided Onboarding** (`Telemetry Data`, `Anomaly Scores`, `Detection Thresholds`, `Detected Intervals`, `Investigation Evidence`).
4. Review the preconfigured scenario card, which visibly labels data provenance (`NASA SMAP Public Benchmark` vs. `Synthetic / Simulated Demo Data`) and the selected model artifact.
5. Click **Run Demo Analysis** to execute real backend inference (`POST /score`) without training models, editing YAML, or selecting IDs.
6. Review the plain-language summary, `ScoreTimelineChart`, flagged intervals table, and `IntervalInvestigationPanel` (`POST /investigate`), or see actionable recovery guidance if the backend or artifacts are unavailable.

The default journey should not require training, editing YAML, selecting thresholds, or understanding model internals.

## 3. Custom telemetry journey

1. Open Analyze Telemetry and choose **Upload my data**.
2. Show supported file types, size limits, expected shape/columns, and any timestamp requirements before the user selects a file.
3. Validate the file and show a preview/summary of the parsed data.
4. Explain validation failures in actionable language (for example, missing values, unsupported extension, invalid dimensions, or incompatible feature count).
5. Present a recommended default model/run only when a compatible artifact is available.
6. Put advanced options behind an explicit disclosure control.
7. Run the analysis and show progress/errors.
8. Present results and investigation evidence.
9. Allow export where supported.

Never imply that an arbitrary CSV is compatible until the actual upload parser and model artifact constraints have been checked.

## 4. Researcher journey

1. Open Research & Models.
2. Select a dataset, experiment run, model, and channel from the available verified metadata.
3. Inspect model configurations and evaluation protocol.
4. Compare point-level and event-level metrics, false-alarm burden, and detection delay.
5. Inspect feature ablations, threshold sensitivity, and per-channel behavior when records exist.
6. Open the associated telemetry and investigation evidence.

Do not synthesize missing experiment records. If data is unavailable, say so.

## 5. Mission Overview content hierarchy

The overview should prioritize:

1. API/service readiness in understandable terms.
2. Current dataset or demo context.
3. Recent analyses or available runs.
4. A small anomaly summary when a real result exists.
5. A prominent next action.

Avoid turning the overview into a wall of metric cards or a duplicate of Research & Models.

## 6. Results page content hierarchy

The results experience should answer, in order:

1. **What happened?** Plain-language summary of the analysis.
2. **Where and when?** Channel and time/index range.
3. **What did the model observe?** Telemetry plot with detected intervals.
4. **How unusual was it?** Anomaly score and threshold, explained in context.
5. **What evidence is available?** Channel contributions/context from the investigation API.
6. **What are the limitations?** Model output is not a confirmed fault or root-cause diagnosis.

When ground-truth labels are available, visually distinguish them from model detections. Do not conflate labels with predictions.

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
