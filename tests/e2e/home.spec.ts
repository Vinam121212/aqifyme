import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const NOW = JSON.parse(readFileSync('tests/e2e/fixtures/now_delhi.json', 'utf8'));
const PLACES = JSON.parse(readFileSync('tests/e2e/fixtures/places.json', 'utf8'));

async function mockApi(page: Page, opts: { now?: (url: URL) => { status: number; body: unknown } | Promise<{ status: number; body: unknown }> } = {}) {
  const calls: URL[] = [];
  await page.route('**/api/places', (r) => r.fulfill({ json: PLACES }));
  await page.route('**/api/search**', (r) => r.fulfill({ json: { results: [{ name: 'Pune', label: 'Pune, Maharashtra, India', admin: 'Maharashtra', country: 'India', lat: 18.52, lon: 73.86, tz: 'Asia/Kolkata' }] } }));
  await page.route('**/api/now**', async (r) => {
    const url = new URL(r.request().url());
    calls.push(url);
    const res = opts.now ? await opts.now(url) : { status: 200, body: NOW };
    await r.fulfill({ status: res.status, json: res.body });
  });
  return calls;
}

test('skeleton then reading', async ({ page }) => {
  await mockApi(page, { now: async () => { await new Promise((ok) => setTimeout(ok, 600)); return { status: 200, body: NOW }; } });
  await page.goto('/');
  await expect(page.locator('[data-skeleton]').first()).toBeVisible();
  await expect(page.locator('[data-hero-aqi]')).toHaveText(String(NOW.aqi));
  await expect(page.locator('[data-skeleton]')).toHaveCount(0);
  await expect(page.locator('[data-hero-category]')).toContainText(NOW.category.name);
  await expect(page.locator('.hour')).toHaveCount(25);
  await expect(page.locator('.pollutant')).toHaveCount(8);
});

test('?loc deep link uses that locality', async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto('/?loc=Anand%20Vihar');
  await expect(page.locator('[data-hero-aqi]')).toHaveText(String(NOW.aqi));
  const anand = PLACES.cities[0].localities.find((l: { name: string }) => l.name === 'Anand Vihar');
  expect(Number(calls.at(-1)!.searchParams.get('lat'))).toBe(anand.lat);
  expect(calls.at(-1)!.searchParams.get('tz')).toBe('Asia/Kolkata');
  await expect(page.locator('[data-hero-place]')).toContainText('Anand Vihar');
});

test('?near deep link uses the point', async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto('/?near=19.07,72.88');
  await expect(page.locator('[data-hero-aqi]')).toHaveText(String(NOW.aqi));
  expect(calls.at(-1)!.searchParams.get('lat')).toBe('19.07');
  expect(calls.at(-1)!.searchParams.get('lon')).toBe('72.88');
});

test('choosing a city updates the URL', async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto('/');
  await expect(page.locator('[data-hero-aqi]')).toHaveText(String(NOW.aqi));
  await page.getByLabel('City').selectOption('London');
  await expect.poll(() => calls.at(-1)!.searchParams.get('tz')).toBe('Europe/London');
  await expect(page).toHaveURL(/loc=Westminster/);
});

test('search picks a place', async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto('/');
  await page.getByLabel('Search any place').fill('Pune');
  await page.getByRole('option', { name: /Pune, Maharashtra/ }).click();
  await expect.poll(() => calls.at(-1)!.searchParams.get('lat')).toBe('18.52');
  await expect(page.locator('[data-hero-place]')).toContainText('Pune');
});

test('error state and retry', async ({ page }) => {
  let n = 0;
  await mockApi(page, { now: () => (n++ === 0 ? { status: 502, body: { error: "The air-quality service isn't answering right now. Please try again in a minute." } } : { status: 200, body: NOW }) });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText("isn't answering");
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.locator('[data-hero-aqi]')).toHaveText(String(NOW.aqi));
});

test('nulls show a dash', async ({ page }) => {
  await mockApi(page, { now: () => ({ status: 200, body: { ...NOW, cigarettes: null } }) });
  await page.goto('/');
  await expect(page.locator('[data-tile="cig"] .big')).toHaveText('—');
});

test('keyboard reaches the place controls in order', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.locator('[data-hero-aqi]')).toHaveText(String(NOW.aqi));
  await page.getByLabel('City').focus();
  const order = [];
  for (let i = 0; i < 4; i++) {
    order.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.id));
    await page.keyboard.press('Tab');
  }
  expect(order).toEqual(['city', 'locality', 'search', 'Use my location']);
});

test('reduced motion keeps the sky static', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockApi(page);
  await page.goto('/');
  await expect(page.locator('[data-hero-aqi]')).toHaveText(String(NOW.aqi));
  await expect(page.locator('[data-sky]')).toHaveClass(/sky-fallback/);
  await expect(page.locator('[data-sky] canvas')).not.toHaveAttribute('data-running', 'true');
});

test('sky has a text alternative', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.locator('[data-sky-text]')).toContainText(new RegExp(NOW.category.name, 'i'));
});

test('"Use my location" sends a rounded point (about 1 km)', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 28.613912, longitude: 77.209021 });
  const calls = await mockApi(page);
  await page.goto('/');
  await expect(page.locator('[data-hero-aqi]')).toHaveText(String(NOW.aqi));
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect.poll(() => calls.at(-1)!.searchParams.get('lat')).toBe('28.61');
  expect(calls.at(-1)!.searchParams.get('lon')).toBe('77.21');
});

test('a failed load does not keep the previous place\'s reading', async ({ page }) => {
  let n = 0;
  await mockApi(page, { now: () => (n++ === 0 ? { status: 200, body: NOW } : { status: 502, body: { error: "The air-quality service isn't answering right now. Please try again in a minute." } }) });
  await page.goto('/');
  await expect(page.locator('[data-hero-aqi]')).toHaveText(String(NOW.aqi));
  await page.getByLabel('City').selectOption('London');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('[data-hero-place]')).toHaveText('Westminster');
  await expect(page.locator('[data-hero-aqi]')).toHaveText('—');
  await expect(page.locator('[data-tile="cig"]')).toHaveCount(0);
});

test('a bad timezone in a shared link falls back to a valid one', async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto('/?near=28.6,77.2&name=Test&tz=Bad/Zone');
  await expect(page.locator('[data-hero-aqi]')).toHaveText(String(NOW.aqi));
  expect(calls.at(-1)!.searchParams.get('tz')).toBe('Asia/Kolkata');
});

test('a place is only remembered after it loads', async ({ page }) => {
  await mockApi(page, { now: () => ({ status: 400, body: { error: "That location doesn't look right. Pick a place from the list or search again." } }) });
  await page.goto('/');
  await page.getByRole('button', { name: 'Allow' }).click();
  await page.getByLabel('City').selectOption('London');
  await expect(page.getByRole('alert')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('aqf_place'))).toBeNull();
});

test('search shows errors instead of "No places found"', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/search**', (r) => r.fulfill({ status: 502, json: { error: "The air-quality service isn't answering right now. Please try again in a minute." } }));
  await page.goto('/');
  await page.getByLabel('Search any place').fill('Pune');
  await expect(page.locator('#picker-status')).toContainText("isn't answering");
  await expect(page.getByText('No places found')).toHaveCount(0);
});
