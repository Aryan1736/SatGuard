"""Tests for manifest subset selection, channel exclusions, and MSL experiment configs."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

from satguard.training.experiment import load_experiment_config, load_manifest_channels


def _write_synthetic_manifest_dataset(root: Path) -> Path:
    """Create a minimal synthetic SMAP/MSL dataset and manifest for subset tests."""
    (root / "train").mkdir(parents=True, exist_ok=True)
    (root / "test").mkdir(parents=True, exist_ok=True)

    for cid, n_feat in [("A-1", 4), ("C-1", 6), ("T-9", 6)]:
        np.save(root / "train" / f"{cid}.npy", np.zeros((200, n_feat), dtype=np.float64))
        np.save(root / "test" / f"{cid}.npy", np.zeros((200, n_feat), dtype=np.float64))

    (root / "labeled_anomalies.csv").write_text(
        "\n".join(
            [
                "chan_id,spacecraft,anomaly_sequences,class,num_values",
                'A-1,SMAP,"[[10, 20]]",[point],200',
                'C-1,MSL,"[[30, 40]]",[contextual],200',
                'T-9,MSL,"[[50, 60]]",[point],200',
            ]
        )
        + "\n",
        encoding="utf-8",
    )

    manifest = {
        "manifest_version": "1.0",
        "subset_policy": "smap_53",
        "channels": [
            {
                "channel_id": "A-1",
                "included": True,
                "notes": "spacecraft=SMAP; train_samples=200, test_samples=200, features=4",
            },
            {
                "channel_id": "C-1",
                "included": False,
                "notes": "spacecraft=MSL; train_samples=200, test_samples=200, features=6; Excluded from smap_53 subset: spacecraft=MSL (kept as a separate analysis group).",
            },
            {
                "channel_id": "T-9",
                "included": False,
                "notes": "spacecraft=MSL; train_samples=200, test_samples=200, features=6; Excluded from smap_53 subset: spacecraft=MSL (kept as a separate analysis group).",
            },
            {
                "channel_id": "BAD-MSL",
                "included": False,
                "notes": "spacecraft=MSL; Excluded due to validation error(s): missing_labels",
            },
        ],
    }
    manifest_path = root / "manifest.json"
    manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
    return manifest_path


def test_load_manifest_channels_supports_smap_msl_and_exclusions(tmp_path: Path) -> None:
    manifest_path = _write_synthetic_manifest_dataset(tmp_path)

    smap_channels, smap_meta = load_manifest_channels(tmp_path, manifest_path, subset="SMAP")
    assert [c.channel_id for c in smap_channels] == ["A-1"]
    assert smap_meta["subset"] == "SMAP"

    msl_all, _ = load_manifest_channels(tmp_path, manifest_path, subset="MSL")
    assert [c.channel_id for c in msl_all] == ["C-1", "T-9"]
    assert all(c.spacecraft == "MSL" for c in msl_all)

    msl_filtered, msl_meta = load_manifest_channels(
        tmp_path,
        manifest_path,
        subset="MSL",
        exclude_channels=("T-9",),
    )
    assert [c.channel_id for c in msl_filtered] == ["C-1"]
    assert msl_meta["excluded_channels"] == ["T-9"]
    assert msl_meta["n_channels_loaded"] == 1

    with pytest.raises(ValueError, match="Unsupported subset"):
        load_manifest_channels(tmp_path, manifest_path, subset="UNKNOWN")


@pytest.mark.parametrize(
    ("cfg_path", "expected_model"),
    [
        ("configs/msl_baseline.yaml", "robust_zscore"),
        ("configs/msl_isolation_forest.yaml", "isolation_forest"),
        ("configs/msl_autoencoder.yaml", "reconstruction_autoencoder"),
        ("configs/msl_ewma.yaml", "ewma"),
    ],
)
def test_msl_configs_match_shared_protocol(cfg_path: str, expected_model: str) -> None:
    cfg = load_experiment_config(Path(cfg_path))
    assert cfg.subset == "MSL"
    assert cfg.exclude_channels == ("T-9",)
    assert cfg.model_type == expected_model
    assert cfg.val_fraction == pytest.approx(0.2)
    assert cfg.window_length == 100
    assert cfg.stride == 10
    assert cfg.label_rule == "overlap_any"
    assert cfg.seed == 42
    assert cfg.threshold.method == "quantile"
    assert cfg.threshold.quantile == pytest.approx(0.99)
