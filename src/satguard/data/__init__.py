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
from satguard.data.preprocess import (
    ChronologicalSplit,
    TelemetryScaler,
    split_train_validation,
)
from satguard.data.validate import (
    ChannelValidationReport,
    DatasetValidationReport,
    DataValidationError,
    ValidationIssue,
    validate_channel,
    validate_dataset,
)
from satguard.data.windows import (
    DEFAULT_STRIDE,
    DEFAULT_WINDOW_LENGTH,
    WindowConfig,
    WindowedSplit,
    generate_windows,
    intervals_to_timestep_mask,
)

if TYPE_CHECKING:
    from satguard.data.manifest import build_manifest, generate_manifest

__all__ = [
    "DEFAULT_STRIDE",
    "DEFAULT_WINDOW_LENGTH",
    "REQUIRED_LABEL_COLUMNS",
    "ChannelArrays",
    "ChannelValidationReport",
    "ChronologicalSplit",
    "DataIngestionError",
    "DataValidationError",
    "DatasetValidationReport",
    "LabelRecord",
    "TelemetryScaler",
    "ValidationIssue",
    "WindowConfig",
    "WindowedSplit",
    "build_manifest",
    "discover_channel_files",
    "generate_manifest",
    "generate_windows",
    "intervals_to_timestep_mask",
    "load_channel_arrays",
    "load_label_records",
    "load_npy_array",
    "split_train_validation",
    "validate_channel",
    "validate_dataset",
]


def __getattr__(name: str) -> Any:
    """Lazily expose manifest helpers so ``python -m satguard.data.manifest`` runs cleanly."""
    if name in ("build_manifest", "generate_manifest"):
        from satguard.data import manifest

        return getattr(manifest, name)
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
