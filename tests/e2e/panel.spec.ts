import { expect, test } from '@playwright/test';
import { DETAILS, mockApi, NOW, sleep } from './helpers';

const ready = async (page: import('@playwright/test').Page) => expect(page.locator('[data-hero-aqi]')).toHaveText(String(NOW.aqi));

test('clicking the hero opens the AQI panel; arrows move; Esc closes and returns focus', async ({ page }) => {
  await mockApi(page);
  await page.goto('/?fx=off');
  await ready(page);
  await page.locator('[data-hero-aqi]').click();
  const dlg = page.locator('dialog[data-panel]');
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('[data-panel-title]')).toHaveText('Air Quality Index');
  await expect(dlg.locator('svg[role=img]').first()).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(dlg.locator('[data-panel-title]')).toHaveText('Hourly forecast');
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await expect(page.locator('[data-hero-aqi]')).toBeFocused();
  expect(await page.evaluate(() => location.hash)).toBe('');
});

test('keyboard: Enter on a tile opens its panel', async ({ page }) => {
  await mockApi(page);
  await page.goto('/?fx=off');
  await ready(page);
  await page.locator('[data-detail="wind"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('dialog[data-panel]').locator('[data-panel-title]')).toContainText('Wind');
});

test('#detail=wind opens the Wind panel on load', async ({ page }) => {
  await mockApi(page);
  await page.goto('/?fx=off#detail=wind');
  await expect(page.locator('dialog[data-panel]').locator('[data-panel-title]')).toContainText('Wind');
});

test('slow details: skeleton first, then the chart', async ({ page }) => {
  await mockApi(page, { details: async () => { await sleep(1500); return { status: 200, body: DETAILS }; } });
  await page.goto('/?fx=off');
  await ready(page);
  await page.locator('[data-hero-aqi]').click();
  const dlg = page.locator('dialog[data-panel]');
  await expect(dlg.locator('[data-skeleton]').first()).toBeVisible();
  await expect(dlg.locator('svg[role=img]').first()).toBeVisible({ timeout: 5000 });
});

test('details failing: panel still shows the reading and a notice', async ({ page }) => {
  await mockApi(page, { details: () => ({ status: 502, body: { error: 'down' } }) });
  await page.goto('/?fx=off');
  await ready(page);
  await page.locator('[data-hero-aqi]').click();
  const dlg = page.locator('dialog[data-panel]');
  await expect(dlg).toContainText("More detail isn't available right now");
  await expect(dlg).toContainText(String(NOW.aqi));
});

test('changing place closes an open panel and asks for new details', async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto('/?fx=off');
  await ready(page);
  await page.locator('[data-detail="wind"]').click();
  await expect(page.locator('dialog[data-panel]')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#locality').selectOption({ index: 3 });
  await expect.poll(() => calls.details.length).toBeGreaterThan(1);
  const last = calls.details.at(-1)!;
  expect(last.searchParams.get('city')).toBe('Delhi NCR');
  expect(last.searchParams.get('loc')).toBeTruthy();
});

test('copy button copies a one-line summary', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await mockApi(page);
  await page.goto('/?fx=off');
  await ready(page);
  await page.locator('[data-hero-aqi]').click();
  await page.getByRole('button', { name: /copy/i }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(String(NOW.aqi));
});
