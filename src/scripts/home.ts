// Home page controller: picks the place from the URL or preferences, fetches /api/now, renders, handles errors.
import { prefGet, prefSet } from './consent';
import { fmt } from './format';
import * as R from './render';
import { startSky, type SkyHandle } from './sky';
import { closePanel, hashKey, openPanel, refreshPanel, registerPanels } from './panel';
import { buildPanel, PANEL_ORDER, type Details, type DetailState } from './panels';

interface Locality { name: string; zone: string; lat: number; lon: number }
interface City { name: string; country: string; tz: string; center: { lat: number; lon: number }; localities: Locality[] }
interface Places { default_city: string; cities: City[] }
interface Place { name: string; zone: string; lat: number; lon: number; tz: string; city?: string; country?: string }
type Scale = 'cpcb' | 'us';

const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
let places: Places | null = null;
let current: Place | null = null;
let scale: Scale = 'cpcb';
let sky: SkyHandle | null = null;
let request = 0;
let nowData: R.Now | null = null;
let detailState: DetailState = { status: 'loading' };
let hashPending: string | null = null;   // #detail=<key> from the first URL, opened once the reading is in

const browserTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

function validTz(tz: string | null | undefined): tz is string {
  if (!tz) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
}

function dist(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

function fromLocality(city: City, loc: Locality): Place {
  return { ...loc, tz: city.tz, city: city.name, country: city.country };
}

function findLocality(name: string): Place | null {
  for (const c of places?.cities ?? []) {
    const l = c.localities.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (l) return fromLocality(c, l);
  }
  return null;
}

/** A point: named after, and in the timezone of, the nearest tracked city if within 300 km; else the browser's timezone. */
function nearPlace(lat: number, lon: number, name?: string): Place {
  let best: City | null = null;
  let bestKm = Infinity;
  for (const c of places?.cities ?? []) {
    const km = dist(c.center, { lat, lon });
    if (km < bestKm) { best = c; bestKm = km; }
  }
  const near = best && bestKm <= 300 ? best : null;
  return { name: name || 'Your location', zone: near ? `Near ${near.name}` : 'Custom place', lat, lon, tz: near?.tz ?? browserTz() };
}

function placeFromUrl(): Place | null {
  const q = new URLSearchParams(location.search);
  const s = q.get('scale');
  if (s === 'us' || s === 'cpcb') scale = s;
  const near = q.get('near');
  if (near) {
    const [lat, lon] = near.split(',').map(Number);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      const p = nearPlace(lat, lon, q.get('name') ?? undefined);
      const tz = q.get('tz');
      return validTz(tz) ? { ...p, tz } : p;
    }
  }
  const loc = q.get('loc');
  if (loc) { const p = findLocality(loc); if (p) return p; }
  const city = q.get('city');
  if (city) {
    const c = places?.cities.find((x) => x.name.toLowerCase() === city.toLowerCase());
    if (c) return fromLocality(c, c.localities[0]);
  }
  return null;
}

function savedPlace(): Place | null {
  try {
    const p = JSON.parse(prefGet('aqf_place') ?? 'null');
    return p && typeof p.lat === 'number' && typeof p.lon === 'number' && validTz(p.tz) ? p : null;
  } catch { return null; }
}

function defaultPlace(): Place {
  const c = places!.cities.find((x) => x.name === places!.default_city) ?? places!.cities[0];
  return fromLocality(c, c.localities[0]);
}

function syncUrl(p: Place) {
  const q = new URLSearchParams();
  if (p.city && findLocality(p.name)) q.set('loc', p.name);
  else { q.set('near', `${p.lat},${p.lon}`); q.set('name', p.name); q.set('tz', p.tz); }
  if (scale === 'us') q.set('scale', 'us');
  history.replaceState(null, '', `${location.pathname}?${q}`);
}

function fillPicker(p: Place) {
  const citySel = $<HTMLSelectElement>('#city');
  const locSel = $<HTMLSelectElement>('#locality');
  const city = places!.cities.find((c) => c.name === p.city);
  citySel.innerHTML = (city ? '' : '<option value="">Other place</option>') +
    places!.cities.map((c) => `<option${c.name === p.city ? ' selected' : ''}>${R.esc(c.name)}</option>`).join('');
  locSel.innerHTML = city
    ? city.localities.map((l) => `<option${l.name === p.name ? ' selected' : ''}>${R.esc(l.name)}</option>`).join('')
    : `<option>${R.esc(p.name)}</option>`;
  citySel.disabled = false;
  locSel.disabled = !city;
  $<HTMLSelectElement>('#scale').value = scale;
}

function setStatus(msg: string) { $('#picker-status').textContent = msg; }

function query(p: Place) {
  return `lat=${p.lat}&lon=${p.lon}&tz=${encodeURIComponent(p.tz)}&scale=${scale}`;
}

async function loadDetails(p: Place, id: number) {
  const extra = p.city ? `&city=${encodeURIComponent(p.city)}&loc=${encodeURIComponent(p.name)}` : '';
  try {
    const res = await fetch(`/api/details?${query(p)}${extra}`);
    const body = await res.json();
    if (id !== request) return;
    detailState = res.ok ? { status: 'ok', data: body as Details } : { status: 'error' };
  } catch {
    if (id !== request) return;
    detailState = { status: 'error' };
  }
  refreshPanel();
}

function clearReading(p: Place | null) {
  nowData = null;
  if (p) $('[data-hero-place]').textContent = p.name;
  $('[data-hero-zone]').textContent = p ? `📍 ${p.zone}` : '';
  $('[data-hero-aqi]').textContent = '—';
  $('[data-hero-category]').textContent = 'No reading';
  for (const sel of ['[data-hero-hl]', '[data-hero-station]', '[data-hero-time]', '[data-sky-text]', '[data-outlook]', '[data-hours]', '[data-daily]', '[data-tiles]', '[data-scale]', '[data-pollutants]']) $(sel).innerHTML = '';
}

function showError(message: string) {
  clearReading(current);
  $('[data-error]').innerHTML = `<div class="card error-box" role="alert"><p style="margin:0">😵 ${R.esc(message)}</p>
    <button class="btn" type="button" data-retry>Retry <span class="arrow" aria-hidden="true">↻</span></button></div>`;
  $('[data-hero]').setAttribute('aria-busy', 'false');
  $('[data-error] [data-retry]').addEventListener('click', () => current && load(current));
}

function render(p: Place, n: R.Now) {
  $('[data-error]').innerHTML = '';
  const hero = $('[data-hero]');
  hero.setAttribute('aria-busy', 'false');
  $('[data-hero-zone]').textContent = `📍 ${p.zone}${p.city && p.city !== p.zone ? `, ${p.city}` : ''}${n.weather.temp !== null ? ` · ${fmt(n.weather.temp)}°C` : ''}`;
  $('[data-hero-place]').textContent = p.name;
  $('[data-hero-aqi]').textContent = fmt(n.aqi);
  $('[data-hero-category]').innerHTML = `<span class="dot" style="background:${R.esc(n.category.colour)};color:${R.esc(n.category.colour)}"></span>${R.esc(n.category.emoji)} ${R.esc(n.category.name)}`;
  $('[data-hero-hl]').textContent = `H: ${fmt(n.today.high)}   L: ${fmt(n.today.low)}`;
  $('[data-hero-station]').innerHTML = R.heroStation(n);
  $('[data-hero-time]').textContent = R.heroTime(n);
  $('[data-sky-text]').textContent = R.skyText(n);
  $('[data-outlook]').innerHTML = R.outlook(n);
  $('[data-hours]').innerHTML = R.hours(n);
  $('[data-daily]').innerHTML = R.daily(n);
  $('[data-tiles]').innerHTML = R.tiles(n);
  $('[data-scale]').innerHTML = R.scale(n);
  $('[data-pollutants]').innerHTML = R.pollutants(n);
  document.title = `${fmt(n.aqi)} ${n.category.name} · ${p.name} · AQIfyMe`;
  sky?.set(n.sky as Record<string, number>);
}

async function load(p: Place) {
  current = p;
  const id = ++request;
  closePanel();
  detailState = { status: 'loading' };
  fillPicker(p);
  syncUrl(p);
  $('[data-hero]').setAttribute('aria-busy', 'true');
  const url = `/api/now?${query(p)}`;
  try {
    const res = await fetch(url);
    const body = await res.json().catch(() => ({ error: 'Something went wrong on our side. Please try again.' }));
    if (id !== request) return;
    if (!res.ok) { showError(body.error ?? 'Something went wrong on our side. Please try again.'); return; }
    render(p, body as R.Now);
    nowData = body as R.Now;
    loadDetails(p, id);
    const key = hashPending;
    hashPending = null;
    if (key) openPanel(key);
    prefSet('aqf_place', JSON.stringify(p));
    prefSet('aqf_scale', scale);
  } catch {
    if (id === request) showError("We couldn't reach AQIfyMe. Check your connection and try again.");
  }
}

function wirePicker() {
  $<HTMLSelectElement>('#city').addEventListener('change', (e) => {
    const c = places!.cities.find((x) => x.name === (e.target as HTMLSelectElement).value);
    if (c) load(fromLocality(c, c.localities[0]));
  });
  $<HTMLSelectElement>('#locality').addEventListener('change', (e) => {
    const p = findLocality((e.target as HTMLSelectElement).value);
    if (p) load(p);
  });
  $<HTMLSelectElement>('#scale').addEventListener('change', (e) => {
    scale = (e.target as HTMLSelectElement).value === 'us' ? 'us' : 'cpcb';
    if (current) load(current);
  });

  const input = $<HTMLInputElement>('#search');
  const list = $<HTMLUListElement>('#search-results');
  let timer = 0;
  let searchId = 0;
  let results: Place[] = [];
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); };
  const choose = (i: number) => { const p = results[i]; if (p) { close(); input.value = ''; load(p); } };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { close(); return; }
    timer = window.setTimeout(async () => {
      const id = ++searchId;
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
        const body = await res.json().catch(() => ({}));
        if (id !== searchId) return;
        if (!res.ok) { close(); setStatus(body.error ?? "Search isn't available right now."); return; }
        setStatus('');
        results = (body.results ?? []).map((r: { name: string; label: string; admin: string; country: string; lat: number; lon: number; tz: string }) =>
          ({ name: r.name, zone: [r.admin, r.country].filter(Boolean).join(', ') || r.name, lat: r.lat, lon: r.lon, tz: r.tz }));
        list.innerHTML = results.length
          ? body.results.map((r: { label: string }, i: number) => `<li role="option" id="opt-${i}" tabindex="-1" data-i="${i}">${R.esc(r.label)}</li>`).join('')
          : '<li role="option" aria-disabled="true">No places found</li>';
        list.hidden = false;
        input.setAttribute('aria-expanded', 'true');
      } catch { if (id === searchId) { close(); setStatus("Search isn't available right now."); } }
    }, 300);
  });
  list.addEventListener('click', (e) => {
    const li = (e.target as HTMLElement).closest('li[data-i]') as HTMLElement | null;
    if (li) choose(Number(li.dataset.i));
  });
  input.addEventListener('keydown', (e) => {
    const opts = [...list.querySelectorAll<HTMLElement>('li[data-i]')];
    const at = opts.findIndex((o) => o.getAttribute('aria-selected') === 'true');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = opts[(at + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length];
      opts.forEach((o) => o.setAttribute('aria-selected', String(o === next)));
      if (next) input.setAttribute('aria-activedescendant', next.id);
    } else if (e.key === 'Enter' && at >= 0) { e.preventDefault(); choose(at); }
    else if (e.key === 'Escape') close();
  });
  document.addEventListener('click', (e) => { if (!(e.target as HTMLElement).closest('.search')) close(); });

  $('#locate').addEventListener('click', () => {
    if (!navigator.geolocation) { setStatus("Your browser can't share its location."); return; }
    setStatus('Finding you…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setStatus('');
        // Rounded to 2 decimals (about 1 km): enough for air quality, and the exact spot never leaves the browser.
        const lat = Math.round(pos.coords.latitude * 100) / 100;
        const lon = Math.round(pos.coords.longitude * 100) / 100;
        load({ ...nearPlace(lat, lon), tz: browserTz() });
      },
      () => setStatus('Location permission was declined.'),
      { timeout: 10000, maximumAge: 600000 },
    );
  });
}

export async function initHome() {
  sky = startSky($<HTMLCanvasElement>('[data-sky] canvas'));
  try {
    const res = await fetch('/api/places');
    if (!res.ok) throw new Error();
    places = await res.json();
  } catch {
    showError("We couldn't load the list of places. Check your connection and try again.");
    $('[data-error] [data-retry]').addEventListener('click', () => location.reload());
    return;
  }
  const saved = prefGet('aqf_scale');
  if (saved === 'us' || saved === 'cpcb') scale = saved;
  hashPending = hashKey();
  wirePicker();
  registerPanels(PANEL_ORDER, (key) => (nowData
    ? buildPanel(key, { now: nowData, place: current?.name ?? '', details: detailState })
    : { title: 'No reading yet', html: '<p>There is no reading to show yet. Try again in a moment.</p>', summary: '' }));
  load(placeFromUrl() ?? savedPlace() ?? defaultPlace());
}
