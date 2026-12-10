"""Tests for the GET /demo/scenario endpoint and demo inference flow."""

from __future__ import annotations

import json
from pathlib import Path
import pickle

from fastapi.testclient import TestClient
import numpy as np

from satguard.api import create_app
from satguard.training.experiment import (
    ExperimentConfig,
    generate_synthetic_channels,
    run_experiment,
)


def _create_synthetic_run(runs_root: Path) -> Path:
    run_dir = runs_root / "synthetic_demo"
    channels = generate_synthetic_channels(seed=42)
    run_experiment(
        channels=channels,
        config=ExperimentConfig(
            model_type="robust_zscore",
            val_fraction=0.2,
            window_length=100,
            stride=10,
            seed=42,
            model_params={"rolling_window": 20, "time_agg": "max", "channel_agg": "mean"},
        ),
        output_dir=run_dir,
        dataset_metadata={
            "dataset_name": "synthetic_demo",
            "synthetic": True,
            "seed": 42,
            "n_channels": len(channels),
        },
    )
    return run_dir


def _create_mock_nasa_p1(runs_root: Path, data_root: Path) -> None:
    """Create a minimal verified P-1 artifact under e1_robust_zscore_smap52 + test .npy."""
    run_dir = runs_root / "e1_robust_zscore_smap52"
    channels = generate_synthetic_channels(seed=42)
    run_experiment(
        channels=channels,
        config=ExperimentConfig(
            model_type="robust_zscore",
            val_fraction=0.2,
            window_length=100,
            stride=10,
            seed=42,
            model_params={"rolling_window": 20, "time_agg": "max", "channel_agg": "mean"},
        ),
        output_dir=run_dir,
        dataset_metadata={
            "dataset_name": "synthetic_demo",
            "synthetic": True,
            "seed": 42,
            "n_channels": len(channels),
        },
    )
    # Rename SYN-1 artifact to P-1 and update run_summary.json so it matches P-1
    syn_dir = run_dir / "artifacts" / "SYN-1"
    p1_dir = run_dir / "artifacts" / "P-1"
    syn_dir.rename(p1_dir)
    summary_path = run_dir / "run_summary.json"
    summary = json.loads(summary_path.read_text(encoding="utf-8"))
    summary["dataset"] = {"dataset_name": "smap_msl", "subset": "SMAP", "synthetic": False}
    for ch in summary["channels"]:
        if ch["channel_id"] == "SYN-1":
            ch["channel_id"] = "P-1"
            ch["spacecraft"] = "SMAP"
    summary_path.write_text(json.dumps(summary), encoding="utf-8")

    # Create matching P-1 test array (6 features matching the synthetic scaler) and labels CSV
    test_dir = data_root / "test"
    test_dir.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(7)
    arr = rng.normal(0.0, 0.2, size=(240, 6)).astype(np.float64)
    arr[140:170, 0] += 8.0
    np.save(test_dir / "P-1.npy", arr)
    (data_root / "labeled_anomalies.csv").write_text(
        'chan_id,spacecraft,anomaly_sequences,class,num_values\n'
        'P-1,SMAP,"[[140, 170]]",[contextual],240\n',
        encoding="utf-8",
    )


def test_demo_scenario_unavailable_when_no_artifacts(tmp_path: Path) -> None:
    runs_root = tmp_path / "empty_runs"
    runs_root.mkdir()
    data_root = tmp_path / "empty_data"
    app = create_app(runs_root=runs_root, data_root=data_root)
    client = TestClient(app)

    resp = client.get("/demo/scenario")
    assert resp.status_code == 200
    body = resp.json()
    assert body["available"] is False
    assert body["unavailable_reason"]
    assert body["recovery_hint"]


def test_demo_scenario_falls_back_to_synthetic_demo_and_scores(tmp_path: Path) -> None:
    runs_root = tmp_path / "runs"
    _create_synthetic_run(runs_root)
    data_root = tmp_path / "missing_data"
    app = create_app(runs_root=runs_root, data_root=data_root)
    client = TestClient(app)

    resp = client.get("/demo/scenario")
    assert resp.status_code == 200
    body = resp.json()
    assert body["available"] is True
    assert body["is_synthetic"] is True
    assert body["provenance"] == "synthetic_demo"
    assert body["run_id"] == "synthetic_demo"
    assert body["channel_id"] == "SYN-1"
    assert body["ground_truth_available"] is True
    assert len(body["telemetry"]) == body["n_timesteps"]

    score_resp = client.post(
        "/score",
        json={
            "run_id": body["run_id"],
            "channel_id": body["channel_id"],
            "telemetry": body["telemetry"],
        },
    )
    assert score_resp.status_code == 200
    scored = score_resp.json()
    assert scored["n_timesteps"] == body["n_timesteps"]
    assert len(scored["intervals"]) >= 1

    inv_resp = client.post(
        "/investigate",
        json={
            "run_id": body["run_id"],
            "channel_id": body["channel_id"],
            "telemetry": body["telemetry"],
            "interval_index": 0,
        },
    )
    assert inv_resp.status_code == 200
    inv = inv_resp.json()
    assert inv["n_intervals"] >= 1
    assert inv["reports"][0]["channel_evidence"]["available"] is True


def test_demo_scenario_prefers_verified_nasa_p1_when_present(tmp_path: Path) -> None:
    runs_root = tmp_path / "runs"
    data_root = tmp_path / "data"
    _create_synthetic_run(runs_root)
    _create_mock_nasa_p1(runs_root, data_root)
    app = create_app(runs_root=runs_root, data_root=data_root)
    client = TestClient(app)

    resp = client.get("/demo/scenario")
    assert resp.status_code == 200
    body = resp.json()
    assert body["available"] is True
    assert body["is_synthetic"] is False
    assert body["provenance"] == "nasa_smap_benchmark"
    assert body["run_id"] == "e1_robust_zscore_smap52"
    assert body["channel_id"] == "P-1"
    assert body["spacecraft"] == "SMAP"
    assert body["ground_truth_available"] is True
    assert body["ground_truth_intervals"] == [
        {"start_idx": 140, "end_idx": 170, "anomaly_class": "contextual"}
    ]

    score_resp = client.post(
        "/score",
        json={
            "run_id": body["run_id"],
            "channel_id": body["channel_id"],
            "telemetry": body["telemetry"],
        },
    )
    assert score_resp.status_code == 200


def test_demo_scenario_skips_corrupt_artifact_and_falls_back(tmp_path: Path) -> None:
    runs_root = tmp_path / "runs"
    data_root = tmp_path / "data"
    _create_synthetic_run(runs_root)
    _create_mock_nasa_p1(runs_root, data_root)

    # Corrupt P-1 model.pkl so NASA candidate fails validation
    p1_model = runs_root / "e1_robust_zscore_smap52" / "artifacts" / "P-1" / "model.pkl"
    p1_model.write_bytes(pickle.dumps({"not": "a model"}))

    app = create_app(runs_root=runs_root, data_root=data_root)
    client = TestClient(app)

    resp = client.get("/demo/scenario")
    assert resp.status_code == 200
    body = resp.json()
    assert body["available"] is True
    assert body["run_id"] == "synthetic_demo"
    assert body["is_synthetic"] is True
