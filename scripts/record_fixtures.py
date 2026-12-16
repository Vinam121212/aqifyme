"""One-off: save real upstream responses into tests/fixtures (run again only to refresh them).

WAQI fixtures are recorded only when WAQI_TOKEN is set; the token itself is never written to disk.
"""
import datetime as dt
import json
import os
import sys
from pathlib import Path

import requests

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures"
AQ_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
WX_URL = "https://api.open-meteo.com/v1/forecast"
GEO_URL = "https://geocoding-api.open-meteo.com/v1/search"
WAQI_URL = "https://api.waqi.info"
HOURLY_VARS = ["pm2_5", "pm10", "carbon_monoxide", "carbon_dioxide", "nitrogen_dioxide", "sulphur_dioxide", "ozone",
               "dust", "us_aqi", "us_aqi_pm2_5", "us_aqi_pm10", "uv_index"]
WX_CURRENT = ("temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,wind_direction_10m,surface_pressure,"
              "visibility,weather_code,is_day,cloud_cover,precipitation,uv_index")
WX_HOURLY = ("wind_speed_10m,wind_direction_10m,boundary_layer_height,relative_humidity_2m,visibility,temperature_2m,"
             "uv_index,precipitation_probability")
PLACES = {"delhi": (28.6315, 77.2167, "Asia/Kolkata"), "sydney": (-33.8688, 151.2093, "Australia/Sydney")}


def save(name, url, params, secret=None):
    r = requests.get(url, params={**params, **({"token": secret} if secret else {})}, timeout=30,
                     headers={"User-Agent": "AQIfyMe/1.0"})
    r.raise_for_status()
    body = r.json()
    body = body if isinstance(body, dict) else {"list": body}
    body["_meta"] = {"url": url, "params": params, "fetched_utc": dt.datetime.now(dt.UTC).isoformat(timespec="seconds")}
    (OUT / name).write_text(json.dumps(body, ensure_ascii=False))
    print("saved", name)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for key, (lat, lon, tz) in PLACES.items():
        save(f"om_aq_{key}.json", AQ_URL, {"latitude": lat, "longitude": lon, "hourly": ",".join(HOURLY_VARS),
                                           "past_days": 3, "forecast_days": 4, "timezone": tz})
        save(f"om_wx_{key}.json", WX_URL, {"latitude": lat, "longitude": lon, "timezone": tz, "current": WX_CURRENT,
                                           "hourly": WX_HOURLY, "past_days": 1, "forecast_days": 3})
    save("geocode_pune.json", GEO_URL, {"name": "Pune", "count": 8, "language": "en", "format": "json"})
    token = os.environ.get("WAQI_TOKEN")
    if not token:
        print("WAQI_TOKEN not set: keeping the hand-made WAQI fixtures", file=sys.stderr)
        return
    lat, lon, _ = PLACES["delhi"]
    save("waqi_bounds_delhi.json", f"{WAQI_URL}/map/bounds/",
         {"latlng": f"{lat - 0.2},{lon - 0.2},{lat + 0.2},{lon + 0.2}"}, secret=token)
    save("waqi_feed_delhi.json", f"{WAQI_URL}/feed/geo:{lat};{lon}/", {}, secret=token)


if __name__ == "__main__":
    main()
