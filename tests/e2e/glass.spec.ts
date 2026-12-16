import { expect, test } from '@playwright/test';
import { mockApi, NOW } from './helpers';

test('header, picker and cards are liquid glass', async ({ page }) => {
  await mockApi(page);
  await page.goto('/?fx=off');
  await expect(page.locator('[data-hero-aqi]')).toHaveText(String(NOW.aqi));
  await expect(page.locator('.site-header')).toHaveClass(/glass/);
  await expect(page.locator('.picker')).toHaveClass(/glass/);
  const tile = page.locator('[data-tile="wind"]');
  await tile.scrollIntoViewIfNeeded();
  const box = (await tile.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 15);
  await expect.poll(() => tile.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--mx'))).toBe('20px');
});

test('reduced motion: highlight does not follow the cursor', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockApi(page);
  await page.goto('/');
  await expect(page.locator('[data-hero-aqi]')).toHaveText(String(NOW.aqi));
  const tile = page.locator('[data-tile="wind"]');
  await tile.scrollIntoViewIfNeeded();
  const box = (await tile.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 15);
  await page.waitForTimeout(200);
  expect(await tile.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--mx'))).toBe('');
});
