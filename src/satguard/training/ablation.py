"""Reproducible feature-subset (M1) and channel-aggregation (M2) ablation runner."""

from __future__ import annotations

import argparse
import csv
from dataclasses import dataclass, field
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any, Sequence

import yaml

from satguard.evaluation.threshold import ThresholdConfig
from satguard.training.experiment import (
    ChannelRunInput,
    ExperimentConfig,
    load_experiment_config,
    load_manifest_channels,
    run_experiment,
)

SUPPORTED_ABLATION_MODELS = (
    "robust_zscore",
    "ewma",
    "reconstruction_autoencoder",
    "forecasting_cnn",
)
CHANNEL_AGG_SUPPORTED_MODELS = SUPPORTED_ABLATION_MODELS

CHANNEL_AGG_SCORE_TARGET: dict[str, str] = {
    "robust_zscore": "per_feature_rolling_or_point_abs_zscore",
    "ewma": "per_feature_causal_ewma_residual",
    "reconstruction_autoencoder": "per_feature_squared_reconstruction_error",
    "forecasting_cnn": "per_feature_squared_forecast_error",
}

SUPPORTED_ABLATION_TYPES = (
    "baseline",
    "m1_feature_subset",
    "m2_channel_agg",
)


def _is_strict_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


@dataclass(frozen=True)
class AblationVariant:
    """Single reproducible ablation experiment specification."""

    name: str
    ablation_type: str
    model_type: str
    subset: str = "SMAP"
    base_config_path: Path | None = None
    feature_indices: tuple[int, ...] | None = None
    channel_agg: str | None = None
    model_params: dict[str, Any] = field(default_factory=dict)
    exclude_channels: tuple[str, ...] = ()
    val_fraction: float = 0.2
    window_length: int = 100
    stride: int = 10
    quantile: float = 0.99
    seed: int = 42

    def __post_init__(self) -> None:
        if not isinstance(self.name, str) or not self.name.strip():
            raise ValueError("AblationVariant.name must be a non-blank string.")
        if self.ablation_type not in SUPPORTED_ABLATION_TYPES:
            raise ValueError(
                f"Unsupported ablation_type {self.ablation_type!r}. "
                f"Supported: {SUPPORTED_ABLATION_TYPES}."
            )
        if self.model_type not in SUPPORTED_ABLATION_MODELS:
            raise ValueError(
                f"Model type {self.model_type!r} is not supported for M1/M2 ablations. "
                f"Supported: {SUPPORTED_ABLATION_MODELS}."
            )
        if self.feature_indices is not None:
            if len(self.feature_indices) == 0:
                raise ValueError("feature_indices must be non-empty when provided.")
            seen: set[int] = set()
            cleaned: list[int] = []
            for idx in self.feature_indices:
                if not _is_strict_int(idx) or idx < 0:
                    raise ValueError(f"feature_indices must contain non-negative ints, got {idx!r}.")
                if idx in seen:
                    raise ValueError(f"Duplicate feature index {idx} in feature_indices.")
                seen.add(idx)
                cleaned.append(idx)
            object.__setattr__(self, "feature_indices", tuple(cleaned))

        if self.channel_agg is not None:
            if self.model_type not in CHANNEL_AGG_SUPPORTED_MODELS:
                raise ValueError(
                    f"channel_agg ablation is not supported for model_type={self.model_type!r}."
                )
            if self.channel_agg not in ("mean", "max"):
                raise ValueError(
                    f"channel_agg must be 'mean' or 'max', got {self.channel_agg!r}."
                )

    def to_dict(self) -> dict[str, Any]:
        """Return JSON-serializable variant specification."""
        return {
            "name": self.name,
            "ablation_type": self.ablation_type,
            "model_type": self.model_type,
            "subset": self.subset,
            "base_config_path": str(self.base_config_path) if self.base_config_path else None,
            "feature_indices": list(self.feature_indices) if self.feature_indices is not None else None,
            "channel_agg": self.channel_agg,
            "model_params": dict(self.model_params),
            "exclude_channels": list(self.exclude_channels),
            "val_fraction": self.val_fraction,
            "window_length": self.window_length,
            "stride": self.stride,
            "quantile": self.quantile,
            "seed": self.seed,
        }


def slice_channel_features(
    channels: Sequence[ChannelRunInput],
    feature_indices: tuple[int, ...] | None,
) -> list[ChannelRunInput]:
    """Return channels sliced to ``feature_indices`` while preserving 2D ``(T, F)`` shape."""
    if feature_indices is None:
        return list(channels)

    idx_list = list(feature_indices)
    max_idx = max(idx_list)
    sliced: list[ChannelRunInput] = []
    for ch in channels:
        if ch.train.ndim != 2 or ch.test.ndim != 2:
            raise ValueError(f"Channel {ch.channel_id!r} train/test arrays must be 2D.")
        if ch.train.shape[1] <= max_idx or ch.test.shape[1] <= max_idx:
            raise ValueError(
                f"Channel {ch.channel_id!r} has {ch.train.shape[1]} train / {ch.test.shape[1]} test "
                f"features, insufficient for requested feature_indices={idx_list}."
            )
        sliced.append(
            ChannelRunInput(
                channel_id=ch.channel_id,
                train=ch.train[:, idx_list],
                test=ch.test[:, idx_list],
                anomaly_intervals=ch.anomaly_intervals,
                spacecraft=ch.spacecraft,
            )
        )
    return sliced


def build_variant_experiment_config(variant: AblationVariant) -> ExperimentConfig:
    """Build an ``ExperimentConfig`` for ``variant`` without mutating base configs."""
    if variant.base_config_path is not None:
        base = load_experiment_config(variant.base_config_path)
        if base.model_type != variant.model_type:
            raise ValueError(
                f"Variant {variant.name!r} model_type={variant.model_type!r} does not match "
                f"base config model_type={base.model_type!r}."
            )
        merged_params = dict(base.model_params)
        merged_params.update(variant.model_params)
        if variant.channel_agg is not None:
            merged_params["channel_agg"] = variant.channel_agg
        return ExperimentConfig(
            model_type=base.model_type,
            val_fraction=base.val_fraction,
            window_length=base.window_length,
            stride=base.stride,
            label_rule=base.label_rule,
            threshold=base.threshold,
            seed=base.seed,
            model_params=merged_params,
            dataset_name=base.dataset_name,
            subset=variant.subset or base.subset,
            exclude_channels=variant.exclude_channels or base.exclude_channels,
        )

    merged_params = dict(variant.model_params)
    if variant.channel_agg is not None:
        merged_params["channel_agg"] = variant.channel_agg
    return ExperimentConfig(
        model_type=variant.model_type,
        val_fraction=variant.val_fraction,
        window_length=variant.window_length,
        stride=variant.stride,
        label_rule="overlap_any",
        threshold=ThresholdConfig(method="quantile", quantile=variant.quantile),
        seed=variant.seed,
        model_params=merged_params,
        dataset_name="smap_msl",
        subset=variant.subset,
        exclude_channels=variant.exclude_channels,
    )


def run_ablation_variant(
    variant: AblationVariant,
    channels: Sequence[ChannelRunInput],
    output_root: str | Path,
    dataset_metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Execute one M1/M2 ablation variant using ``run_experiment`` and return its summary row."""
    sliced_channels = slice_channel_features(channels, variant.feature_indices)
    exp_cfg = build_variant_experiment_config(variant)
    n_selected = sliced_channels[0].train.shape[1]
    effective_channel_agg = exp_cfg.model_params.get("channel_agg", "mean")

    meta = dict(dataset_metadata or {})
    meta["ablation"] = {
        "variant_name": variant.name,
        "ablation_type": variant.ablation_type,
        "feature_indices": (
            list(variant.feature_indices) if variant.feature_indices is not None else "all"
        ),
        "n_selected_features": int(n_selected),
        "channel_agg": effective_channel_agg,
        "channel_agg_target": CHANNEL_AGG_SCORE_TARGET.get(variant.model_type),
        "single_feature_channel_agg_noop": bool(n_selected == 1),
    }

    run_dir = Path(output_root) / variant.name
    summary = run_experiment(
        channels=sliced_channels,
        config=exp_cfg,
        output_dir=run_dir,
        dataset_metadata=meta,
    )

    micro = summary["aggregate_metrics"]["micro"]
    macro = summary["aggregate_metrics"]["macro"]
    return {
        "name": variant.name,
        "ablation_type": variant.ablation_type,
        "model_type": exp_cfg.model_type,
        "subset": exp_cfg.subset,
        "feature_selection": (
            f"indices:{list(variant.feature_indices)}"
            if variant.feature_indices is not None
            else "all"
        ),
        "n_selected_features": int(n_selected),
        "channel_agg": str(effective_channel_agg),
        "channel_agg_target": CHANNEL_AGG_SCORE_TARGET.get(variant.model_type),
        "n_channels": int(summary["aggregate_metrics"]["n_channels"]),
        "micro_precision": float(micro["precision"]),
        "micro_recall": float(micro["recall"]),
        "micro_f1": float(micro["f1"]),
        "micro_far": float(micro["false_alarm_rate"]),
        "micro_event_recall": float(micro["event_recall"]),
        "micro_event_precision": float(micro["event_precision"]),
        "micro_fa_events_per_1k": float(micro["false_alarm_events_per_1k_steps"]),
        "micro_mean_delay": (
            float(micro["mean_detection_delay"])
            if micro["mean_detection_delay"] is not None
            else None
        ),
        "macro_f1": float(macro["f1"]),
        "macro_event_recall": float(macro["event_recall"]),
        "run_dir": str(run_dir),
    }


def _render_ablation_markdown(rows: list[dict[str, Any]]) -> str:
    """Render a compact Markdown comparison table for recorded ablation variants."""
    lines = [
        "# Feature 3 — M1/M2 Ablation Summary",
        "",
        "| Variant | Type | Model | Subset | Features | `channel_agg` | Channels | Micro P | Micro R | Micro F1 | Event Recall | FA Events / 1k | Mean Delay |",
        "|---|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for r in rows:
        delay = f"{r['micro_mean_delay']:.3f}" if r["micro_mean_delay"] is not None else "n/a"
        lines.append(
            f"| `{r['name']}` | `{r['ablation_type']}` | `{r['model_type']}` | `{r['subset']}` "
            f"| `{r['feature_selection']}` ({r['n_selected_features']}) | `{r['channel_agg']}` "
            f"| {r['n_channels']} | {r['micro_precision']:.3f} | {r['micro_recall']:.3f} "
            f"| {r['micro_f1']:.3f} | {r['micro_event_recall']:.3f} "
            f"| {r['micro_fa_events_per_1k']:.3f} | {delay} |"
        )
    lines.append("")
    return "\n".join(lines)


def run_ablation_suite(
    variants: Sequence[AblationVariant],
    output_root: str | Path,
    channels_by_subset: dict[str, list[ChannelRunInput]] | None = None,
    dataset_root: str | Path = Path("data/raw/smap_msl"),
    manifest_path: str | Path = Path("data/processed/smap_msl_manifest.json"),
    max_channels: int | None = None,
) -> dict[str, Any]:
    """Run a sequence of M1/M2 ablation variants and persist JSON/CSV/Markdown summaries."""
    if not variants:
        raise ValueError("variants must be non-empty.")
    if max_channels is not None and max_channels < 1:
        raise ValueError(f"max_channels must be >= 1, got {max_channels}.")

    out_dir = Path(output_root)
    out_dir.mkdir(parents=True, exist_ok=True)

    loaded_cache: dict[tuple[str, tuple[str, ...]], tuple[list[ChannelRunInput], dict[str, Any]]] = {}
    rows: list[dict[str, Any]] = []

    for variant in variants:
        if channels_by_subset is not None:
            if variant.subset not in channels_by_subset:
                raise ValueError(f"Subset {variant.subset!r} not found in channels_by_subset.")
            excluded = set(variant.exclude_channels)
            ch_list = [c for c in channels_by_subset[variant.subset] if c.channel_id not in excluded]
            meta: dict[str, Any] = {"subset": variant.subset, "source": "in_memory"}
        else:
            exp_cfg = build_variant_experiment_config(variant)
            cache_key = (exp_cfg.subset, exp_cfg.exclude_channels)
            if cache_key not in loaded_cache:
                loaded_cache[cache_key] = load_manifest_channels(
                    dataset_root=dataset_root,
                    manifest_path=manifest_path,
                    subset=exp_cfg.subset,
                    exclude_channels=exp_cfg.exclude_channels,
                )
            ch_list, meta = loaded_cache[cache_key]

        if max_channels is not None:
            ch_list = ch_list[:max_channels]

        row = run_ablation_variant(
            variant=variant,
            channels=ch_list,
            output_root=out_dir,
            dataset_metadata=meta,
        )
        rows.append(row)

    payload = {
        "generated_utc": datetime.now(timezone.utc).isoformat(),
        "output_root": str(out_dir),
        "max_channels": max_channels,
        "n_variants": len(rows),
        "variants": rows,
    }
    (out_dir / "ablation_summary.json").write_text(
        json.dumps(payload, indent=2), encoding="utf-8"
    )
    if rows:
        with (out_dir / "ablation_summary.csv").open("w", newline="", encoding="utf-8") as fh:
            writer = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
            writer.writeheader()
            writer.writerows(rows)
    (out_dir / "ablation_summary.md").write_text(
        _render_ablation_markdown(rows), encoding="utf-8"
    )
    return payload


def load_ablation_config(
    config_path: str | Path,
    allowed_root: str | Path | None = None,
) -> tuple[Path, Path, Path, list[AblationVariant]]:
    """Load an M1/M2 ablation suite YAML configuration within ``allowed_root``."""
    root = Path(allowed_root).resolve() if allowed_root is not None else Path.cwd().resolve()
    candidate = Path(config_path)
    resolved = candidate.resolve() if candidate.is_absolute() else (root / candidate).resolve()
    if not resolved.is_relative_to(root):
        raise ValueError(f"Ablation config path escapes allowed root {root}: {config_path!r}.")
    if not resolved.is_file():
        raise FileNotFoundError(f"Ablation config not found: {resolved}")

    raw = yaml.safe_load(resolved.read_text(encoding="utf-8")) or {}
    if not isinstance(raw, dict):
        raise ValueError(f"Ablation config {resolved} must be a YAML mapping.")

    dataset_root = Path(raw.get("dataset_root", "data/raw/smap_msl"))
    manifest_path = Path(raw.get("manifest_path", "data/processed/smap_msl_manifest.json"))
    output_root = Path(raw.get("output_root", "artifacts/runs/multichannel_ablation"))

    raw_variants = raw.get("variants")
    if not isinstance(raw_variants, list) or not raw_variants:
        raise ValueError(f"Ablation config {path} must define a non-empty 'variants' list.")

    variants: list[AblationVariant] = []
    for item in raw_variants:
        if not isinstance(item, dict):
            raise ValueError("Each entry in 'variants' must be a mapping.")
        feat_raw = item.get("feature_indices")
        feat_indices = tuple(int(i) for i in feat_raw) if feat_raw is not None else None
        base_cfg = item.get("base_config_path")
        variants.append(
            AblationVariant(
                name=str(item["name"]),
                ablation_type=str(item["ablation_type"]),
                model_type=str(item["model_type"]),
                subset=str(item.get("subset", "SMAP")),
                base_config_path=Path(base_cfg) if base_cfg is not None else None,
                feature_indices=feat_indices,
                channel_agg=str(item["channel_agg"]) if item.get("channel_agg") is not None else None,
                model_params=dict(item.get("model_params", {})),
                exclude_channels=tuple(str(c) for c in item.get("exclude_channels", ())),
                val_fraction=float(item.get("val_fraction", 0.2)),
                window_length=int(item.get("window_length", 100)),
                stride=int(item.get("stride", 10)),
                quantile=float(item.get("quantile", 0.99)),
                seed=int(item.get("seed", 42)),
            )
        )
    return dataset_root, manifest_path, output_root, variants


def main(argv: list[str] | None = None) -> None:
    """CLI entry point for running M1/M2 feature-subset and channel-agg ablations."""
    parser = argparse.ArgumentParser(description="SatGuard M1/M2 multichannel ablation runner")
    parser.add_argument(
        "--config",
        type=Path,
        default=Path("configs/multichannel_ablation.yaml"),
        help="Path to the ablation YAML configuration.",
    )
    parser.add_argument(
        "--variants",
        nargs="*",
        default=None,
        help="Optional subset of variant names to execute.",
    )
    parser.add_argument(
        "--max-channels",
        type=int,
        default=None,
        help="Optional cap on channels per subset (for bounded smoke runs).",
    )
    args = parser.parse_args(argv)

    dataset_root, manifest_path, output_root, variants = load_ablation_config(
        args.config,
        allowed_root=Path.cwd().resolve(),
    )
    if args.variants:
        wanted = set(args.variants)
        variants = [v for v in variants if v.name in wanted]
        if not variants:
            raise ValueError(f"No configured variants matched --variants {args.variants}.")

    summary = run_ablation_suite(
        variants=variants,
        output_root=output_root,
        dataset_root=dataset_root,
        manifest_path=manifest_path,
        max_channels=args.max_channels,
    )
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
