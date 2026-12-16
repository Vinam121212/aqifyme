"""Everything the home page shows, extracted from the old app's render_live (same rules, JSON-safe output)."""
import math
from concurrent.futures import ThreadPoolExecutor
from typing import Literal

import numpy as np
import pandas as pd

from . import data
from .aqi import CATEGORY_DESC, POLLUTANTS, categories, category, cigarettes_per_day
from .sky import sky_state, weather_state
from .station import calibrate
from .weatherinfo import POLLEN_NAMES, pollen_level, uv_level, wmo

AQI_POLLUTANTS = ["pm2_5", "pm10", "nitrogen_dioxide", "ozone", "carbon_monoxide", "sulphur_dioxide"]
ALL_POLLUTANTS = AQI_POLLUTANTS + ["carbon_dioxide", "dust"]
STANDARD = {"cpcb": "India (CPCB)", "us": "US (EPA)"}
COLUMN = {"cpcb": "in_aqi", "us": "us_aqi"}


def _utcnow() -> pd.Timestamp:
    return pd.Timestamp.now(tz="UTC")


def _iso(ts) -> str:
    return pd.Timestamp(ts).strftime("%Y-%m-%dT%H:%M")


def _num(v):
    """A finite float, or None."""
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) else None


def _int(v):
    f = _num(v)
    return None if f is None else int(round(f))


def _round(v, nd=1):
    f = _num(v)
    return None if f is None else round(f, nd)


def _clean(obj):
    """Make a structure JSON-safe: numpy scalars → Python, NaN/inf → None."""
    if isinstance(obj, dict):
        return {k: _clean(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_clean(v) for v in obj]
    if isinstance(obj, (np.bool_, bool)):
        return bool(obj)
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (float, np.floating)):
        return _num(obj)
    return obj


def _cat(value, standard):
    name, colour, emoji, level = category(_num(value), standard)
    return {"name": name, "colour": colour, "emoji": emoji, "level": level}


def _outlook(future: pd.DataFrame, col: str, aqi_now, standard) -> dict:
    nxt = future.head(12)[col].dropna()
    if nxt.empty or aqi_now is None:
        return {"kind": "none", "category": None, "time": None, "value": None, "low": None, "high": None}
    cur_lvl = category(aqi_now, standard)[3]
    peak_t, peak_v = nxt.idxmax(), nxt.max()
    low_t, low_v = nxt.idxmin(), nxt.min()
    if category(peak_v, standard)[3] > cur_lvl:
        return {"kind": "worsen", "category": category(peak_v, standard)[0], "time": _iso(peak_t),
                "value": _int(peak_v), "low": None, "high": None}
    if category(low_v, standard)[3] < cur_lvl:
        return {"kind": "improve", "category": category(low_v, standard)[0], "time": _iso(low_t),
                "value": _int(low_v), "low": None, "high": None}
    return {"kind": "steady", "category": category(aqi_now, standard)[0], "time": None, "value": None,
            "low": _int(low_v), "high": _int(peak_v)}


def _weather(weather: dict, now: pd.Timestamp) -> dict:
    w = weather.get("current", {}) or {}
    if w.get("weather_code") is None:
        emoji, text, is_day = "🌡️", "—", None
    else:
        is_day = bool(w.get("is_day", 1))
        emoji, text = wmo(w.get("weather_code"), is_day)
    uv = _num(w.get("uv_index"))
    uv_label, uv_colour, uv_advice = uv_level(uv)
    rain = None
    hw = weather.get("hourly", {}) or {}
    if hw.get("precipitation_probability"):
        t = pd.to_datetime(pd.Series(hw["time"]))
        p = pd.Series(hw["precipitation_probability"], dtype="float")[(t > now) & (t <= now + pd.Timedelta(hours=12))]
        rain = _int(p.max()) if not p.dropna().empty else None
    vis = _num(w.get("visibility"))
    return {"temp": _round(w.get("temperature_2m")), "feels_like": _round(w.get("apparent_temperature")),
            "humidity": _int(w.get("relative_humidity_2m")), "wind_speed": _round(w.get("wind_speed_10m")),
            "wind_dir": _int(w.get("wind_direction_10m")), "visibility_km": None if vis is None else round(vis / 1000, 1),
            "uv": _round(uv), "uv_label": uv_label if uv is not None else None,
            "uv_colour": uv_colour if uv is not None else None, "uv_advice": uv_advice or None,
            "emoji": emoji, "text": text, "rain_chance_12h": rain, "is_day": is_day}


def _load(lat: float, lon: float, tz: str, hour_now: pd.Timestamp):
    """Fetch everything in parallel and apply station calibration. Returns (hourly, weather, pollen, stn, correction)."""
    # The four upstream calls run in parallel so the slowest one, not their sum, sets the response time.
    with ThreadPoolExecutor(max_workers=4) as pool:
        f_hourly = pool.submit(data.fetch_hourly, lat, lon, tz)
        f_weather = pool.submit(data.fetch_weather, lat, lon, tz)
        f_pollen = pool.submit(data.fetch_pollen, lat, lon, tz)
        f_station = pool.submit(data.station_reading, lat, lon)
        hourly = f_hourly.result()
        try:
            weather = f_weather.result()
        except data.UpstreamError:
            weather = {}
        pollen = f_pollen.result()
        stn = f_station.result()
    correction = None
    if stn:
        hourly, calib = calibrate(hourly, stn, hour_now)
        if calib:
            key = "pm2_5" if calib["ratios"].get("pm2_5") else "pm10"
            r = calib["ratios"][key]
            correction = {"pollutant": key, "direction": "under" if r > 1 else "over", "percent": int(round(abs(r - 1) * 100))}
    return hourly, weather, pollen, stn, correction


def build_now(lat: float, lon: float, tz: str, scale: Literal["cpcb", "us"] = "cpcb",
              now: pd.Timestamp | None = None) -> dict:
    standard, col = STANDARD[scale], COLUMN[scale]
    local_now = now if now is not None else _utcnow().tz_convert(tz).tz_localize(None)

    hour_now = local_now.floor("h")
    hourly, weather, pollen, stn, correction = _load(lat, lon, tz, hour_now)

    past = hourly[hourly.index <= hour_now]
    future = hourly[hourly.index > hour_now]
    cur = past.iloc[-1]
    aqi_now = _num(cur[col])
    cat = _cat(aqi_now, standard)
    level_cpcb = category(_num(cur.get("in_aqi")), "India (CPCB)")[3]

    today = hourly[hourly.index.date == hour_now.date()][col]
    prev = past[col].iloc[-25] if len(past) > 25 else None
    since = None if _num(prev) is None or aqi_now is None else _int(aqi_now - prev)

    dom = cur.get("dominant")
    dom = dom if isinstance(dom, str) else None
    dom_val = _num(cur.get(dom)) if dom else None
    dom_who = POLLUTANTS.get(dom, {}).get("who") if dom else None

    strip = pd.concat([past.tail(1), future.head(24)])
    hourly_out = []
    for ts, row in strip.iterrows():
        c = _cat(row[col], standard)
        hourly_out.append({"time": _iso(ts), "aqi": _int(row[col]), "colour": c["colour"], "emoji": c["emoji"]})

    ahead = hourly[hourly.index.date >= hour_now.date()]
    daily = ahead.groupby(ahead.index.date)[col].agg(["min", "max", "mean"]).dropna()
    daily_out = [{"date": str(d), "min": _int(r["min"]), "max": _int(r["max"]), "mean": _int(r["mean"]),
                  "emoji": category(r["mean"], standard)[2], "colour_min": category(r["min"], standard)[1],
                  "colour_max": category(r["max"], standard)[1]} for d, r in daily.iterrows()]

    pollutants = []
    for key in ALL_POLLUTANTS:
        meta = POLLUTANTS.get(key, {})
        pollutants.append({"key": key, "label": meta.get("label", key), "name": meta.get("name", key),
                           "unit": meta.get("unit", "µg/m³"), "value": _round(cur.get(key)),
                           "sub_index": _int(cur.get(f"si_{key}")), "who": meta.get("who")})

    pollen_out = None
    if pollen:
        k, v = max(pollen.items(), key=lambda kv: kv[1])
        lvl, colour = pollen_level(v)
        pollen_out = {"level": lvl if v >= 1 else "None", "colour": colour, "main": POLLEN_NAMES.get(k, k),
                      "grains": _int(v)}

    station_out = None
    if stn:
        use_in = scale == "cpcb" and stn.get("in_aqi") is not None
        s_val = stn["in_aqi"] if use_in else stn["us_aqi"]
        s_cat = category(s_val, "India (CPCB)" if use_in else "US (EPA)")
        station_out = {"name": stn["name"], "distance_km": _round(stn["distance_km"]), "aqi": _int(s_val),
                       "category": s_cat[0], "colour": s_cat[1], "pm2_5": _round(stn.get("pm2_5")),
                       "time": (stn.get("time") or "")[11:16], "url": stn.get("url") or None}

    hour_frac = local_now.hour + local_now.minute / 60
    out = {
        "place": {"lat": lat, "lon": lon, "tz": tz}, "scale": scale,
        "reading_time": _iso(past.index[-1]), "generated_at": _iso(local_now),
        "aqi": _int(aqi_now), "category": cat, "level_cpcb": level_cpcb,
        "today": {"high": _int(today.max()), "low": _int(today.min())},
        "outlook": _outlook(future, col, aqi_now, standard),
        "main_pollutant": {"key": dom, "label": POLLUTANTS.get(dom, {}).get("label") if dom else None,
                           "value": _round(dom_val), "unit": POLLUTANTS.get(dom, {}).get("unit") if dom else None,
                           "who_ratio": _round(dom_val / dom_who) if dom_val is not None and dom_who else None},
        "hourly": hourly_out, "daily": daily_out, "pollutants": pollutants,
        "cigarettes": _round(cigarettes_per_day(past["pm2_5"].tail(24).mean())),
        "since_yesterday": since,
        "weather": _weather(weather, hour_now), "pollen": pollen_out,
        "sky": {**sky_state(max(level_cpcb, 0), hour_frac), **weather_state(weather.get("current"))},
        "station": station_out, "correction": correction,
        "scale_categories": [{"max": hi, "name": name, "colour": colour, "emoji": emo,
                              "description": CATEGORY_DESC.get(name, "")} for hi, name, colour, emo in categories(standard)],
    }
    return _clean(out)
