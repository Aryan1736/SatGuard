"""FastAPI inference application for SatGuard."""

from __future__ import annotations

import logging
import os
from pathlib import Path
import time

from fastapi import FastAPI, HTTPException, Request
import numpy as np

from satguard import __version__
from satguard.api.schemas import HealthResponse, ScoreRequest, ScoreResponse
from satguard.inference import ArtifactValidationError, score_channel_from_run

logger = logging.getLogger("satguard.api")

DEFAULT_RUNS_ROOT = Path("artifacts/runs")
SATGUARD_RUNS_ROOT_ENV = "SATGUARD_RUNS_ROOT"


def _resolve_runs_root(runs_root: str | Path | None) -> Path:
    """Resolve the configured runs root directory."""
    if runs_root is not None:
        return Path(runs_root)
    env_root = os.environ.get(SATGUARD_RUNS_ROOT_ENV)
    if env_root is not None and env_root.strip():
        return Path(env_root)
    return DEFAULT_RUNS_ROOT


def _validate_safe_identifier(value: str, field_name: str) -> str:
    """Reject path separators, traversal segments, and absolute path syntax."""
    if (
        not value
        or value != value.strip()
        or value in {".", ".."}
        or "/" in value
        or "\\" in value
        or "\x00" in value
        or ":" in value
        or Path(value).is_absolute()
    ):
        raise HTTPException(
            status_code=400,
            detail=(
                f"Invalid {field_name}: must be a single path-safe identifier "
                "without separators or traversal segments."
            ),
        )
    return value


def _resolve_artifact_paths(runs_root: Path, run_id: str, channel_id: str) -> Path:
    """Safely resolve ``run_dir`` under ``runs_root`` and verify containment."""
    safe_run_id = _validate_safe_identifier(run_id, "run_id")
    safe_channel_id = _validate_safe_identifier(channel_id, "channel_id")

    root_resolved = runs_root.resolve()
    run_dir = (root_resolved / safe_run_id).resolve()
    if run_dir == root_resolved or not run_dir.is_relative_to(root_resolved):
        raise HTTPException(
            status_code=400,
            detail="Invalid run_id: resolved path escapes runs_root.",
        )

    artifacts_root = (run_dir / "artifacts").resolve()
    if not artifacts_root.is_relative_to(run_dir) or not artifacts_root.is_relative_to(root_resolved):
        raise HTTPException(
            status_code=400,
            detail="Invalid run_id: resolved artifacts directory escapes run directory.",
        )

    channel_dir = (artifacts_root / safe_channel_id).resolve()
    if (
        channel_dir == artifacts_root
        or not channel_dir.is_relative_to(artifacts_root)
        or not channel_dir.is_relative_to(run_dir)
        or not channel_dir.is_relative_to(root_resolved)
    ):
        raise HTTPException(
            status_code=400,
            detail="Invalid channel_id: resolved path escapes run artifacts directory.",
        )

    return run_dir


def _list_available_runs(runs_root: Path) -> list[str]:
    """List valid run directory names directly under ``runs_root``."""
    if not runs_root.is_dir():
        return []
    root_resolved = runs_root.resolve()
    runs: list[str] = []
    for entry in sorted(runs_root.iterdir(), key=lambda p: p.name):
        resolved_entry = entry.resolve()
        if (
            entry.is_dir()
            and resolved_entry != root_resolved
            and resolved_entry.is_relative_to(root_resolved)
            and (entry / "run_summary.json").is_file()
        ):
            runs.append(entry.name)
    return runs


def create_app(runs_root: str | Path | None = None) -> FastAPI:
    """Create and configure the SatGuard FastAPI inference application."""
    configured_root = _resolve_runs_root(runs_root)
    application = FastAPI(
        title="SatGuard Inference API",
        description=(
            "Research prototype API for scoring spacecraft telemetry using "
            "saved SatGuard experiment artifacts without retraining."
        ),
        version=__version__,
    )
    application.state.runs_root = configured_root

    @application.get("/health", response_model=HealthResponse)
    def health(request: Request) -> HealthResponse:
        """Return API health status and available experiment runs."""
        root: Path = request.app.state.runs_root
        return HealthResponse(
            status="ok",
            service="satguard-inference-api",
            version=__version__,
            runs_root=str(root),
            runs_root_exists=root.is_dir(),
            available_runs=_list_available_runs(root),
        )

    @application.post("/score", response_model=ScoreResponse)
    def score(payload: ScoreRequest, request: Request) -> ScoreResponse:
        """Score a telemetry batch using saved artifacts for (run_id, channel_id)."""
        started = time.perf_counter()
        root: Path = request.app.state.runs_root

        try:
            run_dir = _resolve_artifact_paths(
                runs_root=root,
                run_id=payload.run_id,
                channel_id=payload.channel_id,
            )
        except HTTPException as exc:
            logger.warning(
                "Rejected unsafe artifact identifier run_id=%r channel_id=%r: %s",
                payload.run_id,
                payload.channel_id,
                exc.detail,
            )
            raise

        telemetry_arr = np.asarray(payload.telemetry, dtype=np.float64)

        try:
            result = score_channel_from_run(
                run_dir=run_dir,
                channel_id=payload.channel_id,
                telemetry=telemetry_arr,
                timestamps=payload.timestamps,
                merge_gap_steps=payload.merge_gap_steps,
                min_interval_steps=payload.min_interval_steps,
            )
        except FileNotFoundError as exc:
            logger.warning(
                "Missing artifact for run_id=%r channel_id=%r: %s",
                payload.run_id,
                payload.channel_id,
                exc,
            )
            raise HTTPException(
                status_code=404,
                detail=(
                    f"Artifacts not found for run_id={payload.run_id!r} "
                    f"and channel_id={payload.channel_id!r}."
                ),
            ) from exc
        except ArtifactValidationError as exc:
            logger.error(
                "Corrupt or inconsistent artifact for run_id=%r channel_id=%r: %s",
                payload.run_id,
                payload.channel_id,
                exc,
            )
            raise HTTPException(
                status_code=500,
                detail=(
                    f"Corrupt or inconsistent artifact for run_id={payload.run_id!r} "
                    f"and channel_id={payload.channel_id!r}: {exc}"
                ),
            ) from exc
        except ValueError as exc:
            logger.warning(
                "Invalid scoring payload for run_id=%r channel_id=%r: %s",
                payload.run_id,
                payload.channel_id,
                exc,
            )
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        elapsed_ms = (time.perf_counter() - started) * 1000.0
        logger.info(
            "Scored telemetry run_id=%r channel_id=%r model_type=%r n_timesteps=%d "
            "n_features=%d n_windows=%d n_intervals=%d elapsed_ms=%.2f",
            payload.run_id,
            payload.channel_id,
            result.model_type,
            result.n_timesteps,
            result.n_features,
            result.n_windows,
            len(result.intervals),
            elapsed_ms,
        )

        return ScoreResponse(run_id=payload.run_id, **result.to_dict())

    return application


app = create_app()
