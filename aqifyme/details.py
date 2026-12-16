"""Data for the click-to-open detail panels (maths ported from the old app's details.py DetailBuilder).

Returns numbers and short copy only; the browser draws the charts and panels.
"""
from typing import Literal

import pandas as pd

from . import data
from .aqi import CATEGORY_DESC, HEALTH, POLLUTANTS, categories, category, sub_index
from .locations import CITIES
from .summary import ALL_POLLUTANTS, AQI_POLLUTANTS, COLUMN, STANDARD, _clean, _int, _iso, _load, _num, _round, _utcnow
from .texts import HOW_CALCULATED, TIPS
from .weatherinfo import POLLEN_NAMES, pollen_level

PAST_H, FUTURE_H = 72, 48
WX_FIELDS = {"wind": "wind_speed_10m", "mixing": "boundary_layer_height", "humidity": "relative_humidity_2m",
             "visibility_km": "visibility", "temp": "temperature_2m", "uv": "uv_index", "rain_prob": "precipitation_probability"}


def _series(s: pd.Series, nd=1) -> list:
    return [_round(v, nd) for v in s]


def _peak(s: pd.Series):
    s = s.dropna()
    return (None, None) if s.empty else (_round(s.max()), _iso(s.idxmax()))


def _profile(s: pd.Series) -> dict:
    prof = s.groupby(s.index.hour).mean().reindex(range(24))
    ok = prof.notna().any()
    return {"hours": [_round(v) for v in prof], "worst": int(prof.idxmax()) if ok else None,
            "best": int(prof.idxmin()) if ok else None}


def _colour_for(key: str, value) -> str:
    if key in AQI_POLLUTANTS and _num(value) is not None:
        return category(sub_index(key, value), "India (CPCB)")[1]
    return "#7dd3fc"


def _ranking(key: str, rows: pd.DataFrame, mine: str | None):
    if rows is None or rows.empty or key not in rows or not mine:
        return None
    df = rows[["location", key]].dropna().sort_values(key, ascending=False).reset_index(drop=True)
    pos = df.index[df["location"] == mine]
    if not len(pos):
        return None
    v = float(df.loc[pos[0], key])
    rank = int((df[key] > v + 1e-9).sum()) + 1                    # ties share a rank
    ties = int(((df[key] - v).abs() < 1e-9).sum()) - 1
    top = df.head(5)
    if mine not in set(top["location"]):
        top = pd.concat([top, df.loc[pos]])
    return {"rank": rank, "of": len(df), "ties": ties,
            "rows": [{"name": n, "value": _round(x, 0), "colour": _colour_for(key, x), "mine": n == mine}
                     for n, x in zip(top["location"], top[key])]}


def _pollutant(key, past, future, window, cur, rows, mine) -> dict:
    meta = POLLUTANTS.get(key, {})
    s = window[key] if key in window else pd.Series(index=window.index, dtype=float)
    p = past[key] if key in past else pd.Series(dtype=float)
    f24 = future[key].head(24) if key in future else pd.Series(dtype=float)
    p24 = p.tail(24)
    si = _num(cur.get(f"si_{key}"))
    pk72, pk72_t = _peak(p.tail(PAST_H))
    pkn, pkn_t = _peak(f24)
    cat = category(si, "India (CPCB)") if si is not None else None
    return {
        "values": _series(s),
        "stats": {"now": _round(cur.get(key)), "avg24": _round(p24.mean()), "min24": _round(p24.min()),
                  "max24": _round(p24.max()), "peak72": pk72, "peak72_time": pk72_t, "peak_next24": pkn,
                  "peak_next24_time": pkn_t, "sub_index": _int(si), "category": cat[0] if cat else None,
                  "colour": cat[1] if cat else "#7dd3fc"},
        "profile": _profile(p) if not p.dropna().empty else {"hours": [None] * 24, "worst": None, "best": None},
        "limits": {"who": meta.get("who"), "naaqs": meta.get("naaqs")},
        "text": {"name": meta.get("name", key), "sources": meta.get("sources", ""), "effects": meta.get("effects", ""),
                 "tips": TIPS.get(key, [])},
        "ranking": _ranking(key, rows, mine),
    }


def _weather(weather: dict, start, end) -> dict:
    hw = weather.get("hourly") or {}
    cw = weather.get("current") or {}
    out = {"times": [], **{k: [] for k in WX_FIELDS},
           "current": {"cloud_cover": _int(cw.get("cloud_cover")), "precipitation": _round(cw.get("precipitation")),
                       "pressure": _int(cw.get("surface_pressure")), "feels_like": _round(cw.get("apparent_temperature"))}}
    if not hw.get("time"):
        return out
    df = pd.DataFrame(hw)
    df["time"] = pd.to_datetime(df["time"])
    df = df.set_index("time")
    df = df[(df.index >= start) & (df.index <= end)]
    out["times"] = [_iso(t) for t in df.index]
    for k, col in WX_FIELDS.items():
        s = df[col] if col in df else pd.Series(index=df.index, dtype=float)
        out[k] = _series(s / 1000 if k == "visibility_km" else s)
    return out


def _hourly_stats(future: pd.DataFrame, col: str, scale: str) -> dict:
    fut = future.head(FUTURE_H)
    day = fut[(fut.index.hour >= 6) & (fut.index.hour <= 21)]
    r = day[col].rolling(2).mean().dropna()
    best = worst = None
    if not r.empty:
        best, worst = r.idxmin() - pd.Timedelta(hours=1), r.idxmax() - pd.Timedelta(hours=1)
    poor = 200 if scale == "cpcb" else 150
    return {"best_window": _iso(best) if best is not None else None, "best_value": _int(r.min()) if best is not None else None,
            "worst_window": _iso(worst) if worst is not None else None, "worst_value": _int(r.max()) if worst is not None else None,
            "avg_next24": _int(fut.head(24)[col].mean()), "hours_poor_48": int((fut[col] > poor).sum())}


def _daily(hourly: pd.DataFrame, hour_now, col: str, standard: str) -> list:
    d = hourly[hourly.index.date >= hour_now.date()]
    out = []
    for day, grp in d.groupby(d.index.date):
        a = grp[col].dropna()
        if a.empty:
            continue
        name, colour, emoji, _ = category(a.mean(), standard)
        dom = grp["dominant"].dropna().mode() if "dominant" in grp else pd.Series(dtype=object)
        daylight = grp[(grp.index.hour >= 6) & (grp.index.hour <= 21)][col].dropna()
        out.append({"date": str(day), "avg": _int(a.mean()), "min": _int(a.min()), "max": _int(a.max()),
                    "category": name, "colour": colour, "emoji": emoji,
                    "main": POLLUTANTS.get(dom.iloc[0], {}).get("label") if not dom.empty else None,
                    "best_hour": _iso(daylight.idxmin()) if not daylight.empty else None,
                    "pm25_avg": _round(grp["pm2_5"].mean()) if "pm2_5" in grp else None})
    return out


def build_details(lat: float, lon: float, tz: str, scale: Literal["cpcb", "us"] = "cpcb", city: str | None = None,
                  locality: str | None = None, now: pd.Timestamp | None = None) -> dict:
    standard, col = STANDARD[scale], COLUMN[scale]
    other_col, other_std = ("us_aqi", "US (EPA)") if scale == "cpcb" else ("in_aqi", "India (CPCB)")
    local_now = now if now is not None else _utcnow().tz_convert(tz).tz_localize(None)
    hour_now = local_now.floor("h")
    hourly, weather, pollen, _stn, _corr = _load(lat, lon, tz, hour_now)

    start, end = hour_now - pd.Timedelta(hours=PAST_H), hour_now + pd.Timedelta(hours=FUTURE_H)
    idx = pd.date_range(start, end, freq="h")
    window = hourly.reindex(idx)
    past = hourly[hourly.index <= hour_now]
    future = hourly[hourly.index > hour_now]
    cur = past.iloc[-1]

    rows = None
    if city in CITIES and locality:
        try:
            rows = data.fetch_city_current(city)
        except Exception:                                          # rankings are optional
            rows = None

    sub = []
    for k in AQI_POLLUTANTS:
        v = _num(cur.get(f"si_{k}"))
        if v is not None:
            sub.append({"key": k, "label": POLLUTANTS[k]["label"], "value": _int(v),
                        "colour": category(v, "India (CPCB)")[1]})
    sub.sort(key=lambda r: -r["value"])

    level = max(category(_num(cur.get("in_aqi")), "India (CPCB)")[3], 0)
    h = HEALTH[level]
    pollen_rows = [{"name": POLLEN_NAMES.get(k, k), "grains": _int(v), "level": pollen_level(v)[0],
                    "colour": pollen_level(v)[1]} for k, v in sorted((pollen or {}).items(), key=lambda kv: -kv[1])]

    out = {
        "times": [_iso(t) for t in idx], "now_index": PAST_H,
        "aqi": [_int(v) for v in window[col]], "aqi_other": [_int(v) for v in window[other_col]],
        "other_scale": other_std,
        "pollutants": {k: _pollutant(k, past, future, window, cur, rows, locality) for k in ALL_POLLUTANTS},
        "aqi_profile": _profile(past[col]),
        "sub_indices": sub,
        "health": {"impact": h["impact"], "mask": h["mask"], "outdoor": h["outdoor"], "purifier": h["purifier"],
                   "windows": h["windows"], "general": h.get("general", []), "sensitive": h.get("sensitive", [])},
        "hourly_stats": _hourly_stats(future, col, scale),
        "daily_table": _daily(hourly, hour_now, col, standard),
        "weather": _weather(weather, hour_now - pd.Timedelta(hours=12), end),
        "pollen": pollen_rows,
        "categories": [{"max": hi, "name": n, "colour": c, "emoji": e, "description": CATEGORY_DESC.get(n, ""),
                        **({k: HEALTH[i][k] for k in ("impact", "mask", "outdoor", "purifier", "windows")}
                           if standard == "India (CPCB)" else {})}
                       for i, (hi, n, c, e) in enumerate(categories(standard))],
        "texts": {"how_calculated": HOW_CALCULATED},
    }
    return _clean(out)
