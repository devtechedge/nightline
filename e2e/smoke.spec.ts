import { test, expect } from '@playwright/test';

test('title screen boots with primary actions and utility controls', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.locator('[data-start="true"]')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('button', { name: /drive/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /garage/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /career/i })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open World Map' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('drive enters the Vesper City HUD', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await page.locator('[data-start="true"]').click({ timeout: 60_000 });
  await expect(page.locator('canvas').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /switch to (dark|light|day|night) mode/i })).toBeVisible();
  expect(errors).toEqual([]);
});

test('day and night toggle updates the control label', async ({ page }) => {
  await page.goto('/');
  const toggle = page.getByRole('button', { name: /switch to (dark|light|day|night) mode/i });
  await expect(toggle).toBeVisible({ timeout: 60_000 });
  const before = await toggle.getAttribute('aria-label');
  await toggle.click();
  await expect(toggle).not.toHaveAttribute('aria-label', before || '');
});

test('phone viewport has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('[data-start="true"]')).toBeVisible({ timeout: 60_000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
