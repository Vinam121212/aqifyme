import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const NOW = JSON.parse(readFileSync('tests/e2e/fixtures/now_delhi.json', 'utf8'));
const PAGES = ['/about', '/privacy', '/terms', '/cookies', '/refunds', '/accessibility', '/contact'];
const NAME = ['/privacy', '/terms', '/contact'];
const EMAIL = ['/privacy', '/contact', '/refunds', '/accessibility'];

for (const path of PAGES) {
  test(`${path} renders cleanly`, async ({ page }) => {
    await page.route('**/api/now**', (r) => r.fulfill({ json: NOW }));
    const res = await page.goto(path);
    expect(res!.status()).toBe(200);
    await expect(page.locator('h1')).toHaveCount(1);
    const text = await page.locator('main').innerText();
    expect(text).not.toMatch(/TODO|lorem/i);
    expect(text).not.toMatch(/\b\d{9,18}\b/);
    if (NAME.includes(path)) expect(text).toContain('Vinam Jain');
    if (EMAIL.includes(path)) expect(text).toContain('vinamjain1212@gmail.com');
    if (path !== '/about') expect(text).toMatch(/Last updated:/);
  });
}

test('about shows three feature cards, three tiers and a live API terminal', async ({ page }) => {
  await page.route('**/api/now**', (r) => r.fulfill({ json: NOW }));
  await page.goto('/about');
  await expect(page.locator('.feature-card')).toHaveCount(3);
  await expect(page.locator('.tier')).toHaveCount(3);
  await expect(page.locator('[data-terminal]')).toContainText('"aqi"');
  await expect(page.getByRole('button', { name: /UPI coming soon/ })).toBeDisabled();
});

test('legal pages are reachable from the footer', async ({ page }) => {
  await page.route('**/api/**', (r) => r.fulfill({ status: 404, json: {} }));
  await page.goto('/privacy');
  await page.locator('footer').getByRole('link', { name: 'Terms' }).click();
  await expect(page).toHaveURL(/\/terms$/);
});

test('privacy page describes what is really sent', async ({ page }) => {
  await page.goto('/privacy');
  const text = await page.locator('main').innerText();
  expect(text).not.toMatch(/map point/i);
  expect(text).toMatch(/search text/i);
});
