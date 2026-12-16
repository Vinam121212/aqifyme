import json
import sys
from pathlib import Path

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parent.parent
FIX = Path(__file__).parent / "fixtures"
OLD_APP = Path("/Users/vinam/Documents/Delhi-AQI-Dashboard")
sys.path.insert(0, str(ROOT))


def load(name):
    return json.loads((FIX / name).read_text())


def hourly_frame(payload):
    df = pd.DataFrame(payload["hourly"])
    df["time"] = pd.to_datetime(df["time"])
    return df.set_index("time")


@pytest.fixture
def old():
    """Import a module from the old Streamlit app (pure modules only)."""
    if not OLD_APP.exists():
        pytest.skip("old app not available")
    import importlib.util

    def _load(name):
        spec = importlib.util.spec_from_file_location(f"old_{name}", OLD_APP / f"{name}.py")
        mod = importlib.util.module_from_spec(spec)
        sys.path.insert(0, str(OLD_APP))
        try:
            spec.loader.exec_module(mod)
        finally:
            sys.path.remove(str(OLD_APP))
        return mod
    return _load
