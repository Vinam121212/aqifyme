// Formatting helpers. Missing values always render as "—".
export interface Outlook {
  kind: 'worsen' | 'improve' | 'steady' | 'none';
  category: string | null;
  time: string | null;
  value: number | null;
  low: number | null;
  high: number | null;
}

export function fmt(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** "2026-12-16T15:00" → "3 PM" (the time is already the place's local time). */
export function hourLabel(iso: string): string {
  const h = Number(iso.slice(11, 13));
  return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;
}

export function outlookSentence(o: Outlook, currentName: string): string {
  if (o.kind === 'worsen' && o.time) return `Air quality is expected to worsen to ${o.category} around ${hourLabel(o.time)}, peaking near ${o.value}.`;
  if (o.kind === 'improve' && o.time) return `Conditions should improve to ${o.category} by ${hourLabel(o.time)} (AQI ≈ ${o.value}).`;
  if (o.kind === 'steady') return `Air quality will stay ${o.category} for the next 12 hours, between ${o.low} and ${o.high}.`;
  return `Air quality is currently ${currentName.toLowerCase()}.`;
}
