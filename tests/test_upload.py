"""Unit tests for safe .npy and .csv custom telemetry upload parsing."""

from __future__ import annotations

import io
import numpy as np
import pytest

from satguard.data.upload import (
    MAX_UPLOAD_TIMESTEPS,
    UploadValidationError,
    parse_uploaded_telemetry,
)


def _to_npy_bytes(arr: np.ndarray, *, allow_pickle: bool = False) -> bytes:
    buf = io.BytesIO()
    np.save(buf, arr, allow_pickle=allow_pickle)
    return buf.getvalue()


def test_parse_valid_npy_2d_telemetry() -> None:
    arr = np.array([[1.0, 2.0, 3.0], [4.5, -1.2, 0.0]], dtype=np.float32)
    parsed = parse_uploaded_telemetry("dir/sub\\sample.npy", _to_npy_bytes(arr))

    assert parsed.filename == "sample.npy"
    assert parsed.file_format == "npy"
    assert parsed.n_timesteps == 2
    assert parsed.n_features == 3
    assert parsed.timestamps is None
    assert parsed.feature_names is None
    assert parsed.telemetry.shape == (2, 3)
    assert np.allclose(parsed.telemetry, arr.astype(np.float64))


def test_parse_valid_csv_with_header_and_timestamps() -> None:
    csv_bytes = (
        "timestamp,temp,voltage\n"
        "2026-01-01T00:00:00Z,21.5,3.31\n"
        "2026-01-01T00:01:00Z,22.0,3.29\n"
    ).encode("utf-8")

    parsed = parse_uploaded_telemetry("sensor.csv", csv_bytes)

    assert parsed.filename == "sensor.csv"
    assert parsed.file_format == "csv"
    assert parsed.n_timesteps == 2
    assert parsed.n_features == 2
    assert parsed.feature_names == ("temp", "voltage")
    assert parsed.timestamps == ("2026-01-01T00:00:00Z", "2026-01-01T00:01:00Z")
    assert np.allclose(parsed.telemetry, [[21.5, 3.31], [22.0, 3.29]])


def test_parse_valid_csv_numeric_only_without_header() -> None:
    csv_bytes = b"0.1,0.2\n0.3,0.4\n"
    parsed = parse_uploaded_telemetry("plain.CSV", csv_bytes)

    assert parsed.file_format == "csv"
    assert parsed.n_timesteps == 2
    assert parsed.n_features == 2
    assert parsed.feature_names is None
    assert parsed.timestamps is None


@pytest.mark.parametrize(
    ("filename", "payload", "match"),
    [
        ("data.txt", b"1,2\n", "Unsupported file extension"),
        ("", b"1,2\n", "non-empty filename"),
        ("empty.csv", b"", "empty"),
        ("tiny.csv", b"1,2\n", "exceeds maximum allowed size"),
    ],
)
def test_parse_rejects_bad_filename_empty_or_oversized(
    filename: str, payload: bytes, match: str
) -> None:
    max_bytes = 2 if filename == "tiny.csv" else 1024
    with pytest.raises(UploadValidationError, match=match):
        parse_uploaded_telemetry(filename, payload, max_bytes=max_bytes)


def test_parse_rejects_1d_non_finite_and_pickled_npy() -> None:
    with pytest.raises(UploadValidationError, match="must be 2D"):
        parse_uploaded_telemetry("vec.npy", _to_npy_bytes(np.array([1.0, 2.0])))

    with pytest.raises(UploadValidationError, match="non-finite"):
        parse_uploaded_telemetry(
            "nan.npy", _to_npy_bytes(np.array([[1.0, np.nan], [2.0, 3.0]]))
        )

    with pytest.raises(UploadValidationError, match="unsupported dtype"):
        parse_uploaded_telemetry(
            "bools.npy", _to_npy_bytes(np.array([[True, False]]))
        )

    obj_arr = np.array([[{"a": 1}]], dtype=object)
    with pytest.raises(UploadValidationError, match="allow_pickle=False"):
        parse_uploaded_telemetry(
            "obj.npy", _to_npy_bytes(obj_arr, allow_pickle=True)
        )


def test_parse_rejects_malformed_csv() -> None:
    # Ragged rows
    with pytest.raises(UploadValidationError, match="columns, expected"):
        parse_uploaded_telemetry("ragged.csv", b"1,2\n3\n")

    # Header only
    with pytest.raises(UploadValidationError, match="no telemetry data rows"):
        parse_uploaded_telemetry("header_only.csv", b"f0,f1\n")

    # Non-numeric / NaN / boolean
    with pytest.raises(UploadValidationError, match="non-numeric or non-finite"):
        parse_uploaded_telemetry("nan.csv", b"f0,f1\n1.0,NaN\n")

    with pytest.raises(UploadValidationError, match="non-numeric or non-finite"):
        parse_uploaded_telemetry("bool.csv", b"f0,f1\ntrue,1.0\n")

    # Mid-file blank row
    with pytest.raises(UploadValidationError, match="empty row at line 2"):
        parse_uploaded_telemetry("blank_mid.csv", b"1.0,2.0\n\n3.0,4.0\n")

    # Invalid UTF-8
    with pytest.raises(UploadValidationError, match="UTF-8"):
        parse_uploaded_telemetry("bad.csv", b"\xff\xfe")


def test_parse_rejects_excessive_timesteps() -> None:
    arr = np.zeros((MAX_UPLOAD_TIMESTEPS + 1, 1), dtype=np.float32)
    with pytest.raises(UploadValidationError, match="maximum allowed timesteps"):
        parse_uploaded_telemetry("huge.npy", _to_npy_bytes(arr), max_bytes=10 * 1024 * 1024)
