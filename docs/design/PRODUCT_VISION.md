# SatGuard 2.0 — Product Vision

## 1. Product definition

**SatGuard is a research-driven spacecraft telemetry anomaly detection prototype with an accessible monitoring and investigation experience.** It analyzes telemetry time series, identifies unusual intervals, and presents evidence that helps a person inspect what happened.

SatGuard is a portfolio and research prototype. It is not flight-qualified, is not a spacecraft operations product, and must never be described as safe for operational mission use.

## 2. Product goals

SatGuard 2.0 has two equally important goals:

1. **Research credibility:** preserve sound data handling, reproducible experiments, fair model comparisons, honest metrics, and evidence-based investigation.
2. **Product usability:** let a person with limited technical knowledge understand the purpose of SatGuard, start an analysis, and interpret its output without first learning ML terminology.

The product should feel like a focused spacecraft monitoring and anomaly investigation application—not an unstructured collection of engineering controls.

## 3. Audiences

### Beginner / evaluator

Wants to understand what SatGuard does and try a working example. Should not need to train a model, understand experiment configuration, or prepare a NASA dataset.

### User with custom telemetry

Has a compatible telemetry file and wants to validate it, run a supported analysis, inspect unusual intervals, and export results.

### Researcher / developer

Needs access to experiment runs, model configurations, thresholds, evaluation metrics, dataset comparisons, and detailed evidence.

## 4. Three usage levels

### Demo Mode — default entry point

- A verified, bundled example scenario.
- No model training required.
- A clear action to run or open the example analysis.
- Real inference using a checked-in or reproducibly generated compatible model artifact when available.
- If the scenario uses synthetic or simulated telemetry, label it clearly as synthetic/simulated.
- Never fabricate anomaly detections, metrics, or model outputs and present them as measured results.

### Custom Analysis

- Upload supported telemetry formats.
- Explain accepted formats and constraints before upload.
- Validate the file and provide actionable errors.
- Offer sensible defaults and optional advanced settings.
- Run only models/artifacts that are actually available and compatible.

### Research Mode

- Experiment runs and model comparison.
- Dataset/channel selection where supported.
- Threshold and model configuration where supported.
- Evaluation metrics, ablations, sensitivity, and per-channel evidence.
- Preserve advanced capability; do not delete it merely to simplify the default experience.

## 5. Core user promise

A first-time user should be able to answer these questions:

1. What is SatGuard?
2. What data can I try?
3. What do I need to do to run an analysis?
4. What did SatGuard flag?
5. Why was this interval flagged, and what evidence is available?
6. What are the limitations of this result?

## 6. Product principles

- **Workflow before feature count:** organize the application around the user's task, not the backend endpoint list.
- **Progressive disclosure:** keep the default path simple; expose technical controls when requested.
- **Evidence before explanation:** show telemetry, scores, thresholds, intervals, and channel contributions where supported.
- **Honest language:** an anomaly score means unusual behavior, not a probability of failure or a proven physical fault.
- **Visible provenance:** distinguish NASA benchmark data, user uploads, synthetic data, ground-truth labels, and model predictions.
- **Graceful failure:** explain missing data, unavailable artifacts, invalid files, and API failures in plain language with a next step.
- **Preserve the research system:** simplify the interface without weakening data splitting, validation, thresholding, or evaluation rules.

## 7. Non-goals and explicit constraints

- Do not add a Transformer or another model architecture as part of the UI redesign.
- Do not add another dataset simply to increase feature count.
- Do not add an LLM-generated root-cause explanation layer.
- Do not replace FastAPI or rewrite the entire frontend from scratch without an explicit, evidence-based decision.
- Do not remove research functionality; make it easier to discover through Research Mode.
- Do not imply that anomaly detection diagnoses the physical cause of a spacecraft event.
- Do not imply that the system is flight-ready or operationally safe.

## 8. Success criteria

A successful SatGuard 2.0 release should demonstrate:

- A first-time user can find and run the demo without configuring a model or downloading a research dataset manually.
- A nontechnical user can explain, in their own words, what an anomaly result means and what it does not mean.
- The primary analysis path is linear and understandable.
- Advanced research controls remain available but do not dominate the beginner experience.
- Empty, loading, success, and error states are designed intentionally.
- The complete application can eventually be started through the documented one-command Docker workflow.
- All displayed metrics and detections trace back to real data, artifacts, or explicitly labelled illustrative data.
