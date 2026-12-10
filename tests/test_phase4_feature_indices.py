"""Tests for artifact feature_indices loading, slicing, and API/investigation parity."""

from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient
import numpy as np
import pytest

from satguard.api import create_app
from satguard.evaluation.threshold import ThresholdConfig
from satguard.inference import (
    ArtifactValidationError,
    StreamingTelemetrySession,
    investigate_inference_result,
    load_channel_artifacts,
    score_telemetry_batch,
)
from satguard.training.ablation import AblationVariant, run_ablation_variant
from satguard.training.experiment import (
    ChannelRunInput,
    ExperimentConfig,
    generate_synthetic_channels,
    run_experiment,
)


def _make_full_and_subset_runs(
    tmp_path: Path,
    feature_indices: tuple[int, ...] = (0,),
    dataset_name: str = "synthetic",
    spacecraft: str = "SYNTHETIC",
) -> tuple[Path, list[ChannelRunInput]]:
    channels = generate_synthetic_channels(
        seed=42,
        n_channels=1,
        train_length=200,
        test_length=200,
        n_features=5,
    )
    if spacecraft != "SYNTHETIC":
        channels = [
            ChannelRunInput(
                channel_id=ch.channel_id,
                train=ch.train,
                test=ch.test,
                anomaly_intervals=ch.anomaly_intervals,
                spacecraft=spacecraft,
            )
            for ch in channels
        ]

    variant = AblationVariant(
        name="subset_run",
        ablation_type="m1_feature_subset",
        model_type="robust_zscore",
        subset=spacecraft,
        feature_indices=feature_indices,
        channel_agg="mean",
        model_params={"rolling_window": 10, "time_agg": "max"},
        window_length=40,
        stride=10,
        quantile=0.95,
    )
    run_ablation_variant(
        variant=variant,
        channels=channels,
        output_root=tmp_path,
        dataset_metadata={"dataset_name": dataset_name},
    )
    return tmp_path / "subset_run", channels


def test_load_channel_artifacts_parses_feature_indices_and_validates(tmp_path: Path) -> None:
    """load_channel_artifacts reads feature_indices, preserves None for 'all', and rejects corrupt metadata."""
    run_dir, channels = _make_full_and_subset_runs(tmp_path, feature_indices=(0,))
    ch = channels[0]
    artifacts = load_channel_artifacts(run_dir=run_dir, channel_id=ch.channel_id)
    assert artifacts.n_features == 1
    assert artifacts.feature_indices == (0,)

    # Corrupt feature_indices length mismatch -> ArtifactValidationError
    summary_path = run_dir / "run_summary.json"
    summary = json.loads(summary_path.read_text(encoding="utf-8"))
    summary["dataset"]["ablation"]["feature_indices"] = [0, 1]
    summary_path.write_text(json.dumps(summary), encoding="utf-8")
    with pytest.raises(ArtifactValidationError, match="feature_indices length"):
        load_channel_artifacts(run_dir=run_dir, channel_id=ch.channel_id)

    # "all" -> feature_indices=None (backward-compatible)
    full_dir = tmp_path / "full_run"
    run_experiment(
        channels=channels,
        config=ExperimentConfig(
            model_type="robust_zscore",
            val_fraction=0.2,
            window_length=40,
            stride=10,
            threshold=ThresholdConfig(method="quantile", quantile=0.95),
            seed=42,
            model_params={"rolling_window": 10, "time_agg": "max", "channel_agg": "mean"},
        ),
        output_dir=full_dir,
        dataset_metadata={"ablation": {"feature_indices": "all"}},
    )
    full_art = load_channel_artifacts(run_dir=full_dir, channel_id=ch.channel_id)
    assert full_art.n_features == 5
    assert full_art.feature_indices is None


def test_batch_and_streaming_require_full_width_and_slice_consistently(tmp_path: Path) -> None:
    """Full-dimensional telemetry scores identically in batch & streaming; pre-sliced is rejected."""
    run_dir, channels = _make_full_and_subset_runs(tmp_path, feature_indices=(0,))
    ch = channels[0]
    artifacts = load_channel_artifacts(run_dir=run_dir, channel_id=ch.channel_id)

    # Pre-sliced (T, 1) must be rejected
    with pytest.raises(ValueError, match="pre-sliced"):
        score_telemetry_batch(artifacts=artifacts, telemetry=ch.test[:, [0]])

    # Full-dimensional (T, 5) succeeds in batch and streaming with identical results
    batch = score_telemetry_batch(artifacts=artifacts, telemetry=ch.test)
    assert batch.n_features == 1

    session = StreamingTelemetrySession(artifacts=artifacts)
    with pytest.raises(ValueError, match="pre-sliced"):
        session.load_sequence(ch.test[:, [0]])

    session.load_sequence(ch.test)
    session.run()
    stream = session.finalize()
    assert np.allclose(batch.window_scores, stream.window_scores)
    assert np.allclose(batch.timestep_scores, stream.timestep_scores)
    assert batch.intervals == stream.finalized_intervals


def test_nonzero_feature_subset_maps_evidence_and_preserves_full_raw_context(tmp_path: Path) -> None:
    """Non-zero subset (e.g., [3]) maps ChannelEvidenceItem to feature_3 and keeps 5-feature raw context."""
    channels = generate_synthetic_channels(
        seed=42,
        n_channels=1,
        train_length=200,
        test_length=200,
        n_features=5,
    )
    # Inject a strong spike specifically in feature 3 of test
    test_mod = channels[0].test.copy()
    test_mod[100:125, 3] += 12.0
    channels = [
        ChannelRunInput(
            channel_id=channels[0].channel_id,
            train=channels[0].train,
            test=test_mod,
            anomaly_intervals=channels[0].anomaly_intervals,
        )
    ]

    variant = AblationVariant(
        name="subset_f3",
        ablation_type="m1_feature_subset",
        model_type="robust_zscore",
        subset="SYNTHETIC",
        feature_indices=(3,),
        channel_agg="mean",
        model_params={"rolling_window": 10, "time_agg": "max"},
        window_length=40,
        stride=10,
        quantile=0.95,
    )
    run_ablation_variant(variant=variant, channels=channels, output_root=tmp_path)
    run_dir = tmp_path / "subset_f3"

    ch = channels[0]
    artifacts = load_channel_artifacts(run_dir=run_dir, channel_id=ch.channel_id)
    assert artifacts.feature_indices == (3,)

    # Pre-sliced (T, 1) rejected for non-zero index (3,)
    with pytest.raises(ValueError, match="insufficient"):
        score_telemetry_batch(artifacts=artifacts, telemetry=ch.test[:, [3]])

    batch = score_telemetry_batch(artifacts=artifacts, telemetry=ch.test)
    assert len(batch.intervals) >= 1

    reports = investigate_inference_result(
        result=batch,
        artifacts=artifacts,
        telemetry=ch.test,
        interval_index=0,
        feature_names=["f0", "f1", "f2", "bus_voltage", "f4"],
    )
    rep = reports[0]
    assert rep.provenance.feature_indices == (3,)
    assert rep.provenance.n_features == 1
    assert rep.context_window.telemetry.shape[1] == 5
    item = rep.channel_evidence.ranked_channels[0]
    assert item.feature_index == 3
    assert item.feature_name == "bus_voltage"


def test_api_score_and_investigate_with_feature_indices_and_smap_width_check(tmp_path: Path) -> None:
    """API /score and /investigate accept full-dimensional telemetry and reject pre-sliced 1-feature input."""
    runs_root = tmp_path / "runs"
    run_dir, channels = _make_full_and_subset_runs(
        runs_root,
        feature_indices=(0,),
        dataset_name="smap_msl",
        spacecraft="SMAP",
    )
    ch = channels[0]

    # Mark config.dataset_name = smap_msl in run_summary.json so SMAP 25-feature check applies
    summary_path = run_dir / "run_summary.json"
    summary = json.loads(summary_path.read_text(encoding="utf-8"))
    summary["config"]["dataset_name"] = "smap_msl"
    summary_path.write_text(json.dumps(summary), encoding="utf-8")

    app = create_app(runs_root=runs_root)
    client = TestClient(app)

    # 5-feature telemetry rejected because SMAP expects 25 features
    resp_bad_width = client.post(
        "/score",
        json={"run_id": "subset_run", "channel_id": ch.channel_id, "telemetry": ch.test.tolist()},
    )
    assert resp_bad_width.status_code == 422

    # 25-feature SMAP telemetry with an anomaly in feature 0 succeeds on both /score and /investigate
    full_25 = np.zeros((ch.test.shape[0], 25), dtype=np.float64)
    full_25[:, 0] = ch.test[:, 0]
    full_25[80:110, 0] += 10.0

    resp_score = client.post(
        "/score",
        json={"run_id": "subset_run", "channel_id": ch.channel_id, "telemetry": full_25.tolist()},
    )
    assert resp_score.status_code == 200
    assert resp_score.json()["n_features"] == 1

    resp_inv = client.post(
        "/investigate",
        json={
            "run_id": "subset_run",
            "channel_id": ch.channel_id,
            "telemetry": full_25.tolist(),
            "interval_index": 0,
        },
    )
    assert resp_inv.status_code == 200
    inv_body = resp_inv.json()
    assert inv_body["reports"][0]["provenance"]["feature_indices"] == [0]
    assert len(inv_body["reports"][0]["context_window"]["telemetry"][0]) == 25
    assert inv_body["reports"][0]["channel_evidence"]["ranked_channels"][0]["feature_index"] == 0


def test_api_run_metadata_and_upload_expose_and_enforce_expected_input_features(
    tmp_path: Path,
) -> None:
    """GET /runs/{run_id} exposes feature_indices & expected_input_n_features, and /telemetry/upload enforces them."""
    import io

    runs_root = tmp_path / "runs"
    run_dir, channels = _make_full_and_subset_runs(
        runs_root,
        feature_indices=(0,),
        dataset_name="smap_msl",
        spacecraft="SMAP",
    )
    ch = channels[0]
    summary_path = run_dir / "run_summary.json"
    summary = json.loads(summary_path.read_text(encoding="utf-8"))
    summary["config"]["dataset_name"] = "smap_msl"
    summary_path.write_text(json.dumps(summary), encoding="utf-8")

    client = TestClient(create_app(runs_root=runs_root))
    meta_resp = client.get("/runs/subset_run")
    assert meta_resp.status_code == 200
    meta = meta_resp.json()
    assert meta["n_features"] == 1
    assert meta["feature_indices"] == [0]
    assert meta["expected_input_n_features"] == 25

    # Pre-sliced 1-feature upload must be rejected (422)
    buf_1 = io.BytesIO()
    np.save(buf_1, ch.test[:, :1], allow_pickle=False)
    bad_upload = client.post(
        "/telemetry/upload",
        data={"run_id": "subset_run", "channel_id": ch.channel_id},
        files={"file": ("presliced.npy", buf_1.getvalue(), "application/octet-stream")},
    )
    assert bad_upload.status_code == 422

    # Full 25-feature upload must succeed (200)
    full_25 = np.zeros((ch.test.shape[0], 25), dtype=np.float64)
    full_25[:, 0] = ch.test[:, 0]
    buf_25 = io.BytesIO()
    np.save(buf_25, full_25, allow_pickle=False)
    ok_upload = client.post(
        "/telemetry/upload",
        data={"run_id": "subset_run", "channel_id": ch.channel_id},
        files={"file": ("full25.npy", buf_25.getvalue(), "application/octet-stream")},
    )
    assert ok_upload.status_code == 200
    assert ok_upload.json()["n_features"] == 25
