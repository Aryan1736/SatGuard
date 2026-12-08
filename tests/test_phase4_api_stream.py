"""Tests for the stateless POST /stream/replay FastAPI endpoint."""

from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient
import numpy as np
import pytest

from satguard.api import create_app
from satguard.evaluation.threshold import ThresholdConfig
from satguard.training.ablation import AblationVariant, run_ablation_variant
from satguard.training.experiment import (
    ChannelRunInput,
    ExperimentConfig,
    generate_synthetic_channels,
    run_experiment,
)


def _create_synthetic_run(
    runs_root: Path,
    run_id: str = "synth_run",
    window_length: int = 40,
    stride: int = 10,
) -> tuple[Path, list[ChannelRunInput]]:
    channels = generate_synthetic_channels(
        seed=42,
        n_channels=1,
        train_length=240,
        test_length=240,
        n_features=5,
    )
    cfg = ExperimentConfig(
        model_type="robust_zscore",
        val_fraction=0.2,
        window_length=window_length,
        stride=stride,
        threshold=ThresholdConfig(method="quantile", quantile=0.95),
        seed=42,
        model_params={"rolling_window": 10, "time_agg": "max", "channel_agg": "mean"},
    )
    run_dir = runs_root / run_id
    run_experiment(channels=channels, config=cfg, output_dir=run_dir)
    return run_dir, channels


def _write_synthetic_dataset_bundle(
    tmp_path: Path,
    channel_id: str,
    n_timesteps: int,
    gt_intervals: tuple[tuple[int, int], ...],
) -> tuple[Path, Path]:
    data_root = tmp_path / "data_raw"
    data_root.mkdir(parents=True, exist_ok=True)
    seqs = [[s, e] for s, e in gt_intervals]
    classes = "[" + ", ".join("point" for _ in seqs) + "]"
    csv_text = (
        "chan_id,spacecraft,anomaly_sequences,class,num_values\n"
        f'{channel_id},SMAP,"{json.dumps(seqs)}",{classes},{n_timesteps}\n'
    )
    (data_root / "labeled_anomalies.csv").write_text(csv_text, encoding="utf-8")

    manifest_path = tmp_path / "manifest.json"
    manifest_payload = {
        "dataset": "smap_msl",
        "labels_file": "labeled_anomalies.csv",
        "channels": [
            {
                "channel_id": channel_id,
                "included": True,
                "sample_count": n_timesteps,
                "notes": "spacecraft=SMAP",
            }
        ],
    }
    manifest_path.write_text(json.dumps(manifest_payload), encoding="utf-8")
    return data_root, manifest_path


def test_stream_replay_matches_score_end_to_end(tmp_path: Path) -> None:
    """POST /stream/replay returns deterministic summary matching POST /score."""
    runs_root = tmp_path / "runs"
    _, channels = _create_synthetic_run(runs_root, run_id="e1_run")
    ch = channels[0]
    timestamps = [f"2026-01-01T00:{i // 60:02d}:{i % 60:02d}Z" for i in range(ch.test.shape[0])]

    app = create_app(runs_root=runs_root)
    client = TestClient(app)

    payload = {
        "run_id": "e1_run",
        "channel_id": ch.channel_id,
        "telemetry": ch.test.tolist(),
        "timestamps": timestamps,
        "merge_gap_steps": 5,
        "min_interval_steps": 15,
    }
    score_resp = client.post("/score", json=payload)
    stream_resp = client.post("/stream/replay", json=payload)

    assert score_resp.status_code == 200
    assert stream_resp.status_code == 200

    s_body = score_resp.json()
    r_body = stream_resp.json()

    assert r_body["run_id"] == "e1_run"
    assert r_body["include_ground_truth"] is False
    assert r_body["ground_truth_comparison"] is None
    assert "run_dir" not in r_body
    assert r_body["n_windows"] == s_body["n_windows"]
    assert len(r_body["emitted_window_steps"]) == s_body["n_windows"]
    assert np.allclose(r_body["window_scores"], s_body["window_scores"], atol=1e-12)
    assert np.allclose(r_body["timestep_scores"], s_body["timestep_scores"], atol=1e-12)
    assert r_body["timestep_predictions"] == s_body["timestep_predictions"]
    assert r_body["finalized_intervals"] == s_body["intervals"]
    assert r_body["timestamps"] == s_body["timestamps"]


def test_stream_replay_supports_feature_indices_and_rejects_presliced(tmp_path: Path) -> None:
    """POST /stream/replay accepts 25-feature SMAP telemetry for M1 runs and rejects pre-sliced."""
    runs_root = tmp_path / "runs"
    channels = generate_synthetic_channels(
        seed=42,
        n_channels=1,
        train_length=200,
        test_length=200,
        n_features=5,
    )
    smap_ch = [
        ChannelRunInput(
            channel_id=channels[0].channel_id,
            train=channels[0].train,
            test=channels[0].test,
            anomaly_intervals=channels[0].anomaly_intervals,
            spacecraft="SMAP",
        )
    ]
    variant = AblationVariant(
        name="smap_f0",
        ablation_type="m1_feature_subset",
        model_type="robust_zscore",
        subset="SMAP",
        feature_indices=(0,),
        channel_agg="mean",
        model_params={"rolling_window": 10, "time_agg": "max"},
        window_length=40,
        stride=10,
        quantile=0.95,
    )
    run_ablation_variant(
        variant=variant,
        channels=smap_ch,
        output_root=runs_root,
        dataset_metadata={"dataset_name": "smap_msl"},
    )
    summary_path = runs_root / "smap_f0" / "run_summary.json"
    summary = json.loads(summary_path.read_text(encoding="utf-8"))
    summary["config"]["dataset_name"] = "smap_msl"
    summary_path.write_text(json.dumps(summary), encoding="utf-8")

    app = create_app(runs_root=runs_root)
    client = TestClient(app)

    # Pre-sliced (T, 1) rejected with 422
    resp_presliced = client.post(
        "/stream/replay",
        json={
            "run_id": "smap_f0",
            "channel_id": smap_ch[0].channel_id,
            "telemetry": smap_ch[0].test[:, [0]].tolist(),
        },
    )
    assert resp_presliced.status_code == 422

    # Full 25-feature SMAP input succeeds
    full_25 = np.zeros((smap_ch[0].test.shape[0], 25), dtype=np.float64)
    full_25[:, 0] = smap_ch[0].test[:, 0]
    resp_ok = client.post(
        "/stream/replay",
        json={
            "run_id": "smap_f0",
            "channel_id": smap_ch[0].channel_id,
            "telemetry": full_25.tolist(),
        },
    )
    assert resp_ok.status_code == 200
    assert resp_ok.json()["n_features"] == 1


def test_stream_replay_ground_truth_is_evaluation_only(tmp_path: Path) -> None:
    """include_ground_truth=True populates ground_truth_comparison without altering detections."""
    runs_root = tmp_path / "runs"
    _, channels = _create_synthetic_run(runs_root, run_id="e1_run")
    ch = channels[0]
    data_root, manifest_path = _write_synthetic_dataset_bundle(
        tmp_path,
        channel_id=ch.channel_id,
        n_timesteps=ch.test.shape[0],
        gt_intervals=ch.anomaly_intervals,
    )
    app = create_app(runs_root=runs_root, data_root=data_root, manifest_path=manifest_path)
    client = TestClient(app)

    base = {"run_id": "e1_run", "channel_id": ch.channel_id, "telemetry": ch.test.tolist()}
    r_false = client.post("/stream/replay", json={**base, "include_ground_truth": False})
    r_true = client.post("/stream/replay", json={**base, "include_ground_truth": True})

    assert r_false.status_code == 200
    assert r_true.status_code == 200

    b_false = r_false.json()
    b_true = r_true.json()
    assert b_false["ground_truth_comparison"] is None
    assert b_true["ground_truth_comparison"] is not None
    assert b_true["ground_truth_comparison"]["n_timesteps_evaluated"] == ch.test.shape[0]
    assert b_false["window_scores"] == b_true["window_scores"]
    assert b_false["timestep_scores"] == b_true["timestep_scores"]
    assert b_false["timestep_predictions"] == b_true["timestep_predictions"]
    assert b_false["finalized_intervals"] == b_true["finalized_intervals"]


def test_stream_replay_error_status_codes(tmp_path: Path) -> None:
    """Path traversal returns 400, missing artifacts 404, short/bad telemetry 422."""
    runs_root = tmp_path / "runs"
    _, channels = _create_synthetic_run(runs_root, run_id="e1_run", window_length=40)
    ch = channels[0]
    app = create_app(runs_root=runs_root)
    client = TestClient(app)

    # 400 path traversal
    assert (
        client.post(
            "/stream/replay",
            json={"run_id": "../evil", "channel_id": ch.channel_id, "telemetry": ch.test.tolist()},
        ).status_code
        == 400
    )

    # 404 missing run
    assert (
        client.post(
            "/stream/replay",
            json={"run_id": "missing_run", "channel_id": ch.channel_id, "telemetry": ch.test.tolist()},
        ).status_code
        == 404
    )

    # 422 short telemetry (< window_length=40)
    assert (
        client.post(
            "/stream/replay",
            json={"run_id": "e1_run", "channel_id": ch.channel_id, "telemetry": ch.test[:10].tolist()},
        ).status_code
        == 422
    )

    # 422 extra forbidden field
    assert (
        client.post(
            "/stream/replay",
            json={
                "run_id": "e1_run",
                "channel_id": ch.channel_id,
                "telemetry": ch.test.tolist(),
                "extra_field": 1,
            },
        ).status_code
        == 422
    )
