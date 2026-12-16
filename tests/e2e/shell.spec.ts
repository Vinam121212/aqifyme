import { expect, test } from '@playwright/test';

test('404 page has the base layout, meta tags and legal links', async ({ page }) => {
  await page.goto('/404');
  await expect(page).toHaveTitle(/AQIfyMe/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.+/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /og\.png$/);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
  for (const path of ['/privacy', '/terms', '/cookies', '/refunds', '/accessibility', '/contact', '/about']) {
    await expect(page.locator(`footer a[href="${path}"]`)).toHaveCount(1);
  }
});

test('theme toggle switches data-theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/404');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: /switch to light theme/i }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
});

test('header controls show a visible focus outline', async ({ page }) => {
  await page.goto('/404');
  await page.keyboard.press('Tab');
  const focused = page.locator(':focus');
  await expect(focused).toBeVisible();
  const outline = await focused.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe('none');
});

test('manifest is valid', async ({ request }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.ok()).toBeTruthy();
  const m = await res.json();
  expect(m.name).toBe('AQIfyMe');
  expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(['192x192', '512x512']);
});
