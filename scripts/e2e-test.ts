/**
 * Test E2E — weryfikacja renderowania toru w przeglądarce.
 *
 * Uruchomienie: npx tsx scripts/e2e-test.ts
 * Wymaga: zainstalowanego playwright (lub puppeteer).
 */

import { chromium } from 'playwright';

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage();

  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });

  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);

  // Sprawdź czy canvas istnieje
  const canvasCount = await page.locator('canvas').count();
  console.log(`Canvas count: ${canvasCount}`);

  // Sprawdź czy leaderboard ma wiersze
  const lbRows = await page.locator('.leaderboard-row').count();
  console.log(`Leaderboard rows: ${lbRows}`);

  // Sprawdź czy HUD ma zawartość
  const hudText = await page.locator('.race-hud-row').textContent();
  console.log(`HUD text: ${hudText}`);

  // Zrzut ekranu
  await page.screenshot({ path: 'scripts/screenshot.png', fullPage: true });
  console.log('Screenshot saved to scripts/screenshot.png');

  console.log(`Errors: ${errors.length}`);
  for (const e of errors) console.log(`  ${e}`);

  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});