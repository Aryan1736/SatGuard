"""Reproducible validation-only threshold sensitivity sweep over saved SatGuard runs."""

from __future__ import annotations

import argparse
import csv
from dataclasses import dataclass, field
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any

import numpy as np
import yaml

from satguard.data.ingest import load_channel_arrays, load_label_records
from satguard.data.preprocess import split_train_validation
from satguard.data.windows import generate_windows
from satguard.evaluation.metrics import (
    ChannelEvaluation,
    aggregate_channel_evaluations,
    evaluate_channel,
)
from satguard.evaluation.threshold import ThresholdConfig, ThresholdResult, select_threshold
from satguard.inference.artifacts import LoadedChannelArtifacts, load_channel_artifacts
from satguard.training.experiment import ChannelRunInput


@dataclass(frozen=True)
class RunSpec:
    """Reference to an existing saved experiment run."""

    name: str
    run_dir: Path


@dataclass(frozen=True)
class ThresholdSweepPoint:
    """Named validation-only threshold setting to evaluate."""

    label: str
    config: ThresholdConfig


@dataclass(frozen=True)
class SensitivityConfig:
    """Configuration for a threshold sensitivity sweep."""

    runs: tuple[RunSpec, ...]
    thresholds: tuple[ThresholdSweepPoint, ...]
    dataset_root: Path = Path("data/raw/smap_msl")
    manifest_path: Path = Path("data/processed/smap_msl_manifest.json")
    output_dir: Path = Path("artifacts/runs/threshold_sensitivity")
    focus_channels: tuple[str, ...] = ("A-5", "A-6", "A-8", "A-9")

    def to_dict(self) -> dict[str, Any]:
        """Serialize configuration to a JSON-compatible dictionary."""
        return {
            "dataset_root": str(self.dataset_root),
            "manifest_path": str(self.manifest_path),
            "output_dir": str(self.output_dir),
            "runs": [{"name": r.name, "run_dir": str(r.run_dir)} for r in self.runs],
            "thresholds": [
                {"label": t.label, **t.config.to_dict()} for t in self.thresholds
            ],
            "focus_channels": list(self.focus_channels),
        }


@dataclass(frozen=True)
class CachedChannelScores:
    """Precomputed validation and test window scores for one channel from saved artifacts."""

    channel_id: str
    test_length: int
    anomaly_intervals: tuple[tuple[int, int], ...]
    n_val_windows: int
    val_scores: np.ndarray
    test_start_indices: np.ndarray
    test_end_indices: np.ndarray
    test_scores: np.ndarray


def load_sensitivity_config(config_path: str | Path) -> SensitivityConfig:
    """Load a ``SensitivityConfig`` from a YAML file."""
    path = Path(config_path)
    if not path.is_file():
        raise FileNotFoundError(f"Sensitivity config not found: {path}")

    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    if not isinstance(raw, dict):
        raise ValueError(f"Config file {path} must contain a YAML mapping.")

    runs_raw = raw.get("runs")
    if not isinstance(runs_raw, list) or not runs_raw:
        raise ValueError("Config 'runs' must be a non-empty list of {name, run_dir} mappings.")
    runs = tuple(
        RunSpec(name=str(item["name"]), run_dir=Path(item["run_dir"]))
        for item in runs_raw
    )

    thresh_raw = raw.get("thresholds")
    if not isinstance(thresh_raw, list) or not thresh_raw:
        raise ValueError("Config 'thresholds' must be a non-empty list.")
    thresholds = tuple(
        ThresholdSweepPoint(
            label=str(item["label"]),
            config=ThresholdConfig(
                method=str(item["method"]),
                quantile=float(item.get("quantile", 0.99)),
                target_far=float(item.get("target_far", 0.01)),
                std_multiplier=float(item.get("std_multiplier", 3.0)),
            ),
        )
        for item in thresh_raw
    )

    focus_raw = raw.get("focus_channels", ["A-5", "A-6", "A-8", "A-9"])
    return SensitivityConfig(
        runs=runs,
        thresholds=thresholds,
        dataset_root=Path(raw.get("dataset_root", "data/raw/smap_msl")),
        manifest_path=Path(raw.get("manifest_path", "data/processed/smap_msl_manifest.json")),
        output_dir=Path(raw.get("output_dir", "artifacts/runs/threshold_sensitivity")),
        focus_channels=tuple(str(c) for c in focus_raw),
    )


def _load_run_summary(run_dir: Path) -> dict[str, Any]:
    summary_path = run_dir / "run_summary.json"
    if not summary_path.is_file():
        raise FileNotFoundError(f"run_summary.json not found in {run_dir}")
    return json.loads(summary_path.read_text(encoding="utf-8"))


def _load_channel_inputs_for_run(
    dataset_root: Path,
    channel_ids: list[str],
) -> dict[str, ChannelRunInput]:
    labels_by_channel: dict[str, tuple[tuple[int, int], ...]] = {}
    for record in load_label_records(dataset_root / "labeled_anomalies.csv"):
        if record.channel_id not in labels_by_channel:
            labels_by_channel[record.channel_id] = record.anomaly_sequences

    inputs: dict[str, ChannelRunInput] = {}
    for cid in channel_ids:
        arrays = load_channel_arrays(dataset_root, cid)
        if cid not in labels_by_channel:
            raise KeyError(f"Channel {cid!r} missing from labeled_anomalies.csv")
        inputs[cid] = ChannelRunInput(
            channel_id=cid,
            train=arrays.train,
            test=arrays.test,
            anomaly_intervals=labels_by_channel[cid],
        )
    return inputs


def compute_cached_scores_for_run(
    run_dir: Path,
    channel_inputs: dict[str, ChannelRunInput] | None = None,
    dataset_root: Path | None = None,
) -> tuple[dict[str, Any], list[CachedChannelScores]]:
    """Load saved artifacts for ``run_dir`` and score val/test windows once without retraining."""
    summary = _load_run_summary(run_dir)
    run_cfg = summary.get("config", {})
    val_fraction = float(run_cfg.get("val_fraction", 0.2))
    channel_records = summary.get("channels", [])
    channel_ids = [str(rec["channel_id"]) for rec in channel_records]
    if not channel_ids:
        raise ValueError(f"No channels found in {run_dir / 'run_summary.json'}")

    if channel_inputs is None:
        if dataset_root is None:
            raise ValueError("Either channel_inputs or dataset_root must be provided.")
        channel_inputs = _load_channel_inputs_for_run(dataset_root, channel_ids)

    cached: list[CachedChannelScores] = []
    for cid in channel_ids:
        if cid not in channel_inputs:
            raise KeyError(f"Channel {cid!r} missing from provided channel_inputs.")
        ch_input = channel_inputs[cid]
        artifacts: LoadedChannelArtifacts = load_channel_artifacts(run_dir, cid)

        split = split_train_validation(ch_input.train, val_fraction=val_fraction)
        val_scaled = artifacts.scaler.transform(split.val, name=f"{cid}.val")
        test_scaled = artifacts.scaler.transform(ch_input.test, name=f"{cid}.test")

        val_windows = generate_windows(
            val_scaled,
            config=artifacts.window_config,
            split_name="val",
            source_offset=split.val_range[0],
            anomaly_intervals=None,
        )
        test_windows = generate_windows(
            test_scaled,
            config=artifacts.window_config,
            split_name="test",
            source_offset=0,
            anomaly_intervals=ch_input.anomaly_intervals,
        )

        val_scores = artifacts.detector.score_windows(val_windows.windows).window_scores
        test_scores = artifacts.detector.score_windows(test_windows.windows).window_scores

        cached.append(
            CachedChannelScores(
                channel_id=cid,
                test_length=int(ch_input.test.shape[0]),
                anomaly_intervals=ch_input.anomaly_intervals,
                n_val_windows=int(val_windows.windows.shape[0]),
                val_scores=np.asarray(val_scores, dtype=np.float64),
                test_start_indices=test_windows.start_indices,
                test_end_indices=test_windows.end_indices,
                test_scores=np.asarray(test_scores, dtype=np.float64),
            )
        )
    return summary, cached


def evaluate_threshold_point(
    run_name: str,
    point: ThresholdSweepPoint,
    cached_channels: list[CachedChannelScores],
    focus_channels: tuple[str, ...] = (),
) -> dict[str, Any]:
    """Select validation-only thresholds and evaluate test metrics for one sweep point."""
    channel_evals: list[ChannelEvaluation] = []
    per_channel_rows: list[dict[str, Any]] = []
    focus_rows: list[dict[str, Any]] = []
    focus_set = set(focus_channels)

    for ch in cached_channels:
        # Strict validation-only thresholding: test_scores and labels are never passed here.
        thresh_res: ThresholdResult = select_threshold(ch.val_scores, point.config)
        eval_res = evaluate_channel(
            channel_id=ch.channel_id,
            test_length=ch.test_length,
            anomaly_intervals=ch.anomaly_intervals,
            start_indices=ch.test_start_indices,
            end_indices=ch.test_end_indices,
            window_scores=ch.test_scores,
            threshold=thresh_res.threshold,
            source_offset=0,
        )
        channel_evals.append(eval_res)

        row = {
            "run_name": run_name,
            "threshold_label": point.label,
            "threshold_method": point.config.method,
            "channel_id": ch.channel_id,
            "n_val_windows": ch.n_val_windows,
            "threshold": float(thresh_res.threshold),
            "val_exceedance_rate": float(thresh_res.val_exceedance_rate),
            **eval_res.to_dict(),
        }
        per_channel_rows.append(row)

        if ch.channel_id in focus_set:
            focus_rows.append(
                {
                    "run_name": run_name,
                    "threshold_label": point.label,
                    "channel_id": ch.channel_id,
                    "n_val_windows": ch.n_val_windows,
                    "val_score_min": float(np.min(ch.val_scores)),
                    "val_score_mean": float(np.mean(ch.val_scores)),
                    "val_score_std": float(np.std(ch.val_scores)),
                    "val_score_max": float(np.max(ch.val_scores)),
                    "threshold": float(thresh_res.threshold),
                    "val_exceedance_rate": float(thresh_res.val_exceedance_rate),
                    "precision": eval_res.precision,
                    "recall": eval_res.recall,
                    "f1": eval_res.f1,
                    "false_alarm_rate": eval_res.false_alarm_rate,
                    "false_alarms_per_1k_steps": eval_res.false_alarms_per_1k_steps,
                    "detected_events": eval_res.detected_events,
                    "total_events": eval_res.total_events,
                    "event_recall": eval_res.event_recall,
                    "false_alarm_events_per_1k_steps": eval_res.false_alarm_events_per_1k_steps,
                    "mean_detection_delay": eval_res.mean_detection_delay,
                }
            )

    aggregate = aggregate_channel_evaluations(channel_evals)
    all_delays = [d for ev in channel_evals for d in ev.detection_delays]
    median_delay = float(np.median(all_delays)) if all_delays else None
    zero_detection_channels = [ev.channel_id for ev in channel_evals if ev.detected_events == 0]
    high_far_channels = [ev.channel_id for ev in channel_evals if ev.false_alarm_rate >= 0.90]

    aggregate_row = {
        "run_name": run_name,
        "threshold_label": point.label,
        "threshold_method": point.config.method,
        "quantile": point.config.quantile if point.config.method == "quantile" else None,
        "std_multiplier": (
            point.config.std_multiplier if point.config.method == "mean_std" else None
        ),
        "n_channels": aggregate["n_channels"],
        "total_timesteps": aggregate["total_timesteps"],
        "micro_precision": aggregate["micro"]["precision"],
        "micro_recall": aggregate["micro"]["recall"],
        "micro_f1": aggregate["micro"]["f1"],
        "micro_far": aggregate["micro"]["false_alarm_rate"],
        "micro_fa_per_1k_steps": aggregate["micro"]["false_alarms_per_1k_steps"],
        "micro_event_recall": aggregate["micro"]["event_recall"],
        "detected_events": aggregate["micro"]["detected_events"],
        "total_events": aggregate["micro"]["total_events"],
        "micro_event_precision": aggregate["micro"]["event_precision"],
        "micro_fa_events_per_1k_steps": aggregate["micro"]["false_alarm_events_per_1k_steps"],
        "mean_detection_delay": aggregate["micro"]["mean_detection_delay"],
        "median_detection_delay": median_delay,
        "macro_precision": aggregate["macro"]["precision"],
        "macro_recall": aggregate["macro"]["recall"],
        "macro_f1": aggregate["macro"]["f1"],
        "macro_far": aggregate["macro"]["false_alarm_rate"],
        "macro_event_recall": aggregate["macro"]["event_recall"],
        "zero_detection_channel_count": len(zero_detection_channels),
        "zero_detection_channels": zero_detection_channels,
        "high_far_channel_count": len(high_far_channels),
        "high_far_channels": high_far_channels,
    }

    return {
        "aggregate_row": aggregate_row,
        "per_channel_rows": per_channel_rows,
        "focus_rows": focus_rows,
    }


def _write_csv(path: Path, rows: list[dict[str, Any]], fieldnames: list[str]) -> None:
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            serialized = {
                k: json.dumps(v) if isinstance(v, list) else v
                for k, v in row.items()
                if k in fieldnames
            }
            writer.writerow(serialized)


def _format_num(val: float | None, digits: int = 3) -> str:
    if val is None:
        return "—"
    return f"{val:.{digits}f}"


def _build_markdown_summary(
    aggregate_rows: list[dict[str, Any]],
    focus_rows: list[dict[str, Any]],
    runs_meta: dict[str, dict[str, Any]],
) -> str:
    lines = [
        "# Threshold & Scoring Sensitivity Summary",
        "",
        "Generated from saved validation/test window scores without retraining models.",
        "",
        "## Aggregate Comparison",
        "",
        "| Run | Threshold | Micro P | Micro R | Micro F1 | Macro P | Macro R | Macro F1 | Timestep FAR | FA / 1k steps | FA events / 1k | Event recall | Mean delay | Median delay | Zero-det ch | FAR >= 0.90 ch |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for row in aggregate_rows:
        n_ch = row["n_channels"]
        lines.append(
            f"| `{row['run_name']}` | `{row['threshold_label']}` | "
            f"{_format_num(row['micro_precision'])} | {_format_num(row['micro_recall'])} | "
            f"{_format_num(row['micro_f1'])} | {_format_num(row['macro_precision'])} | "
            f"{_format_num(row['macro_recall'])} | {_format_num(row['macro_f1'])} | "
            f"{_format_num(row['micro_far'])} | {_format_num(row['micro_fa_per_1k_steps'], 1)} | "
            f"{_format_num(row['micro_fa_events_per_1k_steps'])} | "
            f"{_format_num(row['micro_event_recall'])} ({row['detected_events']}/{row['total_events']}) | "
            f"{_format_num(row['mean_detection_delay'], 1)} | {_format_num(row['median_detection_delay'], 1)} | "
            f"{row['zero_detection_channel_count']}/{n_ch} | {row['high_far_channel_count']}/{n_ch} |"
        )

    if focus_rows:
        lines.extend(
            [
                "",
                "## Small-Validation-Tail Channels",
                "",
                "| Run | Channel | Val windows | Threshold setting | Threshold | Val max | F1 | Timestep FAR | Events | FA events / 1k |",
                "|---|---|---:|---|---:|---:|---:|---:|---:|---:|",
            ]
        )
        for row in focus_rows:
            lines.append(
                f"| `{row['run_name']}` | `{row['channel_id']}` | {row['n_val_windows']} | "
                f"`{row['threshold_label']}` | {_format_num(row['threshold'])} | "
                f"{_format_num(row['val_score_max'])} | {_format_num(row['f1'])} | "
                f"{_format_num(row['false_alarm_rate'])} | "
                f"{row['detected_events']}/{row['total_events']} | "
                f"{_format_num(row['false_alarm_events_per_1k_steps'])} |"
            )

    lines.extend(["", "## Evaluated Runs", ""])
    for name, meta in runs_meta.items():
        lines.append(
            f"- `{name}`: `model_type={meta['model_type']}`, `channels={meta['n_channels']}`, `run_dir={meta['run_dir']}`"
        )
    lines.append("")
    return "\n".join(lines)


def run_sensitivity_sweep(
    config: SensitivityConfig,
    channel_inputs_by_run: dict[str, dict[str, ChannelRunInput]] | None = None,
) -> dict[str, Any]:
    """Execute validation-only threshold sensitivity sweep across saved runs."""
    out_dir = Path(config.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    aggregate_rows: list[dict[str, Any]] = []
    per_channel_rows: list[dict[str, Any]] = []
    focus_rows: list[dict[str, Any]] = []
    runs_meta: dict[str, dict[str, Any]] = {}

    for run_spec in config.runs:
        explicit_inputs = (
            channel_inputs_by_run.get(run_spec.name) if channel_inputs_by_run is not None else None
        )
        summary, cached_channels = compute_cached_scores_for_run(
            run_dir=run_spec.run_dir,
            channel_inputs=explicit_inputs,
            dataset_root=config.dataset_root if explicit_inputs is None else None,
        )
        runs_meta[run_spec.name] = {
            "run_dir": str(run_spec.run_dir),
            "model_type": summary.get("config", {}).get("model_type"),
            "n_channels": len(cached_channels),
            "channel_ids": [c.channel_id for c in cached_channels],
        }

        for point in config.thresholds:
            result = evaluate_threshold_point(
                run_name=run_spec.name,
                point=point,
                cached_channels=cached_channels,
                focus_channels=config.focus_channels,
            )
            aggregate_rows.append(result["aggregate_row"])
            per_channel_rows.extend(result["per_channel_rows"])
            focus_rows.extend(result["focus_rows"])

    payload = {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "config": config.to_dict(),
        "runs": runs_meta,
        "aggregate_results": aggregate_rows,
        "focus_channel_results": focus_rows,
        "per_channel_results": per_channel_rows,
    }

    (out_dir / "sensitivity_summary.json").write_text(
        json.dumps(payload, indent=2), encoding="utf-8"
    )

    agg_fields = [
        "run_name",
        "threshold_label",
        "threshold_method",
        "quantile",
        "std_multiplier",
        "n_channels",
        "total_timesteps",
        "micro_precision",
        "micro_recall",
        "micro_f1",
        "micro_far",
        "micro_fa_per_1k_steps",
        "micro_event_recall",
        "detected_events",
        "total_events",
        "micro_event_precision",
        "micro_fa_events_per_1k_steps",
        "mean_detection_delay",
        "median_detection_delay",
        "macro_precision",
        "macro_recall",
        "macro_f1",
        "macro_far",
        "macro_event_recall",
        "zero_detection_channel_count",
        "zero_detection_channels",
        "high_far_channel_count",
        "high_far_channels",
    ]
    _write_csv(out_dir / "sensitivity_aggregate.csv", aggregate_rows, agg_fields)

    if per_channel_rows:
        ch_fields = list(per_channel_rows[0].keys())
        _write_csv(out_dir / "sensitivity_per_channel.csv", per_channel_rows, ch_fields)

    if focus_rows:
        focus_fields = list(focus_rows[0].keys())
        _write_csv(out_dir / "sensitivity_focus_channels.csv", focus_rows, focus_fields)

    md_text = _build_markdown_summary(aggregate_rows, focus_rows, runs_meta)
    (out_dir / "sensitivity_summary.md").write_text(md_text, encoding="utf-8")

    return payload


def main(argv: list[str] | None = None) -> int:
    """CLI entry point for validation-only threshold sensitivity analysis."""
    parser = argparse.ArgumentParser(
        description="Run validation-only threshold sensitivity sweep over saved SatGuard runs."
    )
    parser.add_argument(
        "--config",
        type=Path,
        default=Path("configs/threshold_sensitivity.yaml"),
        help="Path to threshold sensitivity YAML config.",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Optional override for output directory.",
    )
    args = parser.parse_args(argv)

    cfg = load_sensitivity_config(args.config)
    if args.output_dir is not None:
        cfg = SensitivityConfig(
            runs=cfg.runs,
            thresholds=cfg.thresholds,
            dataset_root=cfg.dataset_root,
            manifest_path=cfg.manifest_path,
            output_dir=args.output_dir,
            focus_channels=cfg.focus_channels,
        )

    payload = run_sensitivity_sweep(cfg)
    for row in payload["aggregate_results"]:
        print(
            f"{row['run_name']} [{row['threshold_label']}]: "
            f"F1={row['micro_f1']:.3f}, FAR={row['micro_far']:.3f}, "
            f"FA_ev/1k={row['micro_fa_events_per_1k_steps']:.3f}, "
            f"ev_recall={row['micro_event_recall']:.3f}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
