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

test('drive accelerates above zero and reaches Pause, Photo Mode, and Replay Theater', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await page.locator('[data-start="true"]').click({ timeout: 60_000 });
  await expect(page.locator('canvas').first()).toBeVisible();
  await expect(page.getByTestId('hud-speed')).toBeVisible();

  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1100);
  await page.keyboard.up('KeyW');
  const speedText = await page.getByTestId('hud-speed').innerText();
  expect(Number(speedText)).toBeGreaterThan(0);

  // Photo mode entry & exit
  await page.getByRole('button', { name: /Open Photo Mode/i }).click();
  await expect(page.getByText('PHOTO MODE')).toBeVisible();
  await expect(page.getByRole('button', { name: /Export PNG/i })).toBeVisible();
  await page.getByRole('button', { name: 'Exit', exact: true }).click();

  // Replay theater entry & exit
  await page.getByRole('button', { name: /Open Replay Theater/i }).click();
  await expect(page.getByText('REPLAY THEATER')).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: /Exit Replay/i }).click();

  // Pause modal
  await page.getByRole('button', { name: /Pause Game/i }).click();
  await expect(page.getByText('PAUSED')).toBeVisible();
  expect(errors).toEqual([]);
});

test('garage dyno curve, vinyl canvas, career, world map badges, and settings assist presets render cleanly', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.locator('[data-start="true"]')).toBeVisible({ timeout: 60_000 });

  // Garage -> Performance Dyno + Vinyl Livery Canvas
  await page.getByRole('button', { name: /garage/i }).click();
  await page.getByRole('tab', { name: 'Performance' }).click();
  await expect(page.getByLabel(/Dyno Curve/i)).toBeVisible();
  await page.getByRole('tab', { name: 'Vinyls' }).click();
  await expect(page.getByLabel(/vinyl livery canvas/i)).toBeVisible();
  await page.getByRole('button', { name: /Drive City/i }).click();

  // World Map completion badges
  await page.getByRole('button', { name: 'Open World Map' }).click();
  await expect(page.getByTestId('world-progress-badges')).toBeVisible();
  await page.getByRole('button', { name: 'Close World Map' }).click();

  // Career screen & Daily Challenge
  await page.getByRole('button', { name: 'Open Career' }).click();
  await expect(page.getByText(/Daily Challenge/i).first()).toBeVisible();
  await expect(page.getByText(/Week 1/i).first()).toBeVisible();
  await page.getByRole('button', { name: /Close/i }).first().click();

  // Settings assist presets
  await page.getByRole('button', { name: 'Pause Game [P]' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByLabel('Driving Assists')).toBeVisible();
  await page.getByLabel('Driving Assists').selectOption('arcade');
  await expect(page.getByLabel('Driving Assists')).toHaveValue('arcade');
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

test('phone viewport has no horizontal overflow and driving renders cleanly', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('[data-start="true"]')).toBeVisible({ timeout: 60_000 });
  const titleOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(titleOverflow).toBeLessThanOrEqual(0);

  await page.locator('[data-start="true"]').click();
  await expect(page.getByTestId('hud-speed')).toBeVisible({ timeout: 30_000 });
  const driveOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(driveOverflow).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
