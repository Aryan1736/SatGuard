"""Data ingestion utilities for loading spacecraft telemetry and label metadata."""

from __future__ import annotations

import ast
import csv
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

REQUIRED_LABEL_COLUMNS = (
    "chan_id",
    "spacecraft",
    "anomaly_sequences",
    "class",
    "num_values",
)


class DataIngestionError(ValueError):
    """Raised when raw telemetry or label files cannot be parsed."""


@dataclass(frozen=True)
class LabelRecord:
    """Single row parsed from ``labeled_anomalies.csv`` in source order."""

    channel_id: str
    spacecraft: str
    anomaly_sequences: tuple[tuple[int, int], ...]
    anomaly_classes: tuple[str, ...]
    num_values: int
    row_index: int


@dataclass(frozen=True)
class ChannelArrays:
    """Raw train and test telemetry arrays for a single channel."""

    channel_id: str
    train: np.ndarray
    test: np.ndarray
    train_path: Path
    test_path: Path


def _parse_anomaly_sequences(raw_value: str, row_index: int, channel_id: str) -> tuple[tuple[int, int], ...]:
    """Parse ``anomaly_sequences`` while preserving source interval order."""
    try:
        parsed: Any = ast.literal_eval(raw_value.strip())
    except (SyntaxError, ValueError) as exc:
        raise DataIngestionError(
            f"Row {row_index} ({channel_id}): invalid anomaly_sequences syntax: {raw_value!r}"
        ) from exc

    if not isinstance(parsed, list):
        raise DataIngestionError(
            f"Row {row_index} ({channel_id}): anomaly_sequences must be a list, got {type(parsed).__name__}."
        )

    intervals: list[tuple[int, int]] = []
    for item in parsed:
        if (
            not isinstance(item, (list, tuple))
            or len(item) != 2
            or isinstance(item[0], bool)
            or isinstance(item[1], bool)
            or not isinstance(item[0], int)
            or not isinstance(item[1], int)
        ):
            raise DataIngestionError(
                f"Row {row_index} ({channel_id}): each anomaly interval must be a pair of ints, got {item!r}."
            )
        intervals.append((item[0], item[1]))

    return tuple(intervals)


def _parse_anomaly_classes(raw_value: str, row_index: int, channel_id: str) -> tuple[str, ...]:
    """Parse unquoted bracketed class tokens such as ``[point, contextual]``."""
    stripped = raw_value.strip()
    if not (stripped.startswith("[") and stripped.endswith("]")):
        raise DataIngestionError(
            f"Row {row_index} ({channel_id}): class field must be bracketed, got {raw_value!r}."
        )
    inner = stripped[1:-1].strip()
    if not inner:
        return ()
    return tuple(token.strip() for token in inner.split(","))


def load_label_records(labels_path: str | Path) -> list[LabelRecord]:
    """Load all rows from ``labeled_anomalies.csv`` without deduplicating or sorting."""
    path = Path(labels_path)
    if not path.is_file():
        raise DataIngestionError(f"Label metadata file not found: {path}")

    with path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames is None:
            raise DataIngestionError(f"Label metadata file is empty: {path}")

        missing_cols = [col for col in REQUIRED_LABEL_COLUMNS if col not in reader.fieldnames]
        if missing_cols:
            raise DataIngestionError(
                f"Label metadata file {path} is missing required columns: {missing_cols}"
            )

        records: list[LabelRecord] = []
        for row_index, row in enumerate(reader, start=2):
            channel_id = (row.get("chan_id") or "").strip()
            spacecraft = (row.get("spacecraft") or "").strip()
            if not channel_id:
                raise DataIngestionError(f"Row {row_index}: empty chan_id in {path}")
            if not spacecraft:
                raise DataIngestionError(f"Row {row_index} ({channel_id}): empty spacecraft in {path}")

            raw_num_values = (row.get("num_values") or "").strip()
            try:
                num_values = int(raw_num_values)
            except ValueError as exc:
                raise DataIngestionError(
                    f"Row {row_index} ({channel_id}): num_values must be an integer, got {raw_num_values!r}."
                ) from exc

            sequences = _parse_anomaly_sequences(row["anomaly_sequences"], row_index, channel_id)
            classes = _parse_anomaly_classes(row["class"], row_index, channel_id)
            records.append(
                LabelRecord(
                    channel_id=channel_id,
                    spacecraft=spacecraft,
                    anomaly_sequences=sequences,
                    anomaly_classes=classes,
                    num_values=num_values,
                    row_index=row_index,
                )
            )

    return records


def discover_channel_files(dataset_dir: str | Path) -> tuple[dict[str, Path], dict[str, Path]]:
    """Discover ``.npy`` files in ``train/`` and ``test/`` subdirectories."""
    root = Path(dataset_dir)
    train_dir = root / "train"
    test_dir = root / "test"

    if not train_dir.is_dir():
        raise DataIngestionError(f"Missing train directory: {train_dir}")
    if not test_dir.is_dir():
        raise DataIngestionError(f"Missing test directory: {test_dir}")

    train_files = {p.stem: p for p in sorted(train_dir.glob("*.npy"))}
    test_files = {p.stem: p for p in sorted(test_dir.glob("*.npy"))}
    return train_files, test_files


def load_npy_array(path: str | Path) -> np.ndarray:
    """Load a ``.npy`` array safely without allowing pickle deserialization."""
    file_path = Path(path)
    if not file_path.is_file():
        raise DataIngestionError(f"Telemetry array file not found: {file_path}")
    try:
        return np.load(file_path, allow_pickle=False)
    except Exception as exc:
        raise DataIngestionError(f"Failed to load numpy array {file_path}: {exc}") from exc


def load_channel_arrays(dataset_dir: str | Path, channel_id: str) -> ChannelArrays:
    """Load raw train and test arrays for a single channel without modifying them."""
    root = Path(dataset_dir)
    train_path = root / "train" / f"{channel_id}.npy"
    test_path = root / "test" / f"{channel_id}.npy"
    return ChannelArrays(
        channel_id=channel_id,
        train=load_npy_array(train_path),
        test=load_npy_array(test_path),
        train_path=train_path,
        test_path=test_path,
    )
