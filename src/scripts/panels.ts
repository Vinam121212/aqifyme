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
      return section('Wind speed <span class="u">(km/h)</span>', lineChart({ times: s.times, series: [{ label: 'Wind', values: s.values, colour: '#6ee7b7' }], nowIndex: s.nowIndex, unit: 'km/h' }))
        + section('Mixing height <span class="u">(m)</span>', lineChart({ times: m.times, series: [{ label: 'Mixing height', values: m.values, colour: '#fde047' }], nowIndex: m.nowIndex, unit: 'm',
          hlines: [{ value: 500, label: 'trapping below ~500 m', colour: '#f87171' }] }));
    })
    + section('Why it matters', '<p>Strong winds blow pollutants away, while calm winds let them accumulate. The <b>mixing height</b> is how high the air can stir. On cold winter nights it can drop below 200 m, squeezing a whole city\'s emissions into a thin layer. That\'s why north India\'s smog is worst on still November nights.</p>');
  return { title: 'Wind', html: body, summary: `Wind at ${c.place}: ${fmt(w.wind_speed)} km/h. Via AQIfyMe.` };
}

function pollutantPanel(key: string) {
  return (c: Ctx): PanelContent => {
    const n = c.now;
    const p = n.pollutants.find((x) => x.key === key);
    if (!p) return { title: key, html: '<p>No data for this pollutant.</p>', summary: '' };
    const d0 = c.details.status === 'ok' ? c.details.data.pollutants[key] : null;
    const col = d0?.stats.colour ?? '#7dd3fc';
    const nd = p.value !== null && p.value < 10 ? 1 : 0;
    const body = head(`${pin(c)} · ${esc(p.name)}`, `${fmt(p.value, nd)}<span class="xu">${esc(p.unit)}</span>`,
      d0?.stats.category ? `${esc(d0.stats.category)} · sub-index ${fmt(d0.stats.sub_index)}` : p.sub_index !== null ? `Sub-index ${p.sub_index}` : 'Not part of the AQI', col)
      + more(c, (d) => {
        const q = d.pollutants[key];
        const s = q.stats;
        const u = esc(p.unit);
        const hl = [...(q.limits.who ? [{ value: q.limits.who, label: `WHO ${q.limits.who}`, colour: '#4ade80' }] : []),
          ...(q.limits.naaqs ? [{ value: q.limits.naaqs, label: `India limit ${q.limits.naaqs}`, colour: '#facc15' }] : [])];
        const limits = q.limits.who && s.now !== null
          ? section('Against the limits', barRows([{ label: 'Right now', value: s.now, colour: col, text: fmt(s.now, nd) },
            { label: 'WHO guideline', value: q.limits.who, colour: '#4ade80', text: String(q.limits.who) },
            ...(q.limits.naaqs ? [{ label: 'India NAAQS', value: q.limits.naaqs, colour: '#facc15', text: String(q.limits.naaqs) }] : [])])
            + `<p class="xnote">Right now it is <b>${fmt(s.now / q.limits.who, 1)}×</b> the WHO guideline.</p>`)
          : section('About', `<p>${esc(q.text.effects)}</p>`);
        const r = q.ranking;
        const rank = r ? section(`Across the city · #${r.rank} most polluted of ${r.of}${r.ties ? ` (tied with ${r.ties})` : ''}`,
          barRows(r.rows.map((x) => ({ label: `${x.mine ? '📍 ' : ''}${x.name}`, value: x.value, colour: x.colour, text: fmt(x.value), mine: x.mine })))
          + '<p class="xnote">Model data on a coarse grid, so nearby localities can share values.</p>') : '';
        return stats([['24 h average', fmt(s.avg24, nd), u, null], ['24 h range', `${fmt(s.min24)}–${fmt(s.max24)}`, u, null],
          ['72 h peak', fmt(s.peak72), when(s.peak72_time), null], ['Next 24 h peak', fmt(s.peak_next24), when(s.peak_next24_time), null],
          ['Sub-index', fmt(s.sub_index), esc(s.category ?? ''), s.sub_index !== null ? col : null]])
          + section('Last 72 hours and next 48 hours', lineChart({ times: d.times, series: [{ label: p.label, values: q.values, colour: col }], nowIndex: d.now_index, unit: p.unit, hlines: hl }))
          + grid2(section('When is it worst? (by hour of day)', hourProfile(q.profile, () => col)), limits)
          + grid2(section('Where it comes from', `<p>${esc(q.text.sources)}</p>`), section('Health effects', `<p>${esc(q.text.effects)}</p>`))
          + rank
          + (q.text.tips.length ? section('How to protect yourself', `<ul class="xlist">${q.text.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`) : '');
      });
    return { title: p.label, html: body,
      summary: `${p.label} at ${c.place}: ${fmt(p.value, nd)} ${p.unit}${p.who && p.value !== null ? `, ${fmt(p.value / p.who, 1)}× the WHO guideline` : ''}. Via AQIfyMe.` };
  };
}

function mainPanel(c: Ctx): PanelContent {
  const k = c.now.main_pollutant.key;
  return k && c.now.pollutants.some((p) => p.key === k) ? pollutantPanel(k)(c) : aqiPanel(c);
}

function dailyPanel(c: Ctx): PanelContent {
  const body = head(pin(c), `${c.now.daily.length} days`, 'AQI forecast by day', '#c4b5fd')
    + more(c, (d) => {
      const rows = d.daily_table.map((r, i) => `<tr><td><b>${i === 0 ? 'Today' : dayShort(r.date)}</b><br><i>${esc(r.date.slice(8, 10))}/${esc(r.date.slice(5, 7))}</i></td><td aria-hidden="true">${esc(r.emoji)}</td>
        <td style="color:${esc(r.colour)}"><b>${r.avg}</b><br><i>${esc(r.category)}</i></td><td>${r.min}–${r.max}</td><td>${esc(r.main ?? '—')}</td>
        <td>${r.best_hour ? hourLabel(r.best_hour) : '—'}</td><td>${fmt(r.pm25_avg)} µg/m³</td></tr>`).join('');
      const series = ([['pm2_5', '#7dd3fc'], ['pm10', '#c4b5fd'], ['nitrogen_dioxide', '#f9a8d4']] as const)
        .map(([k, col]) => ({ label: c.now.pollutants.find((p) => p.key === k)?.label ?? k, values: d.pollutants[k]?.values ?? [], colour: col }));
      return section('Day by day', `<div style="overflow-x:auto"><table class="xtable"><thead><tr><th>Day</th><th></th><th>Avg AQI</th><th>Range</th><th>Main pollutant</th><th>Best hour</th><th>PM2.5 avg</th></tr></thead><tbody>${rows}</tbody></table></div>`)
        + section('Main pollutants ahead <span class="u">(µg/m³)</span>', lineChart({ times: d.times, series, nowIndex: d.now_index, unit: 'µg/m³' }));
    });
  return { title: 'Daily outlook', html: body, summary: `${c.now.daily.length}-day AQI outlook for ${c.place}. Via AQIfyMe.` };
}

function cigPanel(c: Ctx): PanelContent {
  const n = c.now.cigarettes ?? 0;
  const body = head(pin(c), fmt(c.now.cigarettes, 1), 'cigarettes a day, just from breathing', '#fca5a5')
    + stats([['Per day', fmt(n, 1), 'cigarettes', '#fca5a5'], ['Per week', fmt(n * 7), 'cigarettes', null], ['Per month', fmt(n * 30), 'cigarettes', null], ['Per year', fmt(n * 365), 'cigarettes', null]])
    + section('This week, in cigarettes', `<div class="cigs" role="img" aria-label="${fmt(n * 7)} cigarettes">${Array.from({ length: Math.min(60, Math.round(n * 7)) }, (_, i) => `<span style="animation-delay:${(i * 0.02).toFixed(2)}s">🚬</span>`).join('')}</div>`)
    + section('Where this comes from', '<p>Berkeley Earth estimated that breathing air with <b>22 µg/m³ of PM2.5</b> for a day is roughly as harmful as smoking one cigarette. Air meeting the WHO guideline (15 µg/m³) would be about 0.7 cigarettes a day.</p>');
  return { title: 'Cigarette equivalent', html: body, summary: `Breathing the air at ${c.place} today is like smoking ${fmt(c.now.cigarettes, 1)} cigarettes. Via AQIfyMe.` };
}

function changePanel(c: Ctx): PanelContent {
  const dlt = c.now.since_yesterday;
  const colour = dlt !== null && dlt > 0 ? '#f87171' : '#4ade80';
  const body = head(pin(c), dlt === null ? '—' : `${dlt > 0 ? '▲' : '▼'} ${Math.abs(dlt)}`, 'change since this time yesterday', colour)
    + more(c, (d) => {
      const i = d.now_index;
      const last = d.aqi.slice(i - 23, i + 1), prev = d.aqi.slice(i - 47, i - 23);
      const a = avg(last), b = avg(prev);
      return stats([['Last 24 h average', fmt(a), '', null], ['Previous 24 h', fmt(b), '', null],
        ['Change', a !== null && b !== null ? `${a > b ? '▲' : '▼'} ${fmt(Math.abs(a - b))}` : '—', a !== null && b !== null && a > b ? 'worse' : 'better', colour]])
        + section('Today vs yesterday, hour by hour', lineChart({ times: d.times.slice(i - 23, i + 1), series: [{ label: 'Last 24 h', values: last, colour: '#7dd3fc' }, { label: 'Previous 24 h', values: prev, colour: '#94a3b8' }], unit: 'AQI', bands: bandsOf(c.now) }));
    });
  return { title: 'Since yesterday', html: body, summary: `AQI at ${c.place} changed by ${dlt ?? '—'} since yesterday. Via AQIfyMe.` };
}

function wxPanel(title: string, key: 'humidity' | 'visibility_km' | 'temp', unit: string, colour: string, big: string, sub: string, why: [string, string], extra = '') {
  return (c: Ctx): PanelContent => {
    const body = head(pin(c), big, sub, colour) + extra
      + more(c, (d) => { const s = wx(d, key); return section(`${title} <span class="u">(${unit})</span>`, lineChart({ times: s.times, series: [{ label: title, values: s.values, colour }], nowIndex: s.nowIndex, unit, ymin: key === 'temp' ? Math.min(...s.values.filter((v): v is number => v !== null)) - 2 : 0 })); })
      + section(why[0], `<p>${why[1]}</p>`);
    return { title, html: body, summary: `${title} at ${c.place}: ${big.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}. Via AQIfyMe.` };
  };
}

const humidityPanel = (c: Ctx) => wxPanel('Humidity', 'humidity', '%', '#93c5fd', `${fmt(c.now.weather.humidity)}<span class="xu">%</span>`, 'relative humidity',
  ['Humidity and smog', 'Moist air helps fine particles grow by absorbing water. They scatter more light, so haze looks thicker. In winter, high humidity plus calm winds and cold air creates north India\'s dense smog-fog.'])(c);
const visibilityPanel = (c: Ctx) => wxPanel('Visibility', 'visibility_km', 'km', '#e2e8f0', `${fmt(c.now.weather.visibility_km, 1)}<span class="xu">km</span>`, 'how far you can see',
  ['Haze vs fog', 'Particles scatter sunlight, so heavy PM2.5 shows up as a brownish-grey haze and can cut visibility below 1 km, delaying flights. True fog is white and forms when air is near 100% humidity; north India\'s winter "smog" is usually both at once.'])(c);
const feelsPanel = (c: Ctx) => wxPanel('Feels like', 'temp', '°C', '#fdba74', `${fmt(c.now.weather.feels_like)}<span class="xu">°C</span>`, `actual ${fmt(c.now.weather.temp)}°C`,
  ['Heat and air', 'How warm it feels combines temperature, humidity and wind. Hot, still, sunny days cook traffic fumes into ground-level ozone; cold, calm nights trap smoke near the ground.'])(c);

function weatherPanel(c: Ctx): PanelContent {
  const w = c.now.weather;
  const cur = c.details.status === 'ok' ? c.details.data.weather.current : null;
  const extra = stats([['Feels like', `${fmt(w.feels_like)}°C`, '', null], ['Rain chance', w.rain_chance_12h === null ? '—' : `${w.rain_chance_12h}%`, 'next 12 h', null],
    ['Cloud cover', cur?.cloud_cover != null ? `${cur.cloud_cover}%` : '—', '', null], ['Pressure', cur?.pressure != null ? `${cur.pressure} hPa` : '—', '', null]]);
  const base = wxPanel('Weather', 'temp', '°C', '#fdba74', `${fmt(w.temp)}<span class="xu">°C</span>`, `${esc(w.emoji)} ${esc(w.text)}`,
    ['Weather and air', 'Rain washes particles out of the air, so AQI usually drops during and after rain. Hot, sunny, still days build ozone; cold, calm, clear nights trap smoke and exhaust near the ground.'], extra)(c);
  const rain = c.details.status === 'ok' ? (() => { const s = wx(c.details.data, 'rain_prob'); return section('Chance of rain <span class="u">(%)</span>', lineChart({ times: s.times, series: [{ label: 'Rain chance', values: s.values, colour: '#60a5fa' }], nowIndex: s.nowIndex, unit: '%' })); })() : '';
  return { ...base, html: base.html.replace('<section class="xsec"><h3>Weather and air', `${rain}<section class="xsec"><h3>Weather and air`), summary: `Weather at ${c.place}: ${w.text}, ${fmt(w.temp)}°C. Via AQIfyMe.` };
}

function uvPanel(c: Ctx): PanelContent {
  const w = c.now.weather;
  const body = head(pin(c), fmt(w.uv, 1), `${esc(w.uv_label ?? '—')}${w.uv_advice ? ` · ${esc(w.uv_advice)}` : ''}`, w.uv_colour ?? '#c084fc')
    + more(c, (d) => { const s = wx(d, 'uv'); return section('UV index forecast', lineChart({ times: s.times, series: [{ label: 'UV', values: s.values, colour: '#c084fc' }], nowIndex: s.nowIndex, unit: '',
      hlines: [{ value: 6, label: 'High', colour: '#fb923c' }, { value: 8, label: 'Very high', colour: '#f87171' }] })); })
    + section('UV and air pollution', '<p>Heavy haze blocks some UV, but don\'t rely on it. The same strong sunshine that raises UV also cooks traffic fumes into ground-level ozone, so high-UV afternoons are often high-ozone too.</p>');
  return { title: 'UV index', html: body, summary: `UV index at ${c.place}: ${fmt(w.uv, 1)} (${w.uv_label ?? '—'}). Via AQIfyMe.` };
}

function pollenPanel(c: Ctx): PanelContent {
  const p = c.now.pollen;
  const body = head(pin(c), p ? `${fmt(p.grains)}<span class="xu">grains/m³</span>` : '—', p ? `${esc(p.level)} · mostly ${esc(p.main.toLowerCase())}` : 'No pollen data', p?.colour ?? '#94a3b8')
    + more(c, (d) => section('By type <span class="u">(grains/m³)</span>', d.pollen.length
      ? barRows(d.pollen.map((x) => ({ label: x.name, value: x.grains ?? 0, colour: x.colour, text: fmt(x.grains) })), Math.max(200, ...d.pollen.map((x) => x.grains ?? 0)))
      : '<p>No pollen data here.</p>'))
    + section('Pollen + pollution', '<p>Air pollution makes pollen more allergenic and inflames airways, so hay-fever symptoms are often worse on smoggy days. Keep windows shut in the early morning and shower after being outside.</p>');
  return { title: 'Pollen', html: body, summary: `Pollen at ${c.place}: ${p ? `${p.level}, mostly ${p.main}` : '—'}. Via AQIfyMe.` };
}

function scalePanel(c: Ctx): PanelContent {
  const n = c.now;
  const cats: Details['categories'] = c.details.status === 'ok' ? c.details.data.categories : n.scale_categories;
  let lo = 0;
  const cards = cats.map((k) => {
    const on = k.name === n.category.name ? ' on' : '';
    const extra = k.mask ? `<div class="xcat-g"><span>😷 ${esc(k.mask)}</span><span>🏃 ${esc(k.outdoor)}</span><span>🌀 ${esc(k.purifier)}</span><span>🪟 ${esc(k.windows)}</span></div>` : '';
    const html = `<div class="xcat${on}" style="--c:${esc(k.colour)}"><div class="xcat-h"><span>${esc(k.emoji)}</span><b>${esc(k.name)}</b><i>${lo}–${k.max}</i></div>
      <p>${esc(k.impact || k.description)}</p>${extra}</div>`;
    lo = k.max + 1;
    return html;
  }).join('');
  const body = head(n.scale === 'cpcb' ? 'India CPCB National AQI' : 'US EPA AQI', '0–500', `${cats.length} categories · you are at ${fmt(n.aqi)}`, '#c4b5fd')
    + section('Every level explained', `<div class="xcats">${cards}</div>`);
  return { title: 'AQI scale', html: body, summary: `AQI scale (${n.scale === 'cpcb' ? 'India CPCB' : 'US EPA'}): ${cats.map((k) => k.name).join(', ')}. Via AQIfyMe.` };
}

// ---- helpers ------------------------------------------------------------------------------------------
function avg(v: Nums) {
  const x = v.filter((a): a is number => a !== null);
  return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null;
}
function colourFor(n: Now) {
  return (v: number) => (n.scale_categories.find((c) => v <= c.max) ?? n.scale_categories.at(-1)!).colour;
}

const PANELS: Record<string, (c: Ctx) => PanelContent> = {
  aqi: aqiPanel, hourly: hourlyPanel, daily: dailyPanel, main: mainPanel, cig: cigPanel, change: changePanel, wind: windPanel,
  humidity: humidityPanel, visibility: visibilityPanel, weather: weatherPanel, uv: uvPanel, pollen: pollenPanel, feels: feelsPanel, scale: scalePanel,
  ...Object.fromEntries(['pm2_5', 'pm10', 'nitrogen_dioxide', 'ozone', 'carbon_monoxide', 'sulphur_dioxide', 'carbon_dioxide', 'dust'].map((k) => [k, pollutantPanel(k)])),
};

export function buildPanel(key: string, c: Ctx): PanelContent {
  const fn = PANELS[key];
  if (fn) return fn(c);
  return aqiPanel(c);
}
