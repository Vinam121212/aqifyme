# AQIfyMe web: design

Date: 16 Dec 2026. Status: approved direction, written up for planning.

## Intent

AQIfyMe ("AQI + verify + me") is a free air-quality site: live AQI, forecasts and explanations for Delhi NCR localities,
9 other Indian cities and 23 world cities, plus place search. Today it runs on Streamlit
(`~/Documents/Delhi-AQI-Dashboard`, live at aqifyme.streamlit.app).

Streamlit controls the page structure and `<head>` and limits custom JavaScript. That blocks what the owner wants next:
full-page visual effects, a specific visual style, an installable app, link previews, a cookie banner and legal pages.
So the front end is rebuilt from scratch as a normal website. The working Python "brain" (AQI maths, station correction,
cause analysis, planner) is kept and served as an API. It has no automated tests today, and much of the home-page logic
(high/low, change since yesterday, station choice, when to apply the correction, daily ranges) lives inside `app.py`;
that logic is pulled out into modules and covered by new tests.

Usage is low, so the new site does not need feature parity to launch. It ships a Version 1 and grows tab by tab.

## Goals

- Version 1 live on a free host: home page with the big AQI reading, animated sky, hourly and daily forecast,
  city/locality picker and place search, plus legal pages and cookie banner, in the owner's chosen style.
- Pages render instantly (static HTML + skeleton loaders); data fills in from the API.
- Later stages add the remaining tabs one at a time, then the wow effects, then the rest of `TODO.md`.

## Non-goals (Version 1)

- Trends, Planner, Why?, Map, Compare, History, Health, Learn, exposure log, share cards, alerts, Telegram digest
  changes, Hindi translation. These come in later stages (order in "Stages").
- Accounts, in-site checkout or card payments, user-generated content.
- Custom domain (owner declined paid options; use the free `*.vercel.app` address).

## Anti-goals

- Fake testimonials or reviews, anywhere, ever.
- Unsupported claims ("most accurate AQI"). Health statements must cite a source.
- Collecting anything beyond what a feature needs. No analytics or tracking in Version 1.
- Breaking or deleting the Streamlit site. It stays as-is until Version 1 is live, then shows a "we've moved" link.

## Constraints

- Free only: Vercel Hobby plan (front end + Python serverless functions), GitHub.
- WAQI token is secret: lives only in Vercel environment variables, never in the repo or the browser.
- Python serverless bundle must stay under Vercel's 250 MB unzipped limit (pandas + numpy fit).
- Open-Meteo, NASA FIRMS and the WAQI API are the data sources; respect their terms and credit them.
- Every animation respects `prefers-reduced-motion`.

## Approaches considered

1. **Vercel for both: Astro front end + Python serverless API reusing existing modules (chosen).** One repo, push to
   deploy, static pages load instantly, the tested science code is reused. Cost: a free Vercel account; Python cold
   starts of a few seconds, hidden by CDN caching and skeleton loaders.
2. Rewrite everything in TypeScript, calling Open-Meteo from the browser, with one tiny function to hide the WAQI
   token. Fastest site, but re-writes and re-tests ~1,000 lines of science code. Rejected: risk without visible gain.
3. Python server on Hugging Face Spaces + static front end elsewhere. Free server sleeps; first visit can take 30 s+,
   which defeats the faster-load goal. Rejected.

The owner chose to start the front end from scratch and keep the Python logic, and to leave Streamlit running until
Version 1 is live.

## Architecture

New folder `~/Documents/aqifyme-web`, new public GitHub repo `Vinam121212/aqifyme`, deployed on Vercel.

```
aqifyme-web/
  api/            Python serverless functions (one file per endpoint, Vercel convention)
  aqifyme/        reused Python modules: aqi.py, station.py, locations.py, planner.py, causes.py,
                  and a Streamlit-free data.py (simple in-process TTL cache instead of st.cache_data)
  tests/          pytest for the Python side
  src/            Astro site: pages/, components/, styles/, scripts/ (sky, effects)
  public/         icons, manifest.webmanifest, fonts (self-hosted)
```

### API (Version 1)

All responses are JSON, with `Cache-Control: public, s-maxage=300, stale-while-revalidate=600` so Vercel's CDN serves
most requests without running Python.

- `GET /api/places` → cities with their localities (from `locations.py`). Cached for a day.
- `GET /api/search?q=` → place search (Open-Meteo geocoding, as `data.geocode` does today).
- `GET /api/now?lat=&lon=&tz=&scale=cpcb|us` → everything the home page needs: current reading (station-corrected
  when a WAQI station is within 20 km, as today), main pollutant, all pollutant values and sub-indices, 24 h hourly,
  daily ranges for ~4 days, today's high/low, change since yesterday, weather (wind, humidity, visibility, cloud,
  rain/snow/storm/fog flags for the sky), sunrise/sunset, and which source was used (model or station + station name
  and distance).

Behaviour stays identical to the current site's for the same inputs: before extracting, record the current app's
outputs for a few places from saved API responses and use them as reference data in tests. Errors return a JSON error with a friendly message,
never a stack trace.

### Front end

- Astro with plain TypeScript; no React needed in Version 1.
- Pages: `/` (home), `/about` (what the site is, data credits and licences, accuracy note, health disclaimer),
  `/privacy`, `/terms`, `/cookies`, `/refunds` ("AQIfyMe is free; no payments"), `/accessibility`, `/contact`.
- **Version 1 home page contents** (builder's call, matching today's `render_live` hero): big AQI reading and category,
  today's high/low, 12-hour outlook sentence, 24 h hourly strip, daily low-to-high range bars, AQI scale bar with
  "you are here", pollutant cards (value, sub-index, WHO comparison), detail tiles (main pollutant, cigarette equivalent
  citing Berkeley Earth, change since yesterday, wind, humidity, visibility, UV, temperature and weather description),
  the "forecast corrected using live station X" note, "Use my location", and `?loc=` deep links compatible with the old
  site's. Category health descriptions cite CPCB / US EPA. Share card and auto-refresh pill come in a later stage.
- Home page shows skeleton loaders until `/api/now` returns, then the reading. Last location and settings
  (scale, theme) are kept in `localStorage` only after cookie-banner consent for "preferences"; without consent the
  site still works and forgets on reload.
- Live animated sky: port the existing WebGL shader from `sky.py` unchanged in look, driven by AQI, time of day and
  weather. Off for reduced-motion users (static gradient instead).
- Installable: web manifest, icons, theme colour. Open Graph + Twitter meta tags and a static preview image.
- Accessibility baseline: semantic HTML, keyboard navigation, visible focus, text alternatives for charts and the sky,
  WCAG AA contrast for body text in both themes.

### Visual style (owner's list; all wanted)

Harsh, rainbow, neon and pastel colours; purple-and-black; pure white backgrounds; drop shadows; liquid glass; soft
rounded corners; Lucide icons; sparkle icons; emojis; animated arrows; Inter (self-hosted, not Google Fonts);
coloured left strips on cards; three feature cards in a row; bento grids; terminal windows; radial glow orbs; dot-grid
backgrounds; hover animations; checkmark bullet lists; three pricing tiers; em dashes and "it's not X, it's Y" copy.

How the clashing pairs fit (builder's call within this frame):
- **Dark theme:** purple-and-black, neon accents, radial glow orbs, liquid glass over the sky.
- **Light theme:** pure white background, pastel accents, drop shadows, dot-grid background.
- **AQI colours:** the six AQI categories use the "harsh" rainbow scale, as health-colour conventions expect.
- **Home page below the reading:** bento grid of detail tiles (pollutants, wind, humidity...), coloured left strip
  per tile in its AQI colour.
- **Three feature cards in a row** on `/about`, a **terminal window** showing the live API response for the current
  place as a "real product demonstration", and **three tiers** (Free / Supporter / Schools), every tier free or
  donation-based and labelled as such.
- Emojis in headings and labels as the current site does; Lucide icons for UI controls; sparkle icon marks new
  features.

### Legal and privacy pages

Written for a free, non-commercial site run by an individual in India with worldwide visitors (India DPDP Act 2023,
GDPR/UK GDPR). Pages state: what is stored (preferences in the browser, only with consent), that no analytics or
tracking runs, which third-party services are contacted (Open-Meteo, WAQI, NASA FIRMS, Vercel hosting; map tiles once
the map ships), not medical advice, data may be delayed or wrong, credits and licences. Plain-language templates,
not legal advice; flagged to the owner for review.

## Who does what (builder's call)

- Claude creates the GitHub repo `Vinam121212/aqifyme` (public) with `gh` and pushes to it.
- The owner signs up for Vercel, imports the repo, and adds `WAQI_TOKEN` as an environment variable. Until then the
  API falls back to the model-only reading (as the current site does without a token), and all tests run offline.
- At launch, Claude adds the "we've moved" notice to the Streamlit repo after the owner confirms, since that push
  updates the live old site.

## Owner details and support

- Site run by **Vinam Jain**, contact **vinamjain1212@gmail.com** (shown as plain email on `/contact`, privacy and
  terms pages; no contact form).
- **Support:** the Supporter tier takes voluntary donations that go to the owner's HSBC account via **UPI** (UPI ID and
  QR code on the page; works for payers in India). Never publish the bank account number or IFSC. International
  donations (e.g. Ko-fi or PayPal paying out to the same bank) are a later option. The other two tiers stay free.
- Because money can now be received: `/refunds` covers donations (voluntary, no goods or services in return; mistaken
  payments refunded on request by email within 30 days), the privacy page names UPI / the payer's UPI app as the
  processor and says the site itself stores no payment details, and the tier copy makes clear nothing is unlocked.

## Stages

1. **Version 1** (this plan): API (places, search, now), home page, sky, style system with both themes, legal pages,
   cookie banner, manifest/meta, tests, deploy to Vercel, Streamlit "we've moved" notice.
2. Tabs one at a time: Forecast detail, Planner, Why?, Trends, Map, Compare, History, Health, Learn.
3. Wow effects (liquid cursor reveal, 3D page flythrough, click momentum, particle disintegration, genie scroll,
   3D flip, hyperspace tunnel, clip-path reveal, cylinder carousel, agent build). Use find-skills first.
4. Remaining `TODO.md` items (saved places, leaderboard, indoor guide, health check action, project report...).

## Testing

- pytest: AQI maths, station correction and the `/api/now` shape against recorded API responses (no network in tests).
- Front end: build passes; Playwright smoke test of the home page with a mocked API (reading shown, skeleton first,
  keyboard reachable, reduced-motion disables the sky); legal pages render.
- After deploy: load the live URL and check `/api/now` for Delhi and one world city.

## Decided by the owner

- Custom website instead of Streamlit; front end from scratch, keep the Python logic.
- Stage the work; Version 1 does not need every tab.
- Keep Streamlit running until Version 1 is live.
- The full visual style list above, including liquid glass and emojis. Never fake reviews.
- Free hosting only; Vercel account (owner signs up with GitHub).

## Left to the builder

Component structure, CSS approach, exact palette values, chart library for later stages, cache implementation,
endpoint parameter details beyond the above, file layout inside `src/`.
