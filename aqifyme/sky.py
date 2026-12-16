"""Sky parameters for the animated background (the shader itself lives in the front end)."""
import math

RAIN = {51: .3, 53: .45, 55: .6, 56: .4, 57: .55, 61: .5, 63: .75, 65: 1, 66: .6, 67: .85, 80: .6, 81: .85, 82: 1,
        95: .9, 96: 1, 99: 1}
SNOW = {71: .45, 73: .7, 75: 1, 77: .4, 85: .65, 86: 1}
PREVIEW = {"rain": {"rain": .9, "cloud": .9}, "snow": {"snow": .9, "cloud": .8}, "storm": {"rain": 1, "storm": 1, "cloud": 1},
           "fog": {"fog": .9, "cloud": .5}, "clear": {}}


def weather_state(current: dict | None, preview: str | None = None) -> dict:
    """Map Open-Meteo current weather (WMO codes) to sky effect strengths 0..1."""
    if preview in PREVIEW:
        return {"cloud": 0, "rain": 0, "snow": 0, "storm": 0, "fog": 0, **PREVIEW[preview]}
    c = current or {}
    code = int(c.get("weather_code") or 0)
    vis = c.get("visibility")
    fog = .85 if code in (45, 48) else (.5 if vis is not None and vis < 2000 else 0)
    return {"cloud": round((c.get("cloud_cover") or 0) / 100, 2), "rain": RAIN.get(code, 0), "snow": SNOW.get(code, 0),
            "storm": 1.0 if code >= 95 else 0, "fog": fog}


def sky_state(level: float, hour: float, paused: bool = False) -> dict:
    """Sky parameters for an AQI level (0-5) and local hour (0-24)."""
    # daylight: full between 6:30 and 17:30, ramps across dawn and dusk
    def ramp(x, a, b):
        return max(0.0, min(1.0, (x - a) / (b - a)))
    day = ramp(hour, 5.6, 6.8) * (1 - ramp(hour, 17.3, 18.5))
    dusk = max(0.0, 1 - abs(hour - 6.3) / 1.1) + max(0.0, 1 - abs(hour - 17.9) / 1.1)
    if day > 0.01:
        f = ramp(hour, 6.0, 18.0)                       # sun travels left → right
        sx, sy = 0.08 + 0.84 * f, 0.50 + 0.40 * math.sin(math.pi * f)
    else:
        f = ((hour - 18) % 24) / 12                     # moon travels through the night
        sx, sy = 0.10 + 0.80 * f, 0.55 + 0.32 * math.sin(math.pi * min(1, f))
    return {"aqi": float(level), "day": round(day, 3), "dusk": round(min(1.0, dusk), 3),
            "sx": round(sx, 3), "sy": round(sy, 3), "paused": paused}


