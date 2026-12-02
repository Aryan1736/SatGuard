"""Training and reproducible experiment orchestration for SatGuard."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from satguard.training.experiment import (
        ChannelRunInput,
        ExperimentConfig,
        build_detector,
        generate_synthetic_channels,
        load_experiment_config,
        load_manifest_channels,
        run_experiment,
    )

__all__ = [
    "ChannelRunInput",
    "ExperimentConfig",
    "build_detector",
    "generate_synthetic_channels",
    "load_experiment_config",
    "load_manifest_channels",
    "run_experiment",
]


def __getattr__(name: str) -> Any:
    """Lazily expose experiment helpers so ``python -m satguard.training.experiment`` runs cleanly."""
    if name in __all__:
        from satguard.training import experiment

        return getattr(experiment, name)
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
