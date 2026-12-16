"""Weather codes, UV and pollen levels (from the old details.py)."""

WMO = {0: ("☀️", "Clear"), 1: ("🌤️", "Mostly clear"), 2: ("⛅", "Partly cloudy"), 3: ("☁️", "Overcast"),
       45: ("🌫️", "Fog"), 48: ("🌫️", "Freezing fog"), 51: ("🌦️", "Light drizzle"), 53: ("🌦️", "Drizzle"),
       55: ("🌧️", "Heavy drizzle"), 56: ("🌧️", "Freezing drizzle"), 57: ("🌧️", "Freezing drizzle"),
       61: ("🌦️", "Light rain"), 63: ("🌧️", "Rain"), 65: ("🌧️", "Heavy rain"), 66: ("🌧️", "Freezing rain"),
       67: ("🌧️", "Freezing rain"), 71: ("🌨️", "Light snow"), 73: ("🌨️", "Snow"), 75: ("❄️", "Heavy snow"),
       77: ("🌨️", "Snow grains"), 80: ("🌦️", "Showers"), 81: ("🌧️", "Heavy showers"), 82: ("⛈️", "Violent showers"),
       85: ("🌨️", "Snow showers"), 86: ("❄️", "Heavy snow showers"), 95: ("⛈️", "Thunderstorm"),
       96: ("⛈️", "Thunderstorm, hail"), 99: ("⛈️", "Severe thunderstorm")}
POLLEN_NAMES = {"alder_pollen": "Alder", "birch_pollen": "Birch", "grass_pollen": "Grass", "mugwort_pollen": "Mugwort",
                "olive_pollen": "Olive", "ragweed_pollen": "Ragweed"}


def wmo(code, is_day=True):
    e, txt = WMO.get(int(code or 0), ("🌡️", "—"))
    if not is_day and int(code or 0) in (0, 1):
        e = "🌙"
    return e, txt


def uv_level(uv):
    if uv is None:
        return "—", "#94a3b8", ""
    return (("Low", "#4ade80", "No protection needed.") if uv < 3 else
            ("Moderate", "#facc15", "Sunglasses and sunscreen at midday.") if uv < 6 else
            ("High", "#fb923c", "Cover up and seek shade 11 AM–3 PM.") if uv < 8 else
            ("Very high", "#f87171", "Avoid midday sun; SPF 30+.") if uv < 11 else
            ("Extreme", "#c084fc", "Stay indoors at midday."))


def pollen_level(v):
    return ("Low", "#4ade80") if v < 20 else ("Moderate", "#facc15") if v < 80 else ("High", "#fb923c") if v < 200 else ("Very high", "#f87171")


