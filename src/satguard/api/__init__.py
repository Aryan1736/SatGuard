"""FastAPI inference service for SatGuard."""

from satguard.api.app import DEFAULT_RUNS_ROOT, SATGUARD_RUNS_ROOT_ENV, app, create_app
from satguard.api.schemas import (
    AnomalyIntervalSchema,
    HealthResponse,
    IntervalConfigSchema,
    ScoreRequest,
    ScoreResponse,
    WindowConfigSchema,
)

__all__ = [
    "AnomalyIntervalSchema",
    "DEFAULT_RUNS_ROOT",
    "HealthResponse",
    "IntervalConfigSchema",
    "SATGUARD_RUNS_ROOT_ENV",
    "ScoreRequest",
    "ScoreResponse",
    "WindowConfigSchema",
    "app",
    "create_app",
]
