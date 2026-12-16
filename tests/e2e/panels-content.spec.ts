import { expect, test, type Page } from '@playwright/test';
import { mockApi, NOW } from './helpers';

const KEYS: [string, RegExp][] = [
  ['aqi', /Air Quality Index/], ['hourly', /Hourly forecast/], ['daily', /Daily outlook/], ['main', /PM2\.5/],
  ['cig', /Cigarette/], ['change', /Since yesterday/], ['wind', /Wind/], ['humidity', /Humidity/], ['visibility', /Visibility/],
  ['weather', /Weather/], ['uv', /UV index/], ['feels', /Feels like/], ['scale', /AQI scale/], ['pm2_5', /PM2\.5/], ['pm10', /PM10/],
  ['nitrogen_dioxide', /NO₂/], ['ozone', /O₃/], ['carbon_monoxide', /CO/], ['sulphur_dioxide', /SO₂/], ['carbon_dioxide', /CO₂/], ['dust', /Dust/],
];
const panel = (page: Page) => page.locator('dialog[data-panel]');

async function open(page: Page, key: string) {
  await page.goto(`/?fx=off#detail=${key}`);
  await expect(panel(page)).toBeVisible();
}

for (const [key, title] of KEYS) {
  test(`panel ${key} has a title and a chart or table`, async ({ page }) => {
    await mockApi(page);
    await open(page, key);
    await expect(panel(page).locator('[data-panel-title]')).toHaveText(title);
    await expect(panel(page).locator('svg[role=img], table, .xcats, .bars, .cigs').first()).toBeVisible();
    await expect(panel(page)).not.toContainText('coming soon');
  });
}

test('PM2.5 panel: WHO line, limits, tips and city ranking', async ({ page }) => {
  await mockApi(page);
  await open(page, 'pm2_5');
  const p = panel(page);
  await expect(p.locator('svg[role=img]').first()).toContainText('WHO');
  await expect(p).toContainText('Against the limits');
  await expect(p).toContainText('How to protect yourself');
  await expect(p).toContainText(/most polluted of \d+/);
});

test('searched place: no ranking section', async ({ page }) => {
  const calls = await mockApi(page, { details: () => ({ status: 200, body: { ...structuredClone(DET_NO_RANK) } }) });
  await page.goto('/?fx=off&near=18.52,73.86&name=Pune&tz=Asia/Kolkata#detail=pm2_5');
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).locator('svg[role=img]').first()).toBeVisible();
  await expect(panel(page)).not.toContainText('most polluted');
  expect(calls.details.at(-1)!.searchParams.get('city')).toBeNull();
});

test('AQI panel: the four what-to-do items', async ({ page }) => {
  await mockApi(page);
  await open(page, 'aqi');
  for (const w of ['Mask', 'Outdoors', 'Purifier', 'Windows']) await expect(panel(page).locator('.xrecs')).toContainText(w);
  await expect(panel(page)).toContainText(String(NOW.aqi));
});

import { DETAILS } from './helpers';
const DET_NO_RANK = { ...DETAILS, pollutants: Object.fromEntries(Object.entries(DETAILS.pollutants as Record<string, object>).map(([k, v]) => [k, { ...v, ranking: null }])) };
