// Small SVG/HTML chart builders for the detail panels. No library; every label passes through esc().
import { fmt, hourLabel } from './format';

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface Series { label: string; values: (number | null)[]; colour: string }
export interface LineOpts {
  times: string[]; series: Series[]; nowIndex?: number; unit: string; height?: number; ymin?: number;
  hlines?: { value: number; label: string; colour: string }[];
  bands?: { max: number; colour: string }[];
}

const W = 640, PL = 40, PR = 12, PT = 12, PB = 24;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayOf = (iso: string) => DAYS[new Date(`${iso.slice(0, 10)}T12:00:00Z`).getUTCDay()];

export function lineChart(o: LineOpts): string {
  const H = o.height ?? 220;
  const all = o.series.flatMap((s) => s.values).filter((v): v is number => v !== null && Number.isFinite(v));
  if (!all.length) return `<p class="muted">No data for this chart.</p>`;
  const lo = Math.min(o.ymin ?? 0, ...all);
  const hiRaw = Math.max(...all, ...(o.hlines ?? []).map((h) => h.value));
  const hi = hiRaw <= lo ? lo + 1 : hiRaw * 1.08;
  const n = Math.max(o.times.length - 1, 1);
  const x = (i: number) => PL + (i / n) * (W - PL - PR);
  const y = (v: number) => PT + (1 - (v - lo) / (hi - lo)) * (H - PT - PB);
  const parts: string[] = [];

  if (o.bands) {   // category colour bands behind the line
    let prev = lo;
    for (const b of o.bands) {
      if (b.max <= lo) { prev = b.max; continue; }
      const top = Math.min(b.max, hi);
      parts.push(`<rect x="${PL}" y="${y(top).toFixed(1)}" width="${W - PL - PR}" height="${(y(prev) - y(top)).toFixed(1)}" fill="${esc(b.colour)}" opacity=".13"/>`);
      prev = b.max;
      if (b.max >= hi) break;
    }
  }
  for (let k = 0; k <= 4; k++) {   // y grid
    const v = lo + ((hi - lo) * k) / 4;
    parts.push(`<line x1="${PL}" x2="${W - PR}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="grid"/>`,
      `<text x="${PL - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" class="ax">${fmt(v, hi - lo < 10 ? 1 : 0)}</text>`);
  }
  o.times.forEach((t, i) => {   // day labels at midnight
    if (t.slice(11, 13) === '00') parts.push(`<line x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="${PT}" y2="${H - PB}" class="grid"/>`,
      `<text x="${(x(i) + 4).toFixed(1)}" y="${H - 8}" class="ax">${dayOf(t)}</text>`);
  });
  for (const h of o.hlines ?? []) {
    if (h.value > hi || h.value < lo) continue;
    parts.push(`<line x1="${PL}" x2="${W - PR}" y1="${y(h.value).toFixed(1)}" y2="${y(h.value).toFixed(1)}" stroke="${esc(h.colour)}" stroke-dasharray="5 4" stroke-width="1.5"/>`,
      `<text x="${W - PR - 4}" y="${(y(h.value) - 5).toFixed(1)}" text-anchor="end" class="ax" fill="${esc(h.colour)}">${esc(h.label)}</text>`);
  }
  for (const s of o.series) {   // one path per unbroken run of values
    let seg: string[] = [];
    const flush = () => { if (seg.length) parts.push(`<path class="ln" d="M${seg.join('L')}" stroke="${esc(s.colour)}"/>`); seg = []; };
    s.values.forEach((v, i) => { if (v === null || !Number.isFinite(v)) flush(); else seg.push(`${x(i).toFixed(1)},${y(v).toFixed(1)}`); });
    flush();
  }
  let nowTxt = '';
  if (o.nowIndex !== undefined && o.nowIndex >= 0 && o.nowIndex < o.times.length) {
    const nx = x(o.nowIndex).toFixed(1);
    parts.push(`<line x1="${nx}" x2="${nx}" y1="${PT}" y2="${H - PB}" class="nowl"/>`, `<text x="${nx}" y="${PT + 10}" text-anchor="middle" class="ax nowt">Now</text>`);
    const v = o.series[0]?.values[o.nowIndex];
    if (v !== null && v !== undefined) {
      parts.push(`<circle cx="${nx}" cy="${y(v).toFixed(1)}" r="4.5" fill="${esc(o.series[0].colour)}" class="nowd"/>`);
      nowTxt = `, now ${fmt(v, Math.abs(v) < 10 ? 1 : 0)}`;
    }
  }
  const first = o.series[0];
  const vals = first.values.filter((v): v is number => v !== null && Number.isFinite(v));
  const d = (v: number) => fmt(v, Math.abs(v) < 10 ? 1 : 0);
  const label = `${first.label} ${o.unit} from ${hourLabel(o.times[0])} ${dayOf(o.times[0])} to ${hourLabel(o.times.at(-1)!)} ${dayOf(o.times.at(-1)!)}: lowest ${vals.length ? d(Math.min(...vals)) : '—'}, highest ${vals.length ? d(Math.max(...vals)) : '—'}${nowTxt}`;
  const legend = o.series.length > 1
    ? `<div class="legend">${o.series.map((s) => `<span><i style="background:${esc(s.colour)}"></i>${esc(s.label)}</span>`).join('')}</div>` : '';
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" preserveAspectRatio="none">${parts.join('')}</svg>${legend}`;
}

export interface BarRow { label: string; value: number; colour: string; text: string; mine?: boolean }

export function barRows(rows: BarRow[], max?: number): string {
  const m = max ?? Math.max(...rows.map((r) => r.value), 1);
  return `<div class="bars">${rows.map((r) => `<div class="brow${r.mine ? ' mine' : ''}"><span class="bl">${esc(r.label)}</span>
    <span class="bt"><span class="bf" style="width:${Math.min(100, Math.max(0, (r.value / m) * 100)).toFixed(1)}%;background:${esc(r.colour)}"></span></span>
    <b class="bv">${esc(r.text)}</b></div>`).join('')}</div>`;
}

const hourName = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;

export function hourProfile(p: { hours: (number | null)[]; worst: number | null; best: number | null }, colour: (v: number) => string): string {
  const vals = p.hours.filter((v): v is number => v !== null);
  const mx = Math.max(...vals, 1);
  const cols = p.hours.map((v, h) => {
    const ht = v === null ? 0 : Math.max(4, (v / mx) * 100);
    return `<div class="hc" title="${hourName(h)} · ${fmt(v)}"><span style="height:${ht.toFixed(0)}%;background:${v === null ? '#64748b' : esc(colour(v))};animation-delay:${(h * 0.025).toFixed(3)}s"></span><i>${h % 3 === 0 ? h : ''}</i></div>`;
  }).join('');
  const note = p.worst !== null && p.best !== null
    ? `<p class="xnote">Usually highest around <b>${hourName(p.worst)}</b>, lowest around <b>${hourName(p.best)}</b>.</p>` : '';
  return `<div class="hprof" role="img" aria-label="Average by hour of day">${cols}</div>${note}`;
}
