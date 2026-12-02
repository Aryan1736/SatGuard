"""Tests for configuration-driven leaderboard aggregation and protocol validation."""

from __future__ import annotations

import csv
import json
from pathlib import Path

import pytest

from satguard.training.leaderboard import (
    LeaderboardConfig,
    LeaderboardRunSpec,
    build_leaderboard,
    load_leaderboard_config,
    main as leaderboard_main,
)


def _write_synthetic_run_summary(
    run_dir: Path,
    *,
    model_type: str = "robust_zscore",
    subset: str = "SMAP",
    dataset_name: str = "smap_msl",
    channel_ids: list[str] | None = None,
    excluded_channels: list[str] | None = None,
    val_fraction: float = 0.2,
    window_length: int = 100,
    stride: int = 10,
    label_rule: str = "overlap_any",
    threshold_cfg: dict | None = None,
    time_agg: str | None = "max",
    channel_agg: str | None = "mean",
    seed: int = 42,
    micro_f1: float = 0.25,
    micro_far: float = 0.20,
    event_recall: float = 0.60,
    mean_delay: float | None = 50.0,
    zero_det_first_channel: bool = False,
    high_far_first_channel: bool = False,
    omit_excluded_channels: bool = False,
    nullable_precision: bool = False,
) -> Path:
    """Create a synthetic run_summary.json under run_dir for testing."""
    run_dir.mkdir(parents=True, exist_ok=True)
    ch_ids = channel_ids or ["A-1", "A-2"]
    model_params: dict[str, object] = {}
    if time_agg is not None:
        model_params["time_agg"] = time_agg
    if channel_agg is not None:
        model_params["channel_agg"] = channel_agg

    channels_payload = []
    for idx, ch_id in enumerate(ch_ids):
        det = 0 if (idx == 0 and zero_det_first_channel) else 1
        far = 0.95 if (idx == 0 and high_far_first_channel) else micro_far
        channels_payload.append(
            {
                "channel_id": ch_id,
                "evaluation": {
                    "channel_id": ch_id,
                    "total_events": 1,
                    "detected_events": det,
                    "false_alarm_rate": far,
                },
            }
        )

    dataset_block: dict[str, object] = {
        "subset": subset,
        "n_channels_loaded": len(ch_ids),
        "channel_ids": ch_ids,
    }
    if not omit_excluded_channels:
        dataset_block["excluded_channels"] = excluded_channels or []

    summary = {
        "timestamp_utc": "2026-12-03T00:00:00+00:00",
        "config": {
            "model_type": model_type,
            "val_fraction": val_fraction,
            "window_length": window_length,
            "stride": stride,
            "label_rule": label_rule,
            "threshold": threshold_cfg
            or {"method": "quantile", "quantile": 0.99, "target_far": 0.01, "std_multiplier": 3.0},
            "seed": seed,
            "model_params": model_params,
            "dataset_name": dataset_name,
            "subset": subset,
        },
        "dataset": dataset_block,
        "aggregate_metrics": {
            "n_channels": len(ch_ids),
            "total_timesteps": 1000 * len(ch_ids),
            "micro": {
                "precision": None if nullable_precision else 0.20,
                "recall": 0.40,
                "f1": micro_f1,
                "false_alarm_rate": micro_far,
                "false_alarms_per_1k_steps": micro_far * 900.0,
                "total_events": len(ch_ids),
                "detected_events": len(ch_ids) - (1 if zero_det_first_channel else 0),
                "event_recall": event_recall,
                "event_precision": 0.25,
                "false_alarm_events_per_1k_steps": 0.50,
                "mean_detection_delay": mean_delay,
            },
            "macro": {
                "precision": 0.18,
                "recall": 0.42,
                "f1": micro_f1 - 0.05,
                "false_alarm_rate": micro_far,
                "event_recall": event_recall,
            },
        },
        "channels": channels_payload,
    }
    (run_dir / "run_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return run_dir


def test_build_leaderboard_aggregates_and_ranks_deterministically(tmp_path: Path) -> None:
    """Leaderboard ranks runs per benchmark and emits deterministic JSON/CSV/Markdown."""
    r1 = _write_synthetic_run_summary(
        tmp_path / "r1",
        model_type="robust_zscore",
        micro_f1=0.26,
        zero_det_first_channel=True,
    )
    r2 = _write_synthetic_run_summary(
        tmp_path / "r2",
        model_type="reconstruction_autoencoder",
        micro_f1=0.31,
        high_far_first_channel=True,
    )
    r3 = _write_synthetic_run_summary(
        tmp_path / "r3",
        subset="MSL",
        channel_ids=["M-1", "M-2"],
        micro_f1=0.22,
        mean_delay=None,
    )

    out1 = tmp_path / "out1"
    out2 = tmp_path / "out2"
    specs = (
        LeaderboardRunSpec(name="E1", run_dir=r1, benchmark="SMAP"),
        LeaderboardRunSpec(name="E3", run_dir=r2, benchmark="SMAP"),
        LeaderboardRunSpec(name="E1-MSL", run_dir=r3, benchmark="MSL"),
    )

    payload = build_leaderboard(LeaderboardConfig(entries=specs, output_dir=out1, sort_by="micro_f1"))
    build_leaderboard(LeaderboardConfig(entries=specs, output_dir=out2, sort_by="micro_f1"))

    smap_entries = [e for e in payload["entries"] if e["benchmark"] == "SMAP"]
    assert [e["name"] for e in smap_entries] == ["E3", "E1"]
    assert [e["rank"] for e in smap_entries] == [1, 2]
    assert smap_entries[0]["high_far_channels"] == 1
    assert smap_entries[1]["zero_detection_channels"] == 1
    assert payload["protocol_compatibility"]["all_compatible"] is True

    # Byte-for-byte determinism across runs
    for filename in ("leaderboard.json", "leaderboard.csv", "leaderboard.md"):
        assert (out1 / filename).read_text(encoding="utf-8") == (out2 / filename).read_text(
            encoding="utf-8"
        )

    with (out1 / "leaderboard.csv").open("r", encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    assert len(rows) == 3
    assert rows[0]["name"] == "E3"
    assert "N/A" in (out1 / "leaderboard.md").read_text(encoding="utf-8")


def test_build_leaderboard_detects_protocol_mismatches(tmp_path: Path) -> None:
    """Protocol validator flags channel/exclusion, windowing, threshold, and agg mismatches."""
    ref = _write_synthetic_run_summary(tmp_path / "ref", excluded_channels=["D-12"])
    mismatch_win = _write_synthetic_run_summary(
        tmp_path / "mismatch_win",
        excluded_channels=[],
        window_length=50,
        stride=5,
        threshold_cfg={"method": "mean_std", "std_multiplier": 3.0},
        time_agg="mean",
    )
    mismatch_ch = _write_synthetic_run_summary(
        tmp_path / "mismatch_ch",
        channel_ids=["A-1", "A-3"],
        excluded_channels=["D-12"],
    )

    cfg = LeaderboardConfig(
        entries=(
            LeaderboardRunSpec(name="Ref", run_dir=ref, benchmark="SMAP"),
            LeaderboardRunSpec(name="WinDiff", run_dir=mismatch_win, benchmark="SMAP"),
            LeaderboardRunSpec(name="ChDiff", run_dir=mismatch_ch, benchmark="SMAP"),
        ),
        output_dir=tmp_path / "out",
    )
    payload = build_leaderboard(cfg)
    assert payload["protocol_compatibility"]["all_compatible"] is False

    by_name = {row["name"]: row for row in payload["entries"]}
    assert by_name["Ref"]["protocol_compatible"] is True
    assert by_name["WinDiff"]["protocol_compatible"] is False
    win_msg = " | ".join(by_name["WinDiff"]["protocol_mismatches"])
    assert "excluded_channels" in win_msg
    assert "window_length=50 != 100" in win_msg
    assert "stride=5 != 10" in win_msg
    assert "threshold_rule=mean_std=3.0 != quantile=0.99" in win_msg
    assert "time_agg=mean != max" in win_msg

    assert by_name["ChDiff"]["protocol_compatible"] is False
    assert any("channel_ids differ" in m for m in by_name["ChDiff"]["protocol_mismatches"])

    strict_cfg = LeaderboardConfig(
        entries=cfg.entries,
        output_dir=tmp_path / "strict_out",
        strict_protocol=True,
    )
    with pytest.raises(ValueError, match="Strict protocol check failed"):
        build_leaderboard(strict_cfg)


def test_load_leaderboard_config_validation_errors(tmp_path: Path) -> None:
    """Invalid leaderboard configs raise clear FileNotFoundError or ValueError."""
    with pytest.raises(FileNotFoundError):
        load_leaderboard_config(tmp_path / "missing.yaml")

    bad_sort = tmp_path / "bad_sort.yaml"
    bad_sort.write_text(
        "sort_by: unknown_metric\nentries:\n  - name: E1\n    run_dir: artifacts/e1\n",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="Unsupported sort_by"):
        load_leaderboard_config(bad_sort)

    dup_name = tmp_path / "dup.yaml"
    dup_name.write_text(
        "entries:\n"
        "  - name: E1\n    run_dir: artifacts/a\n"
        "  - name: E1\n    run_dir: artifacts/b\n",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="Duplicate entry name"):
        load_leaderboard_config(dup_name)

    empty_entries = tmp_path / "empty.yaml"
    empty_entries.write_text("entries: []\n", encoding="utf-8")
    with pytest.raises(ValueError, match="non-empty 'entries'"):
        load_leaderboard_config(empty_entries)

    bad_strict = tmp_path / "bad_strict.yaml"
    bad_strict.write_text(
        "strict_protocol: 'yes'\nentries:\n  - name: E1\n    run_dir: artifacts/a\n",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="strict_protocol must be a boolean"):
        load_leaderboard_config(bad_strict)


def test_leaderboard_cli_main_and_missing_summary(tmp_path: Path) -> None:
    """CLI main runs end-to-end and missing run_summary.json raises FileNotFoundError."""
    r1 = _write_synthetic_run_summary(tmp_path / "r1", micro_f1=0.25)
    cfg_path = tmp_path / "leaderboard.yaml"
    cfg_path.write_text(
        f"entries:\n  - name: E1\n    run_dir: {r1.as_posix()}\n",
        encoding="utf-8",
    )
    out_dir = tmp_path / "cli_out"
    rc = leaderboard_main(["--config", str(cfg_path), "--output-dir", str(out_dir)])
    assert rc == 0
    assert (out_dir / "leaderboard.json").exists()
    assert (out_dir / "leaderboard.csv").exists()
    assert (out_dir / "leaderboard.md").exists()

    missing_cfg = LeaderboardConfig(
        entries=(LeaderboardRunSpec(name="Missing", run_dir=tmp_path / "does_not_exist"),),
        output_dir=tmp_path / "missing_out",
    )
    with pytest.raises(FileNotFoundError, match="Missing run_summary.json"):
        build_leaderboard(missing_cfg)


def test_omitted_excluded_channels_warns_without_false_mismatch(tmp_path: Path) -> None:
    """Omitted excluded_channels produces a protocol warning, not a confirmed mismatch."""
    r_omitted = _write_synthetic_run_summary(
        tmp_path / "r_omitted",
        channel_ids=["A-1", "A-2"],
        omit_excluded_channels=True,
        micro_f1=0.25,
    )
    r_recorded = _write_synthetic_run_summary(
        tmp_path / "r_recorded",
        channel_ids=["A-1", "A-2"],
        excluded_channels=["D-12"],
        micro_f1=0.30,
    )
    r_empty = _write_synthetic_run_summary(
        tmp_path / "r_empty",
        channel_ids=["A-1", "A-2"],
        excluded_channels=[],
        micro_f1=0.20,
    )

    # Same channel_ids with omitted vs recorded exclusion metadata -> compatible with warning
    payload = build_leaderboard(
        LeaderboardConfig(
            entries=(
                LeaderboardRunSpec(name="E1", run_dir=r_omitted, benchmark="SMAP"),
                LeaderboardRunSpec(name="E4", run_dir=r_recorded, benchmark="SMAP"),
            ),
            output_dir=tmp_path / "out_ok",
            strict_protocol=True,
        )
    )
    assert payload["protocol_compatibility"]["all_compatible"] is True
    by_name = {row["name"]: row for row in payload["entries"]}
    assert by_name["E1"]["excluded_channels"] is None
    assert by_name["E1"]["protocol_compatible"] is True
    assert any("omitted in metadata" in w for w in by_name["E1"]["protocol_warnings"])
    assert any("omitted in metadata" in w for w in by_name["E4"]["protocol_warnings"])

    # Reference header in Markdown uses E1 (reference), even though E4 ranks #1, and shows unknown
    md_text = (tmp_path / "out_ok" / "leaderboard.md").read_text(encoding="utf-8")
    assert "## SMAP (2 channels, 2,000 timesteps, 2 events; excluded: `unknown`)" in md_text
    assert "Warning (`E1`)" in md_text

    # Explicitly empty [] vs explicitly ['D-12'] -> confirmed mismatch
    mismatch_payload = build_leaderboard(
        LeaderboardConfig(
            entries=(
                LeaderboardRunSpec(name="EmptyExcl", run_dir=r_empty, benchmark="SMAP"),
                LeaderboardRunSpec(name="D12Excl", run_dir=r_recorded, benchmark="SMAP"),
            ),
            output_dir=tmp_path / "out_mismatch",
        )
    )
    assert mismatch_payload["protocol_compatibility"]["all_compatible"] is False
    by_m = {row["name"]: row for row in mismatch_payload["entries"]}
    assert by_m["D12Excl"]["protocol_compatible"] is False
    assert any("excluded_channels=['D-12'] != []" in m for m in by_m["D12Excl"]["protocol_mismatches"])


def test_time_agg_none_not_mismatch_and_rendered_na(tmp_path: Path) -> None:
    """time_agg=None (e.g., IsolationForest) is N/A in Markdown and not a mismatch."""
    r1 = _write_synthetic_run_summary(tmp_path / "r1", model_type="robust_zscore", time_agg="max")
    r2 = _write_synthetic_run_summary(
        tmp_path / "r2",
        model_type="isolation_forest",
        time_agg=None,
        channel_agg=None,
    )
    out_dir = tmp_path / "out"
    payload = build_leaderboard(
        LeaderboardConfig(
            entries=(
                LeaderboardRunSpec(name="E1", run_dir=r1, benchmark="SMAP"),
                LeaderboardRunSpec(name="E2", run_dir=r2, benchmark="SMAP"),
            ),
            output_dir=out_dir,
            strict_protocol=True,
        )
    )
    assert payload["protocol_compatibility"]["all_compatible"] is True
    md_text = (out_dir / "leaderboard.md").read_text(encoding="utf-8")
    assert "| `E2` | `isolation_forest` | `N/A` |" in md_text


def test_lower_is_better_ties_null_nan_and_nullable_metrics(tmp_path: Path) -> None:
    """Lower-is-better sorting breaks ties by name, puts None/NaN last, and handles null JSON."""
    r_b = _write_synthetic_run_summary(
        tmp_path / "r_b",
        mean_delay=10.0,
        nullable_precision=True,
    )
    r_a = _write_synthetic_run_summary(tmp_path / "r_a", mean_delay=10.0)
    r_null = _write_synthetic_run_summary(tmp_path / "r_null", mean_delay=None)
    r_nan = _write_synthetic_run_summary(tmp_path / "r_nan", mean_delay=float("nan"))

    payload = build_leaderboard(
        LeaderboardConfig(
            entries=(
                LeaderboardRunSpec(name="B", run_dir=r_b, benchmark="SMAP"),
                LeaderboardRunSpec(name="A", run_dir=r_a, benchmark="SMAP"),
                LeaderboardRunSpec(name="Z_null", run_dir=r_null, benchmark="SMAP"),
                LeaderboardRunSpec(name="M_nan", run_dir=r_nan, benchmark="SMAP"),
            ),
            output_dir=tmp_path / "out",
            sort_by="micro_mean_detection_delay",
        )
    )
    ordered = [row["name"] for row in payload["entries"]]
    assert ordered[:2] == ["A", "B"]
    assert set(ordered[2:]) == {"M_nan", "Z_null"}
    assert [row["rank"] for row in payload["entries"]] == [1, 2, 3, 4]
    by_name = {row["name"]: row for row in payload["entries"]}
    assert by_name["B"]["micro_precision"] == 0.0

