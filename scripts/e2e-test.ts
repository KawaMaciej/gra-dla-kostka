/**
 * Test E2E — start aplikacji i sterowanie w przeglądarce.
 *
 * Uruchomienie: `npm run dev`, potem `npm run test:e2e`.
 * CHROME_PATH pozwala wskazać własną przeglądarkę zamiast tej z Playwright.
 */

import assert from 'node:assert/strict';
import { chromium } from 'playwright';

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);

  assert.equal(await page.locator('canvas').count(), 1);
  assert.equal(await page.locator('.leaderboard-row').count(), 20);

  const clock = () => page.locator('.hud-clock').textContent();
  const before = await clock();
  await page.waitForTimeout(500);
  assert.notEqual(await clock(), before, 'zegar stoi');

  await page.getByRole('button', { name: /PAUZA/ }).click();
  const paused = await clock();
  await page.waitForTimeout(500);
  assert.equal(await clock(), paused, 'pauza nie działa');

  await page.getByRole('button', { name: /RESTART/ }).click();
  await page.waitForTimeout(500);
  const restarted = await clock();
  await page.waitForTimeout(500);
  assert.notEqual(await clock(), restarted, 'po restarcie z pauzy zegar stoi');

  await page.getByRole('button', { name: '8×' }).click();
  await page.waitForTimeout(3000);
  await page.screenshot({ path: 'scripts/screenshot.png' });

  assert.deepEqual(errors, []);
  console.log('E2E OK');
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
