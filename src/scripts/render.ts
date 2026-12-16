// HTML builders for the home page. Every value from the API passes through esc() or fmt().
import { fmt, hourLabel, outlookSentence, type Outlook } from './format';

export interface Cat { name: string; colour: string; emoji: string; level: number }
export interface Now {
  place: { lat: number; lon: number; tz: string }; scale: 'cpcb' | 'us';
  reading_time: string; generated_at: string; aqi: number | null; category: Cat; level_cpcb: number;
  today: { high: number | null; low: number | null }; outlook: Outlook;
  main_pollutant: { key: string | null; label: string | null; value: number | null; unit: string | null; who_ratio: number | null };
  hourly: { time: string; aqi: number | null; colour: string; emoji: string }[];
  daily: { date: string; min: number; max: number; mean: number; emoji: string; colour_min: string; colour_max: string }[];
  pollutants: { key: string; label: string; name: string; unit: string; value: number | null; sub_index: number | null; who: number | null }[];
  cigarettes: number | null; since_yesterday: number | null;
  weather: { temp: number | null; feels_like: number | null; humidity: number | null; wind_speed: number | null; wind_dir: number | null;
    visibility_km: number | null; uv: number | null; uv_label: string | null; uv_colour: string | null; uv_advice: string | null;
    emoji: string; text: string; rain_chance_12h: number | null; is_day: boolean | null };
  pollen: { level: string; colour: string; main: string; grains: number | null } | null;
  sky: Record<string, number | boolean>;
  station: { name: string; distance_km: number | null; aqi: number | null; category: string; colour: string; pm2_5: number | null; time: string; url: string | null } | null;
  correction: { pollutant: string; direction: 'under' | 'over'; percent: number } | null;
  scale_categories: { max: number; name: string; colour: string; emoji: string; description: string }[];
}

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const SCALE_NAME = { cpcb: 'India (CPCB)', us: 'US (EPA)' };
const SCALE_SOURCE = { cpcb: 'Source: CPCB National AQI', us: 'Source: US EPA AQI' };

function dayName(date: string, i: number) {
  if (i === 0) return 'Today';
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
}

function readingTime(iso: string) {
  const d = new Date(`${iso}:00Z`);
  const date = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `${date}, ${hourLabel(iso)}`;
}

export function heroStation(n: Now): string {
  if (!n.station) return '';
  const s = n.station;
  let html = `<p class="pill"><span class="sdot" style="background:${esc(s.colour)}"></span>🛰️ Measured at <b>${esc(s.name)}</b> (${fmt(s.distance_km, 1)} km):
    <b>${fmt(s.aqi)}</b> ${esc(s.category)}${s.pm2_5 !== null ? ` · PM2.5 ${fmt(s.pm2_5)} µg/m³` : ''}${s.time ? ` · ${esc(s.time)}` : ''}</p>`;
  if (n.correction) {
    const c = n.correction;
    html += `<p class="correction">✓ Forecast corrected with this station (model ${c.direction}-estimated ${c.pollutant === 'pm2_5' ? 'PM2.5' : 'PM10'} by ${c.percent}%)</p>`;
  }
  return html;
}

export function heroTime(n: Now) {
  return `Reading for ${readingTime(n.reading_time)} local time · ${SCALE_NAME[n.scale]} AQI`;
}

export function skyText(n: Now) {
  const when = n.weather.is_day === null ? '' : n.weather.is_day ? ' by day' : ' at night';
  const wx = n.weather.text === '—' ? '' : `, with ${n.weather.text.toLowerCase()} weather`;
  return `The background sky shows ${n.category.name.toLowerCase()} air${when}${wx}.`;
}

export function hours(n: Now) {
  return n.hourly.map((h, i) => `<div class="hour${i === 0 ? ' now' : ''}" style="color:${esc(h.colour)}">
      <div class="t">${i === 0 ? 'Now' : hourLabel(h.time)}</div><div class="e" aria-hidden="true">${esc(h.emoji)}</div>
      <div class="v" style="color:var(--fg)">${fmt(h.aqi)}</div><div class="b" style="background:${esc(h.colour)}"></div></div>`).join('');
}

export function outlook(n: Now) {
  return `${esc(outlookSentence(n.outlook, n.category.name))} Main pollutant: <b>${esc(n.main_pollutant.label ?? '—')}</b>.`;
}

export function daily(n: Now) {
  if (!n.daily.length) return '<p class="muted">No forecast available.</p>';
  const lo = Math.min(...n.daily.map((d) => d.min));
  const hi = Math.max(...n.daily.map((d) => d.max));
  const span = hi - lo || 1;
  return n.daily.map((d, i) => {
    const left = ((d.min - lo) / span) * 100;
    const width = Math.max(4, ((d.max - d.min) / span) * 100);
    const dot = i === 0 && n.aqi !== null ? `<span class="cur" style="left:${(((n.aqi - lo) / span) * 100).toFixed(1)}%"></span>` : '';
    return `<div class="day" role="group" aria-label="${dayName(d.date, i)}: low ${d.min}, high ${d.max}">
      <span>${dayName(d.date, i)}</span><span aria-hidden="true">${esc(d.emoji)}</span><span class="muted">${d.min}</span>
      <div class="track"><span class="fill" style="left:${left.toFixed(1)}%;width:${width.toFixed(1)}%;background:linear-gradient(90deg,${esc(d.colour_min)},${esc(d.colour_max)})"></span>${dot}</div>
      <span>${d.max}</span></div>`;
  }).join('');
}

const WIND = (w: number) => (w < 6 ? 'Calm air lets pollution build up.' : w < 15 ? 'Light winds, limited dispersion.' : 'Breezy, which helps clear pollution.');

export function tiles(n: Now) {
  const w = n.weather;
  const m = n.main_pollutant;
  const d = n.since_yesterday;
  const tile = (key: string, label: string, big: string, note: string, strip: string, src = '') =>
    `<div class="card tile strip lift" data-tile="${key}" data-detail="${key}" tabindex="0" role="button" style="--strip:${esc(strip)}"><p class="label">${label}</p>
      <p class="big">${big}</p><p class="note">${note}</p>${src ? `<p class="src">${src}</p>` : ''}<span class="more-hint">More <span class="arrow">›</span></span></div>`;
  const cat = n.category.colour;
  const out = [
    tile('main', '🫁 Main pollutant', esc(m.label ?? '—'),
      m.value !== null && m.who_ratio !== null ? `${fmt(m.value)} ${esc(m.unit)}, ${fmt(m.who_ratio, 1)}× the WHO guideline.` : 'The pollutant with the highest sub-index.', cat, 'WHO Air Quality Guidelines 2021'),
    tile('cig', '🚬 Cigarette equivalent', fmt(n.cigarettes, 1),
      n.cigarettes === null ? 'Not enough PM2.5 data.' : `Breathing this air for a day is like smoking ${fmt(n.cigarettes, 1)} cigarettes.`, cat, 'Source: Berkeley Earth (22 µg/m³ PM2.5 ≈ 1 cigarette a day)'),
    tile('change', '📈 Since yesterday', d === null ? '—' : `${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${Math.abs(d)}`,
      d === null ? 'No reading from this time yesterday.' : d > 0 ? 'Worse than this time yesterday.' : d < 0 ? 'Better than this time yesterday.' : 'Same as this time yesterday.', d !== null && d > 0 ? 'var(--aqi-4)' : 'var(--aqi-0)'),
    tile('wind', '🍃 Wind', w.wind_speed === null ? '—' : `${fmt(w.wind_speed)} <small>km/h</small> <span aria-hidden="true" style="display:inline-block;transform:rotate(${(w.wind_dir ?? 0) + 180}deg)">↑</span>`,
      w.wind_speed === null ? 'No wind data.' : WIND(w.wind_speed), 'var(--neon-cyan)'),
    tile('humidity', '💧 Humidity', w.humidity === null ? '—' : `${w.humidity}%`,
      (w.humidity ?? 0) > 70 ? 'Humid, still air traps fine particles as smog.' : 'Drier air means less smog formation.', 'var(--pastel-1)'),
    tile('visibility', '👁️ Visibility', w.visibility_km === null ? '—' : `${fmt(w.visibility_km, 1)} <small>km</small>`,
      w.visibility_km !== null && w.visibility_km < 5 ? 'Haze is cutting visibility.' : 'Fairly clear horizon.', 'var(--pastel-2)'),
    tile('weather', `${esc(w.emoji)} Weather`, w.temp === null ? '—' : `${fmt(w.temp)}°`,
      `${esc(w.text)}${w.rain_chance_12h !== null ? ` · ${w.rain_chance_12h}% rain chance in 12 h` : ''}`, 'var(--pastel-4)'),
    tile('uv', '☀️ UV index', w.uv === null ? '—' : `<span style="color:${esc(w.uv_colour)}">${fmt(w.uv)}</span>`,
      w.uv === null ? 'No UV data.' : `${esc(w.uv_label)}: ${esc(w.uv_advice)}`, w.uv_colour ?? 'var(--accent)'),
  ];
  if (n.pollen) {
    const p = n.pollen;
    out.push(tile('pollen', '🌼 Pollen', `<span style="color:${esc(p.colour)}">${esc(p.level)}</span>`,
      p.level === 'None' ? 'No pollen in the air right now.' : `Mostly ${esc(p.main.toLowerCase())} · ${fmt(p.grains)} grains/m³`, p.colour));
  } else {
    out.push(tile('feels', '🌡️ Feels like', w.feels_like === null ? '—' : `${fmt(w.feels_like)}°`, 'Heat and humidity combined.', 'var(--pastel-3)'));
  }
  return out.join('');
}

export function scale(n: Now) {
  const cats = n.scale_categories;
  const max = cats.at(-1)!.max;
  let prev = 0;
  const stops = cats.map((c) => { const s = `${c.colour} ${(prev / max) * 100}% ${(c.max / max) * 100}%`; prev = c.max; return s; }).join(',');
  const pos = Math.min(100, Math.max(0, ((n.aqi ?? 0) / max) * 100));
  const here = n.aqi === null ? '' : `<span class="here" style="left:calc(${pos.toFixed(1)}% - 2px)"><span>You are here · ${n.aqi}</span></span>`;
  let lo = 0;
  const chips = cats.map((c) => {
    const html = `<div class="chip${c.name === n.category.name ? ' active' : ''}" style="background:linear-gradient(135deg, ${esc(c.colour)}33, transparent)">
      <b>${esc(c.emoji)} ${esc(c.name)}</b><small>${lo}–${c.max}</small><br><small>${esc(c.description)}</small></div>`;
    lo = c.max + 1;
    return html;
  }).join('');
  return `<div class="scale-bar" style="background:linear-gradient(90deg,${stops})" role="img" aria-label="AQI ${fmt(n.aqi)} on a scale of 0 to ${max}: ${esc(n.category.name)}">${here}</div>
    <div class="chips">${chips}</div><p class="small muted">${SCALE_SOURCE[n.scale]}. Descriptions summarise the official health advice.</p>`;
}

export function pollutants(n: Now) {
  return n.pollutants.map((p) => `<div class="card pollutant lift" data-detail="${esc(p.key)}" tabindex="0" role="button">
      <p class="label">${esc(p.label)} <span class="muted" style="text-transform:none;letter-spacing:0">${esc(p.name)}</span></p>
      <p class="big">${fmt(p.value, p.value !== null && p.value < 10 ? 1 : 0)} <span class="unit">${esc(p.unit)}</span></p>
      <p class="meta">${p.sub_index !== null ? `Sub-index ${p.sub_index}` : 'No sub-index'}${p.who && p.value !== null ? ` · ${fmt(p.value / p.who, 1)}× WHO` : ''}</p>
      <span class="more-hint">More <span class="arrow">›</span></span></div>`).join('');
}
