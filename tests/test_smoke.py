"""Smoke tests for verifying the SatGuard project setup and core dependencies."""

import importlib

import satguard


def test_package_importable() -> None:
    assert isinstance(satguard.__version__, str)
    assert satguard.__version__ != ""


def test_core_dependencies_importable() -> None:
    for module_name in ("numpy", "pandas", "sklearn", "yaml"):
        module = importlib.import_module(module_name)
        assert module is not None
