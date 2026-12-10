"""Tests for read-only Research & Models API endpoints."""

from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from satguard.api.app import create_app


def _write_minimal_run_summary(runs_root: Path, run_id: str) -> None:
    run_dir = runs_root / run_id
    run_dir.mkdir(parents=True, exist_ok=True)
    payload = {
        "timestamp_utc": "2026-12-10T00:00:00+00:00",
        "config": {
            "model_type": "robust_zscore",
            "window_length": 100,
            "stride": 10,
            "label_rule": "overlap_any",
            "dataset_name": "smap_msl",
            "subset": "SMAP",
            "threshold": {"method": "quantile", "quantile": 0.99},
        },
        "dataset": {
            "dataset_name": "smap_msl",
            "subset": "SMAP",
            "synthetic": False,
        },
        "aggregate_metrics": {
            "n_channels": 1,
            "total_timesteps": 1000,
            "micro": {"precision": 0.5, "recall": 0.5, "f1": 0.5},
        },
        "channels": [
            {
                "channel_id": "P-1",
                "spacecraft": "SMAP",
                "test_length": 1000,
                "n_train_windows": 50,
                "n_val_windows": 15,
                "n_test_windows": 91,
                "threshold": {"threshold": 2.5, "method": "quantile"},
                "evaluation": {
                    "precision": 0.5,
                    "recall": 0.5,
                    "f1": 0.5,
                    "false_alarm_rate": 0.1,
                    "false_alarms_per_1k_steps": 100.0,
                    "total_events": 2,
                    "detected_events": 1,
                    "event_recall": 0.5,
                    "pred_events": 2,
                    "false_alarm_events": 1,
                    "event_precision": 0.5,
                    "false_alarm_events_per_1k_steps": 1.0,
                    "mean_detection_delay": 12.0,
                },
            }
        ],
    }
    (run_dir / "run_summary.json").write_text(json.dumps(payload), encoding="utf-8")


def test_research_artifacts_missing_returns_unavailable(tmp_path: Path) -> None:
    runs_root = tmp_path / "runs"
    runs_root.mkdir()
    client = TestClient(create_app(runs_root=runs_root))

    response = client.get("/research/artifacts")
    assert response.status_code == 200
    body = response.json()
    assert body["leaderboard"]["available"] is False
    assert body["leaderboard"]["entries"] == []
    assert "unavailable_reason" in body["leaderboard"]
    assert body["threshold_sensitivity"]["available"] is False
    assert body["threshold_sensitivity"]["entries"] == []
    assert body["multichannel_ablation"]["available"] is False
    assert body["multichannel_ablation"]["variants"] == []


def test_research_artifacts_reads_recorded_summaries(tmp_path: Path) -> None:
    runs_root = tmp_path / "runs"
    (runs_root / "leaderboard").mkdir(parents=True)
    (runs_root / "threshold_sensitivity").mkdir(parents=True)
    (runs_root / "multichannel_ablation").mkdir(parents=True)

    (runs_root / "leaderboard" / "leaderboard.json").write_text(
        json.dumps(
            {
                "sort_by": "micro_f1",
                "strict_protocol": False,
                "protocol_compatibility": {"all_compatible": True},
                "entries": [
                    {
                        "name": "E1",
                        "benchmark": "SMAP",
                        "subset": "SMAP",
                        "dataset_name": "smap_msl",
                        "model_type": "robust_zscore",
                        "n_channels": 52,
                        "micro_f1": 0.2688,
                        "rank": 1,
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    (runs_root / "threshold_sensitivity" / "sensitivity_aggregate.csv").write_text(
        "run_name,threshold_label,threshold_method,quantile,std_multiplier,n_channels,total_timesteps,"
        "micro_precision,micro_recall,micro_f1,micro_far,micro_fa_per_1k_steps,micro_event_recall,"
        "detected_events,total_events,micro_event_precision,micro_fa_events_per_1k_steps,"
        "mean_detection_delay,median_detection_delay,macro_precision,macro_recall,macro_f1,macro_far,"
        "macro_event_recall,zero_detection_channel_count,high_far_channel_count\n"
        "E1,quantile_0.99,quantile,0.99,,52,419699,0.194,0.436,0.269,0.256,223.98,0.591,39,66,0.172,0.801,69.8,0.0,0.132,0.455,0.154,0.275,0.670,16,6\n",
        encoding="utf-8",
    )

    (runs_root / "multichannel_ablation" / "ablation_summary_stage1.json").write_text(
        json.dumps(
            {
                "variants": [
                    {
                        "name": "e1_smap52_f0_mean",
                        "ablation_type": "m1_feature_subset",
                        "model_type": "robust_zscore",
                        "subset": "SMAP",
                        "feature_selection": "indices:[0]",
                        "n_selected_features": 1,
                        "channel_agg": "mean",
                        "n_channels": 52,
                        "micro_f1": 0.3696,
                    }
                ]
            }
        ),
        encoding="utf-8",
    )

    (runs_root / "multichannel_ablation" / "ablation_summary.json").write_text(
        json.dumps(
            {
                "variants": [
                    {
                        "name": "e3_smap52_f0_mean",
                        "ablation_type": "m1_feature_subset",
                        "model_type": "reconstruction_autoencoder",
                        "subset": "SMAP",
                        "feature_selection": "indices:[0]",
                        "n_selected_features": 1,
                        "channel_agg": "mean",
                        "n_channels": 52,
                        "micro_f1": 0.3527,
                    }
                ]
            }
        ),
        encoding="utf-8",
    )

    client = TestClient(create_app(runs_root=runs_root))
    response = client.get("/research/artifacts")
    assert response.status_code == 200
    body = response.json()

    assert body["leaderboard"]["available"] is True
    assert len(body["leaderboard"]["entries"]) == 1
    assert body["leaderboard"]["entries"][0]["name"] == "E1"

    assert body["threshold_sensitivity"]["available"] is True
    assert len(body["threshold_sensitivity"]["entries"]) == 1
    assert body["threshold_sensitivity"]["entries"][0]["threshold_label"] == "quantile_0.99"
    assert body["threshold_sensitivity"]["entries"][0]["std_multiplier"] is None

    assert body["multichannel_ablation"]["available"] is True
    assert [v["name"] for v in body["multichannel_ablation"]["variants"]] == [
        "e1_smap52_f0_mean",
        "e3_smap52_f0_mean",
    ]


def test_run_channel_evaluation_returns_channels_and_validates_run_id(tmp_path: Path) -> None:
    runs_root = tmp_path / "runs"
    _write_minimal_run_summary(runs_root, "test_run")
    client = TestClient(create_app(runs_root=runs_root))

    ok_resp = client.get("/runs/test_run/evaluation")
    assert ok_resp.status_code == 200
    body = ok_resp.json()
    assert body["run_id"] == "test_run"
    assert len(body["channels"]) == 1
    assert body["channels"][0]["channel_id"] == "P-1"
    assert body["channels"][0]["f1"] == 0.5
    assert body["channels"][0]["event_recall"] == 0.5

    missing_resp = client.get("/runs/does_not_exist/evaluation")
    assert missing_resp.status_code == 404

    unsafe_resp = client.get("/runs/bad:id/evaluation")
    assert unsafe_resp.status_code == 400
