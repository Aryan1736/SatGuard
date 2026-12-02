"""Synthetic-fixture tests for data ingestion, validation, and manifest generation."""

from __future__ import annotations

import csv
import json
from pathlib import Path

import numpy as np
import pytest

from satguard.data import (
    DataIngestionError,
    DataValidationError,
    generate_manifest,
    load_channel_arrays,
    load_label_records,
    validate_dataset,
)


def _write_csv(path: Path, rows: list[dict[str, object]], fieldnames: list[str] | None = None) -> None:
    fields = fieldnames or ["chan_id", "spacecraft", "anomaly_sequences", "class", "num_values"]
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for row in rows:
            writer.writerow(row)


def _make_channel_files(
    dataset_dir: Path,
    channel_id: str,
    train: np.ndarray,
    test: np.ndarray,
) -> None:
    (dataset_dir / "train").mkdir(parents=True, exist_ok=True)
    (dataset_dir / "test").mkdir(parents=True, exist_ok=True)
    np.save(dataset_dir / "train" / f"{channel_id}.npy", train)
    np.save(dataset_dir / "test" / f"{channel_id}.npy", test)


def test_valid_synthetic_dataset_and_ingestion(tmp_path: Path) -> None:
    train = np.array([[0.1, 0.0, 1.0], [0.2, 1.0, 0.0], [0.3, 0.0, 0.0]], dtype=np.float64)
    test = np.array([[0.1, 0.0, 1.0], [0.5, 1.0, 0.0], [0.9, 0.0, 1.0], [0.2, 0.0, 0.0]], dtype=np.float64)
    _make_channel_files(tmp_path, "SYN-1", train, test)
    _write_csv(
        tmp_path / "labeled_anomalies.csv",
        [
            {
                "chan_id": "SYN-1",
                "spacecraft": "SMAP",
                "anomaly_sequences": "[[1, 2]]",
                "class": "[point]",
                "num_values": 4,
            }
        ],
    )

    arrays = load_channel_arrays(tmp_path, "SYN-1")
    assert arrays.train.shape == (3, 3)
    assert arrays.test.shape == (4, 3)

    records = load_label_records(tmp_path / "labeled_anomalies.csv")
    assert len(records) == 1
    assert records[0].anomaly_sequences == ((1, 2),)
    assert records[0].anomaly_classes == ("point",)

    report = validate_dataset(tmp_path)
    assert report.is_valid
    assert report.all_errors == ()
    assert report.all_warnings == ()
    assert report.channels["SYN-1"].zero_variance_col0 is False
    report.raise_for_errors()


def test_csv_missing_required_columns_raises(tmp_path: Path) -> None:
    csv_path = tmp_path / "labeled_anomalies.csv"
    _write_csv(
        csv_path,
        [{"chan_id": "SYN-1", "spacecraft": "SMAP"}],
        fieldnames=["chan_id", "spacecraft"],
    )
    with pytest.raises(DataIngestionError, match="missing required columns"):
        load_label_records(csv_path)


def test_array_dimensionality_and_feature_parity_errors(tmp_path: Path) -> None:
    # 1D train array and mismatched test array
    (tmp_path / "train").mkdir()
    (tmp_path / "test").mkdir()
    np.save(tmp_path / "train" / "BAD-1D.npy", np.array([1.0, 2.0, 3.0]))
    np.save(tmp_path / "test" / "BAD-1D.npy", np.ones((4, 2)))

    # Feature dimension mismatch
    np.save(tmp_path / "train" / "BAD-DIM.npy", np.ones((5, 3)))
    np.save(tmp_path / "test" / "BAD-DIM.npy", np.ones((4, 2)))

    # Empty array
    np.save(tmp_path / "train" / "BAD-EMPTY.npy", np.empty((0, 2), dtype=np.float64))
    np.save(tmp_path / "test" / "BAD-EMPTY.npy", np.ones((4, 2)))

    _write_csv(
        tmp_path / "labeled_anomalies.csv",
        [
            {"chan_id": "BAD-1D", "spacecraft": "SMAP", "anomaly_sequences": "[[0, 1]]", "class": "[point]", "num_values": 4},
            {"chan_id": "BAD-DIM", "spacecraft": "SMAP", "anomaly_sequences": "[[0, 1]]", "class": "[point]", "num_values": 4},
            {"chan_id": "BAD-EMPTY", "spacecraft": "SMAP", "anomaly_sequences": "[[0, 1]]", "class": "[point]", "num_values": 4},
        ],
    )

    report = validate_dataset(tmp_path)
    assert not report.is_valid
    assert {e.code for e in report.channels["BAD-1D"].errors} == {"invalid_ndim"}
    assert {e.code for e in report.channels["BAD-DIM"].errors} == {"feature_dimension_mismatch"}
    assert {e.code for e in report.channels["BAD-EMPTY"].errors} == {"empty_array"}

    with pytest.raises(DataValidationError, match="Dataset validation failed"):
        report.raise_for_errors()


def test_non_finite_values_and_num_values_and_bounds_errors(tmp_path: Path) -> None:
    train = np.array([[1.0, 0.0], [np.nan, 1.0]], dtype=np.float64)
    test = np.array([[1.0, 0.0], [np.inf, 0.0], [2.0, 1.0]], dtype=np.float64)
    _make_channel_files(tmp_path, "BAD-VAL", train, test)

    _write_csv(
        tmp_path / "labeled_anomalies.csv",
        [
            {
                "chan_id": "BAD-VAL",
                "spacecraft": "SMAP",
                "anomaly_sequences": "[[2, 5], [2, 1]]",
                "class": "[point]",
                "num_values": 99,
            }
        ],
    )

    report = validate_dataset(tmp_path)
    assert not report.is_valid
    codes = [err.code for err in report.channels["BAD-VAL"].errors]
    assert "non_finite_values" in codes
    assert "num_values_mismatch" in codes
    assert "class_sequence_length_mismatch" in codes
    assert "interval_out_of_bounds" in codes
    assert "invalid_interval_bounds" in codes
    assert report.channels["BAD-VAL"].train_non_finite_count == 1
    assert report.channels["BAD-VAL"].test_non_finite_count == 1


def test_conflicting_duplicate_and_missing_label_rows_are_reported_not_dropped(tmp_path: Path) -> None:
    _make_channel_files(tmp_path, "DUP-CONF", np.ones((4, 2)), np.ones((5, 2)))
    _make_channel_files(tmp_path, "NO-LABEL", np.ones((4, 2)), np.ones((5, 2)))

    _write_csv(
        tmp_path / "labeled_anomalies.csv",
        [
            {
                "chan_id": "DUP-CONF",
                "spacecraft": "SMAP",
                "anomaly_sequences": "[[1, 3]]",
                "class": "[point]",
                "num_values": 5,
            },
            {
                "chan_id": "DUP-CONF",
                "spacecraft": "SMAP",
                "anomaly_sequences": "[[0, 2]]",
                "class": "[point]",
                "num_values": 5,
            },
        ],
    )

    report = validate_dataset(tmp_path)
    assert not report.is_valid
    assert "DUP-CONF" in report.channels
    assert "NO-LABEL" in report.channels
    assert [e.code for e in report.channels["DUP-CONF"].errors] == ["conflicting_duplicate_label_rows"]
    assert [e.code for e in report.channels["NO-LABEL"].errors] == ["missing_label_row"]


def test_unsorted_intervals_and_zero_variance_col0_are_warnings_preserving_order(tmp_path: Path) -> None:
    # Zero variance in train[:, 0], non-zero in col 1
    train = np.array([[0.0, 0.0], [0.0, 1.0], [0.0, 0.0]], dtype=np.float64)
    test = np.array([[0.0, 0.0], [0.5, 1.0], [0.2, 0.0], [0.8, 1.0], [0.1, 0.0], [0.0, 0.0]], dtype=np.float64)
    _make_channel_files(tmp_path, "WARN-1", train, test)

    _write_csv(
        tmp_path / "labeled_anomalies.csv",
        [
            {
                "chan_id": "WARN-1",
                "spacecraft": "SMAP",
                "anomaly_sequences": "[[4, 5], [1, 2]]",
                "class": "[contextual, contextual]",
                "num_values": 6,
            }
        ],
    )

    report = validate_dataset(tmp_path)
    assert report.is_valid
    ch = report.channels["WARN-1"]
    assert ch.zero_variance_col0 is True
    assert ch.unsorted_intervals is True
    # Source order preserved, not sorted!
    assert ch.anomaly_sequences == ((4, 5), (1, 2))
    warning_codes = {w.code for w in ch.warnings}
    assert warning_codes == {"zero_variance_train_col0", "unsorted_anomaly_intervals"}


def test_manifest_generation_and_subset_exclusions(tmp_path: Path) -> None:
    raw_dir = tmp_path / "raw"
    processed_dir = tmp_path / "processed"

    _make_channel_files(raw_dir, "SMAP-OK", np.array([[0.1, 0.0], [0.2, 1.0]]), np.ones((4, 2)))
    _make_channel_files(raw_dir, "MSL-OK", np.array([[0.1, 0.0], [0.2, 1.0]]), np.ones((4, 2)))
    _make_channel_files(raw_dir, "P-2", np.array([[0.1, 0.0], [0.2, 1.0]]), np.ones((4, 2)))
    _make_channel_files(raw_dir, "T-10", np.array([[0.1, 0.0], [0.2, 1.0]]), np.ones((4, 2)))

    _write_csv(
        raw_dir / "labeled_anomalies.csv",
        [
            {"chan_id": "SMAP-OK", "spacecraft": "SMAP", "anomaly_sequences": "[[1, 2]]", "class": "[point]", "num_values": 4},
            {"chan_id": "MSL-OK", "spacecraft": "MSL", "anomaly_sequences": "[[0, 1]]", "class": "[point]", "num_values": 4},
            {"chan_id": "P-2", "spacecraft": "SMAP", "anomaly_sequences": "[[0, 1]]", "class": "[point]", "num_values": 4},
            {"chan_id": "P-2", "spacecraft": "SMAP", "anomaly_sequences": "[[1, 2]]", "class": "[point]", "num_values": 4},
        ],
    )

    out_path = processed_dir / "smap_msl_manifest.json"
    manifest = generate_manifest(raw_dir, out_path, subset="smap_53")
    assert out_path.is_file()

    loaded = json.loads(out_path.read_text(encoding="utf-8"))
    assert loaded == manifest
    assert loaded["total_channels"] == 4
    assert loaded["included_channels"] == 1
    assert loaded["excluded_channels"] == 3

    by_id = {entry["channel_id"]: entry for entry in loaded["channels"]}
    required_fields = {
        "channel_id",
        "source_files",
        "sample_count",
        "split",
        "label_source",
        "label_format",
        "sampling_cadence",
        "missing_count",
        "duplicate_count",
        "included",
        "notes",
    }
    for entry in loaded["channels"]:
        assert required_fields.issubset(entry.keys())
        assert entry["sampling_cadence"] == "unknown"
        assert entry["duplicate_count"] == "unknown"

    assert by_id["SMAP-OK"]["included"] is True
    assert by_id["SMAP-OK"]["sample_count"] == 6
    assert by_id["MSL-OK"]["included"] is False
    assert "smap_53" in by_id["MSL-OK"]["notes"]
    assert by_id["P-2"]["included"] is False
    assert "conflicting_duplicate_label_rows" in by_id["P-2"]["notes"]
    assert by_id["T-10"]["included"] is False
    assert "missing_label_row" in by_id["T-10"]["notes"]
