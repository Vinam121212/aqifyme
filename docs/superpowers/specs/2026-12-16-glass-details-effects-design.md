# AQIfyMe web: liquid glass, detail panels and wow effects

Date: 16 Dec 2026. Status: approved by the owner ("ok do").

## Intent

Version 1 is live (https://aqifyme.vercel.app) but feels thin next to the old Streamlit site: boxes can't be opened,
the glass look is mild, and none of the 10 "wow effects" from `TODO.md` exist. The owner wants the site to feel rich
and impressive: more liquid glass, every box clickable into a detailed panel, and the crazy animations.

## Goals

**Round 1: glass + detail panels**
- Stronger liquid glass on every card, the header and the place picker: refraction of the live sky behind, a specular
  highlight that follows the cursor, light rims, a subtle chromatic edge.
- Click (or Enter/Space on) any box: hero reading, hourly strip, daily bars, every tile (main pollutant, cigarettes,
  since yesterday, wind, humidity, visibility, weather, UV, pollen/feels like), the AQI scale and every pollutant card.
  It opens a large glass panel. ‹ › buttons and arrow keys move between panels, Esc or the close button closes, focus
  is trapped while open and returns to the box on close. A "Copy" button copies a one-line summary.
- Panel content matches the old site's `details.py` `DetailBuilder` views:
  - Pollutant: now / 24 h average / 24 h range / 72 h peak / next 24 h peak / sub-index; 72 h history + 48 h forecast
    chart with WHO and India limit lines; hour-of-day profile with usual worst and best hour; bars against WHO and
    NAAQS limits; sources; health effects; rank across the city's localities (curated cities only); protection tips.
  - AQI (hero): both scales, 24 h average, today's high/low, main pollutant; "what to do right now" (mask, outdoors,
    purifier, windows from `aqi.HEALTH`); AQI chart with category bands; sub-index bars; how it's calculated.
  - Hourly, daily, scale, cigarettes, since yesterday, wind (+ mixing height), humidity, visibility, weather, UV,
    pollen: the same views as the old site.
- The panel data comes from a new endpoint, `/api/details`, fetched in the background after the hero renders, so the
  first load stays fast. Panels show a skeleton if opened before it arrives.

**Round 2: the 10 effects** (all off under `prefers-reduced-motion`, and none blocks reading or input)

| Effect | Where |
|---|---|
| Agent build | First visit per session: the page assembles itself (cards fly into place, text types in) in under 2.5 s; skippable by any key/click |
| Hyperspace tunnel | Plays for ~0.9 s when the city changes, while data loads |
| 3D page flythrough | As you scroll from the hero, the camera tilts and glides from the sky down into the content (CSS 3D perspective) |
| Liquid cursor reveal | In the hero, the cursor wipes a soft-edged hole through a smog layer to show the clean sky beneath |
| Genie scroll | Cards entering the viewport pour in from a point, like macOS genie |
| Clip-path reveal | Each section wipes open with an animated clip-path as it scrolls in |
| Cylinder carousel | The hourly strip becomes a 3D drum; drag, scroll or arrow keys spin it; "Now" faces front |
| 3D project flip | Tiles flip on a button/long-press to show a fact on the back (front stays the default and opens the panel on click) |
| Object click momentum | Pollutant cards can be flung: drag and release, they glide with momentum and settle back into the grid |
| Particle disintegration | Closing a detail panel turns it into dust particles that drift away |

## Non-goals

New tabs (Planner, Why?, Map…) are not part of this work. No new data sources. No paid libraries or services.

## Anti-goals

- Effects that hide data, trap keyboard users, or make the first reading appear later than now.
- A heavy bundle: effects JavaScript stays under ~60 KB gzipped; no Three.js (CSS 3D + 2D canvas + the existing
  WebGL are enough).
- Health claims without a source (panel text keeps the old site's sources: WHO, CPCB, US EPA, Berkeley Earth).

## Constraints

Same as Version 1: free hosting, token server-side only, JSON never contains NaN, friendly errors, WCAG AA text,
reduced motion respected. Python functions stay under Vercel's 30 s limit.

## Approaches considered

1. **Server computes panel data, browser draws it (chosen).** A new `/api/details` reuses the old `DetailBuilder`
   maths in Python (already proven) and returns data, not HTML; the front end draws SVG charts and panels.
2. Send raw hourly series and compute stats in TypeScript. Less server work, but re-implements tested logic.
3. Server returns HTML like the old site. Fastest to port, but mixes markup into the API and makes the effects and
   theming harder.

Effects use plain TypeScript, CSS 3D transforms and 2D canvas (no Three.js) to meet the size and speed budget.

## API: `/api/details?lat=&lon=&tz=&scale=&city=`

Same validation and caching as `/api/now`; `city` optional (enables ranking for curated cities). Returns:
`series` (hourly times and values for AQI, each pollutant and the needed weather fields over now-72 h..now+48 h),
`stats` per pollutant, `profile` (hour-of-day averages, worst/best hour) per pollutant and for AQI,
`ranking` per pollutant (top 5 + your locality, rank, ties) or null, `health` (mask/outdoors/purifier/windows/impact),
`text` (sources, effects, tips per pollutant; how-it's-calculated copy), `limits` (WHO, NAAQS). Exact shape is set in
the plan.

## Decided by the owner

The approach and every effect placement above, shipped in two rounds, each going live when done.

## Left to the builder

Chart drawing details, exact animation timings and easing, file layout, how glass refraction is approximated.
