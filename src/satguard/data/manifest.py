"""Machine-readable dataset manifest generation for SatGuard."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Literal

from satguard.data.validate import ChannelValidationReport, DatasetValidationReport, validate_dataset

SubsetPolicy = Literal["smap_53", "valid_all"]


def _determine_inclusion(
    report: ChannelValidationReport,
    subset: SubsetPolicy,
) -> tuple[bool, str | None]:
    """Determine whether a channel is included under the requested subset policy."""
    if not report.is_valid:
        error_summary = "; ".join(f"{err.code}: {err.message}" for err in report.errors)
        return False, f"Excluded due to validation error(s): {error_summary}"

    if subset == "smap_53":
        if report.spacecraft != "SMAP":
            return (
                False,
                f"Excluded from smap_53 subset: spacecraft={report.spacecraft or 'unknown'} "
                "(kept as a separate analysis group).",
            )
        return True, None

    if subset == "valid_all":
        return True, None

    raise ValueError(f"Unsupported subset policy: {subset!r}. Expected 'smap_53' or 'valid_all'.")


def _build_channel_entry(
    report: ChannelValidationReport,
    labels_filename: str,
    subset: SubsetPolicy,
) -> dict[str, Any]:
    """Build a single channel manifest record matching DATASET.md fields."""
    channel_id = report.channel_id
    source_files: list[str] = []
    if report.train_shape is not None:
        source_files.append(f"train/{channel_id}.npy")
    if report.test_shape is not None:
        source_files.append(f"test/{channel_id}.npy")

    train_count = report.train_shape[0] if report.train_shape is not None else 0
    test_count = report.test_shape[0] if report.test_shape is not None else 0
    sample_count = train_count + test_count

    if report.train_shape is not None and report.test_shape is not None:
        split = "benchmark_train_test (validation_unassigned)"
    elif report.train_shape is not None:
        split = "train_only (missing_test)"
    elif report.test_shape is not None:
        split = "test_only (missing_train)"
    else:
        split = "unknown"

    if report.label_row_count > 0:
        label_source = labels_filename
        label_format = "interval_indices [start, end] with class tags"
    else:
        label_source = f"none (missing from {labels_filename})"
        label_format = "none"

    included, exclusion_reason = _determine_inclusion(report, subset)

    notes_parts: list[str] = []
    if report.spacecraft is not None:
        notes_parts.append(f"spacecraft={report.spacecraft}")
    if report.train_shape is not None and report.test_shape is not None:
        notes_parts.append(
            f"train_samples={report.train_shape[0]}, test_samples={report.test_shape[0]}, "
            f"features={report.train_shape[1]}"
        )
    if report.zero_variance_col0:
        notes_parts.append("warning: zero_variance_train_col0 (std(train[:, 0]) == 0.0)")
    if report.unsorted_intervals:
        notes_parts.append("warning: unsorted_anomaly_intervals (source order preserved)")
    if exclusion_reason is not None:
        notes_parts.append(exclusion_reason)

    return {
        "channel_id": channel_id,
        "source_files": source_files,
        "sample_count": sample_count,
        "split": split,
        "label_source": label_source,
        "label_format": label_format,
        "sampling_cadence": "unknown",
        "missing_count": report.train_non_finite_count + report.test_non_finite_count,
        "duplicate_count": "unknown",
        "included": included,
        "notes": "; ".join(notes_parts) if notes_parts else "validated",
    }


def build_manifest(
    report: DatasetValidationReport,
    subset: SubsetPolicy = "smap_53",
) -> dict[str, Any]:
    """Build a machine-readable dataset manifest dictionary from a validation report."""
    labels_filename = report.labels_path.name
    entries = [
        _build_channel_entry(channel_report, labels_filename=labels_filename, subset=subset)
        for channel_report in report.channels.values()
    ]
    included_count = sum(1 for entry in entries if entry["included"])
    excluded_count = len(entries) - included_count

    return {
        "manifest_version": "1.0",
        "dataset_dir": report.dataset_dir.as_posix(),
        "labels_file": labels_filename,
        "subset_policy": subset,
        "total_channels": len(entries),
        "included_channels": included_count,
        "excluded_channels": excluded_count,
        "validation_error_count": len(report.all_errors),
        "validation_warning_count": len(report.all_warnings),
        "channels": entries,
    }


def generate_manifest(
    dataset_dir: str | Path,
    output_path: str | Path,
    subset: SubsetPolicy = "smap_53",
    labels_filename: str = "labeled_anomalies.csv",
) -> dict[str, Any]:
    """Validate a dataset directory and write its JSON manifest to ``output_path``."""
    report = validate_dataset(dataset_dir, labels_filename=labels_filename)
    manifest = build_manifest(report, subset=subset)

    target = Path(output_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate telemetry dataset and generate JSON manifest.")
    parser.add_argument(
        "--dataset-dir",
        type=Path,
        default=Path("data/raw/smap_msl"),
        help="Path to raw dataset directory containing train/, test/, and labeled_anomalies.csv.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("data/processed/smap_msl_manifest.json"),
        help="Output path for the generated JSON manifest.",
    )
    parser.add_argument(
        "--subset",
        choices=("smap_53", "valid_all"),
        default="smap_53",
        help="Channel inclusion policy.",
    )
    args = parser.parse_args(argv)

    manifest = generate_manifest(args.dataset_dir, args.output, subset=args.subset)
    print(
        f"Wrote manifest to {args.output} "
        f"(total={manifest['total_channels']}, included={manifest['included_channels']}, "
        f"excluded={manifest['excluded_channels']}, errors={manifest['validation_error_count']}, "
        f"warnings={manifest['validation_warning_count']})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
