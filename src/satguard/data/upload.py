"""Safe parsing and validation for user-uploaded .npy and .csv telemetry files."""

from __future__ import annotations

import csv
from dataclasses import dataclass
import io
import math
from pathlib import Path

import numpy as np

from satguard.data.preprocess import _validate_2d_finite

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MiB
MAX_UPLOAD_TIMESTEPS = 200_000
ALLOWED_UPLOAD_EXTENSIONS = (".npy", ".csv")
_TIMESTAMP_HEADER_NAMES = frozenset({"timestamp", "time", "ts", "datetime"})


class UploadValidationError(ValueError):
    """Raised when an uploaded telemetry file fails format, size, or numeric validation."""


@dataclass(frozen=True)
class ParsedTelemetryUpload:
    """Validated 2D telemetry array parsed from an uploaded .npy or .csv file."""

    filename: str
    file_format: str
    n_timesteps: int
    n_features: int
    telemetry: np.ndarray
    timestamps: tuple[str, ...] | None = None
    feature_names: tuple[str, ...] | None = None


def _sanitize_upload_filename(filename: str | None) -> tuple[str, str]:
    """Return a safe basename and lowercase extension, rejecting invalid filenames."""
    if not filename or not filename.strip():
        raise UploadValidationError("Uploaded file must have a non-empty filename.")
    if "\x00" in filename:
        raise UploadValidationError("Uploaded filename contains invalid null bytes.")
    basename = Path(filename.replace("\\", "/")).name.strip()
    if not basename or basename in {".", ".."}:
        raise UploadValidationError("Uploaded filename is invalid.")
    ext = Path(basename).suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTENSIONS:
        raise UploadValidationError(
            f"Unsupported file extension {ext!r}. Only .npy and .csv files are supported."
        )
    return basename, ext


def _parse_finite_float(raw: str, row_idx: int, col_idx: int) -> float:
    """Parse a CSV cell into a finite float, rejecting booleans, NaN, and Inf."""
    stripped = raw.strip()
    if not stripped:
        raise UploadValidationError(
            f"CSV row {row_idx + 1}, column {col_idx + 1} is empty."
        )
    if stripped.lower() in {"true", "false", "nan", "inf", "+inf", "-inf", "infinity"}:
        raise UploadValidationError(
            f"CSV row {row_idx + 1}, column {col_idx + 1} has non-numeric or non-finite value {raw!r}."
        )
    try:
        val = float(stripped)
    except ValueError as exc:
        raise UploadValidationError(
            f"CSV row {row_idx + 1}, column {col_idx + 1} is not a valid number: {raw!r}."
        ) from exc
    if not math.isfinite(val):
        raise UploadValidationError(
            f"CSV row {row_idx + 1}, column {col_idx + 1} must be finite, got {raw!r}."
        )
    return val


def _is_finite_float_token(raw: str) -> bool:
    stripped = raw.strip()
    if not stripped or stripped.lower() in {"true", "false", "nan", "inf", "+inf", "-inf", "infinity"}:
        return False
    try:
        return math.isfinite(float(stripped))
    except ValueError:
        return False


def _parse_npy_bytes(raw_bytes: bytes, filename: str) -> ParsedTelemetryUpload:
    """Parse and validate a 2D numeric .npy payload without allowing pickle."""
    try:
        loaded = np.load(io.BytesIO(raw_bytes), allow_pickle=False)
    except Exception as exc:
        raise UploadValidationError(
            f"Failed to load .npy file {filename!r} safely (allow_pickle=False): {exc}"
        ) from exc

    if not isinstance(loaded, np.ndarray):
        raise UploadValidationError(
            f"Uploaded .npy file {filename!r} must contain a single NumPy array, not an archive."
        )
    if loaded.dtype == np.bool_ or not np.issubdtype(loaded.dtype, np.number) or np.issubdtype(
        loaded.dtype, np.complexfloating
    ):
        raise UploadValidationError(
            f"Uploaded .npy file {filename!r} has unsupported dtype {loaded.dtype!r}; expected real numeric values."
        )
    if loaded.ndim != 2:
        raise UploadValidationError(
            f"Uploaded .npy file {filename!r} must be 2D (timesteps, features), got {loaded.ndim}D shape {loaded.shape}."
        )
    if loaded.shape[0] > MAX_UPLOAD_TIMESTEPS:
        raise UploadValidationError(
            f"Uploaded .npy file {filename!r} exceeds maximum allowed timesteps ({MAX_UPLOAD_TIMESTEPS})."
        )

    try:
        arr = _validate_2d_finite(loaded, name=filename)
    except (TypeError, ValueError) as exc:
        raise UploadValidationError(str(exc)) from exc

    return ParsedTelemetryUpload(
        filename=filename,
        file_format="npy",
        n_timesteps=int(arr.shape[0]),
        n_features=int(arr.shape[1]),
        telemetry=arr,
        timestamps=None,
        feature_names=None,
    )


def _parse_csv_bytes(raw_bytes: bytes, filename: str) -> ParsedTelemetryUpload:
    """Parse and validate a UTF-8 .csv payload into a 2D numeric array."""
    if b"\x00" in raw_bytes:
        raise UploadValidationError(f"Uploaded .csv file {filename!r} contains null bytes.")
    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise UploadValidationError(
            f"Uploaded .csv file {filename!r} is not valid UTF-8 text: {exc}"
        ) from exc

    raw_rows = list(csv.reader(io.StringIO(text)))
    while raw_rows and (not raw_rows[-1] or all(cell.strip() == "" for cell in raw_rows[-1])):
        raw_rows.pop()
    if not raw_rows:
        raise UploadValidationError(f"Uploaded .csv file {filename!r} is empty.")
    for idx, row in enumerate(raw_rows):
        if not row or all(cell.strip() == "" for cell in row):
            raise UploadValidationError(
                f"Uploaded .csv file {filename!r} contains an empty row at line {idx + 1}."
            )
    rows = raw_rows

    n_cols = len(rows[0])
    if n_cols < 1:
        raise UploadValidationError(f"Uploaded .csv file {filename!r} has no columns.")
    for idx, row in enumerate(rows):
        if len(row) != n_cols:
            raise UploadValidationError(
                f"CSV row {idx + 1} has {len(row)} columns, expected {n_cols}."
            )

    first_row_numeric = all(_is_finite_float_token(cell) for cell in rows[0])
    header: list[str] | None = None
    data_start_idx = 0
    if not first_row_numeric:
        header = [cell.strip() for cell in rows[0]]
        data_start_idx = 1

    data_rows = rows[data_start_idx:]
    if not data_rows:
        raise UploadValidationError(
            f"Uploaded .csv file {filename!r} contains a header row but no telemetry data rows."
        )
    if len(data_rows) > MAX_UPLOAD_TIMESTEPS:
        raise UploadValidationError(
            f"Uploaded .csv file {filename!r} exceeds maximum allowed timesteps ({MAX_UPLOAD_TIMESTEPS})."
        )

    has_timestamp_col = False
    if n_cols >= 2:
        first_cell = data_rows[0][0].strip().lower()
        is_reserved_non_numeric = first_cell in {
            "true",
            "false",
            "nan",
            "inf",
            "+inf",
            "-inf",
            "infinity",
        }
        if header is not None and header[0].lower() in _TIMESTAMP_HEADER_NAMES:
            has_timestamp_col = True
        elif (
            not is_reserved_non_numeric
            and not _is_finite_float_token(data_rows[0][0])
            and all(_is_finite_float_token(cell) for cell in data_rows[0][1:])
        ):
            has_timestamp_col = True

    feature_start_col = 1 if has_timestamp_col else 0
    n_features = n_cols - feature_start_col
    if n_features < 1:
        raise UploadValidationError(
            f"Uploaded .csv file {filename!r} must contain at least one numeric feature column."
        )

    timestamps: list[str] | None = [] if has_timestamp_col else None
    numeric_rows: list[list[float]] = []

    for offset, row in enumerate(data_rows):
        source_row_idx = data_start_idx + offset
        if timestamps is not None:
            ts_val = row[0].strip()
            if not ts_val:
                raise UploadValidationError(
                    f"CSV row {source_row_idx + 1}, column 1 (timestamp) is empty."
                )
            timestamps.append(ts_val)
        numeric_rows.append(
            [
                _parse_finite_float(row[col_idx], source_row_idx, col_idx)
                for col_idx in range(feature_start_col, n_cols)
            ]
        )

    arr = _validate_2d_finite(np.asarray(numeric_rows, dtype=np.float64), name=filename)
    feature_names = (
        tuple(header[feature_start_col:])
        if header is not None
        else None
    )

    return ParsedTelemetryUpload(
        filename=filename,
        file_format="csv",
        n_timesteps=int(arr.shape[0]),
        n_features=int(arr.shape[1]),
        telemetry=arr,
        timestamps=tuple(timestamps) if timestamps is not None else None,
        feature_names=feature_names,
    )


def parse_uploaded_telemetry(
    filename: str | None,
    raw_bytes: bytes,
    *,
    max_bytes: int = MAX_UPLOAD_BYTES,
) -> ParsedTelemetryUpload:
    """Validate and parse uploaded .npy or .csv telemetry bytes."""
    safe_name, ext = _sanitize_upload_filename(filename)
    if not raw_bytes:
        raise UploadValidationError(f"Uploaded file {safe_name!r} is empty (0 bytes).")
    if len(raw_bytes) > max_bytes:
        raise UploadValidationError(
            f"Uploaded file {safe_name!r} ({len(raw_bytes)} bytes) exceeds maximum allowed size ({max_bytes} bytes)."
        )
    if ext == ".npy":
        return _parse_npy_bytes(raw_bytes, safe_name)
    return _parse_csv_bytes(raw_bytes, safe_name)
