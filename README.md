# 🌤️ AQIfyMe

**AQI + verify + me**: live, verified air quality for Delhi NCR, Indian cities and the world.
The successor to the Streamlit version (aqifyme.streamlit.app), rebuilt as a custom website.

## What's inside

- `aqifyme/`: Python package with the AQI maths, station correction and the home-page summary (`build_now`).
- `api/`: Vercel Python functions: `/api/places`, `/api/search?q=`, `/api/now?lat=&lon=&tz=&scale=cpcb|us`.
- `src/`: Astro site (home page with the live WebGL sky, About and legal pages, cookie banner).
- `tests/`: pytest (Python), vitest (`tests/unit`) and Playwright (`tests/e2e`).

## Run it locally

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
npm install && npx playwright install chromium
npm run dev:all        # API on :8000, site on http://localhost:4321
```

Optional: `export WAQI_TOKEN=...` before `npm run dev:all` to turn on live-station correction.

## Test

```bash
.venv/bin/pytest -q tests && npx vitest run && npx playwright test
```

## Deploy (Vercel, free)

1. Import this GitHub repo at vercel.com (Add New Project). Keep the detected settings (Astro + Python functions).
2. Add the environment variable `WAQI_TOKEN` (free token from https://aqicn.org/data-platform/token/).
3. Deploy. Every push to `main` redeploys.

The token lives only in Vercel's settings; it is never in the repo or sent to browsers.

## Settings

`src/config/site.ts` holds the owner's name, contact email, site URL and the UPI ID for donations
(empty shows "UPI coming soon").

## Data

Open-Meteo (CAMS, CC BY 4.0), WAQI / aqicn.org stations, WHO 2021 guidelines, CPCB and US EPA AQI scales.
Information only, not medical advice.
