// Sky parameters: a TypeScript port of aqifyme/sky.py (kept in sync by tests/unit/sky.test.ts).
export interface SkyState { aqi: number; day: number; dusk: number; sx: number; sy: number }
export interface WeatherFx { cloud: number; rain: number; snow: number; storm: number; fog: number }

const RAIN: Record<number, number> = { 51: .3, 53: .45, 55: .6, 56: .4, 57: .55, 61: .5, 63: .75, 65: 1, 66: .6, 67: .85, 80: .6, 81: .85, 82: 1, 95: .9, 96: 1, 99: 1 };
const SNOW: Record<number, number> = { 71: .45, 73: .7, 75: 1, 77: .4, 85: .65, 86: 1 };
const round = (v: number, nd: number) => Math.round(v * 10 ** nd) / 10 ** nd;
const ramp = (x: number, a: number, b: number) => Math.max(0, Math.min(1, (x - a) / (b - a)));

export function skyState(level: number, hour: number): SkyState {
  const day = ramp(hour, 5.6, 6.8) * (1 - ramp(hour, 17.3, 18.5));
  const dusk = Math.max(0, 1 - Math.abs(hour - 6.3) / 1.1) + Math.max(0, 1 - Math.abs(hour - 17.9) / 1.1);
  let sx: number, sy: number;
  if (day > 0.01) {
    const f = ramp(hour, 6, 18);
    sx = 0.08 + 0.84 * f; sy = 0.5 + 0.4 * Math.sin(Math.PI * f);
  } else {
    const f = (((hour - 18) % 24) + 24) % 24 / 12;
    sx = 0.1 + 0.8 * f; sy = 0.55 + 0.32 * Math.sin(Math.PI * Math.min(1, f));
  }
  return { aqi: level, day: round(day, 3), dusk: round(Math.min(1, dusk), 3), sx: round(sx, 3), sy: round(sy, 3) };
}

export function weatherState(current: Record<string, unknown> | null | undefined): WeatherFx {
  const c = current ?? {};
  const code = Math.trunc(Number(c.weather_code ?? 0)) || 0;
  const vis = typeof c.visibility === 'number' ? c.visibility : null;
  const fog = code === 45 || code === 48 ? 0.85 : vis !== null && vis < 2000 ? 0.5 : 0;
  return { cloud: round(Number(c.cloud_cover ?? 0) / 100, 2), rain: RAIN[code] ?? 0, snow: SNOW[code] ?? 0, storm: code >= 95 ? 1 : 0, fog };
}
