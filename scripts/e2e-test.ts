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

  // ETAP 6: wybór toru. Po każdym przełączeniu: nowy tor, 20 bolidów, zegar płynie.
  await page.getByRole('button', { name: '1×' }).click();
  const seconds = (text: string | null) => {
    const [m, rest] = (text ?? '0:0').split(':');
    return Number(m) * 60 + Number(rest);
  };
  const trackName = () => page.locator('.hud-track').textContent();
  const other = 'Meridian Loop';
  const first = await trackName();
  assert.notEqual(first, other);
  for (let i = 0; i < 4; i++) {
    await page.getByRole('button', { name: other }).click();
    await page.waitForTimeout(300);
    assert.equal(await trackName(), other, 'nazwa toru nie zmieniła się');
    assert.equal(await page.locator('.leaderboard-row').count(), 20, 'brak 20 bolidów po zmianie toru');
    await page.getByRole('button', { name: first ?? '' }).click();
    await page.waitForTimeout(300);
    assert.equal(await trackName(), first, 'powrót na pierwszy tor nie działa');
  }
  // Po kilku przełączeniach stara pętla nie może zostać: w 1× zegar idzie w tempie czasu rzeczywistego.
  const t0 = seconds(await clock());
  const wall0 = Date.now();
  await page.waitForTimeout(2000);
  const simDelta = seconds(await clock()) - t0;
  const wallDelta = (Date.now() - wall0) / 1000;
  assert.ok(simDelta > 1.5 && simDelta < wallDelta * 1.3, `zegar po przełączeniach: ${simDelta.toFixed(2)} s sym. w ${wallDelta.toFixed(2)} s`);
  // D3: legenda mapy zawiera tor, pit lane i sektory; jest w obrębie mapy.
  const legend = await page.locator('.map-legend').innerText();
  for (const word of ['Tor', 'Pit lane (szybki)', 'Pit lane (roboczy)', 'S1', 'S3', 'Start / meta']) {
    assert.ok(legend.includes(word), `legenda bez „${word}”: ${legend}`);
  }
  await page.screenshot({ path: 'scripts/screenshot-track2.png' });

  // ETAP 7-a: zakładka SEZON — start sezonu blokuje wybór torów, status pokazuje rundę.
  await page.locator('.lb-tab[data-tab="season"]').click();
  assert.match(await page.locator('.season-status').innerText(), /Brak sezonu/);
  await page.locator('.season-action').click();
  await page.waitForTimeout(300);
  const status = await page.locator('.season-status').innerText();
  assert.ok(status.includes('Runda 1/4') && status.includes('w toku'), `status sezonu: ${status}`);
  const trackButtons = await page.locator('.ctrl-track').count();
  assert.equal(await page.locator('.ctrl-track:disabled').count(), trackButtons, 'w sezonie tory powinny być zablokowane');
  await page.screenshot({ path: 'scripts/screenshot-season.png' });
  await page.locator('.lb-tab[data-tab="race"]').click();
  assert.equal(await page.locator('.leaderboard-list').isVisible(), true, 'zakładka WYŚCIG nie pokazała klasyfikacji');

  assert.deepEqual(errors, []);
  console.log('E2E OK');
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
