"""Validation utilities for spacecraft telemetry arrays and anomaly labels."""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import numpy as np

from satguard.data.ingest import (
    DataIngestionError,
    LabelRecord,
    discover_channel_files,
    load_label_records,
    load_npy_array,
)

IssueLevel = Literal["error", "warning"]


class DataValidationError(ValueError):
    """Raised when strict dataset validation fails."""


@dataclass(frozen=True)
class ValidationIssue:
    """Actionable validation error or warning for a dataset or channel."""

    level: IssueLevel
    code: str
    channel_id: str | None
    message: str


@dataclass(frozen=True)
class ChannelValidationReport:
    """Validation summary and metadata for a single telemetry channel."""

    channel_id: str
    train_shape: tuple[int, ...] | None
    test_shape: tuple[int, ...] | None
    train_dtype: str | None
    test_dtype: str | None
    train_non_finite_count: int
    test_non_finite_count: int
    zero_variance_col0: bool | None
    spacecraft: str | None
    label_row_count: int
    anomaly_sequences: tuple[tuple[int, int], ...]
    unsorted_intervals: bool
    errors: tuple[ValidationIssue, ...]
    warnings: tuple[ValidationIssue, ...]

    @property
    def is_valid(self) -> bool:
        return len(self.errors) == 0


@dataclass(frozen=True)
class DatasetValidationReport:
    """Complete validation report across all discovered and labeled channels."""

    dataset_dir: Path
    labels_path: Path
    channels: dict[str, ChannelValidationReport]
    dataset_errors: tuple[ValidationIssue, ...]
    dataset_warnings: tuple[ValidationIssue, ...]

    @property
    def all_errors(self) -> tuple[ValidationIssue, ...]:
        issues = list(self.dataset_errors)
        for report in self.channels.values():
            issues.extend(report.errors)
        return tuple(issues)

    @property
    def all_warnings(self) -> tuple[ValidationIssue, ...]:
        issues = list(self.dataset_warnings)
        for report in self.channels.values():
            issues.extend(report.warnings)
        return tuple(issues)

    @property
    def is_valid(self) -> bool:
        return len(self.all_errors) == 0

    def raise_for_errors(self) -> None:
        """Raise ``DataValidationError`` with all collected error messages if invalid."""
        errors = self.all_errors
        if not errors:
            return
        details = "\n".join(f"- [{err.code}] ({err.channel_id or 'dataset'}): {err.message}" for err in errors)
        raise DataValidationError(f"Dataset validation failed with {len(errors)} error(s):\n{details}")


def _validate_array_basics(
    arr: np.ndarray,
    split_name: str,
    channel_id: str,
    errors: list[ValidationIssue],
) -> tuple[bool, int]:
    """Validate 2D shape, non-emptiness, numeric dtype, and finite values."""
    if arr.ndim != 2:
        errors.append(
            ValidationIssue(
                level="error",
                code="invalid_ndim",
                channel_id=channel_id,
                message=f"{split_name} array must be 2D, got {arr.ndim}D with shape {arr.shape}.",
            )
        )
        return False, 0

    if arr.shape[0] == 0 or arr.shape[1] == 0:
        errors.append(
            ValidationIssue(
                level="error",
                code="empty_array",
                channel_id=channel_id,
                message=f"{split_name} array must be non-empty, got shape {arr.shape}.",
            )
        )
        return False, 0

    if not np.issubdtype(arr.dtype, np.number) or np.issubdtype(arr.dtype, np.bool_):
        errors.append(
            ValidationIssue(
                level="error",
                code="non_numeric_dtype",
                channel_id=channel_id,
                message=f"{split_name} array must have a numeric dtype, got {arr.dtype}.",
            )
        )
        return False, 0

    non_finite_count = int(np.count_nonzero(~np.isfinite(arr)))
    if non_finite_count > 0:
        errors.append(
            ValidationIssue(
                level="error",
                code="non_finite_values",
                channel_id=channel_id,
                message=f"{split_name} array contains {non_finite_count} non-finite (NaN/Inf) value(s).",
            )
        )

    return True, non_finite_count


def _intervals_are_unsorted(sequences: tuple[tuple[int, int], ...]) -> bool:
    """Return True when interval start indices are not in non-decreasing order."""
    if len(sequences) <= 1:
        return False
    starts = [interval[0] for interval in sequences]
    return any(starts[idx] > starts[idx + 1] for idx in range(len(starts) - 1))


def _records_conflict(records: list[LabelRecord]) -> bool:
    """Return True if duplicate label rows for a channel disagree on any field."""
    first = records[0]
    return any(
        (
            rec.spacecraft != first.spacecraft
            or rec.anomaly_sequences != first.anomaly_sequences
            or rec.anomaly_classes != first.anomaly_classes
            or rec.num_values != first.num_values
        )
        for rec in records[1:]
    )


def validate_channel(
    channel_id: str,
    train_path: Path | None,
    test_path: Path | None,
    label_records: list[LabelRecord],
) -> ChannelValidationReport:
    """Validate a single channel's arrays and label records without dropping data."""
    errors: list[ValidationIssue] = []
    warnings: list[ValidationIssue] = []

    train_arr: np.ndarray | None = None
    test_arr: np.ndarray | None = None
    train_non_finite = 0
    test_non_finite = 0
    zero_variance_col0: bool | None = None

    if train_path is None:
        errors.append(
            ValidationIssue(
                level="error",
                code="missing_train_file",
                channel_id=channel_id,
                message=f"Missing train .npy file for channel '{channel_id}'.",
            )
        )
    else:
        try:
            train_arr = load_npy_array(train_path)
        except DataIngestionError as exc:
            errors.append(
                ValidationIssue(
                    level="error",
                    code="array_load_error",
                    channel_id=channel_id,
                    message=str(exc),
                )
            )

    if test_path is None:
        errors.append(
            ValidationIssue(
                level="error",
                code="missing_test_file",
                channel_id=channel_id,
                message=f"Missing test .npy file for channel '{channel_id}'.",
            )
        )
    else:
        try:
            test_arr = load_npy_array(test_path)
        except DataIngestionError as exc:
            errors.append(
                ValidationIssue(
                    level="error",
                    code="array_load_error",
                    channel_id=channel_id,
                    message=str(exc),
                )
            )

    train_ok = False
    test_ok = False
    if train_arr is not None:
        train_ok, train_non_finite = _validate_array_basics(train_arr, "train", channel_id, errors)
        if train_ok and train_non_finite == 0:
            zero_variance_col0 = bool(np.std(train_arr[:, 0]) == 0.0)
            if zero_variance_col0:
                warnings.append(
                    ValidationIssue(
                        level="warning",
                        code="zero_variance_train_col0",
                        channel_id=channel_id,
                        message=f"Channel '{channel_id}' has zero variance in train[:, 0] (std == 0.0).",
                    )
                )

    if test_arr is not None:
        test_ok, test_non_finite = _validate_array_basics(test_arr, "test", channel_id, errors)

    if train_ok and test_ok and train_arr is not None and test_arr is not None:
        if train_arr.shape[1] != test_arr.shape[1]:
            errors.append(
                ValidationIssue(
                    level="error",
                    code="feature_dimension_mismatch",
                    channel_id=channel_id,
                    message=(
                        f"Feature dimension mismatch for '{channel_id}': "
                        f"train has {train_arr.shape[1]} features, test has {test_arr.shape[1]}."
                    ),
                )
            )

    spacecraft: str | None = None
    anomaly_sequences: tuple[tuple[int, int], ...] = ()
    unsorted_intervals = False

    if len(label_records) == 0:
        errors.append(
            ValidationIssue(
                level="error",
                code="missing_label_row",
                channel_id=channel_id,
                message=f"Channel '{channel_id}' is missing a row in labeled_anomalies.csv.",
            )
        )
    elif len(label_records) > 1:
        row_nums = [rec.row_index for rec in label_records]
        if _records_conflict(label_records):
            intervals_desc = [list(rec.anomaly_sequences) for rec in label_records]
            errors.append(
                ValidationIssue(
                    level="error",
                    code="conflicting_duplicate_label_rows",
                    channel_id=channel_id,
                    message=(
                        f"Channel '{channel_id}' has {len(label_records)} conflicting label rows "
                        f"(CSV rows {row_nums}) with intervals {intervals_desc}."
                    ),
                )
            )
        else:
            errors.append(
                ValidationIssue(
                    level="error",
                    code="duplicate_label_rows",
                    channel_id=channel_id,
                    message=(
                        f"Channel '{channel_id}' has {len(label_records)} duplicate label rows "
                        f"(CSV rows {row_nums})."
                    ),
                )
            )
        spacecraft = label_records[0].spacecraft
    else:
        record = label_records[0]
        spacecraft = record.spacecraft
        anomaly_sequences = record.anomaly_sequences

        if record.num_values <= 0:
            errors.append(
                ValidationIssue(
                    level="error",
                    code="invalid_num_values",
                    channel_id=channel_id,
                    message=f"Channel '{channel_id}' has non-positive num_values={record.num_values}.",
                )
            )

        if test_arr is not None and test_ok and record.num_values != test_arr.shape[0]:
            errors.append(
                ValidationIssue(
                    level="error",
                    code="num_values_mismatch",
                    channel_id=channel_id,
                    message=(
                        f"Channel '{channel_id}' num_values ({record.num_values}) "
                        f"does not match test length ({test_arr.shape[0]})."
                    ),
                )
            )

        if len(record.anomaly_classes) != len(record.anomaly_sequences):
            errors.append(
                ValidationIssue(
                    level="error",
                    code="class_sequence_length_mismatch",
                    channel_id=channel_id,
                    message=(
                        f"Channel '{channel_id}' has {len(record.anomaly_sequences)} anomaly_sequences "
                        f"but {len(record.anomaly_classes)} class entries."
                    ),
                )
            )

        test_len = test_arr.shape[0] if (test_arr is not None and test_ok) else record.num_values
        for start, end in anomaly_sequences:
            if start > end:
                errors.append(
                    ValidationIssue(
                        level="error",
                        code="invalid_interval_bounds",
                        channel_id=channel_id,
                        message=(
                            f"Channel '{channel_id}' has inverted anomaly interval [{start}, {end}]."
                        ),
                    )
                )
            if start < 0 or end >= test_len:
                errors.append(
                    ValidationIssue(
                        level="error",
                        code="interval_out_of_bounds",
                        channel_id=channel_id,
                        message=(
                            f"Channel '{channel_id}' has anomaly interval [{start}, {end}] "
                            f"outside valid index range [0, {test_len - 1}]."
                        ),
                    )
                )

        unsorted_intervals = _intervals_are_unsorted(anomaly_sequences)
        if unsorted_intervals:
            warnings.append(
                ValidationIssue(
                    level="warning",
                    code="unsorted_anomaly_intervals",
                    channel_id=channel_id,
                    message=(
                        f"Channel '{channel_id}' has unsorted anomaly_sequences {list(anomaly_sequences)}; "
                        "preserving source order."
                    ),
                )
            )

    return ChannelValidationReport(
        channel_id=channel_id,
        train_shape=tuple(train_arr.shape) if train_arr is not None else None,
        test_shape=tuple(test_arr.shape) if test_arr is not None else None,
        train_dtype=str(train_arr.dtype) if train_arr is not None else None,
        test_dtype=str(test_arr.dtype) if test_arr is not None else None,
        train_non_finite_count=train_non_finite,
        test_non_finite_count=test_non_finite,
        zero_variance_col0=zero_variance_col0,
        spacecraft=spacecraft,
        label_row_count=len(label_records),
        anomaly_sequences=anomaly_sequences,
        unsorted_intervals=unsorted_intervals,
        errors=tuple(errors),
        warnings=tuple(warnings),
    )


def validate_dataset(
    dataset_dir: str | Path,
    labels_filename: str = "labeled_anomalies.csv",
) -> DatasetValidationReport:
    """Validate all channels and label rows in a SMAP/MSL-style dataset directory."""
    root = Path(dataset_dir)
    labels_path = root / labels_filename

    train_files, test_files = discover_channel_files(root)
    label_records = load_label_records(labels_path)

    labels_by_channel: dict[str, list[LabelRecord]] = defaultdict(list)
    for record in label_records:
        labels_by_channel[record.channel_id].append(record)

    all_channels = sorted(set(train_files) | set(test_files) | set(labels_by_channel))
    channel_reports: dict[str, ChannelValidationReport] = {}

    for channel_id in all_channels:
        channel_reports[channel_id] = validate_channel(
            channel_id=channel_id,
            train_path=train_files.get(channel_id),
            test_path=test_files.get(channel_id),
            label_records=labels_by_channel.get(channel_id, []),
        )

    return DatasetValidationReport(
        dataset_dir=root,
        labels_path=labels_path,
        channels=channel_reports,
        dataset_errors=(),
        dataset_warnings=(),
    )
