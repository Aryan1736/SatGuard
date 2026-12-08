"""Tests for the Phase 3 FastAPI inference service."""

from __future__ import annotations

import json
import logging
from pathlib import Path

from fastapi.testclient import TestClient
import numpy as np
import pytest

from satguard import __version__
from satguard.api import (
    SATGUARD_CORS_ORIGINS_ENV,
    SATGUARD_DATA_ROOT_ENV,
    SATGUARD_MANIFEST_PATH_ENV,
    SATGUARD_RUNS_ROOT_ENV,
    create_app,
)
from satguard.evaluation.threshold import ThresholdConfig
from satguard.inference import score_channel_from_run
from satguard.training.experiment import (
    ExperimentConfig,
    generate_synthetic_channels,
    run_experiment,
)


def _create_synthetic_run(
    runs_root: Path,
    run_id: str = "synth_run",
    model_type: str = "robust_zscore",
    window_length: int = 40,
    stride: int = 10,
) -> tuple[Path, list]:
    """Create a deterministic synthetic run under ``runs_root / run_id``."""
    channels = generate_synthetic_channels(
        seed=42,
        n_channels=1,
        train_length=240,
        test_length=240,
        n_features=5,
    )
    if model_type == "robust_zscore":
        model_params: dict[str, object] = {
            "rolling_window": 10,
            "time_agg": "max",
            "channel_agg": "mean",
        }
    elif model_type == "isolation_forest":
        model_params = {"n_estimators": 25, "random_state": 42}
    else:
        raise ValueError(f"Unsupported test model_type: {model_type}")

    cfg = ExperimentConfig(
        model_type=model_type,
        val_fraction=0.2,
        window_length=window_length,
        stride=stride,
        threshold=ThresholdConfig(method="quantile", quantile=0.95),
        seed=42,
        model_params=model_params,
    )
    run_dir = runs_root / run_id
    run_experiment(
        channels=channels,
        config=cfg,
        output_dir=run_dir,
    )
    return run_dir, channels


def test_health_endpoint_lists_available_runs_and_handles_missing_root(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    runs_root = tmp_path / "runs"
    _create_synthetic_run(runs_root, run_id="run_b")
    _create_synthetic_run(runs_root, run_id="run_a")
    (runs_root / "not_a_run").mkdir(parents=True, exist_ok=True)

    client = TestClient(create_app(runs_root=runs_root))
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["service"] == "satguard-inference-api"
    assert body["version"] == __version__
    assert body["runs_root_exists"] is True
    assert body["available_runs"] == ["run_a", "run_b"]

    missing_root = tmp_path / "does_not_exist"
    monkeypatch.setenv(SATGUARD_RUNS_ROOT_ENV, str(missing_root))
    env_client = TestClient(create_app())
    env_resp = env_client.get("/health")
    assert env_resp.status_code == 200
    env_body = env_resp.json()
    assert env_body["runs_root"] == str(missing_root)
    assert env_body["runs_root_exists"] is False
    assert env_body["available_runs"] == []


@pytest.mark.parametrize("model_type", ["robust_zscore", "isolation_forest"])
def test_score_endpoint_delegates_to_inference_and_matches_batch_output(
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
    model_type: str,
) -> None:
    runs_root = tmp_path / "runs"
    run_dir, channels = _create_synthetic_run(
        runs_root,
        run_id=f"run_{model_type}",
        model_type=model_type,
    )
    channel = channels[0]
    telemetry = channel.test.copy()
    timestamps = [f"2026-12-02T00:{i // 60:02d}:{i % 60:02d}Z" for i in range(telemetry.shape[0])]

    model_path = run_dir / "artifacts" / channel.channel_id / "model.pkl"
    model_mtime_before = model_path.stat().st_mtime_ns

    expected = score_channel_from_run(
        run_dir=run_dir,
        channel_id=channel.channel_id,
        telemetry=telemetry,
        timestamps=timestamps,
        merge_gap_steps=2,
        min_interval_steps=1,
    ).to_dict()

    client = TestClient(create_app(runs_root=runs_root))
    with caplog.at_level(logging.INFO, logger="satguard.api"):
        resp = client.post(
            "/score",
            json={
                "run_id": f"run_{model_type}",
                "channel_id": channel.channel_id,
                "telemetry": telemetry.tolist(),
                "timestamps": timestamps,
                "merge_gap_steps": 2,
                "min_interval_steps": 1,
            },
        )

    assert resp.status_code == 200
    body = resp.json()
    assert body["run_id"] == f"run_{model_type}"
    assert body["channel_id"] == expected["channel_id"]
    assert body["model_type"] == expected["model_type"]
    assert body["n_timesteps"] == expected["n_timesteps"]
    assert body["n_features"] == expected["n_features"]
    assert body["n_windows"] == expected["n_windows"]
    assert body["threshold"] == pytest.approx(expected["threshold"])
    assert body["threshold_method"] == expected["threshold_method"]
    assert body["window_config"] == expected["window_config"]
    assert body["interval_config"] == expected["interval_config"]
    assert body["window_start_indices"] == expected["window_start_indices"]
    assert body["window_end_indices"] == expected["window_end_indices"]
    assert np.allclose(body["window_scores"], expected["window_scores"])
    assert body["window_predictions"] == expected["window_predictions"]
    assert np.allclose(body["timestep_scores"], expected["timestep_scores"])
    assert body["timestep_predictions"] == expected["timestep_predictions"]
    assert body["intervals"] == expected["intervals"]
    assert body["timestamps"] == expected["timestamps"]

    if model_type == "robust_zscore":
        assert body["window_channel_scores"] is not None
        assert np.allclose(body["window_channel_scores"], expected["window_channel_scores"])
    else:
        assert body["window_channel_scores"] is None

    assert model_path.stat().st_mtime_ns == model_mtime_before
    assert any("Scored telemetry" in rec.message for rec in caplog.records)


@pytest.mark.parametrize(
    ("bad_run_id", "bad_channel_id"),
    [
        ("../outside", "SYN-1"),
        ("..\\outside", "SYN-1"),
        ("a/b", "SYN-1"),
        ("..", "SYN-1"),
        ("synth_run", "../SYN-1"),
        ("synth_run", "SYN-1/sub"),
        ("C:\\temp", "SYN-1"),
    ],
)
def test_score_rejects_path_traversal_and_unsafe_identifiers(
    tmp_path: Path,
    bad_run_id: str,
    bad_channel_id: str,
) -> None:
    runs_root = tmp_path / "runs"
    _create_synthetic_run(runs_root, run_id="synth_run")
    client = TestClient(create_app(runs_root=runs_root))

    resp = client.post(
        "/score",
        json={
            "run_id": bad_run_id,
            "channel_id": bad_channel_id,
            "telemetry": [[0.1] * 5 for _ in range(40)],
        },
    )
    assert resp.status_code == 400
    assert "Invalid" in resp.json()["detail"]


def test_score_validates_request_fields_timestamps_and_payloads(tmp_path: Path) -> None:
    runs_root = tmp_path / "runs"
    _, channels = _create_synthetic_run(runs_root, run_id="synth_run")
    channel_id = channels[0].channel_id
    client = TestClient(create_app(runs_root=runs_root))

    valid_telemetry = [[0.0] * 5 for _ in range(40)]

    # Extra unknown field (e.g., disallowed threshold override)
    resp_extra = client.post(
        "/score",
        json={
            "run_id": "synth_run",
            "channel_id": channel_id,
            "telemetry": valid_telemetry,
            "threshold": 0.5,
        },
    )
    assert resp_extra.status_code == 422

    # Non-rectangular telemetry
    resp_ragged = client.post(
        "/score",
        json={
            "run_id": "synth_run",
            "channel_id": channel_id,
            "telemetry": [[0.0] * 5, [0.0] * 4],
        },
    )
    assert resp_ragged.status_code == 422

    # Boolean telemetry rejected
    resp_bool_telemetry = client.post(
        "/score",
        json={
            "run_id": "synth_run",
            "channel_id": channel_id,
            "telemetry": [[True] * 5 for _ in range(40)],
        },
    )
    assert resp_bool_telemetry.status_code == 422

    # Mismatched timestamps length
    resp_ts_len = client.post(
        "/score",
        json={
            "run_id": "synth_run",
            "channel_id": channel_id,
            "telemetry": valid_telemetry,
            "timestamps": [0, 1, 2],
        },
    )
    assert resp_ts_len.status_code == 422

    # Boolean timestamp rejected
    resp_ts_bool = client.post(
        "/score",
        json={
            "run_id": "synth_run",
            "channel_id": channel_id,
            "telemetry": valid_telemetry,
            "timestamps": [True] * 40,
        },
    )
    assert resp_ts_bool.status_code == 422

    # Shorter than window_length
    resp_short = client.post(
        "/score",
        json={
            "run_id": "synth_run",
            "channel_id": channel_id,
            "telemetry": [[0.0] * 5 for _ in range(10)],
        },
    )
    assert resp_short.status_code == 422

    # Wrong feature count
    resp_features = client.post(
        "/score",
        json={
            "run_id": "synth_run",
            "channel_id": channel_id,
            "telemetry": [[0.0] * 3 for _ in range(40)],
        },
    )
    assert resp_features.status_code == 422

    # Invalid interval parameters
    resp_gap = client.post(
        "/score",
        json={
            "run_id": "synth_run",
            "channel_id": channel_id,
            "telemetry": valid_telemetry,
            "merge_gap_steps": -1,
        },
    )
    assert resp_gap.status_code == 422


def test_score_handles_missing_and_corrupt_artifacts(tmp_path: Path) -> None:
    runs_root = tmp_path / "runs"
    run_dir, channels = _create_synthetic_run(runs_root, run_id="synth_run")
    channel_id = channels[0].channel_id
    client = TestClient(create_app(runs_root=runs_root))

    valid_payload = {
        "run_id": "synth_run",
        "channel_id": channel_id,
        "telemetry": [[0.0] * 5 for _ in range(40)],
    }

    # Missing run
    missing_run_resp = client.post(
        "/score",
        json={**valid_payload, "run_id": "missing_run"},
    )
    assert missing_run_resp.status_code == 404
    assert str(tmp_path) not in missing_run_resp.json()["detail"]

    # Missing model.pkl
    model_path = run_dir / "artifacts" / channel_id / "model.pkl"
    model_bytes = model_path.read_bytes()
    model_path.unlink()
    missing_model_resp = client.post("/score", json=valid_payload)
    assert missing_model_resp.status_code == 404

    # Corrupt model.pkl
    model_path.write_bytes(b"not-a-valid-pickle")
    corrupt_model_resp = client.post("/score", json=valid_payload)
    assert corrupt_model_resp.status_code == 500
    assert "Corrupt or inconsistent artifact" in corrupt_model_resp.json()["detail"]

    # Restore model.pkl, corrupt scaler.json
    model_path.write_bytes(model_bytes)
    scaler_path = run_dir / "artifacts" / channel_id / "scaler.json"
    scaler_payload = json.loads(scaler_path.read_text(encoding="utf-8"))
    scaler_payload["n_features"] = 99
    scaler_path.write_text(json.dumps(scaler_payload), encoding="utf-8")

    corrupt_scaler_resp = client.post("/score", json=valid_payload)
    assert corrupt_scaler_resp.status_code == 500
    assert "Corrupt or inconsistent artifact" in corrupt_scaler_resp.json()["detail"]


def test_score_and_health_reject_symlink_escapes(tmp_path: Path) -> None:
    runs_root = tmp_path / "runs"
    outside_dir = tmp_path / "outside"
    outside_run, channels = _create_synthetic_run(outside_dir, run_id="escaped_run")
    channel_id = channels[0].channel_id

    runs_root.mkdir(parents=True, exist_ok=True)
    symlink_run = runs_root / "symlink_run"
    try:
        symlink_run.symlink_to(outside_run, target_is_directory=True)
    except OSError as exc:
        pytest.skip(f"Symlink creation not supported in this environment: {exc}")

    # Run with symlinked artifacts directory pointing outside run_dir
    local_run, _ = _create_synthetic_run(runs_root, run_id="local_run")
    local_artifacts = local_run / "artifacts"
    escaped_artifacts = outside_dir / "escaped_artifacts"
    local_artifacts.rename(escaped_artifacts)
    local_artifacts.symlink_to(escaped_artifacts, target_is_directory=True)

    client = TestClient(create_app(runs_root=runs_root))

    health_resp = client.get("/health")
    assert health_resp.status_code == 200
    assert "symlink_run" not in health_resp.json()["available_runs"]

    valid_telemetry = [[0.0] * 5 for _ in range(40)]

    run_escape_resp = client.post(
        "/score",
        json={
            "run_id": "symlink_run",
            "channel_id": channel_id,
            "telemetry": valid_telemetry,
        },
    )
    assert run_escape_resp.status_code == 400

    artifacts_escape_resp = client.post(
        "/score",
        json={
            "run_id": "local_run",
            "channel_id": channel_id,
            "telemetry": valid_telemetry,
        },
    )
    assert artifacts_escape_resp.status_code == 400


def _create_mini_dataset(tmp_path: Path) -> tuple[Path, Path]:
    """Create a small manifest-backed SMAP/MSL-like dataset fixture."""
    data_root = tmp_path / "data_raw"
    test_dir = data_root / "test"
    test_dir.mkdir(parents=True, exist_ok=True)

    a1_test = np.arange(50, dtype=np.float64).reshape(10, 5)
    p2_test = np.ones((8, 5), dtype=np.float64)
    t10_test = np.zeros((6, 5), dtype=np.float64)
    np.save(test_dir / "A-1.npy", a1_test)
    np.save(test_dir / "P-2.npy", p2_test)
    np.save(test_dir / "T-10.npy", t10_test)

    labels_csv = "\n".join(
        [
            "chan_id,spacecraft,anomaly_sequences,class,num_values",
            'A-1,SMAP,"[[2, 5]]",[point],10',
            'P-2,SMAP,"[[1, 3]]",[contextual],8',
            'P-2,SMAP,"[[2, 4]]",[contextual],8',
        ]
    )
    (data_root / "labeled_anomalies.csv").write_text(labels_csv + "\n", encoding="utf-8")

    manifest = {
        "manifest_version": "1.0",
        "dataset_dir": "data/raw/smap_msl",
        "labels_file": "labeled_anomalies.csv",
        "subset_policy": "smap_53",
        "total_channels": 3,
        "included_channels": 1,
        "excluded_channels": 2,
        "channels": [
            {
                "channel_id": "A-1",
                "source_files": ["train/A-1.npy", "test/A-1.npy"],
                "sample_count": 20,
                "label_format": "interval_indices [start, end] with class tags",
                "included": True,
                "notes": "spacecraft=SMAP; train_samples=10, test_samples=10, features=5",
            },
            {
                "channel_id": "P-2",
                "source_files": ["train/P-2.npy", "test/P-2.npy"],
                "sample_count": 16,
                "label_format": "interval_indices [start, end] with class tags",
                "included": False,
                "notes": "spacecraft=SMAP; conflicting_duplicate_label_rows",
            },
            {
                "channel_id": "T-10",
                "source_files": ["train/T-10.npy", "test/T-10.npy"],
                "sample_count": 12,
                "label_format": "none",
                "included": False,
                "notes": "spacecraft=MSL; missing_label_row",
            },
        ],
    }
    manifest_path = tmp_path / "smap_msl_manifest.json"
    manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
    return data_root, manifest_path


def test_cors_allows_default_vite_origin_and_respects_env_config(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    runs_root = tmp_path / "runs"
    _create_synthetic_run(runs_root, run_id="synth_run")

    default_client = TestClient(create_app(runs_root=runs_root))
    preflight = default_client.options(
        "/score",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert preflight.headers.get("access-control-allow-credentials") != "true"

    disallowed = default_client.get(
        "/health",
        headers={"Origin": "https://untrusted.example.com"},
    )
    assert disallowed.status_code == 200
    assert "access-control-allow-origin" not in disallowed.headers

    monkeypatch.setenv(
        SATGUARD_CORS_ORIGINS_ENV,
        "http://localhost:3000, http://127.0.0.1:4173",
    )
    custom_client = TestClient(create_app(runs_root=runs_root))
    allowed_custom = custom_client.get(
        "/health",
        headers={"Origin": "http://127.0.0.1:4173"},
    )
    assert allowed_custom.status_code == 200
    assert allowed_custom.headers.get("access-control-allow-origin") == "http://127.0.0.1:4173"
    assert allowed_custom.headers.get("access-control-allow-credentials") != "true"

    rejected_vite = custom_client.get(
        "/health",
        headers={"Origin": "http://localhost:5173"},
    )
    assert "access-control-allow-origin" not in rejected_vite.headers


def test_get_run_metadata_returns_frontend_fields_and_handles_errors(
    tmp_path: Path,
) -> None:
    runs_root = tmp_path / "runs"
    run_dir, channels = _create_synthetic_run(
        runs_root,
        run_id="synth_run",
        model_type="robust_zscore",
        window_length=40,
        stride=10,
    )
    client = TestClient(create_app(runs_root=runs_root))

    resp = client.get("/runs/synth_run")
    assert resp.status_code == 200
    body = resp.json()
    assert body["run_id"] == "synth_run"
    assert body["model_type"] == "robust_zscore"
    assert body["channel_ids"] == [channels[0].channel_id]
    assert body["n_features"] == 5
    assert body["channel_feature_counts"] == {channels[0].channel_id: 5}
    assert body["window_config"] == {
        "window_length": 40,
        "stride": 10,
        "label_rule": "overlap_any",
    }
    assert body["dataset"]["n_channels"] == 1
    assert "dataset_root" not in body["dataset"]
    assert "manifest_path" not in body["dataset"]
    assert body["evaluation_summary"] is not None
    assert "micro" in body["evaluation_summary"]

    # Missing run -> 404 without path leakage
    missing_resp = client.get("/runs/does_not_exist")
    assert missing_resp.status_code == 404
    assert str(tmp_path) not in missing_resp.json()["detail"]

    # Unsafe run_id -> 400
    bad_resp = client.get("/runs/a%5Cb")
    assert bad_resp.status_code == 400

    # Corrupt run_summary.json -> 500
    (run_dir / "run_summary.json").write_text("{not-json", encoding="utf-8")
    corrupt_resp = client.get("/runs/synth_run")
    assert corrupt_resp.status_code == 500


def test_dataset_routes_browse_manifest_telemetry_and_ground_truth(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    runs_root = tmp_path / "runs"
    data_root, manifest_path = _create_mini_dataset(tmp_path)

    monkeypatch.setenv(SATGUARD_DATA_ROOT_ENV, str(data_root))
    monkeypatch.setenv(SATGUARD_MANIFEST_PATH_ENV, str(manifest_path))
    client = TestClient(create_app(runs_root=runs_root))

    # List all channels
    channels_resp = client.get("/datasets/smap-msl/channels")
    assert channels_resp.status_code == 200
    channels_body = channels_resp.json()
    assert channels_body["dataset"] == "smap_msl"
    assert channels_body["subset_policy"] == "smap_53"
    assert channels_body["total_channels"] == 3
    by_id = {item["channel_id"]: item for item in channels_body["channels"]}
    assert by_id["A-1"]["has_test_data"] is True
    assert by_id["A-1"]["has_ground_truth"] is True
    assert by_id["P-2"]["has_ground_truth"] is False
    assert by_id["T-10"]["has_ground_truth"] is False

    # Filter included_only=true
    inc_resp = client.get("/datasets/smap-msl/channels?included_only=true")
    assert inc_resp.status_code == 200
    assert [c["channel_id"] for c in inc_resp.json()["channels"]] == ["A-1"]

    # Fetch test telemetry for A-1
    tel_resp = client.get("/datasets/smap-msl/channels/A-1/telemetry")
    assert tel_resp.status_code == 200
    tel_body = tel_resp.json()
    assert tel_body["channel_id"] == "A-1"
    assert tel_body["spacecraft"] == "SMAP"
    assert tel_body["split"] == "test"
    assert tel_body["n_timesteps"] == 10
    assert tel_body["n_features"] == 5
    assert len(tel_body["telemetry"]) == 10

    # Fetch ground truth for A-1
    gt_resp = client.get("/datasets/smap-msl/channels/A-1/ground-truth")
    assert gt_resp.status_code == 200
    gt_body = gt_resp.json()
    assert gt_body["available"] is True
    assert gt_body["num_values"] == 10
    assert gt_body["intervals"] == [
        {"start_idx": 2, "end_idx": 5, "anomaly_class": "point"}
    ]

    # Ambiguous duplicate labels (P-2) and missing labels (T-10) are safely hidden
    p2_gt = client.get("/datasets/smap-msl/channels/P-2/ground-truth")
    assert p2_gt.status_code == 200
    assert p2_gt.json()["available"] is False
    assert p2_gt.json()["intervals"] == []
    assert "ambiguous" in p2_gt.json()["reason"].lower()

    t10_gt = client.get("/datasets/smap-msl/channels/T-10/ground-truth")
    assert t10_gt.status_code == 200
    assert t10_gt.json()["available"] is False
    assert t10_gt.json()["intervals"] == []

    # Unknown channel -> 404
    assert client.get("/datasets/smap-msl/channels/NOPE-1/telemetry").status_code == 404
    assert client.get("/datasets/smap-msl/channels/NOPE-1/ground-truth").status_code == 404

    # Unsafe channel_id -> 400
    assert client.get("/datasets/smap-msl/channels/a%5Cb/telemetry").status_code == 400
    assert client.get("/datasets/smap-msl/channels/..%20/ground-truth").status_code == 400


def test_dataset_routes_reject_symlink_escape_and_missing_manifest(
    tmp_path: Path,
) -> None:
    runs_root = tmp_path / "runs"
    data_root, manifest_path = _create_mini_dataset(tmp_path)

    # Missing manifest -> 503
    missing_client = TestClient(
        create_app(
            runs_root=runs_root,
            data_root=data_root,
            manifest_path=tmp_path / "missing_manifest.json",
        )
    )
    assert missing_client.get("/datasets/smap-msl/channels").status_code == 503

    # Symlink escape in test/A-1.npy -> 400
    outside_npy = tmp_path / "outside.npy"
    np.save(outside_npy, np.ones((4, 5), dtype=np.float64))
    a1_path = data_root / "test" / "A-1.npy"
    a1_path.unlink()
    try:
        a1_path.symlink_to(outside_npy)
    except OSError as exc:
        pytest.skip(f"Symlink creation not supported in this environment: {exc}")

    client = TestClient(
        create_app(
            runs_root=runs_root,
            data_root=data_root,
            manifest_path=manifest_path,
        )
    )
    escape_resp = client.get("/datasets/smap-msl/channels/A-1/telemetry")
    assert escape_resp.status_code == 400


def test_list_runs_supports_model_dataset_and_search_filters(tmp_path: Path) -> None:
    runs_root = tmp_path / "runs"
    _create_synthetic_run(runs_root, run_id="alpha_zscore_run")
    _create_synthetic_run(runs_root, run_id="beta_smap_run")

    alpha_summary_path = runs_root / "alpha_zscore_run" / "run_summary.json"
    alpha_summary = json.loads(alpha_summary_path.read_text(encoding="utf-8"))
    alpha_summary["dataset"] = {"dataset_name": "synthetic_demo", "synthetic": True}
    alpha_summary_path.write_text(json.dumps(alpha_summary), encoding="utf-8")

    # Customize beta_smap_run to have a distinct model_type and non-synthetic SMAP dataset
    beta_summary_path = runs_root / "beta_smap_run" / "run_summary.json"
    beta_summary = json.loads(beta_summary_path.read_text(encoding="utf-8"))
    beta_summary["config"]["model_type"] = "ewma"
    beta_summary["dataset"] = {"dataset_name": "smap_msl", "subset": "SMAP", "synthetic": False}
    beta_summary_path.write_text(json.dumps(beta_summary), encoding="utf-8")

    client = TestClient(create_app(runs_root=runs_root))

    all_resp = client.get("/runs")
    assert all_resp.status_code == 200
    all_body = all_resp.json()
    assert all_body["total_runs"] == 2
    assert [r["run_id"] for r in all_body["runs"]] == ["alpha_zscore_run", "beta_smap_run"]

    model_resp = client.get("/runs", params={"model_type": "ewma"})
    assert model_resp.status_code == 200
    assert [r["run_id"] for r in model_resp.json()["runs"]] == ["beta_smap_run"]

    dataset_resp = client.get("/runs", params={"dataset": "SMAP"})
    assert dataset_resp.status_code == 200
    assert [r["run_id"] for r in dataset_resp.json()["runs"]] == ["beta_smap_run"]

    search_resp = client.get("/runs", params={"q": "alpha"})
    assert search_resp.status_code == 200
    assert [r["run_id"] for r in search_resp.json()["runs"]] == ["alpha_zscore_run"]


def test_upload_telemetry_endpoint_valid_and_invalid_inputs(tmp_path: Path) -> None:
    import io

    runs_root = tmp_path / "runs"
    _, channels = _create_synthetic_run(runs_root, run_id="upload_run", window_length=20)
    channel_id = channels[0].channel_id
    client = TestClient(create_app(runs_root=runs_root))

    # Valid .npy upload compatible with (upload_run, channel_id) [n_features=5, window_length=20]
    arr = np.ones((30, 5), dtype=np.float64)
    buf = io.BytesIO()
    np.save(buf, arr, allow_pickle=False)
    npy_resp = client.post(
        "/telemetry/upload",
        data={"run_id": "upload_run", "channel_id": channel_id},
        files={"file": ("custom_telemetry.npy", buf.getvalue(), "application/octet-stream")},
    )
    assert npy_resp.status_code == 200
    npy_body = npy_resp.json()
    assert npy_body["filename"] == "custom_telemetry.npy"
    assert npy_body["file_format"] == "npy"
    assert npy_body["n_timesteps"] == 30
    assert npy_body["n_features"] == 5

    # Valid .csv upload with header & timestamps
    csv_lines = ["timestamp,f0,f1,f2,f3,f4"] + [
        f"2026-01-01T00:00:{idx:02d}Z,0.1,0.2,0.3,0.4,0.5" for idx in range(25)
    ]
    csv_resp = client.post(
        "/telemetry/upload",
        data={"run_id": "upload_run", "channel_id": channel_id},
        files={"file": ("custom.csv", "\n".join(csv_lines).encode("utf-8"), "text/csv")},
    )
    assert csv_resp.status_code == 200
    csv_body = csv_resp.json()
    assert csv_body["file_format"] == "csv"
    assert csv_body["n_timesteps"] == 25
    assert csv_body["n_features"] == 5
    assert csv_body["feature_names"] == ["f0", "f1", "f2", "f3", "f4"]
    assert len(csv_body["timestamps"]) == 25

    # Feature count mismatch -> 422
    wrong_feat_buf = io.BytesIO()
    np.save(wrong_feat_buf, np.ones((30, 2), dtype=np.float64), allow_pickle=False)
    mismatch_resp = client.post(
        "/telemetry/upload",
        data={"run_id": "upload_run", "channel_id": channel_id},
        files={"file": ("wrong.npy", wrong_feat_buf.getvalue(), "application/octet-stream")},
    )
    assert mismatch_resp.status_code == 422
    assert "feature count" in mismatch_resp.json()["detail"].lower()

    # Too short for window_length -> 422
    short_buf = io.BytesIO()
    np.save(short_buf, np.ones((5, 5), dtype=np.float64), allow_pickle=False)
    short_resp = client.post(
        "/telemetry/upload",
        data={"run_id": "upload_run", "channel_id": channel_id},
        files={"file": ("short.npy", short_buf.getvalue(), "application/octet-stream")},
    )
    assert short_resp.status_code == 422
    assert "window_length" in short_resp.json()["detail"]

    # Unsupported extension -> 422
    bad_ext = client.post(
        "/telemetry/upload",
        files={"file": ("notes.txt", b"1,2,3\n", "text/plain")},
    )
    assert bad_ext.status_code == 422

    # Missing artifact -> 404
    missing_art = client.post(
        "/telemetry/upload",
        data={"run_id": "upload_run", "channel_id": "UNKNOWN-CH"},
        files={"file": ("ok.npy", buf.getvalue(), "application/octet-stream")},
    )
    assert missing_art.status_code == 404

    # Path traversal in run_id -> 400
    bad_id = client.post(
        "/telemetry/upload",
        data={"run_id": "../escape", "channel_id": channel_id},
        files={"file": ("ok.npy", buf.getvalue(), "application/octet-stream")},
    )
    assert bad_id.status_code == 400

    # Only one of run_id / channel_id supplied -> 422
    partial_meta = client.post(
        "/telemetry/upload",
        data={"run_id": "upload_run"},
        files={"file": ("ok.npy", buf.getvalue(), "application/octet-stream")},
    )
    assert partial_meta.status_code == 422
    assert "both run_id and channel_id" in partial_meta.json()["detail"].lower()

    # Oversized payload (> MAX_UPLOAD_BYTES) -> 413
    from satguard.data.upload import MAX_UPLOAD_BYTES

    oversized_bytes = b"0,1\n" * ((MAX_UPLOAD_BYTES // 4) + 10)
    oversized_resp = client.post(
        "/telemetry/upload",
        files={"file": ("huge.csv", oversized_bytes, "text/csv")},
    )
    assert oversized_resp.status_code == 413


def test_list_runs_skips_corrupt_run_summary(tmp_path: Path) -> None:
    runs_root = tmp_path / "runs"
    _create_synthetic_run(runs_root, run_id="valid_run")
    corrupt_dir = runs_root / "corrupt_run"
    corrupt_dir.mkdir(parents=True, exist_ok=True)
    (corrupt_dir / "run_summary.json").write_text("{not-json", encoding="utf-8")

    client = TestClient(create_app(runs_root=runs_root))
    resp = client.get("/runs")
    assert resp.status_code == 200
    body = resp.json()
    assert body["total_runs"] == 1
    assert [r["run_id"] for r in body["runs"]] == ["valid_run"]
