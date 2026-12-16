"""Pure request handlers: query dict in → (status, JSON body, headers) out."""
import logging
import math
import zoneinfo

from . import data, details, summary
from .locations import CITIES, DEFAULT_CITY, city_locations

log = logging.getLogger("aqifyme")

CACHE_OK = "public, s-maxage=300, stale-while-revalidate=600"
CACHE_DAY = "public, s-maxage=86400, stale-while-revalidate=86400"
NO_STORE = "no-store"
BAD = "That location doesn't look right. Pick a place from the list or search again."
BAD_SEARCH = "Type at least 2 letters (and at most 80) to search for a place."
DOWN = "The air-quality service isn't answering right now. Please try again in a minute."
OOPS = "Something went wrong on our side. Please try again."
_TIMEZONES = zoneinfo.available_timezones()


def _error(status, message):
    return status, {"error": message}, {"Cache-Control": NO_STORE}


def _float_in(value, lo, hi):
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    return f if math.isfinite(f) and lo <= f <= hi else None


def handle_places(query=None):
    cities = []
    for name, c in CITIES.items():
        cities.append({"name": name, "country": c["country"], "tz": c["tz"],
                       "center": {"lat": float(c["center"]["lat"]), "lon": float(c["center"]["lon"])},
                       "localities": [{"name": n, "zone": v["zone"], "lat": float(v["lat"]), "lon": float(v["lon"])}
                                      for n, v in city_locations(name).items()]})
    return 200, {"default_city": DEFAULT_CITY, "cities": cities}, {"Cache-Control": CACHE_DAY}


def handle_search(query):
    q = (query.get("q") or "").strip()
    if not 2 <= len(q) <= 80:
        return _error(400, BAD_SEARCH)
    try:
        return 200, {"results": data.geocode(q)}, {"Cache-Control": CACHE_OK}
    except data.UpstreamError:
        return _error(502, DOWN)
    except Exception:
        log.exception("search failed")
        return _error(500, OOPS)


def _place(query):
    """(lat, lon, tz, scale) from a query, or None if any is invalid."""
    lat = _float_in(query.get("lat"), -90, 90)
    lon = _float_in(query.get("lon"), -180, 180)
    tz = query.get("tz")
    scale = query.get("scale") or "cpcb"
    if lat is None or lon is None or tz not in _TIMEZONES or scale not in summary.STANDARD:
        return None
    return lat, lon, tz, scale


def handle_now(query):
    place = _place(query)
    if place is None:
        return _error(400, BAD)
    lat, lon, tz, scale = place
    try:
        return 200, summary.build_now(lat, lon, tz, scale), {"Cache-Control": CACHE_OK}
    except data.UpstreamError:
        return _error(502, DOWN)
    except Exception:
        log.exception("now failed")
        return _error(500, OOPS)


def handle_details(query):
    place = _place(query)
    if place is None:
        return _error(400, BAD)
    city = query.get("city")
    loc = query.get("loc")
    if city not in CITIES or loc not in city_locations(city):   # rankings only for curated places
        city = loc = None
    try:
        return 200, details.build_details(*place, city=city, locality=loc), {"Cache-Control": CACHE_OK}
    except data.UpstreamError:
        return _error(502, DOWN)
    except Exception:
        log.exception("details failed")
        return _error(500, OOPS)
