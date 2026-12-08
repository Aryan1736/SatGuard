"""Tests for Feature 2: anomaly investigation and evidence-based explanations."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

from satguard.evaluation.threshold import ThresholdConfig
from satguard.inference import (
    AnomalyInterval,
    CHANNEL_EVIDENCE_DISCLAIMER,
    IntervalConfig,
    InvestigationConfig,
    StreamingTelemetrySession,
    compute_ground_truth_overlap,
    extract_telemetry_context,
    investigate_inference_result,
    load_channel_artifacts,
    rank_channel_evidence,
    score_telemetry_batch,
)
from satguard.training.experiment import (
    ExperimentConfig,
    generate_synthetic_channels,
    run_experiment,
)


def _run_synthetic_experiment(
    tmp_path: Path,
    model_type: str,
    n_features: int = 7,
) -> tuple[Path, list]:
    channels = generate_synthetic_channels(
        seed=42,
        n_channels=1,
        train_length=240,
        test_length=240,
        n_features=n_features,
    )
    if model_type == "robust_zscore":
        model_params: dict[str, object] = {"rolling_window": 10, "time_agg": "max", "channel_agg": "mean"}
    elif model_type == "isolation_forest":
        model_params = {"n_estimators": 25, "random_state": 42}
    else:
        raise ValueError(f"Unsupported model_type={model_type!r}")

    cfg = ExperimentConfig(
        model_type=model_type,
        val_fraction=0.2,
        window_length=40,
        stride=10,
        threshold=ThresholdConfig(method="quantile", quantile=0.95),
        seed=42,
        model_params=model_params,
    )
    run_dir = tmp_path / f"inv_{model_type}"
    run_experiment(channels=channels, config=cfg, output_dir=run_dir)
    return run_dir, channels


def test_channel_ranking_tie_breaking_top_k_and_feature_names() -> None:
    """Channel ranking is deterministic, supports top_k=5 default/None, and validates names."""
    interval = AnomalyInterval(
        channel_id="CH-1",
        start_idx=10,
        end_idx=25,
        duration_steps=16,
        max_score=5.0,
        mean_score=3.5,
        threshold=2.0,
        n_anomalous_windows=2,
        channel_scores=(1.0, 4.0, 4.0, 0.5, 2.0, 0.5, 0.0),
    )

    # Default top_k=5 and default feature_i names
    summary_default = rank_channel_evidence(interval=interval, model_type="robust_zscore")
    assert summary_default.available is True
    assert summary_default.disclaimer == CHANNEL_EVIDENCE_DISCLAIMER
    assert len(summary_default.ranked_channels) == 5
    # Tie on 4.0: feature_1 precedes feature_2; tie on 0.5: feature_3 precedes feature_5
    assert [c.feature_index for c in summary_default.ranked_channels] == [1, 2, 4, 0, 3]
    assert [c.feature_name for c in summary_default.ranked_channels] == [
        "feature_1",
        "feature_2",
        "feature_4",
        "feature_0",
        "feature_3",
    ]
    assert [c.rank for c in summary_default.ranked_channels] == [1, 2, 3, 4, 5]
    assert summary_default.ranked_channels[0].relative_share == pytest.approx(4.0 / 12.0)

    # top_k=None returns all 7 features with supplied names
    custom_names = ["temp", "volt", "curr", "bus", "rad", "spin", "flag"]
    summary_all = rank_channel_evidence(
        interval=interval,
        model_type="robust_zscore",
        top_k=None,
        feature_names=custom_names,
    )
    assert len(summary_all.ranked_channels) == 7
    assert summary_all.ranked_channels[0].feature_name == "volt"
    assert summary_all.ranked_channels[-1].feature_name == "flag"

    # Zero total scores yield relative_share=None
    zero_interval = AnomalyInterval(
        channel_id="CH-1",
        start_idx=0,
        end_idx=5,
        duration_steps=6,
        max_score=0.0,
        mean_score=0.0,
        threshold=0.0,
        n_anomalous_windows=1,
        channel_scores=(0.0, 0.0),
    )
    zero_summary = rank_channel_evidence(zero_interval, model_type="robust_zscore", top_k=None)
    assert all(item.relative_share is None for item in zero_summary.ranked_channels)

    # Invalid feature_names / top_k
    with pytest.raises(ValueError, match="feature_names length"):
        rank_channel_evidence(interval, model_type="robust_zscore", feature_names=["a", "b"])
    with pytest.raises(ValueError, match="non-blank"):
        rank_channel_evidence(interval, model_type="robust_zscore", feature_names=["a", " ", "c", "d", "e", "f", "g"])
    with pytest.raises(ValueError, match="top_k"):
        rank_channel_evidence(interval, model_type="robust_zscore", top_k=0)


def test_unavailable_channel_evidence_for_isolation_forest(tmp_path: Path) -> None:
    """Models without per-feature scores return explicit unavailable status without fabricating."""
    run_dir, channels = _run_synthetic_experiment(tmp_path, model_type="isolation_forest", n_features=7)
    channel = channels[0]
    artifacts = load_channel_artifacts(run_dir=run_dir, channel_id=channel.channel_id)
    batch = score_telemetry_batch(artifacts=artifacts, telemetry=channel.test)
    assert len(batch.intervals) >= 1

    reports = investigate_inference_result(
        result=batch,
        artifacts=artifacts,
        telemetry=channel.test,
        interval_index=0,
    )
    assert len(reports) == 1
    ev = reports[0].channel_evidence
    assert ev.available is False
    assert ev.evidence_type is None
    assert ev.ranked_channels == ()
    assert ev.unavailable_reason is not None and "isolation_forest" in ev.unavailable_reason


def test_context_window_clamping_and_raw_alignment() -> None:
    """Context window clamps to sequence boundaries and preserves raw telemetry alignment."""
    telemetry = np.arange(30, dtype=np.float64).reshape(10, 3) + 100.0
    scores = np.linspace(0.1, 1.0, 10)
    preds = np.array([True, True, False, False, False, False, False, False, True, True])
    timestamps = [f"t{i}" for i in range(10)]

    # Interval at start boundary [0, 1]
    ctx_start = extract_telemetry_context(
        telemetry=telemetry,
        timestep_scores=scores,
        timestep_predictions=preds,
        threshold=0.5,
        start_idx=0,
        end_idx=1,
        before_steps=5,
        after_steps=2,
        timestamps=timestamps,
    )
    assert ctx_start.context_start_idx == 0
    assert ctx_start.context_end_idx == 3
    assert ctx_start.sample_indices == (0, 1, 2, 3)
    assert ctx_start.timestamps == ("t0", "t1", "t2", "t3")
    assert np.array_equal(ctx_start.telemetry, telemetry[0:4])
    assert np.allclose(ctx_start.timestep_scores, scores[0:4])
    assert np.array_equal(ctx_start.timestep_predictions, preds[0:4])

    # Interval at end boundary [8, 9]
    ctx_end = extract_telemetry_context(
        telemetry=telemetry,
        timestep_scores=scores,
        timestep_predictions=preds,
        threshold=0.5,
        start_idx=8,
        end_idx=9,
        before_steps=2,
        after_steps=10,
        timestamps=timestamps,
    )
    assert ctx_end.context_start_idx == 6
    assert ctx_end.context_end_idx == 9
    assert ctx_end.sample_indices == (6, 7, 8, 9)
    assert np.array_equal(ctx_end.telemetry, telemetry[6:10])


def test_ground_truth_overlap_variants() -> None:
    """Ground truth distinguishes unavailable, empty, no-overlap, and multi-overlap cases."""
    # Unavailable (None)
    unavail = compute_ground_truth_overlap(10, 20, ground_truth_intervals=None, n_timesteps=50)
    assert unavail.available is False
    assert unavail.classification == "unavailable"
    assert unavail.matched_ground_truth == ()

    # Supplied empty labels ()
    empty = compute_ground_truth_overlap(10, 20, ground_truth_intervals=(), n_timesteps=50)
    assert empty.available is True
    assert empty.classification == "false_positive_no_overlap"
    assert empty.total_overlap_steps == 0

    # Disjoint labels -> false_positive_no_overlap
    no_ov = compute_ground_truth_overlap(10, 20, ground_truth_intervals=[(0, 5), (25, 30)], n_timesteps=50)
    assert no_ov.available is True
    assert no_ov.classification == "false_positive_no_overlap"

    # Multiple overlapping GT intervals (unsorted input normalized via sort_and_merge_intervals)
    multi = compute_ground_truth_overlap(
        10,
        25,
        ground_truth_intervals=[(22, 30), (5, 12)],
        n_timesteps=50,
    )
    assert multi.available is True
    assert multi.classification == "true_positive_overlap"
    assert len(multi.matched_ground_truth) == 2
    assert multi.total_overlap_steps == 3 + 4  # [10,12]=3, [22,25]=4
    assert multi.matched_ground_truth[0].detection_delay_steps == 5  # 10 - 5
    assert multi.matched_ground_truth[1].detection_delay_steps == 0  # started before gt_start=22


def test_batch_and_streaming_investigation_provenance_and_isolation(tmp_path: Path) -> None:
    """Batch and streaming investigation produce identical reports and deterministic JSON."""
    run_dir, channels = _run_synthetic_experiment(tmp_path, model_type="robust_zscore", n_features=7)
    channel = channels[0]
    artifacts = load_channel_artifacts(run_dir=run_dir, channel_id=channel.channel_id)
    timestamps = [f"2026-01-01T00:{i // 60:02d}:{i % 60:02d}Z" for i in range(channel.test.shape[0])]

    batch = score_telemetry_batch(artifacts=artifacts, telemetry=channel.test, timestamps=timestamps)
    session = StreamingTelemetrySession(artifacts=artifacts)
    session.load_sequence(channel.test, timestamps=timestamps)
    session.run()
    stream_summary = session.finalize()

    cfg = InvestigationConfig(context_before_steps=15, context_after_steps=15, top_k_channels=5)
    batch_reports_no_gt = investigate_inference_result(
        result=batch,
        artifacts=artifacts,
        telemetry=channel.test,
        ground_truth_intervals=None,
        config=cfg,
    )
    batch_reports_with_gt = investigate_inference_result(
        result=batch,
        artifacts=artifacts,
        telemetry=channel.test,
        ground_truth_intervals=channel.anomaly_intervals,
        config=cfg,
    )
    stream_reports_with_gt = investigate_inference_result(
        result=stream_summary,
        artifacts=artifacts,
        telemetry=channel.test,
        ground_truth_intervals=channel.anomaly_intervals,
        config=cfg,
    )

    assert len(batch_reports_with_gt) >= 1
    assert len(batch_reports_with_gt) == len(stream_reports_with_gt)

    r_no_gt = batch_reports_no_gt[0]
    r_gt = batch_reports_with_gt[0]
    r_stream = stream_reports_with_gt[0]

    # Ground-truth data does not alter inference-derived evidence
    assert r_no_gt.interval == r_gt.interval
    assert r_no_gt.channel_evidence == r_gt.channel_evidence
    assert np.array_equal(r_no_gt.context_window.telemetry, r_gt.context_window.telemetry)
    assert r_no_gt.ground_truth_overlap.classification == "unavailable"
    assert r_gt.ground_truth_overlap.available is True

    # Batch and streaming reports match
    assert json.dumps(r_gt.to_dict(), sort_keys=True) == json.dumps(r_stream.to_dict(), sort_keys=True)

    # Provenance fields populated and JSON-serializable
    prov = r_gt.provenance
    assert prov.run_id == run_dir.name
    assert prov.model_type == "robust_zscore"
    assert prov.channel_id == channel.channel_id
    assert prov.threshold == pytest.approx(artifacts.threshold)
    assert prov.threshold_method == "quantile"
    assert prov.window_config.window_length == 40
    assert prov.window_config.stride == 10


def test_investigation_invalid_inputs(tmp_path: Path) -> None:
    """Invalid configs, mismatched shapes, and out-of-range indices raise explicit errors."""
    with pytest.raises(ValueError, match="context_before_steps"):
        InvestigationConfig(context_before_steps=-1)
    with pytest.raises(ValueError, match="top_k_channels"):
        InvestigationConfig(top_k_channels=0)

    run_dir, channels = _run_synthetic_experiment(tmp_path, model_type="robust_zscore", n_features=7)
    channel = channels[0]
    artifacts = load_channel_artifacts(run_dir=run_dir, channel_id=channel.channel_id)
    batch = score_telemetry_batch(artifacts=artifacts, telemetry=channel.test)

    with pytest.raises(TypeError, match="BatchInferenceResult or StreamingReplaySummary"):
        investigate_inference_result(result="bad", artifacts=artifacts, telemetry=channel.test)  # type: ignore[arg-type]

    with pytest.raises(ValueError, match="does not match result dimensions"):
        investigate_inference_result(result=batch, artifacts=artifacts, telemetry=channel.test[:-1])

    with pytest.raises(IndexError, match="out of range"):
        investigate_inference_result(
            result=batch,
            artifacts=artifacts,
            telemetry=channel.test,
            interval_index=len(batch.intervals) + 5,
        )
