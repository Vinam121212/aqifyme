import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

export const NOW = JSON.parse(readFileSync('tests/e2e/fixtures/now_delhi.json', 'utf8'));
export const DETAILS = JSON.parse(readFileSync('tests/e2e/fixtures/details_delhi.json', 'utf8'));
export const PLACES = JSON.parse(readFileSync('tests/e2e/fixtures/places.json', 'utf8'));

type Res = { status: number; body: unknown };
type Handler = (url: URL) => Res | Promise<Res>;

/** Mock every API route. Returns the URLs each route was called with. */
export async function mockApi(page: Page, opts: { now?: Handler; details?: Handler } = {}) {
  const calls = { now: [] as URL[], details: [] as URL[] };
  await page.route('**/api/places', (r) => r.fulfill({ json: PLACES }));
  await page.route('**/api/search**', (r) => r.fulfill({ json: { results: [{ name: 'Pune', label: 'Pune, Maharashtra, India', admin: 'Maharashtra', country: 'India', lat: 18.52, lon: 73.86, tz: 'Asia/Kolkata' }] } }));
  for (const name of ['now', 'details'] as const) {
    await page.route(`**/api/${name}?**`, async (r) => {
      const url = new URL(r.request().url());
      calls[name].push(url);
      const h = opts[name];
      const res = h ? await h(url) : { status: 200, body: name === 'now' ? NOW : DETAILS };
      await r.fulfill({ status: res.status, json: res.body });
    });
  }
  return calls;
}

export const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
