# Glass, Detail Panels and Effects Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every box on the AQIfyMe home page open a detailed liquid-glass panel, strengthen the glass look,
and add the 10 wow effects, shipped in two rounds.

**Architecture:** A new Python `build_details()` (logic ported from the old `details.py`) behind `/api/details`
returns panel data as JSON. The browser fetches it after the hero renders, draws SVG charts and opens panels.
Effects are independent TypeScript modules behind one `motionAllowed()` gate, using CSS 3D, 2D canvas and the
existing WebGL sky; no Three.js.

**Tech Stack:** Python (pandas), Astro + TypeScript, vitest, Playwright. Existing repo `~/Documents/aqifyme-web`.

**Spec:** `docs/superpowers/specs/2026-12-16-glass-details-effects-design.md`
**Old code to port from (read-only):** `/Users/vinam/Documents/Delhi-AQI-Dashboard/details.py`

## Global Constraints

- Every effect is off when `prefers-reduced-motion: reduce`; none blocks reading or input; the first reading must not appear later than today.
- Effects JavaScript under ~60 KB gzipped in total; no Three.js.
- JSON never contains NaN; errors are friendly JSON; `/api/details` uses the same validation and cache headers as `/api/now`.
- Panel health text keeps the old site's sources (WHO, CPCB, US EPA, Berkeley Earth).
- Keyboard: every clickable box is a `button` or has `role="button"` + `tabindex="0"`; panels trap focus and return it on close.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Opening a panel before `/api/details` arrives** (slow network): the panel shows a skeleton, then fills in; it must not stay empty or throw.
2. **`/api/details` failing** while `/api/now` succeeded: panels show the summary data they already have plus "More detail isn't available right now", never a blank panel.
3. **Searched places outside curated cities**: `ranking` is null and the rank section is omitted, not broken.
4. **Switching place while a panel is open**: the panel closes (or refreshes) instead of showing the old place's data.
5. **Effects on touch devices and with reduced motion**: drag/fling and the carousel work with touch; with reduced motion, nothing animates and every box still opens.

---

## Round 1: glass + detail panels

### Task 1: `build_details()` in Python

**Files:** Create `aqifyme/details.py`; Test `tests/test_details.py`

**Interfaces:**
- Consumes: `data.fetch_hourly/fetch_weather/station_reading`, `station.calibrate`, `aqi.*`, `locations.CITIES/city_locations`, `summary._clean/_iso/_num`.
- Produces: `build_details(lat, lon, tz, scale, city: str | None = None, now: pd.Timestamp | None = None) -> dict`:

```
{ "times": [iso...],                     # hourly, from now-72 h to now+48 h (local)
  "now_index": int,                      # index of the current hour in times
  "aqi": [int|null...], "aqi_other": [int|null...],   # chosen scale and the other scale
  "pollutants": { key: { "values": [float|null...], "stats": {"now","avg24","min24","max24","peak72","peak72_time",
                  "peak_next24","peak_next24_time","sub_index","category","colour"},
                  "profile": {"hours": [float|null x24], "worst": int|null, "best": int|null},
                  "limits": {"who": float|null, "naaqs": float|null},
                  "text": {"name","sources","effects","tips": [str]},
                  "ranking": null | {"rank": int, "of": int, "ties": int,
                                     "rows": [{"name","value","colour","mine": bool}] } } },
  "aqi_profile": {"hours": [...24], "worst", "best"},
  "sub_indices": [{"key","label","value","colour"}],       # sorted high→low
  "health": {"impact","mask","outdoor","purifier","windows","general":[str],"sensitive":[str]},
  "hourly_stats": {"best_window","best_value","worst_window","worst_value","avg_next24","hours_poor_48"},
  "daily_table": [{"date","avg","min","max","category","colour","emoji","main","best_hour","pm25_avg"}],
  "weather": {"times": [...], "wind": [...], "mixing": [...], "humidity": [...], "visibility_km": [...],
              "temp": [...], "uv": [...], "rain_prob": [...]},
  "categories": [{"max","name","colour","emoji","description"}] }
```

  Rules ported exactly from old `DetailBuilder`: pollutant stats, `hour_profile` (mean by hour of day over past data),
  ranking (top 5 + mine, ties share a rank) only when `city` is a curated city (uses one batched Open-Meteo request
  like old `fetch_all_current`, ttl 300); hourly best/worst window = 2-hour rolling mean over 06:00–21:00 of the next
  48 h; hours ≥ Poor = count over next 48 h of AQI > 200 (CPCB) or > 150 (US). `TIPS` copied from old `details.py`
  into `aqifyme/texts.py`.

- [ ] **Step 1: Write tests** (fixtures + fixed `now`, as in `test_summary.py`): `test_details_shape_and_json_safe`
  (all keys; `json.dumps(allow_nan=False)`; `len(times) == 121`; `times[now_index] == "2026-12-16T22:00"`);
  `test_pollutant_stats_match_frame` (pm2_5 `avg24`, `peak72` equal values computed from the fixture frame);
  `test_profile_worst_best` (equals `groupby(hour).mean().idxmax()/idxmin()`); `test_ranking_curated_city`
  (monkeypatched batched fetch with 3 localities → rank/of/ties and `mine` flag right); `test_ranking_none_for_search`
  (`city=None` → every `ranking is None`); `test_hourly_stats_poor_hours` (synthetic frame → exact count);
  `test_missing_pollutant_columns` (drop `dust` → `values` all None, stats None, no exception).
- [ ] **Step 2:** Run `.venv/bin/pytest -q tests/test_details.py`; expected FAIL (module missing).
- [ ] **Step 3:** Implement. Reuse `summary`'s parallel fetch pattern; factor the fetch+calibrate block into
  `summary._load(lat, lon, tz) -> (hourly, weather, pollen, stn, correction)` and use it from both.
- [ ] **Step 4:** Run the whole Python suite; expected PASS.
- [ ] **Step 5:** Commit `Add build_details for the detail panels`.

### Task 2: `/api/details` endpoint

**Files:** Modify `aqifyme/handlers.py`; Create `api/details.py`; Modify `scripts/dev_api.py`; Test `tests/test_handlers.py`

**Interfaces:** Produces `handle_details(query) -> (status, body, headers)`; `city` must be a key of `CITIES` or absent
(an unknown city is ignored, not an error).
- [ ] **Step 1: Tests:** `test_details_ok` (monkeypatched `build_details`, 200 + cache header, `city` passed through),
  `test_details_bad_input` (same parametrised cases as `/api/now` → 400), `test_details_unknown_city_ignored`
  (`city=Atlantis` → called with `city=None`), `test_details_upstream_down` (502); extend
  `test_vercel_entry_points_are_handler_classes` to include `details`.
- [ ] **Step 2:** Run; expected FAIL. **Step 3:** Implement. **Step 4:** Run; PASS; live smoke via `scripts/dev_api.py`
  and save `tests/e2e/fixtures/details_delhi.json` from it. **Step 5:** Commit `Add /api/details`.

### Task 3: Stronger liquid glass

**Files:** Modify `src/styles/global.css`, `src/layouts/Base.astro`, `src/components/LocationPicker.astro`;
Create `src/scripts/glass.ts`; Test `tests/e2e/glass.spec.ts`

**Interfaces:** Produces `initGlass(): void` (one pointermove listener that sets `--mx`/`--my` on the hovered `.glass`
element). Class `.glass` applies to `.card`, the header bar and the picker: stronger blur and saturation, inner light
rim, specular radial highlight at `--mx/--my`, a thin chromatic edge (pink/cyan inset shadows), refraction
approximated with `backdrop-filter: blur() saturate() contrast() brightness()` plus an SVG `feDisplacementMap`
filter on browsers that support `backdrop-filter: url()`, falling back silently.
- [ ] **Step 1: Test:** hovering a tile sets `--mx` on it; header and picker have class `glass`; with reduced motion the
  highlight does not move (`--mx` unset). **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS + screenshot both themes and look.
  **Step 5:** Commit `Strengthen the liquid glass`.

### Task 4: Panel framework and SVG charts

**Files:** Create `src/scripts/panel.ts`, `src/scripts/chart.ts`, `src/components/Panel.astro`; Modify `index.astro`,
`render.ts`, `home.ts`; Test `tests/unit/chart.test.ts`, `tests/e2e/panel.spec.ts`

**Interfaces:**
- `chart.ts`: `lineChart(o: {times: string[]; series: {label: string; values: (number|null)[]; colour: string}[];
  nowIndex?: number; hlines?: {value: number; label: string; colour: string}[];
  bands?: {max: number; colour: string}[]; unit: string; height?: number}): string` (SVG string with `role="img"`
  and an `aria-label` summarising min, max and now); `barRows(rows: {label: string; value: number; colour: string;
  text: string; mine?: boolean}[], max?: number): string`; `hourProfile(p: {hours: (number|null)[]; worst: number|null;
  best: number|null}, colour: (v: number) => string): string`.
- `panel.ts`: `openPanel(key: string): void`, `closePanel(): void`, `registerPanels(order: string[],
  build: (key: string) => {title: string; html: string; summary: string}): void`. Every element with `data-detail="<key>"`
  opens that panel on click/Enter/Space. ‹ › buttons and ArrowLeft/ArrowRight move through `order`; Esc closes;
  focus trapped; focus returns to the opener; `#detail=<key>` in the URL hash opens it on load and is cleared on close.
  "Copy" copies `summary`. Emits `aqf:panel-close` (Round 2 hooks particle disintegration on it).
- `home.ts` fetches `/api/details` (same params + `city`) after rendering `/api/now`; keeps it in module state;
  clears it and closes any open panel on place change.
- [ ] **Step 1: Tests:** unit: `lineChart` with a null gap emits two path segments; `aria-label` contains min and max;
  `barRows` widths proportional. e2e (mocked APIs): clicking the hero opens a dialog titled "Air Quality Index";
  ArrowRight moves to the next panel; Esc closes and focus returns to the hero; `/#detail=pm2_5` opens PM2.5 on load;
  details delayed 1 s → panel shows skeleton then chart; details 502 → panel shows "More detail isn't available right
  now" plus the summary numbers; changing city with a panel open closes it.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** Commit `Add detail panel framework and charts`.

### Task 5: Panel content for every box

**Files:** Create `src/scripts/panels.ts`; Test `tests/e2e/panels-content.spec.ts`

**Interfaces:** `buildPanel(key: string, now: Now, details: Details | null): {title; html; summary}` for keys
`aqi, hourly, daily, scale, main, cig, change, wind, humidity, visibility, weather, uv, pollen, feels` and every
pollutant key. Content per spec section "Goals" (old `DetailBuilder` views). Order: `aqi, hourly, daily, main, cig,
change, wind, humidity, visibility, weather, uv, pollen|feels, scale, pm2_5, pm10, nitrogen_dioxide, ozone,
carbon_monoxide, sulphur_dioxide, carbon_dioxide, dust`.
- [ ] **Step 1: Test** each key opens with a title and at least one `svg[role=img]` or table; PM2.5 panel shows
  "WHO" limit line label, rank section for a curated city, no rank section for a searched place; AQI panel shows the
  four "what to do" items. **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS; screenshot two panels per theme and
  look. **Step 5:** Commit `Fill every detail panel`. Then push `main` (auto-deploys) and verify live.

## Round 2: effects

### Task 6: Motion gate, clip-path reveal, genie scroll, 3D flythrough

**Files:** Create `src/scripts/fx/motion.ts`, `src/scripts/fx/reveal.ts`, `src/scripts/fx/flythrough.ts`; Test `tests/e2e/fx.spec.ts`
**Interfaces:** `motionAllowed(): boolean` (false under reduced motion or `?fx=off`); `initReveal()` adds
`.fx-clip` (sections) and `.fx-genie` (cards) via IntersectionObserver, each element animating once; `initFlythrough()`
drives `--fly` (0..1) from scroll position over the first viewport and applies `perspective` + `rotateX/translateZ`
to `.home` content and the sky.
- [ ] Tests: sections gain `data-revealed` after scrolling into view; with reduced motion all are revealed immediately
  with no transform; `--fly` changes with scroll. FAIL → implement → PASS → commit `Add reveal, genie and flythrough effects`.

### Task 7: Liquid cursor reveal and hyperspace tunnel

**Files:** Create `src/scripts/fx/cursor-reveal.ts`, `src/scripts/fx/hyperspace.ts`
**Interfaces:** `initCursorReveal(hero: HTMLElement)`: a canvas smog layer (opacity tied to AQI level) over the hero sky;
pointer movement erases soft blobs that refill over ~2 s; `playHyperspace(ms = 900): Promise<void>`: full-screen
canvas star streaks, resolves when done; `home.ts` awaits it in parallel with the fetch on city change only.
- [ ] Tests: after `pointermove` over the hero, canvas pixel alpha at that point drops; city change shows
  `[data-hyperspace]` and removes it within 1.5 s; reduced motion: neither canvas exists. FAIL → implement → PASS →
  commit `Add liquid cursor reveal and hyperspace tunnel`.

### Task 8: Agent build intro and cylinder carousel

**Files:** Create `src/scripts/fx/agent-build.ts`, `src/scripts/fx/carousel.ts`
**Interfaces:** `playAgentBuild(): Promise<void>`: once per session (`sessionStorage` `aqf_built`, wrapped in try/catch),
cards start scattered/blurred and assemble with staggered transforms, headings type in; total ≤ 2.5 s; any key or
click finishes instantly. `initCarousel(container: HTMLElement)`: hourly cells placed on a 3D drum
(`rotateY(i*θ) translateZ(r)`); drag/wheel/ArrowLeft/ArrowRight spin it; "Now" faces front initially; still opens the
hourly panel on click (not on drag).
- [ ] Tests: first visit has `[data-building]` then not within 3 s; second visit in same session skips it; pressing a key
  skips; carousel: ArrowRight rotates by one step (`--rot` changes); click without drag opens the hourly panel.
  FAIL → implement → PASS → commit `Add agent build intro and hourly carousel`.

### Task 9: Tile flip, click momentum, particle disintegration

**Files:** Create `src/scripts/fx/flip.ts`, `src/scripts/fx/momentum.ts`, `src/scripts/fx/disintegrate.ts`
**Interfaces:** `initFlip()`: each tile gets a small "↻ More" button that flips it (`rotateY(180deg)`) to a back face
with one extra fact (from `details`); the front still opens the panel. `initMomentum(grid: HTMLElement)`: pointer
drag on a pollutant card moves it; release applies velocity with friction 0.92/frame and a spring back to its slot;
a drag over 6 px suppresses the click. `disintegrate(el: HTMLElement): Promise<void>`: snapshot the panel's
bounding box into a grid of ~1,200 particles drawn on a canvas, coloured from the panel's computed background and
text colours, drifting up/right and fading over 900 ms; called on `aqf:panel-close`.
- [ ] Tests: flip button toggles `data-flipped`; dragging a card 80 px then releasing returns it to its slot within 2 s
  and does not open a panel; closing a panel adds `[data-dust]` canvas that is removed within 1.5 s; reduced motion:
  no flip animation (back face swaps instantly), no drag, no dust. FAIL → implement → PASS → commit
  `Add tile flip, momentum and particle disintegration`.

### Task 10: Budget check, review, ship

- [ ] `npm run build` then gzip-size the built effect scripts; expected total ≤ 60 KB gzipped.
- [ ] Full suites green; final whole-branch review; fix Critical/Important with tests.
- [ ] Merge to `main`, push (auto-deploys), verify live in a browser (no console errors; panels and effects work;
  reduced-motion check), update `TODO.md` ticks in the old repo.
