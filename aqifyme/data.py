"""Data fetching without Streamlit: Open-Meteo (CAMS model, free, keyless) + optional WAQI live stations."""
import os

import pandas as pd
import requests

from .aqi import add_cpcb_aqi
from .cache import ttl_cache
from .geo import haversine_km
from .station import parse_feed

AQ_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
WX_URL = "https://api.open-meteo.com/v1/forecast"
GEO_URL = "https://geocoding-api.open-meteo.com/v1/search"
WAQI_URL = "https://api.waqi.info"
MAX_STATION_KM = 20
TIMEOUT = (3, 6)  # (connect, read) seconds; keeps the worst case well inside Vercel's 30 s limit

HOURLY_VARS = ["pm2_5", "pm10", "carbon_monoxide", "carbon_dioxide", "nitrogen_dioxide", "sulphur_dioxide", "ozone",
               "dust", "us_aqi", "us_aqi_pm2_5", "us_aqi_pm10", "uv_index"]
WX_CURRENT = ("temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,wind_direction_10m,surface_pressure,"
              "visibility,weather_code,is_day,cloud_cover,precipitation,uv_index")
WX_HOURLY = ("wind_speed_10m,wind_direction_10m,boundary_layer_height,relative_humidity_2m,visibility,temperature_2m,"
             "uv_index,precipitation_probability")
POLLEN_VARS = ["alder_pollen", "birch_pollen", "grass_pollen", "mugwort_pollen", "olive_pollen", "ragweed_pollen"]

_session = requests.Session()
_session.headers["User-Agent"] = "AQIfyMe/1.0"


class UpstreamError(Exception):
    """An upstream data service failed or timed out."""


def _get(url, params, timeout=TIMEOUT, retries=0):
    for attempt in range(retries + 1):
        try:
            r = _session.get(url, params=params, timeout=timeout)
            r.raise_for_status()
            return r.json()
        except (requests.RequestException, ValueError) as e:
            if attempt == retries:
                raise UpstreamError(str(e)) from e


def _hourly_frame(payload) -> pd.DataFrame:
    df = pd.DataFrame(payload["hourly"])
    df["time"] = pd.to_datetime(df["time"])
    return df.set_index("time")


@ttl_cache(300)
def fetch_hourly(lat, lon, tz) -> pd.DataFrame:
    """Hourly pollutants for the past 3 days and the next 4, with CPCB AQI columns."""
    payload = _get(AQ_URL, {"latitude": lat, "longitude": lon, "hourly": ",".join(HOURLY_VARS),
                            "past_days": 3, "forecast_days": 4, "timezone": tz}, retries=1)
    return add_cpcb_aqi(_hourly_frame(payload))


@ttl_cache(600)
def fetch_weather(lat, lon, tz) -> dict:
    return _get(WX_URL, {"latitude": lat, "longitude": lon, "timezone": tz, "current": WX_CURRENT,
                         "hourly": WX_HOURLY, "past_days": 1, "forecast_days": 3})


@ttl_cache(3600)
def fetch_pollen(lat, lon, tz) -> dict:
    """Current pollen (Open-Meteo covers Europe only); {} elsewhere or on failure."""
    try:
        js = _get(AQ_URL, {"latitude": lat, "longitude": lon, "current": ",".join(POLLEN_VARS), "timezone": tz})
    except UpstreamError:
        return {}
    cur = js.get("current", {})
    return {k: v for k, v in cur.items() if k in POLLEN_VARS and v is not None}


@ttl_cache(86400)
def geocode(query: str, count: int = 8) -> list[dict]:
    """Search any place on Earth (Open-Meteo geocoding)."""
    js = _get(GEO_URL, {"name": query.strip(), "count": count, "language": "en", "format": "json"})
    out = []
    for r in js.get("results", []) or []:
        label = ", ".join(x for x in [r.get("name"), r.get("admin1"), r.get("country")] if x)
        out.append({"name": r["name"], "label": label, "admin": r.get("admin1") or "", "country": r.get("country", ""),
                    "lat": r["latitude"], "lon": r["longitude"], "tz": r.get("timezone") or "UTC"})
    return out


def waqi_token():
    return os.environ.get("WAQI_TOKEN") or None


@ttl_cache(300)
def _waqi_nearby(token, lat, lon, box=0.2) -> list[dict]:
    js = _get(f"{WAQI_URL}/map/bounds/", {"latlng": f"{lat - box},{lon - box},{lat + box},{lon + box}", "token": token})
    if js.get("status") != "ok":
        raise UpstreamError("WAQI error")
    rows = []
    for s in js["data"]:
        try:
            rows.append({"uid": s["uid"], "lat": float(s["lat"]), "lon": float(s["lon"]), "aqi": float(s["aqi"])})
        except (TypeError, ValueError, KeyError):
            continue
    return rows


@ttl_cache(300)
def _waqi_feed(token, uid) -> dict:
    js = _get(f"{WAQI_URL}/feed/@{uid}/", {"token": token})
    if js.get("status") != "ok":
        raise UpstreamError("WAQI error")
    return js["data"]


def station_reading(lat, lon):
    """Live reading from the closest reporting WAQI station within MAX_STATION_KM, or None."""
    token = waqi_token()
    if not token:
        return None
    try:
        near = _waqi_nearby(token, round(lat, 3), round(lon, 3))
        if not near:
            return None
        best = min(near, key=lambda s: haversine_km(lat, lon, s["lat"], s["lon"]))
        if haversine_km(lat, lon, best["lat"], best["lon"]) > MAX_STATION_KM:
            return None
        reading = parse_feed(_waqi_feed(token, int(best["uid"])), lat, lon)
        return reading if reading and reading["distance_km"] <= MAX_STATION_KM else None
    except Exception:
        return None


def clear_caches():
    for fn in (fetch_hourly, fetch_weather, fetch_pollen, geocode, _waqi_nearby, _waqi_feed, fetch_city_current):
        fn.cache_clear()


@ttl_cache(300)
def fetch_city_current(city: str) -> pd.DataFrame:
    """Latest reading for every tracked locality in a curated city, in one batched request (for rankings)."""
    from .locations import CITIES, LOCATIONS, city_locations
    names = list(city_locations(city))
    if not names:
        return pd.DataFrame()
    tz = CITIES.get(city, {}).get("tz") or LOCATIONS[names[0]].get("tz", "UTC")
    payload = _get(AQ_URL, {"latitude": ",".join(str(LOCATIONS[n]["lat"]) for n in names),
                            "longitude": ",".join(str(LOCATIONS[n]["lon"]) for n in names),
                            "hourly": ",".join(HOURLY_VARS), "past_days": 1, "forecast_days": 1, "timezone": tz})
    if isinstance(payload, dict):
        payload = [payload]
    now = pd.Timestamp.now(tz=tz).tz_localize(None).floor("h")
    rows = []
    for name, item in zip(names, payload):
        df = add_cpcb_aqi(_hourly_frame(item))
        df = df[df.index <= now]
        if not df.empty:
            rows.append({"location": name, **df.iloc[-1].to_dict()})
    return pd.DataFrame(rows)
