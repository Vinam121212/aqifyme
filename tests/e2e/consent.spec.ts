import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const NOW = JSON.parse(readFileSync('tests/e2e/fixtures/now_delhi.json', 'utf8'));
const PLACES = JSON.parse(readFileSync('tests/e2e/fixtures/places.json', 'utf8'));

async function mock(page: Page) {
  const calls: URL[] = [];
  await page.route('**/api/places', (r) => r.fulfill({ json: PLACES }));
  await page.route('**/api/now**', (r) => { calls.push(new URL(r.request().url())); return r.fulfill({ json: NOW }); });
  return calls;
}

test('banner shows on first visit with equal choices', async ({ page }) => {
  await mock(page);
  await page.goto('/');
  const banner = page.getByRole('dialog', { name: /cookies/i });
  await expect(banner).toBeVisible();
  await expect(banner.getByRole('button', { name: 'Allow' })).toBeVisible();
  await expect(banner.getByRole('button', { name: 'No thanks' })).toBeVisible();
  await expect(banner.getByRole('link', { name: 'Cookie policy' })).toHaveAttribute('href', '/cookies');
});

test('"No thanks" hides the banner and nothing is remembered', async ({ page }) => {
  const calls = await mock(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'No thanks' }).click();
  await expect(page.getByRole('dialog', { name: /cookies/i })).toBeHidden();
  await page.getByLabel('City').selectOption('London');
  await expect.poll(() => calls.at(-1)!.searchParams.get('tz')).toBe('Europe/London');
  await page.goto('/');
  await expect(page.getByRole('dialog', { name: /cookies/i })).toBeHidden();
  await expect.poll(() => calls.at(-1)!.searchParams.get('tz')).toBe('Asia/Kolkata');
  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys).toEqual(['aqf_consent']);
});

test('"Allow" remembers the place across visits', async ({ page }) => {
  const calls = await mock(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Allow' }).click();
  await page.getByLabel('City').selectOption('London');
  await expect.poll(() => calls.at(-1)!.searchParams.get('tz')).toBe('Europe/London');
  await page.goto('/');
  await expect.poll(() => calls.at(-1)!.searchParams.get('tz')).toBe('Europe/London');
});

test('"Cookie settings" reopens the banner', async ({ page }) => {
  await mock(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'No thanks' }).click();
  await page.getByRole('button', { name: 'Cookie settings' }).click();
  await expect(page.getByRole('dialog', { name: /cookies/i })).toBeVisible();
});
