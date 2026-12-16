import json

import numpy as np
import pandas as pd
import pytest

from conftest import hourly_frame, load
from aqifyme import aqi, data, station, summary

DELHI = (28.6315, 77.2167, "Asia/Kolkata")
SYD = (-33.8688, 151.2093, "Australia/Sydney")
NOW = pd.Timestamp("2026-12-16 22:00")


def frame(name):
    return aqi.add_cpcb_aqi(hourly_frame(load(name)))


@pytest.fixture
def patch(monkeypatch):
    def _patch(aq="om_aq_delhi.json", wx="om_wx_delhi.json", stn=None, pollen=None, hourly=None):
        monkeypatch.setattr(data, "fetch_hourly", lambda lat, lon, tz: hourly if hourly is not None else frame(aq))
        monkeypatch.setattr(data, "fetch_weather", lambda lat, lon, tz: load(wx))
        monkeypatch.setattr(data, "fetch_pollen", lambda lat, lon, tz: pollen or {})
        monkeypatch.setattr(data, "station_reading", lambda lat, lon: stn)
    return _patch


def delhi_station():
    return station.parse_feed(load("waqi_feed_delhi.json")["data"], *DELHI[:2])


KEYS = {"place", "scale", "reading_time", "generated_at", "aqi", "category", "level_cpcb", "today", "outlook",
        "main_pollutant", "hourly", "daily", "pollutants", "cigarettes", "since_yesterday", "weather", "pollen",
        "sky", "station", "correction", "scale_categories"}


def test_shape_delhi_cpcb(patch):
    patch()
    out = summary.build_now(*DELHI, "cpcb", now=NOW)
    assert KEYS <= set(out)
    json.dumps(out, allow_nan=False)
    assert out["reading_time"] == "2026-12-16T22:00"
    assert len(out["hourly"]) == 25
    assert out["hourly"][0]["time"] == "2026-12-16T22:00"
    assert [p["key"] for p in out["pollutants"]] == summary.ALL_POLLUTANTS
    assert len(out["scale_categories"]) == 6 and out["scale_categories"][0]["description"]


def test_today_high_low(patch):
    patch()
    out = summary.build_now(*DELHI, "cpcb", now=NOW)
    f = frame("om_aq_delhi.json")
    today = f[f.index.date == NOW.date()]["in_aqi"]
    assert out["today"] == {"high": round(today.max()), "low": round(today.min())}
    assert out["aqi"] == round(f.loc[NOW, "in_aqi"])


def test_since_yesterday(patch):
    patch()
    out = summary.build_now(*DELHI, "cpcb", now=NOW)
    f = frame("om_aq_delhi.json")
    past = f[f.index <= NOW]["in_aqi"]
    assert out["since_yesterday"] == round(past.iloc[-1] - past.iloc[-25])


def synthetic(values):
    idx = pd.date_range(NOW - pd.Timedelta(hours=30), periods=len(values), freq="h")
    df = pd.DataFrame({"in_aqi": values, "us_aqi": values, "pm2_5": [30.0] * len(values),
                       "dominant": ["pm2_5"] * len(values)}, index=idx)
    return df


def test_outlook_worsen(patch):
    vals = [40.0] * 31 + [45, 60, 120, 250, 180, 90, 60, 50, 45, 45, 45, 45] + [45.0] * 12
    patch(hourly=synthetic(vals))
    o = summary.build_now(*DELHI, "cpcb", now=NOW)["outlook"]
    assert o["kind"] == "worsen" and o["category"] == "Poor" and o["value"] == 250
    assert o["time"] == "2026-12-17T02:00"


def test_outlook_steady(patch):
    vals = [70.0] * 31 + [72, 75, 80, 78, 74, 71, 70, 69, 68, 66, 65, 64] + [64.0] * 12
    patch(hourly=synthetic(vals))
    o = summary.build_now(*DELHI, "cpcb", now=NOW)["outlook"]
    assert o == {"kind": "steady", "category": "Satisfactory", "time": None, "value": None, "low": 64, "high": 80}


def test_tz_sydney_uses_local_hour(patch, monkeypatch):
    patch(aq="om_aq_sydney.json", wx="om_wx_sydney.json")
    monkeypatch.setattr(summary, "_utcnow", lambda: pd.Timestamp("2026-12-16 02:00", tz="UTC"))
    out = summary.build_now(*SYD, "cpcb")
    assert out["reading_time"] == "2026-12-16T13:00"


def test_missing_values_are_null(patch):
    f = frame("om_aq_sydney.json").drop(columns=["dust", "carbon_dioxide"])
    f.loc[:, "uv_index"] = np.nan
    patch(wx="om_wx_sydney.json", hourly=f)
    out = summary.build_now(*SYD, "cpcb", now=NOW)
    vals = {p["key"]: p["value"] for p in out["pollutants"]}
    assert vals["dust"] is None and vals["carbon_dioxide"] is None
    assert out["pollen"] is None
    json.dumps(out, allow_nan=False)


def test_no_station_no_correction(patch):
    patch()
    out = summary.build_now(*DELHI, "cpcb", now=NOW)
    assert out["station"] is None and out["correction"] is None


def test_station_correction(patch):
    patch(stn=delhi_station())
    out = summary.build_now(*DELHI, "cpcb", now=NOW)
    assert out["station"]["name"] == "Connaught Place"
    assert out["station"]["distance_km"] < 20
    assert out["correction"]["direction"] in {"under", "over"}
    assert out["correction"]["pollutant"] == "pm2_5"


def test_us_scale(patch):
    patch()
    out = summary.build_now(*DELHI, "us", now=NOW)
    f = frame("om_aq_delhi.json")
    assert out["aqi"] == round(f.loc[NOW, "us_aqi"])
    assert out["scale_categories"][2]["name"] == "Unhealthy for Sensitive Groups"


def test_fetches_run_in_parallel(patch, monkeypatch):
    import time
    patch()
    slow = lambda f: (lambda *a: (time.sleep(0.3), f(*a))[1])
    for name in ("fetch_hourly", "fetch_weather", "fetch_pollen", "station_reading"):
        monkeypatch.setattr(data, name, slow(getattr(data, name)))
    t0 = time.monotonic()
    summary.build_now(*DELHI, "cpcb", now=NOW)
    assert time.monotonic() - t0 < 0.6


def test_missing_weather_is_not_invented(patch, monkeypatch):
    patch()
    monkeypatch.setattr(data, "fetch_weather", lambda *a: (_ for _ in ()).throw(data.UpstreamError("down")))
    w = summary.build_now(*DELHI, "cpcb", now=NOW)["weather"]
    assert w["text"] == "—" and w["is_day"] is None and w["temp"] is None


def test_no_current_aqi_gives_no_outlook(patch):
    f = frame("om_aq_delhi.json")
    f.loc[f.index <= NOW, ["in_aqi", "us_aqi"]] = np.nan
    patch(hourly=f)
    assert summary.build_now(*DELHI, "cpcb", now=NOW)["outlook"]["kind"] == "none"
