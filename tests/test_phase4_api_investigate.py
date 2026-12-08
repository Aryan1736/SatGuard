"""Tests for the stateless POST /investigate FastAPI endpoint."""

from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from satguard.api import create_app
from satguard.evaluation.threshold import ThresholdConfig
from satguard.inference import CHANNEL_EVIDENCE_DISCLAIMER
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


def test_investigate_success_schema_disclaimer_and_clamping(tmp_path: Path) -> None:
    """POST /investigate returns validated reports with clamping and no local run_dir."""
    runs_root = tmp_path / "runs"
    _, channels = _create_synthetic_run(runs_root, run_id="e1_run", model_type="robust_zscore")
    ch = channels[0]
    app = create_app(runs_root=runs_root)
    client = TestClient(app)

    resp = client.post(
        "/investigate",
        json={
            "run_id": "e1_run",
            "channel_id": ch.channel_id,
            "telemetry": ch.test.tolist(),
            "context_before_steps": 1000,
            "context_after_steps": 1000,
            "top_k_channels": 3,
            "interval_index": 0,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["run_id"] == "e1_run"
    assert body["channel_id"] == ch.channel_id
    assert body["model_type"] == "robust_zscore"
    assert body["n_timesteps"] == ch.test.shape[0]
    assert body["n_features"] == ch.test.shape[1]
    assert body["include_ground_truth"] is False
    assert body["n_intervals"] >= 1
    assert len(body["reports"]) == 1

    rep = body["reports"][0]
    assert "run_dir" not in rep["provenance"]
    assert rep["provenance"]["run_id"] == "e1_run"
    assert rep["channel_evidence"]["available"] is True
    assert rep["channel_evidence"]["disclaimer"] == CHANNEL_EVIDENCE_DISCLAIMER
    assert len(rep["channel_evidence"]["ranked_channels"]) == 3

    ctx = rep["context_window"]
    assert ctx["context_start_idx"] == 0
    assert ctx["context_end_idx"] == ch.test.shape[0] - 1
    assert len(ctx["sample_indices"]) == ch.test.shape[0]
    assert len(ctx["telemetry"]) == ch.test.shape[0]

    gt = rep["ground_truth_overlap"]
    assert gt["available"] is False
    assert gt["classification"] == "unavailable"


def test_investigate_e2_reports_channel_evidence_unavailable(tmp_path: Path) -> None:
    """IsolationForestBaseline (E2) must explicitly report channel_evidence.available=False."""
    runs_root = tmp_path / "runs"
    _, channels = _create_synthetic_run(runs_root, run_id="e2_run", model_type="isolation_forest")
    ch = channels[0]
    app = create_app(runs_root=runs_root)
    client = TestClient(app)

    resp = client.post(
        "/investigate",
        json={
            "run_id": "e2_run",
            "channel_id": ch.channel_id,
            "telemetry": ch.test.tolist(),
            "interval_index": 0,
        },
    )
    assert resp.status_code == 200
    ev = resp.json()["reports"][0]["channel_evidence"]
    assert ev["available"] is False
    assert ev["ranked_channels"] == []
    assert ev["disclaimer"] == CHANNEL_EVIDENCE_DISCLAIMER
    assert "isolation_forest" in ev["unavailable_reason"]


def test_investigate_with_ground_truth_overlap_isolated_from_evidence(tmp_path: Path) -> None:
    """include_ground_truth=True attaches overlap without altering model-derived evidence."""
    runs_root = tmp_path / "runs"
    _, channels = _create_synthetic_run(runs_root, run_id="e1_run", model_type="robust_zscore")
    ch = channels[0]
    data_root, manifest_path = _write_synthetic_dataset_bundle(
        tmp_path,
        channel_id=ch.channel_id,
        n_timesteps=ch.test.shape[0],
        gt_intervals=ch.anomaly_intervals,
    )
    app = create_app(runs_root=runs_root, data_root=data_root, manifest_path=manifest_path)
    client = TestClient(app)

    base_payload = {
        "run_id": "e1_run",
        "channel_id": ch.channel_id,
        "telemetry": ch.test.tolist(),
        "interval_index": 0,
    }
    resp_no_gt = client.post("/investigate", json={**base_payload, "include_ground_truth": False})
    resp_gt = client.post("/investigate", json={**base_payload, "include_ground_truth": True})

    assert resp_no_gt.status_code == 200
    assert resp_gt.status_code == 200

    rep_no_gt = resp_no_gt.json()["reports"][0]
    rep_gt = resp_gt.json()["reports"][0]

    assert rep_no_gt["interval"] == rep_gt["interval"]
    assert rep_no_gt["channel_evidence"] == rep_gt["channel_evidence"]
    assert rep_no_gt["context_window"] == rep_gt["context_window"]
    assert rep_no_gt["ground_truth_overlap"]["available"] is False
    assert rep_gt["ground_truth_overlap"]["available"] is True
    assert rep_gt["ground_truth_overlap"]["classification"] == "true_positive_overlap"
    assert rep_gt["ground_truth_overlap"]["total_overlap_steps"] > 0


@pytest.mark.parametrize("bad_id", ["../evil", "a/b", "a\\b", "..", "C:evil"])
def test_investigate_rejects_path_traversal(tmp_path: Path, bad_id: str) -> None:
    """Path traversal or arbitrary-path identifiers are rejected with 400."""
    runs_root = tmp_path / "runs"
    _, channels = _create_synthetic_run(runs_root, run_id="e1_run", model_type="robust_zscore")
    ch = channels[0]
    app = create_app(runs_root=runs_root)
    client = TestClient(app)

    resp_run = client.post(
        "/investigate",
        json={"run_id": bad_id, "channel_id": ch.channel_id, "telemetry": ch.test.tolist()},
    )
    assert resp_run.status_code == 400

    resp_chan = client.post(
        "/investigate",
        json={"run_id": "e1_run", "channel_id": bad_id, "telemetry": ch.test.tolist()},
    )
    assert resp_chan.status_code == 400


def test_investigate_error_status_codes(tmp_path: Path) -> None:
    """Missing runs/channels return 404; invalid payloads/indices return 422."""
    runs_root = tmp_path / "runs"
    _, channels = _create_synthetic_run(runs_root, run_id="e1_run", model_type="robust_zscore")
    ch = channels[0]
    app = create_app(runs_root=runs_root)
    client = TestClient(app)

    # Unknown run -> 404
    resp_404 = client.post(
        "/investigate",
        json={"run_id": "missing_run", "channel_id": ch.channel_id, "telemetry": ch.test.tolist()},
    )
    assert resp_404.status_code == 404

    # Out-of-range interval_index -> 422
    resp_idx = client.post(
        "/investigate",
        json={
            "run_id": "e1_run",
            "channel_id": ch.channel_id,
            "telemetry": ch.test.tolist(),
            "interval_index": 999,
        },
    )
    assert resp_idx.status_code == 422

    # Mismatched feature_names length -> 422
    resp_names = client.post(
        "/investigate",
        json={
            "run_id": "e1_run",
            "channel_id": ch.channel_id,
            "telemetry": ch.test.tolist(),
            "feature_names": ["only_one"],
        },
    )
    assert resp_names.status_code == 422

    # Extra forbidden field -> 422
    resp_extra = client.post(
        "/investigate",
        json={
            "run_id": "e1_run",
            "channel_id": ch.channel_id,
            "telemetry": ch.test.tolist(),
            "unexpected": True,
        },
    )
    assert resp_extra.status_code == 422
