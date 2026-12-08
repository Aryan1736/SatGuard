"""Tests for Feature 3 M1 (feature-subset) and M2 (channel_agg) ablation runner."""

from __future__ import annotations

import csv
import json
from pathlib import Path

import numpy as np
import pytest

from satguard.training.ablation import (
    AblationVariant,
    build_variant_experiment_config,
    load_ablation_config,
    run_ablation_suite,
    slice_channel_features,
)
from satguard.training.experiment import generate_synthetic_channels


def test_ablation_variant_validation_and_rejects_isolation_forest() -> None:
    """Variant validation rejects invalid feature_indices, channel_agg, and unsupported models."""
    with pytest.raises(ValueError, match="not supported"):
        AblationVariant(
            name="bad_if",
            ablation_type="m2_channel_agg",
            model_type="isolation_forest",
            channel_agg="max",
        )
    with pytest.raises(ValueError, match="non-negative"):
        AblationVariant(
            name="bad_idx",
            ablation_type="m1_feature_subset",
            model_type="robust_zscore",
            feature_indices=(-1,),
        )
    with pytest.raises(ValueError, match="Duplicate"):
        AblationVariant(
            name="dup_idx",
            ablation_type="m1_feature_subset",
            model_type="robust_zscore",
            feature_indices=(0, 0),
        )
    with pytest.raises(ValueError, match="channel_agg"):
        AblationVariant(
            name="bad_agg",
            ablation_type="m2_channel_agg",
            model_type="ewma",
            channel_agg="median",
        )


def test_repo_multichannel_ablation_yaml_loads_and_preserves_protocol() -> None:
    """configs/multichannel_ablation.yaml loads cleanly and preserves EXPERIMENTS.md protocol."""
    cfg_path = Path("configs/multichannel_ablation.yaml")
    _, _, _, variants = load_ablation_config(cfg_path)
    assert len(variants) == 16

    for variant in variants:
        exp_cfg = build_variant_experiment_config(variant)
        assert exp_cfg.val_fraction == pytest.approx(0.2)
        assert exp_cfg.window_length == 100
        assert exp_cfg.stride == 10
        assert exp_cfg.threshold.method == "quantile"
        assert exp_cfg.threshold.quantile == pytest.approx(0.99)
        assert exp_cfg.seed == 42
        if exp_cfg.subset == "SMAP":
            assert "D-12" in exp_cfg.exclude_channels
        elif exp_cfg.subset == "MSL":
            assert "T-9" in exp_cfg.exclude_channels


def test_load_ablation_config_rejects_path_traversal(tmp_path: Path) -> None:
    """load_ablation_config rejects paths that escape allowed_root."""
    allowed = tmp_path / "allowed"
    allowed.mkdir()
    outside = tmp_path / "outside.yaml"
    outside.write_text("variants: []\n", encoding="utf-8")

    with pytest.raises(ValueError, match="escapes allowed root"):
        load_ablation_config(Path("..") / "outside.yaml", allowed_root=allowed)


def test_slice_channel_features_preserves_2d_shape_and_validates_bounds() -> None:
    """Slicing feature_0 produces (T, 1) arrays without mutating original channels."""
    channels = generate_synthetic_channels(
        seed=42,
        n_channels=1,
        train_length=120,
        test_length=120,
        n_features=5,
    )
    sliced = slice_channel_features(channels, (0,))
    assert len(sliced) == 1
    assert sliced[0].train.shape == (120, 1)
    assert sliced[0].test.shape == (120, 1)
    assert np.array_equal(sliced[0].train[:, 0], channels[0].train[:, 0])
    assert channels[0].train.shape == (120, 5)

    with pytest.raises(ValueError, match="insufficient"):
        slice_channel_features(channels, (5,))


def test_run_ablation_suite_m1_and_m2_on_synthetic_channels(tmp_path: Path) -> None:
    """End-to-end M1 (feature_0-only) and M2 (channel_agg='max') recording on synthetic data."""
    channels = generate_synthetic_channels(
        seed=42,
        n_channels=2,
        train_length=200,
        test_length=200,
        n_features=5,
    )
    variants = [
        AblationVariant(
            name="e1_all_mean",
            ablation_type="baseline",
            model_type="robust_zscore",
            subset="SYNTHETIC",
            feature_indices=None,
            channel_agg="mean",
            model_params={"rolling_window": 10, "time_agg": "max"},
            window_length=40,
            stride=10,
            quantile=0.95,
        ),
        AblationVariant(
            name="e1_f0_mean",
            ablation_type="m1_feature_subset",
            model_type="robust_zscore",
            subset="SYNTHETIC",
            feature_indices=(0,),
            channel_agg="mean",
            model_params={"rolling_window": 10, "time_agg": "max"},
            window_length=40,
            stride=10,
            quantile=0.95,
        ),
        AblationVariant(
            name="e1_all_max",
            ablation_type="m2_channel_agg",
            model_type="robust_zscore",
            subset="SYNTHETIC",
            feature_indices=None,
            channel_agg="max",
            model_params={"rolling_window": 10, "time_agg": "max"},
            window_length=40,
            stride=10,
            quantile=0.95,
        ),
        AblationVariant(
            name="ewma_f0_mean",
            ablation_type="m1_feature_subset",
            model_type="ewma",
            subset="SYNTHETIC",
            feature_indices=(0,),
            channel_agg="mean",
            model_params={"alpha": 0.2, "time_agg": "max"},
            window_length=40,
            stride=10,
            quantile=0.95,
        ),
    ]

    summary = run_ablation_suite(
        variants=variants,
        output_root=tmp_path,
        channels_by_subset={"SYNTHETIC": channels},
    )

    assert summary["n_variants"] == 4
    rows = summary["variants"]
    assert rows[0]["n_selected_features"] == 5
    assert rows[1]["n_selected_features"] == 1
    assert rows[2]["channel_agg"] == "max"
    assert rows[3]["channel_agg_target"] == "per_feature_causal_ewma_residual"

    # Verify persisted scaler has n_features=1 for M1 and n_features=5 for M2
    f0_scaler = json.loads(
        (tmp_path / "e1_f0_mean" / "artifacts" / channels[0].channel_id / "scaler.json").read_text(
            encoding="utf-8"
        )
    )
    assert f0_scaler["n_features"] == 1

    all_max_summary = json.loads(
        (tmp_path / "e1_all_max" / "run_summary.json").read_text(encoding="utf-8")
    )
    assert all_max_summary["config"]["model_params"]["channel_agg"] == "max"
    assert all_max_summary["dataset"]["ablation"]["single_feature_channel_agg_noop"] is False

    # Verify summary files exist and match row count
    assert (tmp_path / "ablation_summary.json").is_file()
    assert (tmp_path / "ablation_summary.md").is_file()
    with (tmp_path / "ablation_summary.csv").open("r", encoding="utf-8") as fh:
        csv_rows = list(csv.DictReader(fh))
    assert len(csv_rows) == 4
