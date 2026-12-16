import pandas as pd

from conftest import hourly_frame, load
from aqifyme import aqi, geo, sky, station


def test_category_bounds():
    assert aqi.category(50)[0] == "Good"
    assert aqi.category(51)[0] == "Satisfactory"
    assert aqi.category(None)[3] == -1
    assert aqi.category(320, "US (EPA)")[0] == "Hazardous"


def test_sub_index_pm25():
    assert aqi.sub_index("pm2_5", 30) == 50
    assert aqi.sub_index("pm2_5", 60) == 100
    assert aqi.sub_index("pm2_5", None) is None


def test_add_cpcb_aqi_matches_old(old):
    raw = hourly_frame(load("om_aq_delhi.json"))
    new = aqi.add_cpcb_aqi(raw)
    ref = old("aqi").add_cpcb_aqi(raw)
    pd.testing.assert_series_equal(new["in_aqi"], ref["in_aqi"])
    pd.testing.assert_series_equal(new["dominant"], ref["dominant"])


def test_calibrate_matches_old(old):
    raw = hourly_frame(load("om_aq_delhi.json"))
    frame = aqi.add_cpcb_aqi(raw)
    feed = load("waqi_feed_delhi.json")["data"]
    now = frame.index[72]
    stn = station.parse_feed(feed, 28.6315, 77.2167)
    new_df, new_info = station.calibrate(frame, stn, now)
    old_station = old("station")
    ref_df, ref_info = old_station.calibrate(frame, old_station.parse_feed(feed, 28.6315, 77.2167), now)
    assert new_info == ref_info
    pd.testing.assert_series_equal(new_df["in_aqi"], ref_df["in_aqi"])
    pd.testing.assert_series_equal(new_df["us_aqi"], ref_df["us_aqi"])


def test_haversine():
    assert abs(geo.haversine_km(28.6139, 77.2090, 19.0760, 72.8777) - 1148) < 5


def test_sky_state_noon(old):
    assert sky.sky_state(3, 12.0) == old("sky").sky_state(3, 12.0)


def test_weather_state_rain(old):
    cur = {"weather_code": 63, "cloud_cover": 80}
    assert sky.weather_state(cur) == old("sky").weather_state(cur)
