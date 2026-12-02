"""Reproducible Phase 1 experiment runner and artifact persistence for SatGuard."""

from __future__ import annotations

import argparse
from dataclasses import dataclass, field
from datetime import datetime, timezone
import json
from pathlib import Path
import pickle
import platform
import re
from typing import Any

import numpy as np
import sklearn
import torch
import yaml

from satguard.data.ingest import load_channel_arrays, load_label_records
from satguard.data.preprocess import TelemetryScaler, split_train_validation
from satguard.data.windows import (
    DEFAULT_STRIDE,
    DEFAULT_WINDOW_LENGTH,
    WindowConfig,
    generate_windows,
)
from satguard.evaluation.metrics import (
    ChannelEvaluation,
    aggregate_channel_evaluations,
    evaluate_channel,
)
from satguard.evaluation.threshold import ThresholdConfig, select_threshold
from satguard.models.autoencoder import ReconstructionAutoencoder
from satguard.models.baselines import (
    AnomalyDetector,
    EWMABaseline,
    IsolationForestBaseline,
    RobustZScoreBaseline,
)
from satguard.models.forecasting import ForecastingCNN


@dataclass(frozen=True)
class ChannelRunInput:
    """In-memory telemetry and ground-truth intervals for one channel."""

    channel_id: str
    train: np.ndarray
    test: np.ndarray
    anomaly_intervals: tuple[tuple[int, int], ...]
    spacecraft: str = "SYNTHETIC"


@dataclass(frozen=True)
class ExperimentConfig:
    """Configuration for a reproducible Phase 1 baseline experiment."""

    model_type: str = "robust_zscore"
    val_fraction: float = 0.2
    window_length: int = DEFAULT_WINDOW_LENGTH
    stride: int = DEFAULT_STRIDE
    label_rule: str = "overlap_any"
    threshold: ThresholdConfig = field(default_factory=ThresholdConfig)
    seed: int = 42
    model_params: dict[str, Any] = field(default_factory=dict)
    dataset_name: str = "smap_msl"
    subset: str = "SMAP"
    exclude_channels: tuple[str, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        """Serialize configuration to a JSON-compatible dictionary."""
        return {
            "model_type": self.model_type,
            "val_fraction": self.val_fraction,
            "window_length": self.window_length,
            "stride": self.stride,
            "label_rule": self.label_rule,
            "threshold": self.threshold.to_dict(),
            "seed": self.seed,
            "model_params": dict(self.model_params),
            "dataset_name": self.dataset_name,
            "subset": self.subset,
            "exclude_channels": list(self.exclude_channels),
        }


def load_experiment_config(config_path: str | Path) -> ExperimentConfig:
    """Load an ``ExperimentConfig`` from a YAML file."""
    path = Path(config_path)
    if not path.is_file():
        raise FileNotFoundError(f"Experiment config not found: {path}")

    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    if not isinstance(raw, dict):
        raise ValueError(f"Config file {path} must contain a YAML mapping.")

    thresh_raw = raw.get("threshold", {})
    threshold_cfg = ThresholdConfig(
        method=str(thresh_raw.get("method", "quantile")),
        quantile=float(thresh_raw.get("quantile", 0.99)),
        target_far=float(thresh_raw.get("target_far", 0.01)),
        std_multiplier=float(thresh_raw.get("std_multiplier", 3.0)),
    )

    return ExperimentConfig(
        model_type=str(raw.get("model_type", "robust_zscore")),
        val_fraction=float(raw.get("val_fraction", 0.2)),
        window_length=int(raw.get("window_length", DEFAULT_WINDOW_LENGTH)),
        stride=int(raw.get("stride", DEFAULT_STRIDE)),
        label_rule=str(raw.get("label_rule", "overlap_any")),
        threshold=threshold_cfg,
        seed=int(raw.get("seed", 42)),
        model_params=dict(raw.get("model_params", {})),
        dataset_name=str(raw.get("dataset_name", "smap_msl")),
        subset=str(raw.get("subset", "SMAP")),
        exclude_channels=tuple(str(c) for c in raw.get("exclude_channels", ())),
    )


def build_detector(config: ExperimentConfig) -> AnomalyDetector:
    """Instantiate a configured Phase 1 detector."""
    params = dict(config.model_params)
    if config.model_type == "robust_zscore":
        return RobustZScoreBaseline(
            rolling_window=params.get("rolling_window", 20),
            time_agg=str(params.get("time_agg", "max")),
            channel_agg=str(params.get("channel_agg", "mean")),
        )
    if config.model_type == "ewma":
        return EWMABaseline(
            alpha=float(params.get("alpha", 0.2)),
            time_agg=str(params.get("time_agg", "max")),
            channel_agg=str(params.get("channel_agg", "mean")),
        )
    if config.model_type == "isolation_forest":
        return IsolationForestBaseline(
            n_estimators=int(params.get("n_estimators", 100)),
            max_samples=params.get("max_samples", "auto"),
            contamination=params.get("contamination", "auto"),
            random_state=int(params.get("random_state", config.seed)),
        )
    if config.model_type == "reconstruction_autoencoder":
        return ReconstructionAutoencoder(
            hidden_dim=int(params.get("hidden_dim", 32)),
            latent_dim=int(params.get("latent_dim", 8)),
            epochs=int(params.get("epochs", 20)),
            batch_size=int(params.get("batch_size", 32)),
            learning_rate=float(params.get("learning_rate", 1e-3)),
            weight_decay=float(params.get("weight_decay", 0.0)),
            time_agg=str(params.get("time_agg", "mean")),
            channel_agg=str(params.get("channel_agg", "mean")),
            random_state=int(params.get("random_state", config.seed)),
        )
    if config.model_type == "forecasting_cnn":
        return ForecastingCNN(
            horizon=int(params.get("horizon", 1)),
            hidden_channels=int(params.get("hidden_channels", 32)),
            kernel_size=int(params.get("kernel_size", 5)),
            epochs=int(params.get("epochs", 20)),
            batch_size=int(params.get("batch_size", 32)),
            learning_rate=float(params.get("learning_rate", 1e-3)),
            weight_decay=float(params.get("weight_decay", 0.0)),
            time_agg=str(params.get("time_agg", "mean")),
            channel_agg=str(params.get("channel_agg", "mean")),
            random_state=int(params.get("random_state", config.seed)),
        )
    raise ValueError(
        f"Unsupported model_type {config.model_type!r}. "
        "Supported: ('robust_zscore', 'ewma', 'isolation_forest', 'reconstruction_autoencoder', 'forecasting_cnn')."
    )


def generate_synthetic_channels(
    seed: int = 42,
    n_channels: int = 3,
    train_length: int = 500,
    test_length: int = 500,
    n_features: int = 6,
) -> list[ChannelRunInput]:
    """Generate deterministic synthetic telemetry channels for tests and CPU demo runs.

    Includes a zero-variance feature (column 0) and an unsorted-interval channel
    to exercise documented SMAP/MSL edge cases without requiring raw benchmark files.
    """
    rng = np.random.default_rng(seed)
    channels: list[ChannelRunInput] = []

    for idx in range(n_channels):
        t_train = np.arange(train_length, dtype=np.float64)[:, None]
        t_test = np.arange(test_length, dtype=np.float64)[:, None]
        freqs = np.linspace(0.02, 0.08, n_features)[None, :]

        train = np.sin(t_train * freqs) + rng.normal(0.0, 0.05, size=(train_length, n_features))
        test = np.sin(t_test * freqs) + rng.normal(0.0, 0.05, size=(test_length, n_features))

        # Mirror SMAP zero-variance feature behavior in column 0
        train[:, 0] = 0.0
        test[:, 0] = 0.0

        # Inject clear synthetic anomalies into test
        intervals: tuple[tuple[int, int], ...]
        if idx == n_channels - 1 and test_length >= 420:
            test[300:341, 1:] += 4.5
            test[120:151, 1:] -= 4.0
            # Deliberately unsorted intervals to verify order-invariant evaluation
            intervals = ((300, 340), (120, 150))
        else:
            start = max(50, test_length // 3)
            end = min(test_length - 10, start + 40)
            test[start : end + 1, 1:] += 4.5
            intervals = ((start, end),)

        channels.append(
            ChannelRunInput(
                channel_id=f"SYN-{idx + 1}",
                train=train,
                test=test,
                anomaly_intervals=intervals,
                spacecraft="SYNTHETIC",
            )
        )
    return channels


def _entry_spacecraft(entry: dict[str, Any]) -> str | None:
    """Extract spacecraft identifier from a manifest channel entry."""
    if "spacecraft" in entry and entry["spacecraft"]:
        return str(entry["spacecraft"]).strip().upper()
    notes = str(entry.get("notes", ""))
    match = re.search(r"\bspacecraft=([A-Za-z0-9_-]+)", notes)
    if match:
        return match.group(1).upper()
    return None


def load_manifest_channels(
    dataset_root: str | Path,
    manifest_path: str | Path,
    channel_ids: list[str] | None = None,
    subset: str | None = None,
    exclude_channels: list[str] | tuple[str, ...] | None = None,
) -> tuple[list[ChannelRunInput], dict[str, Any]]:
    """Load eligible channels from disk using a verified dataset manifest."""
    subset_norm = subset.strip().upper() if subset is not None else None
    if subset_norm not in (None, "SMAP", "MSL"):
        raise ValueError(f"Unsupported subset {subset!r}. Expected 'SMAP' or 'MSL'.")

    root = Path(dataset_root)
    manifest_file = Path(manifest_path)
    manifest_data = json.loads(manifest_file.read_text(encoding="utf-8"))

    labels_by_channel: dict[str, tuple[tuple[int, int], ...]] = {}
    for record in load_label_records(root / "labeled_anomalies.csv"):
        if record.channel_id not in labels_by_channel:
            labels_by_channel[record.channel_id] = record.anomaly_sequences

    requested = set(channel_ids) if channel_ids is not None else None
    excluded_set = set(exclude_channels or ())
    excluded_loaded: list[str] = []
    channels: list[ChannelRunInput] = []
    for entry in manifest_data.get("channels", []):
        cid = str(entry["channel_id"])
        notes = str(entry.get("notes", ""))
        spacecraft = _entry_spacecraft(entry)

        if subset_norm in (None, "SMAP"):
            if not entry.get("included", False):
                continue
        else:
            if spacecraft != subset_norm:
                continue
            if "Excluded due to validation error" in notes:
                continue
            if cid not in labels_by_channel:
                continue

        if requested is not None and cid not in requested:
            continue
        if cid in excluded_set:
            excluded_loaded.append(cid)
            continue

        arrays = load_channel_arrays(root, cid)
        channels.append(
            ChannelRunInput(
                channel_id=cid,
                train=arrays.train,
                test=arrays.test,
                anomaly_intervals=labels_by_channel[cid],
                spacecraft=spacecraft or "UNKNOWN",
            )
        )

    if not channels:
        raise ValueError("No eligible channels matched the manifest, subset, and channel filter.")

    metadata = {
        "dataset_root": str(root),
        "manifest_path": str(manifest_file),
        "subset": subset_norm or manifest_data.get("subset_policy", "included"),
        "excluded_channels": excluded_loaded,
        "n_channels_loaded": len(channels),
        "channel_ids": [c.channel_id for c in channels],
    }
    return channels, metadata


def run_experiment(
    channels: list[ChannelRunInput],
    config: ExperimentConfig,
    output_dir: str | Path,
    dataset_metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Run the full Phase 1 pipeline (split -> scale -> window -> fit -> val-threshold -> test-eval).

    Saves configuration, fitted scalers, model artifacts, thresholds, and metrics to ``output_dir``.
    """
    if not channels:
        raise ValueError("channels must be non-empty.")

    out_root = Path(output_dir)
    out_root.mkdir(parents=True, exist_ok=True)
    artifacts_dir = out_root / "artifacts"
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    window_cfg = WindowConfig(
        window_length=config.window_length,
        stride=config.stride,
        label_rule=config.label_rule,
    )

    channel_results: list[ChannelEvaluation] = []
    channel_records: list[dict[str, Any]] = []

    for channel in channels:
        split = split_train_validation(channel.train, val_fraction=config.val_fraction)

        scaler = TelemetryScaler().fit(split.train_fit)
        train_fit_scaled = scaler.transform(split.train_fit, name=f"{channel.channel_id}.train_fit")
        val_scaled = scaler.transform(split.val, name=f"{channel.channel_id}.val")
        test_scaled = scaler.transform(channel.test, name=f"{channel.channel_id}.test")

        train_windows = generate_windows(
            train_fit_scaled,
            config=window_cfg,
            split_name="train_fit",
            source_offset=split.train_range[0],
            anomaly_intervals=None,
        )
        val_windows = generate_windows(
            val_scaled,
            config=window_cfg,
            split_name="val",
            source_offset=split.val_range[0],
            anomaly_intervals=None,
        )
        test_windows = generate_windows(
            test_scaled,
            config=window_cfg,
            split_name="test",
            source_offset=0,
            anomaly_intervals=channel.anomaly_intervals,
        )

        detector = build_detector(config)
        detector.fit(train_windows.windows)

        val_scores = detector.score_windows(val_windows.windows)
        threshold_res = select_threshold(val_scores.window_scores, config.threshold)

        test_scores = detector.score_windows(test_windows.windows)
        eval_res = evaluate_channel(
            channel_id=channel.channel_id,
            test_length=channel.test.shape[0],
            anomaly_intervals=channel.anomaly_intervals,
            start_indices=test_windows.start_indices,
            end_indices=test_windows.end_indices,
            window_scores=test_scores.window_scores,
            threshold=threshold_res.threshold,
            source_offset=0,
        )
        channel_results.append(eval_res)

        chan_dir = artifacts_dir / channel.channel_id
        chan_dir.mkdir(parents=True, exist_ok=True)
        (chan_dir / "scaler.json").write_text(
            json.dumps(scaler.to_dict(), indent=2), encoding="utf-8"
        )
        (chan_dir / "threshold.json").write_text(
            json.dumps(threshold_res.to_dict(), indent=2), encoding="utf-8"
        )
        with (chan_dir / "model.pkl").open("wb") as handle:
            pickle.dump(detector, handle)

        channel_records.append(
            {
                "channel_id": channel.channel_id,
                "spacecraft": channel.spacecraft,
                "train_fit_range": list(split.train_range),
                "val_range": list(split.val_range),
                "test_length": int(channel.test.shape[0]),
                "n_train_windows": int(train_windows.windows.shape[0]),
                "n_val_windows": int(val_windows.windows.shape[0]),
                "n_test_windows": int(test_windows.windows.shape[0]),
                "zero_variance_features": list(scaler.zero_variance_features_),
                "threshold": threshold_res.to_dict(),
                "evaluation": eval_res.to_dict(),
                "artifact_dir": str(chan_dir),
            }
        )

    aggregate = aggregate_channel_evaluations(channel_results)
    summary: dict[str, Any] = {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "config": config.to_dict(),
        "software_versions": {
            "python": platform.python_version(),
            "numpy": np.__version__,
            "scikit_learn": sklearn.__version__,
            "torch": torch.__version__,
        },
        "dataset": dataset_metadata or {"dataset_name": config.dataset_name},
        "aggregate_metrics": aggregate,
        "channels": channel_records,
    }

    (out_root / "run_summary.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )
    return summary


def main(argv: list[str] | None = None) -> int:
    """CLI entry point for running a Phase 1 experiment."""
    parser = argparse.ArgumentParser(description="Run a reproducible SatGuard Phase 1 experiment.")
    parser.add_argument(
        "--config",
        type=Path,
        default=Path("configs/phase1_baseline.yaml"),
        help="Path to experiment YAML config.",
    )
    parser.add_argument(
        "--synthetic",
        action="store_true",
        help="Run on deterministic synthetic telemetry instead of raw SMAP/MSL files.",
    )
    parser.add_argument(
        "--dataset-root",
        type=Path,
        default=Path("data/raw/smap_msl"),
        help="Root directory of raw SMAP/MSL dataset.",
    )
    parser.add_argument(
        "--manifest",
        type=Path,
        default=Path("data/processed/smap_msl_manifest.json"),
        help="Path to dataset manifest JSON.",
    )
    parser.add_argument(
        "--channels",
        nargs="*",
        default=None,
        help="Optional subset of channel IDs to run.",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path("artifacts/runs/phase1_latest"),
        help="Output directory for run summary and artifacts.",
    )
    args = parser.parse_args(argv)

    config = load_experiment_config(args.config)
    if args.synthetic:
        channels = generate_synthetic_channels(seed=config.seed)
        dataset_meta = {
            "dataset_name": "synthetic_demo",
            "synthetic": True,
            "seed": config.seed,
            "n_channels": len(channels),
        }
    else:
        channels, dataset_meta = load_manifest_channels(
            dataset_root=args.dataset_root,
            manifest_path=args.manifest,
            channel_ids=args.channels,
            subset=config.subset,
            exclude_channels=config.exclude_channels,
        )

    summary = run_experiment(
        channels=channels,
        config=config,
        output_dir=args.output_dir,
        dataset_metadata=dataset_meta,
    )
    micro = summary["aggregate_metrics"]["micro"]
    print(
        f"Run complete ({config.model_type}, channels={summary['aggregate_metrics']['n_channels']}): "
        f"precision={micro['precision']:.3f}, recall={micro['recall']:.3f}, "
        f"f1={micro['f1']:.3f}, event_recall={micro['event_recall']:.3f}, "
        f"fa_events_per_1k={micro['false_alarm_events_per_1k_steps']:.3f}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
