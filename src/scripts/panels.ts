// Content for every detail panel, built from /api/now (always there) and /api/details (may be loading or failed).
import { barRows, hourProfile, lineChart } from './chart';
import { fmt, hourLabel } from './format';
import type { PanelContent } from './panel';
import { esc, type Now } from './render';

type Nums = (number | null)[];
export interface PStats {
  now: number | null; avg24: number | null; min24: number | null; max24: number | null; peak72: number | null; peak72_time: string | null;
  peak_next24: number | null; peak_next24_time: string | null; sub_index: number | null; category: string | null; colour: string;
}
export interface Profile { hours: Nums; worst: number | null; best: number | null }
export interface Details {
  times: string[]; now_index: number; aqi: Nums; aqi_other: Nums; other_scale: string;
  pollutants: Record<string, {
    values: Nums; stats: PStats; profile: Profile; limits: { who: number | null; naaqs: number | null };
    text: { name: string; sources: string; effects: string; tips: string[] };
    ranking: null | { rank: number; of: number; ties: number; rows: { name: string; value: number; colour: string; mine: boolean }[] };
  }>;
  aqi_profile: Profile;
  sub_indices: { key: string; label: string; value: number; colour: string }[];
  health: { impact: string; mask: string; outdoor: string; purifier: string; windows: string; general: string[]; sensitive: string[] };
  hourly_stats: { best_window: string | null; best_value: number | null; worst_window: string | null; worst_value: number | null; avg_next24: number | null; hours_poor_48: number };
  daily_table: { date: string; avg: number; min: number; max: number; category: string; colour: string; emoji: string; main: string | null; best_hour: string | null; pm25_avg: number | null }[];
  weather: { times: string[]; wind: Nums; mixing: Nums; humidity: Nums; visibility_km: Nums; temp: Nums; uv: Nums; rain_prob: Nums;
    current: { cloud_cover: number | null; precipitation: number | null; pressure: number | null; feels_like: number | null } };
  pollen: { name: string; grains: number | null; level: string; colour: string }[];
  categories: { max: number; name: string; colour: string; emoji: string; description: string; impact?: string; mask?: string; outdoor?: string; purifier?: string; windows?: string }[];
  texts: { how_calculated: string };
}
export type DetailState = { status: 'loading' } | { status: 'error' } | { status: 'ok'; data: Details };
export interface Ctx { now: Now; place: string; details: DetailState }

export const PANEL_ORDER = ['aqi', 'hourly', 'daily', 'main', 'cig', 'change', 'wind', 'humidity', 'visibility', 'weather', 'uv', 'pollen', 'feels',
  'scale', 'pm2_5', 'pm10', 'nitrogen_dioxide', 'ozone', 'carbon_monoxide', 'sulphur_dioxide', 'carbon_dioxide', 'dust'];

// ---- building blocks --------------------------------------------------------------------------------
const head = (kicker: string, big: string, sub: string, colour: string) =>
  `<div class="xhead" style="color:${esc(colour)}"><div><p class="xkick">${kicker}</p><div class="xbig" style="text-shadow:0 0 30px ${esc(colour)}66">${big}</div></div>
    <p class="xsub" style="color:var(--fg)">${sub}</p></div>`;
const stats = (items: [string, string, string, string | null][]) =>
  `<div class="xstats">${items.map(([k, v, s, c]) => `<div class="xstat"${c ? ` style="--c:${esc(c)}"` : ''}><i>${k}</i><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`).join('')}</div>`;
const section = (title: string, body: string) => `<section class="xsec"><h3>${title}</h3>${body}</section>`;
const grid2 = (...parts: string[]) => `<div class="xgrid2">${parts.join('')}</div>`;
const skeleton = () => `<div aria-busy="true">${['100%', '100%', '60%'].map((w, i) => `<span class="skeleton" data-skeleton style="display:block;height:${i === 0 ? '9rem' : '1.2rem'};width:${w};margin:.6rem 0"></span>`).join('')}</div>`;
const when = (iso: string | null) => (iso ? `${dayShort(iso)} ${hourLabel(iso)}` : '');
const dayShort = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
const bandsOf = (n: Now) => n.scale_categories.map((c) => ({ max: c.max, colour: c.colour }));
const pin = (c: Ctx) => `📍 ${esc(c.place)}`;

/** Detail sections, or a skeleton / notice while the detail data isn't there. */
function more(c: Ctx, fn: (d: Details) => string): string {
  if (c.details.status === 'ok') return fn(c.details.data);
  if (c.details.status === 'loading') return skeleton();
  return `<p class="xwarn" role="status">More detail isn't available right now. The numbers above are the latest reading.</p>`;
}

/** Weather series cut to the panel's window. */
function wx(d: Details, key: keyof Omit<Details['weather'], 'times' | 'current'>) {
  const i = d.weather.times.indexOf(d.times[d.now_index]);
  return { times: d.weather.times, values: d.weather[key], nowIndex: i >= 0 ? i : undefined };
}

// ---- panels -----------------------------------------------------------------------------------------
function aqiPanel(c: Ctx): PanelContent {
  const n = c.now;
  const body = head(`${pin(c)} · ${n.scale === 'cpcb' ? 'India (CPCB)' : 'US (EPA)'}`, fmt(n.aqi), `${esc(n.category.emoji)} ${esc(n.category.name)}`, n.category.colour)
    + stats([['Today\'s high', fmt(n.today.high), '', null], ['Today\'s low', fmt(n.today.low), '', null],
      ['Main pollutant', esc(n.main_pollutant.label ?? '—'), 'highest sub-index', n.category.colour],
      ['Since yesterday', n.since_yesterday === null ? '—' : `${n.since_yesterday > 0 ? '▲' : '▼'} ${Math.abs(n.since_yesterday)}`, 'same hour yesterday', null]])
    + more(c, (d) => {
      const other = d.aqi_other[d.now_index];
      const h = d.health;
      return stats([[esc(d.other_scale), fmt(other), 'the other scale', null],
        ['24 h average', fmt(avg(d.aqi.slice(d.now_index - 23, d.now_index + 1))), '', null]])
        + section('What to do right now', `<div class="xrecs"><div><span>😷</span><b>${esc(h.mask)}</b><i>Mask</i></div><div><span>🏃</span><b>${esc(h.outdoor)}</b><i>Outdoors</i></div>
          <div><span>🌀</span><b>${esc(h.purifier)}</b><i>Purifier</i></div><div><span>🪟</span><b>${esc(h.windows)}</b><i>Windows</i></div></div><p class="xnote">${esc(h.impact)}</p>`)
        + section('AQI · last 72 hours and next 48 hours', lineChart({ times: d.times, series: [{ label: 'AQI', values: d.aqi, colour: '#ffffff' }], nowIndex: d.now_index, unit: 'AQI', bands: bandsOf(n) }))
        + grid2(
          section('Pollutant sub-indices (CPCB)', barRows(d.sub_indices.map((s) => ({ label: s.label, value: s.value, colour: s.colour, text: String(s.value) })), 500)
            + `<p class="xnote">The overall Indian AQI is the <b>highest</b> sub-index, here ${esc(d.sub_indices[0]?.label ?? '—')}.</p>`),
          section('How it\'s calculated', `<p>${esc(d.texts.how_calculated)}</p>`))
        + section('When is it usually worst? (by hour of day)', hourProfile(d.aqi_profile, colourFor(n)));
    });
  return { title: 'Air Quality Index', html: body, summary: `AQI at ${c.place}: ${fmt(n.aqi)} (${n.category.name}, ${n.scale === 'cpcb' ? 'India CPCB' : 'US EPA'}). Main pollutant: ${n.main_pollutant.label ?? '—'}. Via AQIfyMe.` };
}

function hourlyPanel(c: Ctx): PanelContent {
  const n = c.now;
  const body = head(pin(c), `${n.hourly.length} h`, 'AQI hour by hour', '#7dd3fc')
    + more(c, (d) => {
      const s = d.hourly_stats;
      const fut = d.times.slice(d.now_index + 1, d.now_index + 49);
      return stats([['Best outdoor window', when(s.best_window) || '—', s.best_value !== null ? `AQI ≈ ${s.best_value}` : '', '#4ade80'],
        ['Worst window', when(s.worst_window) || '—', s.worst_value !== null ? `AQI ≈ ${s.worst_value}` : '', '#f87171'],
        ['Next 24 h average', fmt(s.avg_next24), '', null], ['Hours at Poor or worse', String(s.hours_poor_48), 'in the next 48 h', null]])
        + section('Trend', lineChart({ times: d.times, series: [{ label: 'AQI', values: d.aqi, colour: '#7dd3fc' }], nowIndex: d.now_index, unit: 'AQI', bands: bandsOf(n) }))
        + section('Next 48 hours', `<div class="xhours">${fut.map((t, i) => {
          const v = d.aqi[d.now_index + 1 + i];
          return `<div class="xh" style="--c:${esc(colourFor(n)(v ?? 0))}"><b>${dayShort(t)} ${hourLabel(t)}</b><span>${fmt(v)}</span></div>`;
        }).join('')}</div>`);
    })
    + section('Why it changes through the day', '<p>Pollution in most Indian cities peaks late at night and early morning, when the air near the ground is cold and still (a low <b>mixing height</b>) and traffic and heating emissions get trapped. Afternoon sun heats the ground, the air mixes upward and levels fall.</p>');
  return { title: 'Hourly forecast', html: body, summary: `Hourly AQI forecast for ${c.place}: now ${fmt(n.aqi)}. Via AQIfyMe.` };
}

function windPanel(c: Ctx): PanelContent {
  const w = c.now.weather;
  const body = head(pin(c), `${fmt(w.wind_speed)}<span class="xu">km/h</span>`, 'Wind carries pollution away', '#6ee7b7')
    + more(c, (d) => {
      const s = wx(d, 'wind');
      const m = wx(d, 'mixing');
      return section('Wind speed (km/h)', lineChart({ times: s.times, series: [{ label: 'Wind', values: s.values, colour: '#6ee7b7' }], nowIndex: s.nowIndex, unit: 'km/h' }))
        + section('Mixing height (m)', lineChart({ times: m.times, series: [{ label: 'Mixing height', values: m.values, colour: '#fde047' }], nowIndex: m.nowIndex, unit: 'm',
          hlines: [{ value: 500, label: 'trapping below ~500 m', colour: '#f87171' }] }));
    })
    + section('Why it matters', '<p>Strong winds blow pollutants away, while calm winds let them accumulate. The <b>mixing height</b> is how high the air can stir. On cold winter nights it can drop below 200 m, squeezing a whole city\'s emissions into a thin layer. That\'s why north India\'s smog is worst on still November nights.</p>');
  return { title: 'Wind', html: body, summary: `Wind at ${c.place}: ${fmt(w.wind_speed)} km/h. Via AQIfyMe.` };
}

// ---- helpers ------------------------------------------------------------------------------------------
function avg(v: Nums) {
  const x = v.filter((a): a is number => a !== null);
  return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null;
}
function colourFor(n: Now) {
  return (v: number) => (n.scale_categories.find((c) => v <= c.max) ?? n.scale_categories.at(-1)!).colour;
}

const PANELS: Record<string, (c: Ctx) => PanelContent> = { aqi: aqiPanel, hourly: hourlyPanel, wind: windPanel };

export function buildPanel(key: string, c: Ctx): PanelContent {
  const fn = PANELS[key];
  if (fn) return fn(c);
  return { title: key, html: head(pin(c), '—', 'Details coming soon', '#c4b5fd'), summary: `${key} at ${c.place}` };
}
