import copy

import pytest
import requests

from conftest import load
from aqifyme import cache, data

AQ = data.AQ_URL


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    data.clear_caches()
    monkeypatch.delenv("WAQI_TOKEN", raising=False)
    yield
    data.clear_caches()


def fake_get(responses):
    calls = []

    def _get(url, params, timeout=12, retries=1):
        calls.append((url, params))
        for key, value in responses.items():
            if key in url:
                return copy.deepcopy(value() if callable(value) else value)
        raise AssertionError(f"unexpected url {url}")
    _get.calls = calls
    return _get


def test_fetch_hourly_uses_fixture(monkeypatch):
    monkeypatch.setattr(data, "_get", fake_get({"air-quality": load("om_aq_delhi.json")}))
    df = data.fetch_hourly(28.6315, 77.2167, "Asia/Kolkata")
    assert {"in_aqi", "dominant", "us_aqi", "pm2_5"} <= set(df.columns)
    assert len(df) == 168
    assert df.index.is_monotonic_increasing


def test_station_none_without_token(monkeypatch):
    g = fake_get({})
    monkeypatch.setattr(data, "_get", g)
    assert data.station_reading(28.6315, 77.2167) is None
    assert g.calls == []


def test_station_near(monkeypatch):
    monkeypatch.setenv("WAQI_TOKEN", "t")
    monkeypatch.setattr(data, "_get", fake_get({"map/bounds": load("waqi_bounds_delhi.json"),
                                                "feed/@": load("waqi_feed_delhi.json")}))
    s = data.station_reading(28.6315, 77.2167)
    assert s["name"] == "Connaught Place"
    assert s["distance_km"] < 20
    assert s["pm2_5"] > 0


def test_station_far_is_none(monkeypatch):
    monkeypatch.setenv("WAQI_TOKEN", "t")
    bounds = load("waqi_bounds_delhi.json")
    bounds["data"][0]["lat"] += 0.27   # ~30 km north
    feed = load("waqi_feed_delhi.json")
    feed["data"]["city"]["geo"][0] += 0.27
    monkeypatch.setattr(data, "_get", fake_get({"map/bounds": bounds, "feed/@": feed}))
    assert data.station_reading(28.6315, 77.2167) is None


def test_upstream_error(monkeypatch):
    def boom(*a, **k):
        raise requests.Timeout("slow")
    monkeypatch.setattr(data._session, "get", boom)
    with pytest.raises(data.UpstreamError):
        data.fetch_hourly(1.0, 2.0, "UTC")


def test_geocode_rows(monkeypatch):
    monkeypatch.setattr(data, "_get", fake_get({"geocoding": load("geocode_pune.json")}))
    rows = data.geocode("Pune")
    assert rows[0]["name"] == "Pune"
    assert {"name", "label", "admin", "country", "lat", "lon", "tz"} <= set(rows[0])


def test_ttl_cache_expires(monkeypatch):
    clock = [100.0]
    monkeypatch.setattr(cache.time, "monotonic", lambda: clock[0])
    calls = []

    @cache.ttl_cache(10)
    def f(x):
        calls.append(x)
        return x * 2
    assert f(2) == 4 and f(2) == 4
    assert calls == [2]
    clock[0] += 11
    assert f(2) == 4
    assert calls == [2, 2]


def test_optional_fetches_do_not_retry(monkeypatch):
    calls = []

    def boom(url, params=None, timeout=None):
        calls.append(timeout)
        raise requests.Timeout("slow")
    monkeypatch.setattr(data._session, "get", boom)
    with pytest.raises(data.UpstreamError):
        data.fetch_weather(1.0, 2.0, "UTC")
    assert len(calls) == 1
    assert calls[0] == data.TIMEOUT and sum(data.TIMEOUT) <= 10


def test_requirements_pin_tzdata_and_pandas():
    from conftest import ROOT
    req = (ROOT / "requirements.txt").read_text()
    assert "tzdata" in req and "pandas>=2.2,<4" in req
