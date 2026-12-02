"""Configuration-driven leaderboard aggregation and protocol validation."""

from __future__ import annotations

import argparse
import csv
from dataclasses import dataclass
import json
import math
from pathlib import Path
from typing import Any

import yaml

HIGHER_IS_BETTER_METRICS: dict[str, bool] = {
    "micro_f1": True,
    "micro_precision": True,
    "micro_recall": True,
    "micro_event_recall": True,
    "micro_event_precision": True,
    "macro_f1": True,
    "macro_precision": True,
    "macro_recall": True,
    "macro_event_recall": True,
    "micro_far": False,
    "micro_fa_per_1k_steps": False,
    "micro_fa_events_per_1k_steps": False,
    "micro_mean_detection_delay": False,
    "macro_far": False,
}


@dataclass(frozen=True)
class LeaderboardRunSpec:
    """Reference to a saved experiment run for leaderboard aggregation."""

    name: str
    run_dir: Path
    benchmark: str | None = None
    notes: str = ""


@dataclass(frozen=True)
class LeaderboardConfig:
    """Configuration for aggregating saved runs into a leaderboard."""

    entries: tuple[LeaderboardRunSpec, ...]
    output_dir: Path = Path("artifacts/runs/leaderboard")
    sort_by: str = "micro_f1"
    strict_protocol: bool = False

    def to_dict(self) -> dict[str, Any]:
        """Serialize configuration to a JSON-compatible dictionary."""
        return {
            "output_dir": str(self.output_dir),
            "sort_by": self.sort_by,
            "strict_protocol": self.strict_protocol,
            "entries": [
                {
                    "name": entry.name,
                    "run_dir": str(entry.run_dir),
                    "benchmark": entry.benchmark,
                    "notes": entry.notes,
                }
                for entry in self.entries
            ],
        }


def load_leaderboard_config(config_path: Path) -> LeaderboardConfig:
    """Load and validate a leaderboard YAML configuration."""
    if not config_path.exists():
        raise FileNotFoundError(f"Leaderboard config not found: {config_path}")

    raw = yaml.safe_load(config_path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError(f"Leaderboard config must be a YAML mapping: {config_path}")

    sort_by = str(raw.get("sort_by", "micro_f1"))
    if sort_by not in HIGHER_IS_BETTER_METRICS:
        supported = ", ".join(sorted(HIGHER_IS_BETTER_METRICS))
        raise ValueError(f"Unsupported sort_by metric '{sort_by}'. Supported: {supported}")

    strict_protocol = raw.get("strict_protocol", False)
    if not isinstance(strict_protocol, bool):
        raise ValueError("strict_protocol must be a boolean.")

    raw_entries = raw.get("entries")
    if not isinstance(raw_entries, list) or not raw_entries:
        raise ValueError("Leaderboard config must define a non-empty 'entries' list.")

    entries: list[LeaderboardRunSpec] = []
    seen_names: set[str] = set()
    for idx, item in enumerate(raw_entries):
        if not isinstance(item, dict):
            raise ValueError(f"Entry at index {idx} must be a mapping.")
        name = str(item.get("name", "")).strip()
        if not name:
            raise ValueError(f"Entry at index {idx} is missing a non-empty 'name'.")
        if name in seen_names:
            raise ValueError(f"Duplicate entry name in leaderboard config: '{name}'")
        seen_names.add(name)

        run_dir_raw = item.get("run_dir")
        if not run_dir_raw:
            raise ValueError(f"Entry '{name}' is missing 'run_dir'.")

        benchmark_raw = item.get("benchmark")
        benchmark = str(benchmark_raw).strip() if benchmark_raw is not None else None
        if benchmark == "":
            benchmark = None

        notes = str(item.get("notes", "")).strip()
        entries.append(
            LeaderboardRunSpec(
                name=name,
                run_dir=Path(str(run_dir_raw)),
                benchmark=benchmark,
                notes=notes,
            )
        )

    return LeaderboardConfig(
        entries=tuple(entries),
        output_dir=Path(str(raw.get("output_dir", "artifacts/runs/leaderboard"))),
        sort_by=sort_by,
        strict_protocol=strict_protocol,
    )


def _format_threshold_rule(threshold_cfg: dict[str, Any]) -> str:
    """Format validation-only threshold rule concisely."""
    method = str(threshold_cfg.get("method", "unknown"))
    if method == "quantile":
        return f"quantile={threshold_cfg.get('quantile')}"
    if method == "mean_std":
        return f"mean_std={threshold_cfg.get('std_multiplier')}"
    if method == "target_far":
        return f"target_far={threshold_cfg.get('target_far')}"
    return method


def _extract_excluded_channels(summary: dict[str, Any]) -> tuple[str, ...] | None:
    """Extract sorted excluded channel IDs, or None when metadata was omitted."""
    dataset = summary.get("dataset", {})
    config = summary.get("config", {})
    raw: Any = None
    if isinstance(dataset, dict) and dataset.get("excluded_channels") is not None:
        raw = dataset.get("excluded_channels")
    elif isinstance(config, dict) and config.get("exclude_channels") is not None:
        raw = config.get("exclude_channels")
    if raw is None:
        return None
    if not isinstance(raw, list):
        return None
    return tuple(sorted(str(ch) for ch in raw))


def _optional_float(
    mapping: dict[str, Any],
    key: str,
    default: float | None = 0.0,
) -> float | None:
    """Read a float from mapping, returning default when missing or explicitly null."""
    val = mapping.get(key)
    if val is None:
        return default
    return float(val)


def _count_channel_diagnostics(summary: dict[str, Any]) -> tuple[int, int]:
    """Count channels with zero detected events and channels with FAR >= 0.90."""
    channels = summary.get("channels", [])
    if not isinstance(channels, list):
        return 0, 0

    zero_det = 0
    high_far = 0
    for ch in channels:
        if not isinstance(ch, dict):
            continue
        ev = ch.get("evaluation", {})
        if not isinstance(ev, dict):
            continue
        total_events = int(ev.get("total_events") or 0)
        detected_events = int(ev.get("detected_events") or 0)
        if total_events > 0 and detected_events == 0:
            zero_det += 1
        far = _optional_float(ev, "false_alarm_rate", None)
        if far is not None and far >= 0.90:
            high_far += 1
    return zero_det, high_far


def load_run_summary_record(spec: LeaderboardRunSpec) -> dict[str, Any]:
    """Load one run_summary.json and extract normalized metrics and protocol metadata."""
    summary_path = spec.run_dir / "run_summary.json"
    if not summary_path.exists():
        raise FileNotFoundError(f"Missing run_summary.json for '{spec.name}': {summary_path}")

    summary = json.loads(summary_path.read_text(encoding="utf-8"))
    if not isinstance(summary, dict):
        raise ValueError(f"Invalid run_summary.json object for '{spec.name}': {summary_path}")

    config = summary.get("config", {})
    dataset = summary.get("dataset", {})
    agg = summary.get("aggregate_metrics", {})
    micro = agg.get("micro", {})
    macro = agg.get("macro", {})
    model_params = config.get("model_params", {}) if isinstance(config.get("model_params"), dict) else {}
    threshold_cfg = config.get("threshold", {}) if isinstance(config.get("threshold"), dict) else {}

    subset = dataset.get("subset") or config.get("subset") or "unknown"
    benchmark = spec.benchmark or str(subset)
    excluded_channels = _extract_excluded_channels(summary)
    channel_ids = tuple(sorted(str(ch) for ch in dataset.get("channel_ids", [])))
    zero_det_channels, high_far_channels = _count_channel_diagnostics(summary)

    return {
        "name": spec.name,
        "benchmark": benchmark,
        "subset": str(subset),
        "dataset_name": str(config.get("dataset_name", "unknown")),
        "model_type": str(config.get("model_type", "unknown")),
        "run_dir": spec.run_dir.as_posix(),
        "notes": spec.notes,
        "n_channels": int(agg.get("n_channels") or dataset.get("n_channels_loaded") or 0),
        "channel_ids": list(channel_ids),
        "excluded_channels": list(excluded_channels) if excluded_channels is not None else None,
        "total_timesteps": int(agg.get("total_timesteps") or 0),
        "total_events": int(micro.get("total_events") or 0),
        "detected_events": int(micro.get("detected_events") or 0),
        "val_fraction": config.get("val_fraction"),
        "window_length": config.get("window_length"),
        "stride": config.get("stride"),
        "label_rule": config.get("label_rule"),
        "threshold_method": threshold_cfg.get("method"),
        "threshold_rule": _format_threshold_rule(threshold_cfg),
        "time_agg": model_params.get("time_agg"),
        "channel_agg": model_params.get("channel_agg"),
        "seed": config.get("seed"),
        "micro_precision": _optional_float(micro, "precision", 0.0),
        "micro_recall": _optional_float(micro, "recall", 0.0),
        "micro_f1": _optional_float(micro, "f1", 0.0),
        "micro_far": _optional_float(micro, "false_alarm_rate", 0.0),
        "micro_fa_per_1k_steps": _optional_float(micro, "false_alarms_per_1k_steps", 0.0),
        "micro_event_recall": _optional_float(micro, "event_recall", 0.0),
        "micro_event_precision": _optional_float(micro, "event_precision", 0.0),
        "micro_fa_events_per_1k_steps": _optional_float(micro, "false_alarm_events_per_1k_steps", 0.0),
        "micro_mean_detection_delay": _optional_float(micro, "mean_detection_delay", None),
        "macro_precision": _optional_float(macro, "precision", 0.0),
        "macro_recall": _optional_float(macro, "recall", 0.0),
        "macro_f1": _optional_float(macro, "f1", 0.0),
        "macro_far": _optional_float(macro, "false_alarm_rate", 0.0),
        "macro_event_recall": _optional_float(macro, "event_recall", 0.0),
        "zero_detection_channels": zero_det_channels,
        "high_far_channels": high_far_channels,
        "protocol_compatible": True,
        "protocol_mismatches": [],
        "protocol_warnings": [],
    }


def _compare_records_against_reference(
    reference: dict[str, Any],
    candidate: dict[str, Any],
) -> tuple[list[str], list[str]]:
    """Compare one run record against its benchmark reference.

    Returns ``(mismatches, warnings)`` where ``warnings`` captures omitted/unknown
    metadata that cannot confirm or refute a mismatch.
    """
    mismatches: list[str] = []
    warnings: list[str] = []
    ref_name = reference["name"]

    if candidate["dataset_name"] != reference["dataset_name"]:
        mismatches.append(
            f"dataset_name={candidate['dataset_name']} != {reference['dataset_name']} ({ref_name})"
        )
    if candidate["subset"] != reference["subset"]:
        mismatches.append(f"subset={candidate['subset']} != {reference['subset']} ({ref_name})")

    if candidate["n_channels"] != reference["n_channels"]:
        mismatches.append(
            f"n_channels={candidate['n_channels']} != {reference['n_channels']} ({ref_name})"
        )
    elif candidate["channel_ids"] != reference["channel_ids"]:
        mismatches.append(f"channel_ids differ from {ref_name}")

    cand_excl = candidate["excluded_channels"]
    ref_excl = reference["excluded_channels"]
    if cand_excl is not None and ref_excl is not None:
        if cand_excl != ref_excl:
            mismatches.append(f"excluded_channels={cand_excl} != {ref_excl} ({ref_name})")
    elif cand_excl is None and ref_excl is None:
        warnings.append("excluded_channels=unknown (omitted in metadata)")
    elif cand_excl is None:
        warnings.append(
            f"excluded_channels=unknown (omitted in metadata; {ref_name} records {ref_excl})"
        )
    else:
        warnings.append(
            f"excluded_channels={cand_excl} vs unknown in {ref_name} (omitted in metadata)"
        )

    for key in ("val_fraction", "window_length", "stride", "label_rule", "threshold_rule", "seed"):
        if candidate[key] != reference[key]:
            mismatches.append(f"{key}={candidate[key]} != {reference[key]} ({ref_name})")

    for agg_key in ("time_agg", "channel_agg"):
        ref_val = reference[agg_key]
        cand_val = candidate[agg_key]
        if ref_val is not None and cand_val is not None and cand_val != ref_val:
            mismatches.append(f"{agg_key}={cand_val} != {ref_val} ({ref_name})")

    return mismatches, warnings


def validate_protocol_compatibility(records: list[dict[str, Any]]) -> dict[str, Any]:
    """Validate protocol compatibility within each benchmark group."""
    groups: dict[str, list[dict[str, Any]]] = {}
    for record in records:
        groups.setdefault(record["benchmark"], []).append(record)

    group_reports: dict[str, dict[str, Any]] = {}
    all_compatible = True

    for benchmark, group_records in groups.items():
        reference = group_records[0]
        group_mismatches: list[dict[str, Any]] = []
        group_warnings: list[dict[str, Any]] = []
        for record in group_records:
            mismatches, warnings = _compare_records_against_reference(reference, record)
            record["protocol_mismatches"] = mismatches
            record["protocol_warnings"] = warnings
            record["protocol_compatible"] = len(mismatches) == 0
            if mismatches:
                all_compatible = False
                group_mismatches.append({"name": record["name"], "mismatches": mismatches})
            if warnings:
                group_warnings.append({"name": record["name"], "warnings": warnings})

        group_reports[benchmark] = {
            "reference_run": reference["name"],
            "n_runs": len(group_records),
            "compatible": len(group_mismatches) == 0,
            "mismatches": group_mismatches,
            "warnings": group_warnings,
        }

    return {"all_compatible": all_compatible, "groups": group_reports}


def _sort_key_for_record(record: dict[str, Any], sort_by: str) -> tuple[Any, ...]:
    """Build deterministic sort key placing missing/NaN metrics last."""
    higher_is_better = HIGHER_IS_BETTER_METRICS[sort_by]
    raw_val = record.get(sort_by)
    if raw_val is None or (isinstance(raw_val, float) and math.isnan(raw_val)):
        return (1, 0.0, record["name"])
    numeric = float(raw_val)
    return (0, -numeric if higher_is_better else numeric, record["name"])


def _format_optional_float(value: float | None, precision: int = 3) -> str:
    """Format a float or return 'N/A' when missing."""
    if value is None:
        return "N/A"
    return f"{value:.{precision}f}"


def _build_markdown_leaderboard(
    ranked_records: list[dict[str, Any]],
    protocol_report: dict[str, Any],
    sort_by: str,
) -> str:
    """Render deterministic Markdown leaderboard grouped by benchmark."""
    lines = [
        "# SatGuard — Experiment Results Leaderboard",
        "",
        f"Sorted within each benchmark by `{sort_by}` "
        f"({'descending' if HIGHER_IS_BETTER_METRICS[sort_by] else 'ascending'}).",
        "",
    ]

    benchmarks: list[str] = []
    for record in ranked_records:
        if record["benchmark"] not in benchmarks:
            benchmarks.append(record["benchmark"])

    for benchmark in benchmarks:
        group = [r for r in ranked_records if r["benchmark"] == benchmark]
        ref_name = protocol_report["groups"][benchmark]["reference_run"]
        ref = next(r for r in group if r["name"] == ref_name)
        ref_excl = ref["excluded_channels"]
        if ref_excl is None:
            excluded = "unknown"
        elif ref_excl:
            excluded = ", ".join(ref_excl)
        else:
            excluded = "none"
        lines.extend(
            [
                f"## {benchmark} ({ref['n_channels']} channels, {ref['total_timesteps']:,} timesteps, "
                f"{ref['total_events']} events; excluded: `{excluded}`)",
                "",
                "| Rank | Run | Model | Agg | P | R | F1 | FAR | FA ev/1k | Event recall | Mean delay | Zero-det | FAR>=0.90 | Protocol |",
                "|---:|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|",
            ]
        )
        for row in group:
            agg_str = str(row["time_agg"]) if row["time_agg"] is not None else "N/A"
            ev_str = f"{row['micro_event_recall']:.3f} ({row['detected_events']}/{row['total_events']})"
            proto_str = "OK" if row["protocol_compatible"] else "MISMATCH"
            lines.append(
                f"| {row['rank']} | `{row['name']}` | `{row['model_type']}` | `{agg_str}` | "
                f"{row['micro_precision']:.3f} | {row['micro_recall']:.3f} | {row['micro_f1']:.3f} | "
                f"{row['micro_far']:.3f} | {row['micro_fa_events_per_1k_steps']:.3f} | {ev_str} | "
                f"{_format_optional_float(row['micro_mean_detection_delay'], 1)} | "
                f"{row['zero_detection_channels']}/{row['n_channels']} | "
                f"{row['high_far_channels']}/{row['n_channels']} | {proto_str} |"
            )
        lines.append("")

    lines.extend(["## Protocol Compatibility & Mismatches", ""])
    for benchmark in benchmarks:
        grp = protocol_report["groups"][benchmark]
        if grp["compatible"]:
            lines.append(
                f"- **{benchmark}** (reference `{grp['reference_run']}`): "
                f"all {grp['n_runs']} runs share compatible split, windowing, threshold, and channel settings."
            )
        else:
            lines.append(
                f"- **{benchmark}** (reference `{grp['reference_run']}`): protocol mismatches detected:"
            )
            for item in grp["mismatches"]:
                joined = "; ".join(item["mismatches"])
                lines.append(f"  - `{item['name']}`: {joined}")
        for item in grp.get("warnings", []):
            joined = "; ".join(item["warnings"])
            lines.append(f"  - Warning (`{item['name']}`): {joined}")
    lines.append("")
    return "\n".join(lines)


def _write_csv(path: Path, records: list[dict[str, Any]]) -> None:
    """Write deterministic CSV leaderboard."""
    fieldnames = [
        "benchmark",
        "rank",
        "name",
        "model_type",
        "n_channels",
        "total_timesteps",
        "total_events",
        "detected_events",
        "excluded_channels",
        "val_fraction",
        "window_length",
        "stride",
        "label_rule",
        "threshold_rule",
        "time_agg",
        "channel_agg",
        "seed",
        "micro_precision",
        "micro_recall",
        "micro_f1",
        "micro_far",
        "micro_fa_per_1k_steps",
        "micro_event_recall",
        "micro_event_precision",
        "micro_fa_events_per_1k_steps",
        "micro_mean_detection_delay",
        "macro_precision",
        "macro_recall",
        "macro_f1",
        "macro_far",
        "macro_event_recall",
        "zero_detection_channels",
        "high_far_channels",
        "protocol_compatible",
        "protocol_mismatches",
        "protocol_warnings",
        "run_dir",
        "notes",
    ]
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for record in records:
            row = {key: record.get(key) for key in fieldnames}
            excl = record["excluded_channels"]
            row["excluded_channels"] = ",".join(excl) if excl is not None else "unknown"
            row["protocol_mismatches"] = "; ".join(record["protocol_mismatches"])
            row["protocol_warnings"] = "; ".join(record["protocol_warnings"])
            writer.writerow(row)


def build_leaderboard(cfg: LeaderboardConfig) -> dict[str, Any]:
    """Aggregate run summaries, check protocol compatibility, and write leaderboard files."""
    records = [load_run_summary_record(spec) for spec in cfg.entries]
    protocol_report = validate_protocol_compatibility(records)

    if cfg.strict_protocol and not protocol_report["all_compatible"]:
        mismatch_names = [
            f"{m['name']} ({'; '.join(m['mismatches'])})"
            for grp in protocol_report["groups"].values()
            for m in grp["mismatches"]
        ]
        raise ValueError("Strict protocol check failed: " + " | ".join(mismatch_names))

    benchmark_order: list[str] = []
    for record in records:
        if record["benchmark"] not in benchmark_order:
            benchmark_order.append(record["benchmark"])

    ranked_records: list[dict[str, Any]] = []
    for benchmark in benchmark_order:
        group = [r for r in records if r["benchmark"] == benchmark]
        group.sort(key=lambda r: _sort_key_for_record(r, cfg.sort_by))
        for idx, record in enumerate(group, start=1):
            record["rank"] = idx
            ranked_records.append(record)

    payload = {
        "sort_by": cfg.sort_by,
        "strict_protocol": cfg.strict_protocol,
        "protocol_compatibility": protocol_report,
        "entries": ranked_records,
    }

    out_dir = cfg.output_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "leaderboard.json").write_text(
        json.dumps(payload, indent=2) + "\n",
        encoding="utf-8",
    )
    _write_csv(out_dir / "leaderboard.csv", ranked_records)
    (out_dir / "leaderboard.md").write_text(
        _build_markdown_leaderboard(ranked_records, protocol_report, cfg.sort_by),
        encoding="utf-8",
    )
    return payload


def main(argv: list[str] | None = None) -> int:
    """CLI entry point for building the SatGuard experiment leaderboard."""
    parser = argparse.ArgumentParser(
        description="Aggregate saved SatGuard run_summary.json files into a deterministic leaderboard."
    )
    parser.add_argument(
        "--config",
        type=Path,
        default=Path("configs/leaderboard.yaml"),
        help="Path to leaderboard YAML config.",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Optional override for leaderboard output directory.",
    )
    args = parser.parse_args(argv)

    cfg = load_leaderboard_config(args.config)
    if args.output_dir is not None:
        cfg = LeaderboardConfig(
            entries=cfg.entries,
            output_dir=args.output_dir,
            sort_by=cfg.sort_by,
            strict_protocol=cfg.strict_protocol,
        )

    payload = build_leaderboard(cfg)
    for row in payload["entries"]:
        status = "OK" if row["protocol_compatible"] else "MISMATCH"
        print(
            f"[{row['benchmark']} #{row['rank']}] {row['name']} ({row['model_type']}): "
            f"F1={row['micro_f1']:.3f}, FAR={row['micro_far']:.3f}, "
            f"ev_recall={row['micro_event_recall']:.3f}, protocol={status}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
