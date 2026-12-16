import json

import numpy as np
import pandas as pd
import pytest

from conftest import load
from test_summary import DELHI, NOW, frame
from aqifyme import data, details


@pytest.fixture
def patch(monkeypatch):
    def _patch(hourly=None, city_rows=None, wx="om_wx_delhi.json"):
        monkeypatch.setattr(data, "fetch_hourly", lambda lat, lon, tz: hourly if hourly is not None else frame("om_aq_delhi.json"))
        monkeypatch.setattr(data, "fetch_weather", lambda lat, lon, tz: load(wx))
        monkeypatch.setattr(data, "fetch_pollen", lambda lat, lon, tz: {"grass_pollen": 12.0, "birch_pollen": 3.0})
        monkeypatch.setattr(data, "station_reading", lambda lat, lon: None)
        monkeypatch.setattr(data, "fetch_city_current", lambda city: city_rows if city_rows is not None else pd.DataFrame())
    return _patch


KEYS = {"times", "now_index", "aqi", "aqi_other", "pollutants", "aqi_profile", "sub_indices", "health",
        "hourly_stats", "daily_table", "weather", "pollen", "categories", "texts"}


def test_details_shape_and_json_safe(patch):
    patch()
    out = details.build_details(*DELHI, "cpcb", now=NOW)
    assert KEYS <= set(out)
    json.dumps(out, allow_nan=False)
    assert len(out["times"]) == 121
    assert out["times"][out["now_index"]] == "2026-12-16T22:00"
    assert len(out["aqi"]) == 121 and len(out["pollutants"]["pm2_5"]["values"]) == 121
    assert set(out["health"]) >= {"impact", "mask", "outdoor", "purifier", "windows"}
    assert out["pollutants"]["pm2_5"]["text"]["tips"]
    assert out["sub_indices"] == sorted(out["sub_indices"], key=lambda r: -r["value"])
    assert out["pollen"][0]["name"] == "Grass"


def test_pollutant_stats_match_frame(patch):
    patch()
    out = details.build_details(*DELHI, "cpcb", now=NOW)
    f = frame("om_aq_delhi.json")
    past = f[f.index <= NOW]["pm2_5"]
    fut = f[f.index > NOW]["pm2_5"].head(24)
    s = out["pollutants"]["pm2_5"]["stats"]
    assert s["avg24"] == round(past.tail(24).mean(), 1)
    assert s["peak72"] == round(past.tail(72).max(), 1)
    assert s["peak72_time"] == past.tail(72).idxmax().strftime("%Y-%m-%dT%H:%M")
    assert s["peak_next24"] == round(fut.max(), 1)


def test_profile_worst_best(patch):
    patch()
    out = details.build_details(*DELHI, "cpcb", now=NOW)
    f = frame("om_aq_delhi.json")
    past = f[f.index <= NOW]["pm2_5"]
    prof = past.groupby(past.index.hour).mean()
    p = out["pollutants"]["pm2_5"]["profile"]
    assert len(p["hours"]) == 24
    assert p["worst"] == int(prof.idxmax()) and p["best"] == int(prof.idxmin())


def test_ranking_curated_city(patch):
    rows = pd.DataFrame([{"location": "A", "pm2_5": 300.0}, {"location": "B", "pm2_5": 200.0},
                         {"location": "C", "pm2_5": 200.0}])
    patch(city_rows=rows)
    out = details.build_details(*DELHI, "cpcb", city="Delhi NCR", locality="B", now=NOW)
    r = out["pollutants"]["pm2_5"]["ranking"]
    assert r["rank"] == 2 and r["of"] == 3 and r["ties"] == 1
    assert [x["mine"] for x in r["rows"]] == [False, True, False]


def test_ranking_none_for_search(patch):
    patch()
    out = details.build_details(*DELHI, "cpcb", now=NOW)
    assert all(p["ranking"] is None for p in out["pollutants"].values())


def test_hourly_stats_poor_hours(patch):
    f = frame("om_aq_delhi.json")
    f["in_aqi"] = 100.0
    fut = f.index[(f.index > NOW)][:48]
    f.loc[fut[:5], "in_aqi"] = 250.0
    patch(hourly=f)
    out = details.build_details(*DELHI, "cpcb", now=NOW)
    assert out["hourly_stats"]["hours_poor_48"] == 5


def test_missing_pollutant_columns(patch):
    f = frame("om_aq_delhi.json")
    f["dust"] = np.nan
    patch(hourly=f)
    out = details.build_details(*DELHI, "cpcb", now=NOW)
    d = out["pollutants"]["dust"]
    assert all(v is None for v in d["values"]) and d["stats"]["now"] is None
    json.dumps(out, allow_nan=False)
