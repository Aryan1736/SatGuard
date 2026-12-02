"""Tests for the SatGuard Phase 3 Streamlit dashboard helpers and UI."""

from __future__ import annotations

import io
import json
from pathlib import Path
import pickle

import numpy as np
import pytest

from app.dashboard_helpers import (
    discover_runs,
    format_interval_channel_evidence,
    intervals_to_dataframe,
    load_channel_ground_truth,
    load_channel_telemetry_from_dataset,
    parse_uploaded_telemetry,
    run_dashboard_inference,
)
from satguard.data.preprocess import TelemetryScaler
from satguard.inference.intervals import AnomalyInterval
from satguard.models.baselines import RobustZScoreBaseline


def _write_minimal_run(
    runs_root: Path,
    run_id: str = "test_run",
    channel_id: str = "A-1",
    n_features: int = 3,
    window_length: int = 10,
    stride: int = 5,
    threshold: float = 2.0,
    synthetic: bool = False,
    data_root: Path | None = None,
) -> Path:
    """Create a minimal valid run directory with artifacts for testing."""
    run_dir = runs_root / run_id
    channel_dir = run_dir / "artifacts" / channel_id
    channel_dir.mkdir(parents=True, exist_ok=True)

    rng = np.random.default_rng(42)
    train_data = rng.normal(loc=0.0, scale=1.0, size=(60, n_features))
    scaler = TelemetryScaler().fit(train_data)
    scaled_train = scaler.transform(train_data)
    windows = np.lib.stride_tricks.sliding_window_view(
        scaled_train, window_shape=window_length, axis=0
    )
    # sliding_window_view produces (n_win, n_features, window_length); transpose to (n_win, window_length, n_features)
    windows = np.swapaxes(windows, 1, 2)

    detector = RobustZScoreBaseline(rolling_window=3).fit(windows)

    (channel_dir / "scaler.json").write_text(
        json.dumps(scaler.to_dict()),
        encoding="utf-8",
    )
    (channel_dir / "threshold.json").write_text(
        json.dumps(
            {
                "threshold": threshold,
                "method": "quantile",
                "val_exceedance_rate": 0.0,
                "n_val_scores": 5,
                "config": {"method": "quantile", "quantile": 0.99},
            }
        ),
        encoding="utf-8",
    )
    with (channel_dir / "model.pkl").open("wb") as handle:
        pickle.dump(detector, handle)

    dataset_info: dict[str, object] = {
        "dataset_name": "synthetic_demo" if synthetic else "smap_msl",
        "synthetic": synthetic,
    }
    if data_root is not None:
        dataset_info["dataset_root"] = str(data_root)

    summary = {
        "timestamp_utc": "2026-12-02T00:00:00+00:00",
        "config": {
            "model_type": "robust_zscore",
            "window_length": window_length,
            "stride": stride,
            "label_rule": "overlap_any",
            "threshold": {"method": "quantile", "quantile": 0.99},
        },
        "dataset": dataset_info,
        "aggregate_metrics": {
            "micro": {
                "f1": 0.5,
                "event_recall": 1.0,
                "false_alarm_events_per_1k_steps": 0.0,
            }
        },
        "channels": [
            {
                "channel_id": channel_id,
                "spacecraft": "SYNTHETIC" if synthetic else "SMAP",
                "zero_variance_features": list(scaler.zero_variance_features_),
                "threshold": {"threshold": threshold, "method": "quantile"},
                "evaluation": {
                    "precision": 0.5,
                    "recall": 1.0,
                    "f1": 0.667,
                    "event_recall": 1.0,
                    "detected_events": 1,
                    "total_events": 1,
                    "false_alarm_events_per_1k_steps": 0.0,
                },
            }
        ],
    }
    (run_dir / "run_summary.json").write_text(json.dumps(summary), encoding="utf-8")
    return run_dir


def test_discover_runs_handles_missing_and_incomplete_dirs(tmp_path: Path) -> None:
    missing_root = tmp_path / "does_not_exist"
    empty_res = discover_runs(missing_root)
    assert empty_res.valid_runs == ()
    assert empty_res.incomplete_runs == ()

    runs_root = tmp_path / "runs"
    _write_minimal_run(runs_root, run_id="valid_run", synthetic=True)
    (runs_root / "missing_summary").mkdir(parents=True)
    bad_json_dir = runs_root / "corrupt_summary"
    bad_json_dir.mkdir(parents=True)
    (bad_json_dir / "run_summary.json").write_text("{not valid json", encoding="utf-8")
    no_channels_dir = runs_root / "no_channels"
    no_channels_dir.mkdir(parents=True)
    (no_channels_dir / "run_summary.json").write_text(
        json.dumps({"config": {"model_type": "robust_zscore"}, "channels": []}),
        encoding="utf-8",
    )

    res = discover_runs(runs_root)
    assert [r.run_id for r in res.valid_runs] == ["valid_run"]
    assert res.valid_runs[0].is_synthetic is True
    assert res.valid_runs[0].channel_ids == ("A-1",)

    incomplete_names = {name for name, _ in res.incomplete_runs}
    assert incomplete_names == {"missing_summary", "corrupt_summary", "no_channels"}


def test_load_channel_telemetry_from_dataset_and_synthetic(tmp_path: Path) -> None:
    runs_root = tmp_path / "runs"
    data_root = tmp_path / "data"
    (data_root / "test").mkdir(parents=True)

    valid_arr = np.ones((40, 3), dtype=np.float64)
    np.save(data_root / "test" / "A-1.npy", valid_arr)

    _write_minimal_run(runs_root, run_id="real_run", channel_id="A-1", data_root=data_root)
    _write_minimal_run(runs_root, run_id="syn_run", channel_id="A-1", synthetic=True)

    runs = {r.run_id: r for r in discover_runs(runs_root).valid_runs}

    loaded, msg = load_channel_telemetry_from_dataset(runs["real_run"], "A-1")
    assert loaded is not None
    assert msg is None
    assert loaded.n_timesteps == 40
    assert loaded.n_features == 3
    assert loaded.is_uploaded is False

    missing_ch, missing_msg = load_channel_telemetry_from_dataset(runs["real_run"], "MISSING")
    assert missing_ch is None
    assert missing_msg is not None and "not found" in missing_msg.lower()

    syn_loaded, syn_msg = load_channel_telemetry_from_dataset(runs["syn_run"], "A-1")
    assert syn_loaded is None
    assert syn_msg is not None and "synthetic" in syn_msg.lower()


def test_parse_uploaded_telemetry_valid_and_invalid() -> None:
    arr = np.arange(30, dtype=np.float64).reshape(10, 3)
    buf = io.BytesIO()
    np.save(buf, arr)
    parsed_npy = parse_uploaded_telemetry(buf.getvalue(), "sample.npy")
    assert parsed_npy.is_uploaded is True
    assert parsed_npy.n_timesteps == 10
    assert parsed_npy.n_features == 3

    csv_bytes = b"f0,f1,f2\n1.0,2.0,3.0\n4.0,5.0,6.0\n"
    parsed_csv = parse_uploaded_telemetry(csv_bytes, "sample.csv")
    assert parsed_csv.is_uploaded is True
    assert parsed_csv.n_timesteps == 2
    assert parsed_csv.n_features == 3

    with pytest.raises(ValueError, match="empty"):
        parse_uploaded_telemetry(b"", "empty.csv")

    with pytest.raises(ValueError, match="numeric"):
        parse_uploaded_telemetry(b"a,b\n1,bad\n", "bad.csv")

    with pytest.raises(ValueError, match="Unsupported"):
        parse_uploaded_telemetry(b"hello", "notes.txt")

    nan_buf = io.BytesIO()
    np.save(nan_buf, np.array([[1.0, np.nan], [2.0, 3.0]]))
    with pytest.raises(ValueError):
        parse_uploaded_telemetry(nan_buf.getvalue(), "nan.npy")


def test_load_channel_ground_truth_matching_and_guards(tmp_path: Path) -> None:
    runs_root = tmp_path / "runs"
    data_root = tmp_path / "data"
    data_root.mkdir(parents=True)
    (data_root / "labeled_anomalies.csv").write_text(
        "chan_id,spacecraft,anomaly_sequences,class,num_values\n"
        'A-1,SMAP,"[[10, 20]]",[point],50\n',
        encoding="utf-8",
    )
    _write_minimal_run(runs_root, run_id="real_run", channel_id="A-1", data_root=data_root)
    run_meta = discover_runs(runs_root).valid_runs[0]

    gt, msg = load_channel_ground_truth(run_meta, "A-1", telemetry_length=50)
    assert gt is not None
    assert msg is None
    assert gt.intervals == ((10, 20),)
    assert gt.classes == ("point",)

    # Uploaded telemetry must not display dataset ground-truth labels.
    gt_up, msg_up = load_channel_ground_truth(
        run_meta, "A-1", telemetry_length=50, is_uploaded=True
    )
    assert gt_up is None
    assert msg_up is not None

    # Length mismatch must hide ground-truth labels.
    gt_mm, msg_mm = load_channel_ground_truth(run_meta, "A-1", telemetry_length=99)
    assert gt_mm is None
    assert msg_mm is not None and "does not match" in msg_mm


def test_dashboard_inference_and_formatting(tmp_path: Path) -> None:
    runs_root = tmp_path / "runs"
    run_dir = _write_minimal_run(
        runs_root,
        run_id="infer_run",
        channel_id="A-1",
        n_features=3,
        window_length=10,
        stride=5,
        threshold=2.0,
    )

    telemetry = np.zeros((40, 3), dtype=np.float64)
    telemetry[20:30, 1] = 25.0  # Strong spike on feature_1

    result = run_dashboard_inference(
        run_dir=run_dir,
        channel_id="A-1",
        telemetry=telemetry,
        merge_gap_steps=0,
        min_interval_steps=1,
    )
    assert result.n_timesteps == 40
    assert len(result.intervals) >= 1

    df = intervals_to_dataframe(result)
    assert not df.empty
    assert list(df.columns) == [
        "interval_id",
        "start_idx",
        "end_idx",
        "duration_steps",
        "max_score",
        "mean_score",
        "threshold",
        "n_anomalous_windows",
        "top_contributing_feature",
    ]

    ev_df = format_interval_channel_evidence(result.intervals[0])
    assert ev_df is not None
    assert ev_df.iloc[0]["feature_name"] == "feature_1"

    no_ev = AnomalyInterval(
        channel_id="A-1",
        start_idx=0,
        end_idx=5,
        duration_steps=6,
        max_score=3.0,
        mean_score=2.5,
        threshold=2.0,
        n_anomalous_windows=1,
        channel_scores=None,
    )
    assert format_interval_channel_evidence(no_ev) is None

    # Too-short telemetry raises ValueError cleanly.
    with pytest.raises(ValueError, match="window_length"):
        run_dashboard_inference(
            run_dir=run_dir,
            channel_id="A-1",
            telemetry=np.zeros((5, 3), dtype=np.float64),
        )


def test_streamlit_apptest_smoke(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Smoke-test app/dashboard.py with Streamlit AppTest on an empty runs_root."""
    from streamlit.testing.v1 import AppTest

    empty_runs = tmp_path / "empty_runs"
    empty_runs.mkdir()
    monkeypatch.setenv("SATGUARD_RUNS_ROOT", str(empty_runs))

    dashboard_path = Path(__file__).resolve().parent.parent / "app" / "dashboard.py"
    at = AppTest.from_file(dashboard_path, default_timeout=15)
    at.run()
    assert not at.exception
    assert len(at.warning) >= 1
