"""Tests for deterministic synthetic demo generation, artifact loading, and real inference."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient
import numpy as np

from satguard.api import create_app
from satguard.inference.artifacts import load_channel_artifacts
from satguard.training.experiment import generate_synthetic_channels
from satguard.training.experiment import main as run_experiment_cli


def test_synthetic_demo_generation_is_deterministic() -> None:
    first = generate_synthetic_channels(seed=42)
    second = generate_synthetic_channels(seed=42)

    assert len(first) == 3
    assert [ch.channel_id for ch in first] == ["SYN-1", "SYN-2", "SYN-3"]
    for ch_a, ch_b in zip(first, second, strict=True):
        assert ch_a.channel_id == ch_b.channel_id
        assert ch_a.anomaly_intervals == ch_b.anomaly_intervals
        assert np.array_equal(ch_a.train, ch_b.train)
        assert np.array_equal(ch_a.test, ch_b.test)


def test_cli_generates_loadable_synthetic_demo_and_runs_real_inference(
    tmp_path: Path,
) -> None:
    runs_root = tmp_path / "runs"
    demo_dir = runs_root / "synthetic_demo"
    exit_code = run_experiment_cli(
        [
            "--config",
            "configs/phase1_baseline.yaml",
            "--synthetic",
            "--output-dir",
            str(demo_dir),
        ]
    )
    assert exit_code == 0
    assert (demo_dir / "run_summary.json").is_file()

    loaded = load_channel_artifacts(demo_dir, "SYN-1")
    assert loaded.model_type == "robust_zscore"
    assert loaded.scaler.n_features_ == 6

    expected_syn1 = generate_synthetic_channels(seed=42)[0]
    app = create_app(runs_root=runs_root, data_root=tmp_path / "no_nasa_data")
    client = TestClient(app)

    demo_resp = client.get("/demo/scenario")
    assert demo_resp.status_code == 200
    scenario = demo_resp.json()

    assert scenario["available"] is True
    assert scenario["is_synthetic"] is True
    assert scenario["provenance"] == "synthetic_demo"
    assert "synthetic" in scenario["provenance_label"].lower()
    assert scenario["spacecraft"] == "SYNTHETIC"
    assert scenario["run_id"] == "synthetic_demo"
    assert scenario["channel_id"] == "SYN-1"
    assert scenario["ground_truth_available"] is True
    assert [
        (iv["start_idx"], iv["end_idx"]) for iv in scenario["ground_truth_intervals"]
    ] == list(expected_syn1.anomaly_intervals)

    score_resp = client.post(
        "/score",
        json={
            "run_id": scenario["run_id"],
            "channel_id": scenario["channel_id"],
            "telemetry": scenario["telemetry"],
        },
    )
    assert score_resp.status_code == 200
    scored = score_resp.json()
    assert scored["n_timesteps"] == scenario["n_timesteps"]
    assert all(np.isfinite(scored["timestep_scores"]))
    assert len(scored["intervals"]) >= 1

    gt_start, gt_end = expected_syn1.anomaly_intervals[0]
    assert any(
        iv["start_idx"] <= gt_end and iv["end_idx"] >= gt_start
        for iv in scored["intervals"]
    )

    inv_resp = client.post(
        "/investigate",
        json={
            "run_id": scenario["run_id"],
            "channel_id": scenario["channel_id"],
            "telemetry": scenario["telemetry"],
            "interval_index": 0,
        },
    )
    assert inv_resp.status_code == 200
    inv = inv_resp.json()
    assert inv["n_intervals"] >= 1
    report = inv["reports"][0]
    assert report["channel_evidence"]["available"] is True
    assert len(report["channel_evidence"]["ranked_channels"]) >= 1
    assert report["ground_truth_overlap"]["available"] is False
