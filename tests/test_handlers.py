import json

import pytest

from aqifyme import data, handlers, summary

BAD = "That location doesn't look right. Pick a place from the list or search again."
DOWN = "The air-quality service isn't answering right now. Please try again in a minute."
OOPS = "Something went wrong on our side. Please try again."
GOOD = {"lat": "28.6315", "lon": "77.2167", "tz": "Asia/Kolkata"}


def test_places_shape():
    status, body, headers = handlers.handle_places()
    assert status == 200
    names = [c["name"] for c in body["cities"]]
    assert len(names) == 33 and "Delhi NCR" in names and "London" in names
    assert body["default_city"] == "Delhi NCR"
    for c in body["cities"]:
        assert c["localities"], c["name"]
        for loc in c["localities"]:
            assert isinstance(loc["lat"], float) and isinstance(loc["lon"], float)
    assert "s-maxage=86400" in headers["Cache-Control"]


def test_now_ok(monkeypatch):
    seen = {}

    def fake(lat, lon, tz, scale):
        seen.update(lat=lat, lon=lon, tz=tz, scale=scale)
        return {"aqi": 100}
    monkeypatch.setattr(summary, "build_now", fake)
    status, body, headers = handlers.handle_now(GOOD)
    assert status == 200 and body == {"aqi": 100}
    assert seen == {"lat": 28.6315, "lon": 77.2167, "tz": "Asia/Kolkata", "scale": "cpcb"}
    assert headers["Cache-Control"] == "public, s-maxage=300, stale-while-revalidate=600"


@pytest.mark.parametrize("query", [
    {**GOOD, "lat": "abc"}, {**GOOD, "lat": "200"}, {**GOOD, "lon": "-181"}, {**GOOD, "lat": "nan"},
    {**GOOD, "tz": "Mars/Phobos"}, {**GOOD, "scale": "xyz"}, {"lat": "1", "lon": "2"},
])
def test_now_bad_input(monkeypatch, query):
    monkeypatch.setattr(summary, "build_now", lambda *a, **k: pytest.fail("should not be called"))
    status, body, headers = handlers.handle_now(query)
    assert status == 400 and body == {"error": BAD}
    assert headers["Cache-Control"] == "no-store"


def test_now_upstream_down(monkeypatch):
    def boom(*a, **k):
        raise data.UpstreamError("timeout at https://secret.example")
    monkeypatch.setattr(summary, "build_now", boom)
    assert handlers.handle_now(GOOD)[:2] == (502, {"error": DOWN})


def test_now_unexpected(monkeypatch):
    def boom(*a, **k):
        raise ValueError("internal detail")
    monkeypatch.setattr(summary, "build_now", boom)
    assert handlers.handle_now(GOOD)[:2] == (500, {"error": OOPS})


def test_search_short_query():
    status, body, _ = handlers.handle_search({"q": " a "})
    assert status == 400 and "error" in body


def test_search_ok(monkeypatch):
    monkeypatch.setattr(data, "geocode", lambda q: [{"name": q}])
    status, body, headers = handlers.handle_search({"q": " Pune "})
    assert status == 200 and body == {"results": [{"name": "Pune"}]}


def test_token_never_in_body(monkeypatch):
    monkeypatch.setenv("WAQI_TOKEN", "secret123")
    monkeypatch.setattr(summary, "build_now", lambda *a, **k: {"station": {"name": "X"}})
    _, body, headers = handlers.handle_now(GOOD)
    assert "secret123" not in json.dumps(body) + json.dumps(headers)


def test_http_glue_serves_json():
    import threading
    import urllib.request
    from http.server import HTTPServer

    from aqifyme.http import make_handler
    srv = HTTPServer(("127.0.0.1", 0), make_handler(lambda q: (200, {"q": q}, {"Cache-Control": "no-store"})))
    threading.Thread(target=srv.handle_request, daemon=True).start()
    with urllib.request.urlopen(f"http://127.0.0.1:{srv.server_port}/api/x?a=1&b=two") as r:
        assert r.headers["Content-Type"].startswith("application/json")
        assert json.loads(r.read()) == {"q": {"a": "1", "b": "two"}}
    srv.server_close()


def test_vercel_entry_points_are_handler_classes():
    import importlib.util
    from http.server import BaseHTTPRequestHandler

    from conftest import ROOT
    for name in ("places", "search", "now", "details"):
        spec = importlib.util.spec_from_file_location(f"api_{name}", ROOT / "api" / f"{name}.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        assert isinstance(mod.handler, type) and issubclass(mod.handler, BaseHTTPRequestHandler)


from aqifyme import details  # noqa: E402

BAD_DETAILS = [{**GOOD, "lat": "abc"}, {**GOOD, "lat": "200"}, {**GOOD, "lon": "-181"}, {**GOOD, "lat": "nan"},
               {**GOOD, "tz": "Mars/Phobos"}, {**GOOD, "scale": "xyz"}, {"lat": "1", "lon": "2"}]


def test_details_ok(monkeypatch):
    seen = {}

    def fake(lat, lon, tz, scale, city=None, locality=None):
        seen.update(lat=lat, lon=lon, tz=tz, scale=scale, city=city, locality=locality)
        return {"times": []}
    monkeypatch.setattr(details, "build_details", fake)
    status, body, headers = handlers.handle_details({**GOOD, "city": "Delhi NCR", "loc": "Connaught Place"})
    assert status == 200 and body == {"times": []}
    assert seen == {"lat": 28.6315, "lon": 77.2167, "tz": "Asia/Kolkata", "scale": "cpcb",
                    "city": "Delhi NCR", "locality": "Connaught Place"}
    assert headers["Cache-Control"] == "public, s-maxage=300, stale-while-revalidate=600"


@pytest.mark.parametrize("query", BAD_DETAILS)
def test_details_bad_input(monkeypatch, query):
    monkeypatch.setattr(details, "build_details", lambda *a, **k: pytest.fail("should not be called"))
    status, body, headers = handlers.handle_details(query)
    assert status == 400 and body == {"error": BAD} and headers["Cache-Control"] == "no-store"


def test_details_unknown_city_ignored(monkeypatch):
    seen = {}
    monkeypatch.setattr(details, "build_details", lambda *a, city=None, locality=None: seen.update(city=city, loc=locality) or {})
    handlers.handle_details({**GOOD, "city": "Atlantis", "loc": "Nowhere"})
    assert seen == {"city": None, "loc": None}


def test_details_upstream_down(monkeypatch):
    def boom(*a, **k):
        raise data.UpstreamError("x")
    monkeypatch.setattr(details, "build_details", boom)
    assert handlers.handle_details(GOOD)[:2] == (502, {"error": DOWN})
