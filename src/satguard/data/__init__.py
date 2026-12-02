"""Data ingestion, validation, and manifest utilities for SatGuard."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from satguard.data.ingest import (
    REQUIRED_LABEL_COLUMNS,
    ChannelArrays,
    DataIngestionError,
    LabelRecord,
    discover_channel_files,
    load_channel_arrays,
    load_label_records,
    load_npy_array,
)
from satguard.data.validate import (
    ChannelValidationReport,
    DatasetValidationReport,
    DataValidationError,
    ValidationIssue,
    validate_channel,
    validate_dataset,
)

if TYPE_CHECKING:
    from satguard.data.manifest import build_manifest, generate_manifest

__all__ = [
    "REQUIRED_LABEL_COLUMNS",
    "ChannelArrays",
    "ChannelValidationReport",
    "DataIngestionError",
    "DataValidationError",
    "DatasetValidationReport",
    "LabelRecord",
    "ValidationIssue",
    "build_manifest",
    "discover_channel_files",
    "generate_manifest",
    "load_channel_arrays",
    "load_label_records",
    "load_npy_array",
    "validate_channel",
    "validate_dataset",
]


def __getattr__(name: str) -> Any:
    """Lazily expose manifest helpers so ``python -m satguard.data.manifest`` runs cleanly."""
    if name in ("build_manifest", "generate_manifest"):
        from satguard.data import manifest

        return getattr(manifest, name)
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
