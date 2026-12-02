"""Tests for Phase 3 batch scoring and anomaly-interval generation."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

from satguard.data.preprocess import TelemetryScaler, split_train_validation
from satguard.data.windows import WindowConfig, generate_windows
from satguard.evaluation.metrics import windows_to_timestep_predictions
from satguard.evaluation.threshold import ThresholdConfig
from satguard.inference import (
    ArtifactValidationError,
    BatchInferenceResult,
    IntervalConfig,
    load_channel_artifacts,
    postprocess_raw_intervals,
    score_channel_from_run,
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
    window_length: int = 40,
    stride: int = 10,
) -> tuple[Path, list]:
    """Run a small deterministic synthetic experiment for E1, E2, or E3."""
    channels = generate_synthetic_channels(
        seed=42,
        n_channels=1,
        train_length=240,
        test_length=240,
        n_features=5,
    )
    model_params: dict[str, object]
    if model_type == "robust_zscore":
        model_params = {"rolling_window": 10, "time_agg": "max", "channel_agg": "mean"}
    elif model_type == "isolation_forest":
        model_params = {"n_estimators": 25, "random_state": 42}
    elif model_type == "reconstruction_autoencoder":
        model_params = {
            "hidden_dim": 16,
            "latent_dim": 4,
            "epochs": 4,
            "batch_size": 16,
            "learning_rate": 1e-3,
            "time_agg": "mean",
            "channel_agg": "mean",
            "random_state": 42,
        }
    else:
        raise ValueError(f"Unexpected model_type: {model_type}")

    cfg = ExperimentConfig(
        model_type=model_type,
        val_fraction=0.2,
        window_length=window_length,
        stride=stride,
        threshold=ThresholdConfig(method="quantile", quantile=0.95),
        seed=42,
        model_params=model_params,
    )
    run_dir = tmp_path / f"run_{model_type}"
    run_experiment(channels=channels, config=cfg, output_dir=run_dir)
    return run_dir, channels


@pytest.mark.parametrize(
    "model_type",
    ["robust_zscore", "isolation_forest", "reconstruction_autoencoder"],
)
def test_artifact_loading_and_score_parity_with_evaluation_path(
    tmp_path: Path, model_type: str
) -> None:
    """Inference scores and predictions must match the training/evaluation path exactly."""
    run_dir, channels = _run_synthetic_experiment(tmp_path, model_type=model_type)
    channel = channels[0]
    summary = json.loads((run_dir / "run_summary.json").read_text(encoding="utf-8"))
    channel_rec = summary["channels"][0]

    artifacts = load_channel_artifacts(run_dir, channel.channel_id)
    assert artifacts.channel_id == channel.channel_id
    assert artifacts.model_type == model_type
    assert artifacts.n_features == channel.test.shape[1]
    assert artifacts.window_config == WindowConfig(window_length=40, stride=10)
    assert np.isclose(artifacts.threshold, channel_rec["threshold"]["threshold"])

    # Compute reference scores/predictions using the exact evaluation pipeline
    split = split_train_validation(channel.train, val_fraction=0.2)
    scaler = TelemetryScaler().fit(split.train_fit)
    test_scaled = scaler.transform(channel.test, name="ref.test")
    test_windows = generate_windows(
        test_scaled,
        config=artifacts.window_config,
        split_name="test",
        source_offset=0,
        anomaly_intervals=None,
    )
    ref_detector_scores = artifacts.detector.score_windows(test_windows.windows)
    ref_pred_mask, ref_timestep_scores = windows_to_timestep_predictions(
        test_length=channel.test.shape[0],
        start_indices=test_windows.start_indices,
        end_indices=test_windows.end_indices,
        window_scores=ref_detector_scores.window_scores,
        threshold=artifacts.threshold,
        source_offset=0,
    )

    timestamps = [f"2026-01-01T00:{i // 60:02d}:{i % 60:02d}Z" for i in range(channel.test.shape[0])]
    result = score_telemetry_batch(artifacts, channel.test, timestamps=timestamps)
    assert isinstance(result, BatchInferenceResult)

    np.testing.assert_allclose(result.window_scores, ref_detector_scores.window_scores, rtol=0.0, atol=1e-12)
    np.testing.assert_allclose(result.timestep_scores, ref_timestep_scores, rtol=0.0, atol=1e-12)
    np.testing.assert_array_equal(result.timestep_predictions, ref_pred_mask)
    np.testing.assert_array_equal(result.window_start_indices, test_windows.start_indices)
    np.testing.assert_array_equal(result.window_end_indices, test_windows.end_indices)

    if model_type == "isolation_forest":
        assert result.window_channel_scores is None
        for interval in result.intervals:
            assert interval.channel_scores is None
    else:
        assert result.window_channel_scores is not None
        assert result.window_channel_scores.shape == (result.n_windows, result.n_features)
        assert len(result.intervals) >= 1
        for interval in result.intervals:
            assert interval.channel_scores is not None
            assert len(interval.channel_scores) == result.n_features

    # Verify timestamps, interval score/evidence aggregation across overlapping windows, and JSON serializability
    for interval in result.intervals:
        assert interval.channel_id == channel.channel_id
        assert interval.start_timestamp == timestamps[interval.start_idx]
        assert interval.end_timestamp == timestamps[interval.end_idx]
        assert interval.duration_steps == interval.end_idx - interval.start_idx + 1
        assert interval.max_score > interval.threshold

        seg = result.timestep_scores[interval.start_idx : interval.end_idx + 1]
        assert np.isclose(interval.max_score, float(np.max(seg)), rtol=0.0, atol=1e-12)
        assert np.isclose(interval.mean_score, float(np.mean(seg)), rtol=0.0, atol=1e-12)

        if model_type != "isolation_forest":
            assert result.window_channel_scores is not None
            overlap_mask = (
                (result.window_scores > artifacts.threshold)
                & (result.window_start_indices <= interval.end_idx)
                & (result.window_end_indices > interval.start_idx)
            )
            assert interval.n_anomalous_windows == int(np.sum(overlap_mask))
            expected_chan = np.max(result.window_channel_scores[overlap_mask], axis=0)
            np.testing.assert_allclose(interval.channel_scores, expected_chan, rtol=0.0, atol=1e-12)

    serialized = json.dumps(result.to_dict())
    assert channel.channel_id in serialized


def test_no_detections_and_single_window_edge_cases(tmp_path: Path) -> None:
    """Verify no-detection output and single-window (T == window_length) behavior."""
    run_dir, channels = _run_synthetic_experiment(
        tmp_path, model_type="robust_zscore", window_length=40, stride=10
    )
    channel = channels[0]
    artifacts = load_channel_artifacts(run_dir, channel.channel_id)

    # Normal-only slice from train_fit should produce zero detections or at least valid output;
    # construct a strictly constant-zero-residual normal sequence matching training mean.
    assert artifacts.scaler.mean_ is not None
    normal_seq = np.tile(artifacts.scaler.mean_, (80, 1))
    no_det = score_telemetry_batch(artifacts, normal_seq)
    assert no_det.n_timesteps == 80
    assert no_det.n_windows == 5
    assert not np.any(no_det.timestep_predictions)
    assert no_det.intervals == ()

    # Single-window edge case: T == window_length -> n_windows == 1
    single_normal = np.tile(artifacts.scaler.mean_, (40, 1))
    res_single_norm = score_telemetry_batch(artifacts, single_normal)
    assert res_single_norm.n_windows == 1
    assert res_single_norm.window_start_indices.tolist() == [0]
    assert res_single_norm.window_end_indices.tolist() == [40]
    assert res_single_norm.intervals == ()

    single_anom = single_normal.copy()
    single_anom[:, 1:] += 10.0
    res_single_anom = score_channel_from_run(run_dir, channel.channel_id, single_anom)
    assert res_single_anom.n_windows == 1
    assert len(res_single_anom.intervals) == 1
    interval = res_single_anom.intervals[0]
    assert interval.start_idx == 0
    assert interval.end_idx == 39
    assert interval.duration_steps == 40
    assert interval.n_anomalous_windows == 1


def test_interval_postprocessing_contiguous_gap_merge_and_min_duration() -> None:
    """Verify inclusive interval boundaries, gap merging, and minimum-duration filtering."""
    # Touching/overlapping intervals merge even with merge_gap_steps=0
    assert postprocess_raw_intervals([(5, 10), (11, 15)], merge_gap_steps=0, min_interval_steps=1) == (
        (5, 15),
    )

    # 1-step gap: (0, 9) and (11, 20) have gap = 11 - 9 - 1 = 1
    assert postprocess_raw_intervals([(0, 9), (11, 20)], merge_gap_steps=0, min_interval_steps=1) == (
        (0, 9),
        (11, 20),
    )
    assert postprocess_raw_intervals([(0, 9), (11, 20)], merge_gap_steps=1, min_interval_steps=1) == (
        (0, 20),
    )
    # 2-step gap: (0, 9) and (12, 20) not merged when merge_gap_steps=1
    assert postprocess_raw_intervals([(0, 9), (12, 20)], merge_gap_steps=1, min_interval_steps=1) == (
        (0, 9),
        (12, 20),
    )

    # Min duration applied after gap merging: (0, 4) len=5 + 1-step gap + (6, 9) len=4 -> (0, 9) len=10
    assert postprocess_raw_intervals([(0, 4), (6, 9)], merge_gap_steps=0, min_interval_steps=8) == ()
    assert postprocess_raw_intervals([(0, 4), (6, 9)], merge_gap_steps=1, min_interval_steps=8) == (
        (0, 9),
    )


def test_interval_grouping_parameters_validation_and_end_to_end_gap_merge(tmp_path: Path) -> None:
    """Verify merge_gap_steps and min_interval_steps during batch scoring."""
    run_dir, channels = _run_synthetic_experiment(
        tmp_path, model_type="robust_zscore", window_length=20, stride=25
    )
    artifacts = load_channel_artifacts(run_dir, channels[0].channel_id)
    assert artifacts.scaler.mean_ is not None

    # With window_length=20, stride=25:
    # Window 0 covers [0, 20), Window 1 covers [25, 45) -> gap of 5 steps [20..24]
    seq = np.tile(artifacts.scaler.mean_, (60, 1))
    seq[0:20, 1:] += 10.0
    seq[25:45, 1:] += 10.0

    res_separate = score_telemetry_batch(artifacts, seq, merge_gap_steps=0, min_interval_steps=1)
    assert [(i.start_idx, i.end_idx) for i in res_separate.intervals] == [(0, 19), (25, 44)]

    res_merged = score_telemetry_batch(artifacts, seq, merge_gap_steps=5, min_interval_steps=1)
    assert [(i.start_idx, i.end_idx) for i in res_merged.intervals] == [(0, 44)]
    assert res_merged.intervals[0].n_anomalous_windows == 2

    res_filtered = score_telemetry_batch(artifacts, seq, merge_gap_steps=0, min_interval_steps=25)
    assert res_filtered.intervals == ()

    # Two individually short alert spans (len=20 each) fail min_interval_steps=30 alone,
    # but merge into a single 45-step interval meeting min_interval_steps=30 when merge_gap_steps=5.
    res_merged_meets_min = score_telemetry_batch(
        artifacts, seq, merge_gap_steps=5, min_interval_steps=30
    )
    assert [(i.start_idx, i.end_idx) for i in res_merged_meets_min.intervals] == [(0, 44)]
    assert res_merged_meets_min.intervals[0].duration_steps == 45

    with pytest.raises(ValueError, match="merge_gap_steps"):
        IntervalConfig(merge_gap_steps=-1)
    with pytest.raises(ValueError, match="merge_gap_steps"):
        IntervalConfig(merge_gap_steps=True)  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="min_interval_steps"):
        IntervalConfig(min_interval_steps=0)
    with pytest.raises(ValueError, match="min_interval_steps"):
        IntervalConfig(min_interval_steps=False)  # type: ignore[arg-type]


def test_input_validation_errors(tmp_path: Path) -> None:
    """Verify explicit validation errors for malformed telemetry and timestamps."""
    run_dir, channels = _run_synthetic_experiment(tmp_path, model_type="robust_zscore")
    artifacts = load_channel_artifacts(run_dir, channels[0].channel_id)

    # 1D input
    with pytest.raises(ValueError, match="2D"):
        score_telemetry_batch(artifacts, np.zeros(100))

    # Empty input
    with pytest.raises(ValueError, match="non-empty"):
        score_telemetry_batch(artifacts, np.zeros((0, artifacts.n_features)))

    # Non-finite input
    bad_nan = np.zeros((50, artifacts.n_features))
    bad_nan[10, 1] = np.nan
    with pytest.raises(ValueError, match="non-finite"):
        score_telemetry_batch(artifacts, bad_nan)

    # Feature-count mismatch
    with pytest.raises(ValueError, match="feature count"):
        score_telemetry_batch(artifacts, np.zeros((50, artifacts.n_features + 1)))

    # Insufficient sequence length
    with pytest.raises(ValueError, match="shorter than required window_length"):
        score_telemetry_batch(artifacts, np.zeros((10, artifacts.n_features)))

    # Timestamp length mismatch
    with pytest.raises(ValueError, match="timestamps length"):
        score_telemetry_batch(artifacts, np.zeros((50, artifacts.n_features)), timestamps=[0, 1, 2])

    # String passed as timestamps
    with pytest.raises(ValueError, match="timestamps"):
        score_telemetry_batch(
            artifacts,
            np.zeros((40, artifacts.n_features)),
            timestamps="a" * 40,
        )


def test_missing_and_corrupted_or_inconsistent_artifacts(tmp_path: Path) -> None:
    """Verify explicit errors for missing, corrupted, or mutually inconsistent artifacts."""
    with pytest.raises(FileNotFoundError, match="Run directory not found"):
        load_channel_artifacts(tmp_path / "does_not_exist", "SYN-1")

    run_dir, channels = _run_synthetic_experiment(
        tmp_path, model_type="reconstruction_autoencoder"
    )
    cid = channels[0].channel_id

    with pytest.raises(ValueError, match="channel_id"):
        load_channel_artifacts(run_dir, "")

    with pytest.raises(ArtifactValidationError, match="not found in run_summary.json"):
        load_channel_artifacts(run_dir, "UNKNOWN-99")

    # Missing model.pkl
    run_missing = tmp_path / "run_missing_pkl"
    run_missing_src, _ = _run_synthetic_experiment(run_missing, model_type="robust_zscore")
    (run_missing_src / "artifacts" / cid / "model.pkl").unlink()
    with pytest.raises(FileNotFoundError, match="model.pkl"):
        load_channel_artifacts(run_missing_src, cid)

    # Corrupted model.pkl
    run_corrupt = tmp_path / "run_corrupt_pkl"
    run_corrupt_src, _ = _run_synthetic_experiment(run_corrupt, model_type="robust_zscore")
    (run_corrupt_src / "artifacts" / cid / "model.pkl").write_bytes(b"not a pickle")
    with pytest.raises(ArtifactValidationError, match="Failed to unpickle"):
        load_channel_artifacts(run_corrupt_src, cid)

    # Corrupted scaler.json
    run_bad_json = tmp_path / "run_bad_json"
    run_bad_json_src, _ = _run_synthetic_experiment(run_bad_json, model_type="robust_zscore")
    (run_bad_json_src / "artifacts" / cid / "scaler.json").write_text("{bad json", encoding="utf-8")
    with pytest.raises(ArtifactValidationError, match="Failed to parse scaler.json"):
        load_channel_artifacts(run_bad_json_src, cid)

    # Inconsistent model_type in run_summary.json
    summary_path = run_dir / "run_summary.json"
    summary_orig = json.loads(summary_path.read_text(encoding="utf-8"))
    summary_bad_type = json.loads(json.dumps(summary_orig))
    summary_bad_type["config"]["model_type"] = "robust_zscore"
    summary_path.write_text(json.dumps(summary_bad_type), encoding="utf-8")
    with pytest.raises(ArtifactValidationError, match="Model type mismatch"):
        load_channel_artifacts(run_dir, cid)

    # Inconsistent window_length in run_summary.json (for E3 autoencoder)
    summary_bad_win = json.loads(json.dumps(summary_orig))
    summary_bad_win["config"]["window_length"] = 99
    summary_path.write_text(json.dumps(summary_bad_win), encoding="utf-8")
    with pytest.raises(ArtifactValidationError, match="Window length mismatch"):
        load_channel_artifacts(run_dir, cid)

    # Inconsistent threshold between threshold.json and run_summary.json
    summary_bad_thresh = json.loads(json.dumps(summary_orig))
    summary_bad_thresh["channels"][0]["threshold"]["threshold"] = 999999.0
    summary_path.write_text(json.dumps(summary_bad_thresh), encoding="utf-8")
    with pytest.raises(ArtifactValidationError, match="Threshold mismatch"):
        load_channel_artifacts(run_dir, cid)
