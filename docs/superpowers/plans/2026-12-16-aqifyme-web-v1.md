# AQIfyMe web Version 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship Version 1 of AQIfyMe as a custom website on Vercel: a Python API reusing the old app's science code,
and an Astro home page with the live sky, legal pages and cookie banner, in the owner's chosen style.

**Architecture:** One repo. `aqifyme/` is a plain Python package (no Streamlit) holding the reused modules and the
extracted home-page logic. `api/*.py` are thin Vercel Python functions over it. `src/` is an Astro static site that
fetches `/api/now` from the browser and renders it. Locally, a tiny Python dev server serves `api/` and Astro's dev
server proxies `/api` to it.

**Tech Stack:** Python 3.12 on Vercel (local venv may be newer) (pandas, numpy, requests, pytest), Astro 5 + TypeScript, vitest, Playwright,
`@fontsource-variable/inter`, `lucide-static`, Vercel Hobby.

**Spec:** `docs/superpowers/specs/2026-12-16-aqifyme-web-design.md`

**Old app (read-only source to copy from):** `/Users/vinam/Documents/Delhi-AQI-Dashboard`

## Global Constraints

- Free only: Vercel Hobby, GitHub. No paid services, no custom domain.
- `WAQI_TOKEN` only from the `WAQI_TOKEN` environment variable. Never in the repo, the browser, or an API response.
- Python bundle under Vercel's 250 MB unzipped limit: runtime deps are exactly `pandas`, `numpy`, `requests`.
- API responses: `Cache-Control: public, s-maxage=300, stale-while-revalidate=600` (`/api/places`: `s-maxage=86400`).
- API errors: JSON `{"error": "<friendly sentence>"}`, never a stack trace or exception text.
- Every animation respects `prefers-reduced-motion`.
- No analytics or tracking. Preferences go to `localStorage` only after consent.
- Never fake testimonials or reviews. Health statements cite a source (CPCB, US EPA, WHO, Berkeley Earth).
- Owner: **Vinam Jain**, **vinamjain1212@gmail.com**. Never publish a bank account number or IFSC.
- Visual style: the spec's "Visual style" list, all wanted (liquid glass, emojis, neon/pastel, bento, etc.).
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Server timezone:** Vercel runs in UTC. "Now", today's high/low and the hourly strip must use the place's `tz`,
   never server local time. A Sydney request at 02:00 UTC must report Sydney's current hour.
2. **Missing values:** world places often lack `dust`, `carbon_dioxide`, pollen or a sub-index; these become `null`
   in JSON (never `NaN`, which breaks `JSON.parse`) and show as "—" in the UI.
3. **No token or no station:** without `WAQI_TOKEN`, or with no station within 20 km, the reading is model-only,
   `station` is `null`, and nothing errors.
4. **Bad query input:** `lat=abc`, `lat=200`, `tz=Mars/Phobos`, `scale=xyz`, empty `q` return 400 with a friendly
   message.
5. **Blocked storage / upstream down:** `localStorage` throwing (Safari private mode) must not break the page; an
   upstream timeout returns 502 and the home page shows a friendly error with a Retry button.

---

## File Structure

```
aqifyme-web/
  requirements.txt            pandas, numpy, requests (runtime only)
  requirements-dev.txt        -r requirements.txt, pytest
  vercel.json                 function config (python runtime, maxDuration 30)
  aqifyme/
    __init__.py
    aqi.py                    copied from old aqi.py unchanged
    station.py                copied from old station.py; imports fixed to package-relative
    locations.py              copied from old locations.py unchanged
    geo.py                    haversine_km (from old browser_js.py)
    weatherinfo.py            wmo, uv_level, pollen_level, POLLEN_NAMES (from old details.py)
    sky.py                    weather_state, sky_state (from old sky.py, no shader/HTML)
    cache.py                  ttl_cache decorator
    data.py                   Streamlit-free fetchers
    summary.py                build_now(): the home-page logic extracted from old render_live
    handlers.py               pure request handlers: handle_places / handle_search / handle_now
    http.py                   BaseHTTPRequestHandler glue shared by api/*.py
  api/places.py, api/search.py, api/now.py
  scripts/dev_api.py          local server for api/ on :8000
  scripts/record_fixtures.py  one-off: save real upstream responses into tests/fixtures
  tests/                      pytest (+ fixtures/), e2e/ (Playwright), unit/ (vitest)
  astro.config.mjs, package.json, tsconfig.json, playwright.config.ts, vitest.config.ts
  public/                     manifest.webmanifest, icons/, og.png, favicon.svg
  src/
    config/site.ts            owner, email, upiId, siteUrl
    styles/tokens.css         both themes, AQI colours
    styles/global.css
    layouts/Base.astro        head/meta/OG/manifest, header, footer, cookie banner, theme toggle
    components/               Hero, HourlyStrip, DailyBars, Tiles, ScaleBar, PollutantCards, LocationPicker,
                              Skeleton, CookieBanner, ErrorState, FeatureCards, Terminal, Tiers, Icon
    scripts/sky.ts            shader + renderer + skyState/weatherState (TS port)
    scripts/home.ts           reads URL, fetches /api/now, renders, handles errors
    scripts/consent.ts        consent + safe storage
    scripts/format.ts         number/time formatting, null → "—"
    pages/index.astro, about.astro, privacy.astro, terms.astro, cookies.astro, refunds.astro,
          accessibility.astro, contact.astro, 404.astro
```

---

### Task 1: Python package with reused modules and fixtures

**Files:**
- Create: `requirements.txt`, `requirements-dev.txt`, `.gitignore`, `aqifyme/__init__.py`, `aqifyme/aqi.py`,
  `aqifyme/station.py`, `aqifyme/locations.py`, `aqifyme/geo.py`, `aqifyme/weatherinfo.py`, `aqifyme/sky.py`,
  `scripts/record_fixtures.py`, `tests/fixtures/*.json`
- Test: `tests/test_reused.py`

**Interfaces:**
- Produces: `aqifyme.aqi` (`POLLUTANTS`, `CPCB_BREAKPOINTS`, `CPCB_CATEGORIES`, `US_CATEGORIES`, `CATEGORY_DESC`,
  `category(aqi, standard) -> (name, colour, emoji, level)`, `sub_index`, `add_cpcb_aqi(df)`, `cigarettes_per_day`),
  `aqifyme.station` (`parse_feed`, `calibrate(hourly, stn, now) -> (df, info|None)`), `aqifyme.locations`
  (`CITIES`, `LOCATIONS`, `DEFAULT_CITY`, `tz_of`, `city_locations`), `aqifyme.geo.haversine_km(lat1, lon1, lat2, lon2) -> float`,
  `aqifyme.weatherinfo` (`wmo(code, is_day) -> (emoji, text)`, `uv_level(uv) -> (label, colour, advice)`,
  `pollen_level(v) -> (label, colour)`, `POLLEN_NAMES`), `aqifyme.sky` (`weather_state(current, preview=None) -> dict`,
  `sky_state(level, hour, paused=False) -> dict`).
- Fixtures (JSON, real responses): `om_aq_delhi.json`, `om_wx_delhi.json` (Connaught Place 28.6315, 77.2167,
  Asia/Kolkata), `om_aq_sydney.json`, `om_wx_sydney.json` (-33.8688, 151.2093, Australia/Sydney),
  `waqi_bounds_delhi.json`, `waqi_feed_delhi.json`, `geocode_pune.json`. Each fixture records the `params` it was
  fetched with and the UTC fetch time in a top-level `"_meta"` key.

- [ ] **Step 1:** `git init` is done; create the venv (`python3.12 -m venv .venv` or `python3 -m venv .venv`),
  `requirements.txt` (`pandas>=2.2`, `numpy`, `requests`), `requirements-dev.txt` (`-r requirements.txt`, `pytest`),
  `.gitignore` (`.venv/`, `node_modules/`, `dist/`, `.vercel/`, `.astro/`, `__pycache__/`, `test-results/`).
- [ ] **Step 2:** Copy the old modules as listed. Only edits allowed: remove `import streamlit` / `st.cache_data`,
  change imports to package-relative (`from .aqi import ...`), move the named helpers into `geo.py`, `weatherinfo.py`
  and `sky.py` (drop `FRAGMENT_SHADER`, `JS`, `sky_html` from `sky.py`; Task 6 ports them).
- [ ] **Step 3:** Write `scripts/record_fixtures.py` that fetches the fixtures above with the exact params the old
  `data.py` uses (`HOURLY_VARS`, `past_days=3`, `forecast_days=4`, and the old `fetch_weather` params). WAQI fixtures
  are recorded only if `WAQI_TOKEN` is set; otherwise write a hand-made `waqi_feed_delhi.json` with the shape
  `parse_feed` reads (`aqi`, `iaqi.pm25.v`, `iaqi.pm10.v`, `city.geo`, `city.name`, `time.s`, `dominentpol`) and a
  matching `waqi_bounds_delhi.json`, and say so in `_meta`. Run it once and commit the fixtures.
- [ ] **Step 4: Write tests** in `tests/test_reused.py`:
  - `test_category_bounds`: `category(50)[0] == "Good"`, `category(51)[0] == "Satisfactory"`, `category(None)[3] == -1`,
    `category(320, "US (EPA)")[0] == "Hazardous"`.
  - `test_sub_index_pm25`: `sub_index("pm2_5", 30) == 50`, `sub_index("pm2_5", 60) == 100`, `sub_index("pm2_5", None) is None`.
  - `test_add_cpcb_aqi_matches_old`: load `om_aq_delhi.json`, build the frame, run both the old module
    (import from the old app path via `importlib` with `sys.path` pointing at the old repo; skip if the path is absent)
    and the new one; `pd.testing.assert_frame_equal` on `in_aqi` and `dominant`.
  - `test_calibrate_matches_old`: same comparison for `calibrate` with the Delhi feed fixture.
  - `test_haversine`: Delhi to Mumbai ≈ 1148 km (±5).
  - `test_sky_state_noon` and `test_weather_state_rain`: values equal the old functions' outputs for hour 12.0 and
    `{"weather_code": 63, "cloud_cover": 80}`.
- [ ] **Step 5:** Run `.venv/bin/pytest -q`; expected: all pass.
- [ ] **Step 6:** Commit `Add reused AQI modules and recorded fixtures`.

### Task 2: Streamlit-free data layer with a TTL cache

**Files:**
- Create: `aqifyme/cache.py`, `aqifyme/data.py`
- Test: `tests/test_data.py`

**Interfaces:**
- Consumes: Task 1 modules.
- Produces:
  - `cache.ttl_cache(seconds: int)` decorator; keys on args; `.cache_clear()`.
  - `data._get(url, params, timeout=12, retries=1) -> dict` (the only network call; tests monkeypatch it).
  - `data.fetch_hourly(lat, lon, tz) -> pd.DataFrame` (ttl 300; CPCB columns added), `data.fetch_weather(lat, lon, tz) -> dict`
    (ttl 600), `data.fetch_pollen(lat, lon, tz) -> dict` (ttl 3600; `{}` on failure),
    `data.geocode(q, count=8) -> list[dict]` with keys `name, admin, country, lat, lon, tz` (ttl 86400),
    `data.station_reading(lat, lon) -> dict | None` (logic of old `station_reading`, `MAX_STATION_KM = 20`, token from
    `os.environ.get("WAQI_TOKEN")`, any exception → `None`).
  - `data.UpstreamError(Exception)` raised by `fetch_hourly`/`geocode` when the upstream fails after retries.

- [ ] **Step 1: Write tests:** `test_fetch_hourly_uses_fixture` (monkeypatched `_get` returns `om_aq_delhi.json`;
  frame has `in_aqi`, `dominant`, hourly index, 168 rows), `test_station_none_without_token` (env var unset →
  `None`, `_get` never called), `test_station_far_is_none` (bounds fixture with station moved 30 km away → `None`),
  `test_station_near` (fixtures → dict with `name`, `distance_km < 20`, `pm2_5`), `test_upstream_error`
  (`_get` raises `requests.Timeout` → `UpstreamError`), `test_ttl_cache_expires` (monkeypatch `time.monotonic`).
- [ ] **Step 2:** Run; expected FAIL (module missing).
- [ ] **Step 3:** Implement. Copy request params and parsing from the old `data.py`; `fetch_weather` keeps the old
  `current` and `hourly` variable lists (needs `precipitation_probability`, `weather_code`, `is_day`, `cloud_cover`,
  `visibility`, `uv_index`, `apparent_temperature`, `sunrise`/`sunset` daily).
- [ ] **Step 4:** Run; expected PASS.
- [ ] **Step 5:** Commit `Add Streamlit-free data layer`.

### Task 3: `build_now`, the home-page logic

**Files:**
- Create: `aqifyme/summary.py`
- Test: `tests/test_summary.py`

**Interfaces:**
- Consumes: `data.fetch_hourly/fetch_weather/fetch_pollen/station_reading`, `station.calibrate`, `aqi.*`, `weatherinfo.*`, `sky.*`.
- Produces: `build_now(lat: float, lon: float, tz: str, scale: Literal["cpcb","us"], now: pd.Timestamp | None = None) -> dict`
  where `now` defaults to `pd.Timestamp.now(tz=tz).tz_localize(None)`. Returned dict (JSON-safe: no NaN, numbers
  rounded as shown, times as ISO strings in the place's local time):

```
{ "place": {"lat", "lon", "tz"}, "scale": "cpcb"|"us", "reading_time": iso, "generated_at": iso,
  "aqi": int, "category": {"name", "colour", "emoji", "level"}, "level_cpcb": int,
  "today": {"high": int, "low": int},
  "outlook": {"kind": "worsen"|"improve"|"steady"|"none", "category": str|null, "time": iso|null, "value": int|null,
              "low": int|null, "high": int|null},
  "main_pollutant": {"key": str|null, "label": str|null, "value": float|null, "unit": str|null, "who_ratio": float|null},
  "hourly": [{"time": iso, "aqi": int|null, "colour", "emoji"}]  (now + next 24),
  "daily": [{"date": "YYYY-MM-DD", "min": int, "max": int, "mean": int, "emoji", "colour_min", "colour_max"}],
  "pollutants": [{"key", "label", "name", "unit", "value": float|null, "sub_index": int|null, "who": float|null}],
  "cigarettes": float|null, "since_yesterday": int|null,
  "weather": {"temp", "feels_like", "humidity", "wind_speed", "wind_dir", "visibility_km", "uv", "uv_label",
              "uv_colour", "uv_advice", "emoji", "text", "rain_chance_12h", "is_day"} (each may be null),
  "pollen": {"level", "colour", "main", "grains"} | null,
  "sky": {...sky_state(level_cpcb, local hour), ...weather_state(current)},
  "station": null | {"name", "distance_km", "aqi", "category", "colour", "pm2_5", "time", "url"},
  "correction": null | {"pollutant": "pm2_5"|"pm10", "direction": "under"|"over", "percent": int},
  "scale_categories": [{"max", "name", "colour", "emoji", "description"}] }
```

  Rules carried over exactly from old `render_live` and `outlook_sentence`: calibration applied whenever a station
  exists; `past` = rows at or before `now.floor("h")`; `since_yesterday` = `aqi_now - past[col].iloc[-25]` if
  `len(past) > 25`; `cigarettes` = `cigarettes_per_day(mean of last 24 h pm2_5)`; outlook compares the next 12 h
  peak/low categories against the current level; `rain_chance_12h` = max precipitation probability in `(now, now+12h]`;
  `ALL_POLLUTANTS` = the old app's list (AQI pollutants + `carbon_dioxide`, `dust`). The station's displayed AQI uses
  `in_aqi` for CPCB when present, else `us_aqi`. Outlook is data, not HTML; the front end writes the sentence.

- [ ] **Step 1: Write tests** (all with monkeypatched fetchers from fixtures and a fixed `now`):
  - `test_shape_delhi_cpcb`: every key above present; `json.dumps(result, allow_nan=False)` succeeds.
  - `test_today_high_low` and `test_since_yesterday`: equal values computed directly from the fixture frame.
  - `test_outlook_worsen` / `test_outlook_steady`: hand-built 48-row frames that force each branch.
  - `test_tz_sydney_uses_local_hour`: with `now=None` and `pd.Timestamp.now` frozen to `2026-12-16 02:00 UTC`,
    `reading_time` hour is 13 (Sydney, UTC+11).
  - `test_missing_values_are_null`: drop `dust` and `carbon_dioxide` columns → their `value` is `None`;
    `pollen` is `None` when `fetch_pollen` returns `{}`.
  - `test_no_station_no_correction`: `station_reading` → `None` gives `station is None`, `correction is None`.
  - `test_station_correction`: Delhi fixtures give `correction.direction` in `{"under","over"}` and `station.name`.
  - `test_us_scale`: `scale="us"` uses `us_aqi` and US categories.
- [ ] **Step 2:** Run; expected FAIL.
- [ ] **Step 3:** Implement `build_now` plus a private `_clean(value)` that turns NaN/numpy types into JSON-safe values.
- [ ] **Step 4:** Run; expected PASS.
- [ ] **Step 5:** Commit `Extract home-page logic into build_now`.

### Task 4: API endpoints and local dev server

**Files:**
- Create: `aqifyme/handlers.py`, `aqifyme/http.py`, `api/places.py`, `api/search.py`, `api/now.py`,
  `scripts/dev_api.py`, `vercel.json`
- Test: `tests/test_handlers.py`

**Interfaces:**
- Consumes: `build_now`, `data.geocode`, `locations.*`.
- Produces: pure functions `handle_places() / handle_search(query: dict) / handle_now(query: dict) -> tuple[int, dict, dict]`
  (status, JSON body, headers). `http.make_handler(fn)` returns a `BaseHTTPRequestHandler` subclass; each
  `api/*.py` file is `handler = make_handler(handle_x)`. `scripts/dev_api.py` serves `/api/<name>` on port 8000.
  - `/api/places` body: `{"default_city": "Delhi NCR", "cities": [{"name", "country", "tz", "center": {"lat","lon"},
    "localities": [{"name", "zone", "lat", "lon"}]}]}`.
  - `/api/search?q=` body: `{"results": [geocode rows]}`; `q` stripped, 2 to 80 characters.
  - `/api/now?lat=&lon=&tz=&scale=`: `lat` in [-90, 90], `lon` in [-180, 180], `tz` required and in `zoneinfo.available_timezones()`, `scale` in
    `{"cpcb","us"}` (default `cpcb`).
  - Error copy: 400 `"That location doesn't look right. Pick a place from the list or search again."`;
    502 `"The air-quality service isn't answering right now. Please try again in a minute."`;
    500 `"Something went wrong on our side. Please try again."`.
  - Headers on success per Global Constraints; errors send `Cache-Control: no-store`.
  - `vercel.json`: `{"functions": {"api/*.py": {"maxDuration": 30}}}` (Vercel detects Astro and Python itself).

- [ ] **Step 1: Write tests:** `test_places_shape` (33 cities incl. "Delhi NCR", "London"; every locality has lat/lon),
  `test_now_ok` (monkeypatched `build_now` → 200 and cache header), `test_now_bad_input` (parametrised:
  `lat=abc`, `lat=200`, `tz=Mars/Phobos`, `scale=xyz`, missing `tz` → 400 with the exact copy, no exception text in
  body), `test_now_upstream_down` (`UpstreamError` → 502 copy), `test_now_unexpected` (`ValueError` → 500 copy),
  `test_search_short_query` (`q=" a "` → 400), `test_token_never_in_body` (set `WAQI_TOKEN=secret123`;
  `"secret123"` not in `json.dumps(body)` for `/api/now`).
- [ ] **Step 2:** Run; expected FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run; expected PASS. Then smoke test live upstream: `.venv/bin/python scripts/dev_api.py &` and
  `curl -s "localhost:8000/api/now?lat=28.6315&lon=77.2167&tz=Asia/Kolkata" | head -c 300` shows `"aqi":`. Stop the server.
- [ ] **Step 5:** Commit `Add API endpoints and local dev server`.

### Task 5: Astro site shell, design tokens, base layout

**Files:**
- Create: `package.json`, `astro.config.mjs`, `tsconfig.json`, `src/config/site.ts`, `src/styles/tokens.css`,
  `src/styles/global.css`, `src/layouts/Base.astro`, `src/components/Icon.astro`, `src/pages/404.astro`,
  `public/manifest.webmanifest`, `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/favicon.svg`,
  `public/og.png`, `vitest.config.ts`, `playwright.config.ts`
- Test: `tests/e2e/shell.spec.ts`

**Interfaces:**
- Produces: `Base.astro` props `{title: string, description: string, path: string}`; slots `default`.
  `site.ts` exports `SITE = {name: "AQIfyMe", url: "https://aqifyme.vercel.app", owner: "Vinam Jain",
  email: "vinamjain1212@gmail.com", upiId: "" , country: "India"}` (`upiId` filled when the owner supplies it).
  `Icon.astro` props `{name: string, label?: string}` renders a Lucide SVG inline from `lucide-static`.
  Theme: `<html data-theme="dark|light">`, toggle in header; initial theme from `prefers-color-scheme`.
  CSS custom properties used by later tasks: `--bg`, `--fg`, `--muted`, `--glass`, `--glass-rim`, `--accent`,
  `--neon`, `--pastel-1..4`, `--shadow`, `--radius`, `--aqi-0..5` (CPCB colours from `aqi.CPCB_CATEGORIES`).
- Style decisions (spec "Visual style"): dark = black `#07060b` with purple `#7c3aed`, neon accents, radial glow orbs,
  liquid glass cards (`backdrop-filter: blur(18px) saturate(160%)`, light rim); light = pure white `#ffffff`, pastel
  accents, drop shadows, dot-grid background. Inter variable font via `@fontsource-variable/inter`. Body text meets
  WCAG AA (4.5:1) in both themes.
- Dev proxy: `astro.config.mjs` `vite.server.proxy = {"/api": "http://localhost:8000"}`; `npm run dev` runs Astro;
  `npm run dev:all` runs `scripts/dev_api.py` and Astro together (`concurrently`).

- [ ] **Step 1:** Scaffold with `npm create astro@latest . -- --template minimal --typescript strict --no-install --no-git`,
  then `npm i @fontsource-variable/inter lucide-static` and `npm i -D vitest @playwright/test concurrently`;
  `npx playwright install chromium`.
- [ ] **Step 2: Write test** `shell.spec.ts` (against `npm run preview` via Playwright `webServer`):
  `404` page has `<title>` containing "AQIfyMe", `meta[name=description]`, `meta[property="og:image"]`,
  `link[rel=manifest]`, footer links to `/privacy /terms /cookies /refunds /accessibility /contact /about`,
  theme toggle switches `data-theme`, every focusable element in the header shows a visible focus outline.
- [ ] **Step 3:** Run `npm run build && npx playwright test tests/e2e/shell.spec.ts`; expected FAIL.
- [ ] **Step 4:** Implement. Generate icons and `og.png` (1200x630: wordmark over a sky gradient) with a small
  script using Pillow (`.venv/bin/pip install pillow` locally only; not in `requirements.txt`).
- [ ] **Step 5:** Run; expected PASS.
- [ ] **Step 6:** Commit `Add Astro shell, design tokens and base layout`.

### Task 6: Live sky (TypeScript port)

**Files:**
- Create: `src/scripts/sky.ts`, `src/components/Sky.astro`
- Test: `tests/unit/sky.test.ts`

**Interfaces:**
- Produces: `skyState(level: number, hour: number): SkyState`, `weatherState(current: Record<string, unknown> | null): WeatherFx`,
  `startSky(canvas: HTMLCanvasElement): {set(target: Partial<SkyState & WeatherFx>): void}`. `Sky.astro` renders a
  fixed full-screen `<canvas aria-hidden="true">` behind content plus a static CSS gradient fallback. `home.ts` calls
  `set(now.sky)` after each fetch.
- Port the GLSL `FRAGMENT_SHADER` and the renderer loop from old `sky.py` (`JS`) verbatim in behaviour: half
  resolution, 30 fps cap, pauses when `document.hidden`, eases towards targets by 0.04 per frame. Drop the old
  card-highlight and Streamlit-specific code. With `prefers-reduced-motion: reduce` or no WebGL, show the static
  gradient tinted by AQI level and do not start the loop.

- [ ] **Step 1: Write tests:** `skyState(12, ...)` and `weatherState({weather_code: 63, cloud_cover: 80})` equal the
  Python outputs (hard-code the values printed by `aqifyme.sky` for those inputs); `skyState(0)` gives `day === 0`.
- [ ] **Step 2:** Run `npx vitest run tests/unit/sky.test.ts`; expected FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run; expected PASS. Manually open `npm run dev` and confirm clouds move and the canvas is behind
  content (screenshot with Playwright to `test-results/sky.png`).
- [ ] **Step 5:** Commit `Port the live sky`.

### Task 7: Home page

**Files:**
- Create: `src/pages/index.astro`, `src/scripts/home.ts`, `src/scripts/format.ts`, components `Hero`,
  `HourlyStrip`, `DailyBars`, `Tiles`, `ScaleBar`, `PollutantCards`, `LocationPicker`, `Skeleton`, `ErrorState`
- Test: `tests/unit/format.test.ts`, `tests/e2e/home.spec.ts`, `tests/e2e/fixtures/now_delhi.json`,
  `tests/e2e/fixtures/places.json`

**Interfaces:**
- Consumes: `/api/places`, `/api/search`, `/api/now` (Task 4 shapes), `startSky().set`, CSS tokens, `Icon`.
- Produces: `format.ts`: `fmt(n: number | null, digits = 0): string` ("—" for null), `hourLabel(iso: string): string`
  ("3 PM"), `outlookSentence(o: Outlook, currentName: string): string` (same three wordings as old
  `outlook_sentence`, plain text).
- URL contract (compatible with the old site): `?loc=<locality name>` selects that locality; `?near=<lat>,<lon>`
  uses that point; `?city=<city name>` selects the city's first locality; `?scale=us`. Default: first locality of
  "Delhi NCR". The page updates the URL (`history.replaceState`) when the place changes so links are shareable.
- Layout (spec "Visual style"): hero (place, temperature, big AQI number, category with emoji, H/L, station pill,
  correction note, reading time) over the sky; hourly strip card with outlook sentence; bento grid: daily bars (large
  cell) and tiles (main pollutant, cigarette equivalent with "Source: Berkeley Earth", since yesterday, wind with
  arrow, humidity, visibility, weather, UV, pollen or feels-like), each tile with a coloured left strip in its AQI or
  UV colour; scale bar with "you are here" and each category's description and source (CPCB / US EPA); pollutant cards.
  Hover: lift + glass sheen (disabled under reduced motion). Charts and the sky have text alternatives.
- States: skeleton blocks with the same footprint while loading; `ErrorState` with the API's `error` text and a
  Retry button on non-200; "—" for nulls.
- LocationPicker: city `<select>`, locality `<select>`, search input with results list (debounced 300 ms, min 2
  chars), "Use my location" button (`navigator.geolocation`; on denial show "Location permission was declined.").
  All keyboard operable with labels.

- [ ] **Step 1: Write tests:**
  - `format.test.ts`: `fmt(null) === "—"`, `hourLabel("2026-12-16T15:00") === "3 PM"`, the three outlook wordings.
  - `home.spec.ts` (Playwright `page.route` mocks `/api/*` with the fixtures; `now_delhi.json` is the real
    `build_now` output saved from Task 4's smoke test):
    `test skeleton then reading` (delay the mock 500 ms; skeleton visible, then hero shows the fixture `aqi`);
    `test ?loc deep link` (`/?loc=Anand Vihar` requests `/api/now` with that locality's lat/lon);
    `test ?near deep link`; `test error state and retry` (first call 502, Retry → 200 → reading shown);
    `test nulls show dash` (fixture with `cigarettes: null` → tile shows "—");
    `test keyboard` (Tab reaches city select, locality select, search, Use my location, theme toggle in order);
    `test reduced motion` (`page.emulateMedia({reducedMotion: "reduce"})` → sky canvas not started, fallback visible).
- [ ] **Step 2:** Run; expected FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run && npx playwright test tests/e2e/home.spec.ts`; expected PASS. Screenshot both
  themes at 390 px and 1280 px wide into `test-results/` and look at them.
- [ ] **Step 5:** Commit `Build the home page`.

### Task 8: Cookie banner and consent-gated storage

**Files:**
- Create: `src/scripts/consent.ts`, `src/components/CookieBanner.astro`; modify `Base.astro`, `home.ts`
- Test: `tests/unit/consent.test.ts`, `tests/e2e/consent.spec.ts`

**Interfaces:**
- Produces: `getConsent(): {preferences: boolean} | null`, `setConsent(c: {preferences: boolean}): void`,
  `prefGet(key: string): string | null`, `prefSet(key: string, value: string): void` (no-op without consent),
  `clearPrefs(): void`. Consent itself is stored under `aqf_consent` in `localStorage` (strictly necessary to remember
  the choice). Preference keys: `aqf_place`, `aqf_scale`, `aqf_theme`. All storage calls wrapped in try/catch.
- Banner copy: "AQIfyMe stores nothing about you by default. Allow us to remember your place, AQI scale and theme
  on this device?" Buttons: "Allow" and "No thanks" (equal prominence), link "Cookie policy". Footer link
  "Cookie settings" reopens it. Declining calls `clearPrefs()`.

- [ ] **Step 1: Write tests:** unit: `prefSet` without consent stores nothing; with consent stores; `localStorage`
  stub that throws → no exception and `prefGet` returns null. e2e: banner shows on first visit; "No thanks" hides it
  and a reload keeps the default place; "Allow" + choose London + reload → London; "Cookie settings" reopens it.
- [ ] **Step 2:** Run; expected FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run; expected PASS.
- [ ] **Step 5:** Commit `Add cookie consent and consent-gated preferences`.

### Task 9: About, legal and info pages

**Files:**
- Create: `src/pages/about.astro`, `privacy.astro`, `terms.astro`, `cookies.astro`, `refunds.astro`,
  `accessibility.astro`, `contact.astro`, components `FeatureCards`, `Terminal`, `Tiers`
- Test: `tests/e2e/pages.spec.ts`

**Interfaces:**
- Consumes: `SITE`, `Base.astro`, `/api/now` (Terminal fetches it for Delhi and prints the first ~25 lines of JSON).
- Content (use the `privacy-policy` skill for the privacy draft; plain language; each legal page starts with
  "Last updated: <build date>" and a note that it is a plain-language summary, not legal advice):
  - `/about`: what AQIfyMe is; three feature cards (Live readings corrected with nearby stations; Forecasts for the
    next 4 days; Explanations you can check); Terminal window "Live from our API" (real product demonstration);
    data sources and licences (Open-Meteo / CAMS: CC BY 4.0; WAQI / aqicn.org: attribution required; NASA FIRMS,
    named for later stages); accuracy note (model estimates and station readings can be delayed or wrong; check
    official sources such as CPCB's app for decisions); health disclaimer (information only, not medical advice);
    Tiers: Free ("Everything on the site"), Supporter ("Pay what you like by UPI. Nothing extra is unlocked."),
    Schools ("Free help setting up a classroom display. Email us."), with checkmark bullet lists. If `SITE.upiId` is
    empty, the Supporter button reads "UPI coming soon" and is disabled.
  - `/privacy`: controller Vinam Jain, contact email; what is collected (nothing by default; preferences in the
    browser after consent; your browser's location only when you press "Use my location", sent to our API to look
    up the air and not stored); server logs kept by Vercel (IP, user agent, short retention per Vercel's policy);
    third parties contacted by our server (Open-Meteo, WAQI) and by your browser (Vercel hosting; your UPI app if you
    donate); no analytics, no ads, no selling data; rights under India's DPDP Act 2023 and GDPR/UK GDPR (access,
    correction, deletion, complaint to the Data Protection Board of India or a European data protection authority);
    children; changes.
  - `/terms`: free service provided as-is; not medical or emergency advice; acceptable use (no scraping that
    overloads the API); data source terms apply; liability limited as far as law allows; Indian law, courts of the
    owner's place of residence in India.
  - `/cookies`: table of every storage key (`aqf_consent` necessary; `aqf_place`, `aqf_scale`, `aqf_theme`
    preferences), purpose, duration (until cleared), how to change.
  - `/refunds`: AQIfyMe is free; donations by UPI are voluntary and unlock nothing; a mistaken payment (wrong amount
    or duplicate) is refunded on request by email within 30 days of payment.
  - `/accessibility`: target WCAG 2.1 AA; what works (keyboard, reduced motion, text alternatives, contrast); known
    gaps; how to report a problem by email.
  - `/contact`: Vinam Jain, `mailto:` link, what to write about (wrong readings, accessibility, privacy requests).

- [ ] **Step 1: Write tests** (`pages.spec.ts`): each page returns 200, has one `<h1>`, contains "Vinam Jain" (privacy,
  terms, contact) and `vinamjain1212@gmail.com` (privacy, contact, refunds, accessibility); no page contains "TODO",
  "lorem" or a 9 to 18 digit run that looks like a bank account number (`/\b\d{9,18}\b/`); about page shows three
  `.feature-card`, three `.tier`, and the terminal shows `"aqi"` from the mocked API.
- [ ] **Step 2:** Run; expected FAIL.
- [ ] **Step 3:** Write the pages.
- [ ] **Step 4:** Run the whole suite: `.venv/bin/pytest -q && npx vitest run && npm run build && npx playwright test`;
  expected all PASS.
- [ ] **Step 5:** Commit `Add about, legal and info pages`.

### Task 10: Publish to GitHub and hand off to Vercel

**Files:**
- Create: `README.md` (what it is, run locally with `npm run dev:all`, deploy notes, where `WAQI_TOKEN` goes)
- Modify: `TODO.md` in the old repo: tick "move to custom website" sub-items done so far (local commit only)

- [ ] **Step 1:** `gh repo create Vinam121212/aqifyme --public --source . --push`.
- [ ] **Step 2:** Hand off to the owner, with exact clicks: sign up at vercel.com with GitHub, "Add New Project",
  import `aqifyme`, keep detected settings, add environment variable `WAQI_TOKEN` (same value as in Streamlit Cloud
  secrets), Deploy. Wait for the owner's deployment URL.
- [ ] **Step 3:** Verify live: home loads, `/api/now` for Delhi (`lat=28.6315&lon=77.2167&tz=Asia/Kolkata`) and Sydney
  (`lat=-33.8688&lon=151.2093&tz=Australia/Sydney`) return 200 with `aqi`; Delhi shows a `station` if the token is set;
  response headers include the `s-maxage` cache header; every footer page loads. If the URL is not
  `aqifyme.vercel.app`, update `SITE.url` and redeploy.
- [ ] **Step 4:** Only after the owner confirms: add the "AQIfyMe has moved" banner with the new link to the old
  Streamlit app's hero and push the old repo (this redeploys the old live site).
