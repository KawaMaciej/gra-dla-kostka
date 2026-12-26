/**
 * Pomiar wydajności (ETAP 6, projekt.md §11): koszt jednego tiku fizyki dla 20 bolidów
 * na każdym torze oraz koszt jednorazowej budowy geometrii.
 * Uruchomienie: `npm run perf` (poza `npm test`, bo zależy od maszyny).
 *
 * Budżet: tick 120 Hz → 8,33 ms na tik. Powyżej p95 = 4 ms rozważ Web Worker (§11).
 */
import { performance } from 'node:perf_hooks';
import { loadGeometry, TRACK_IDS } from './support/fixtures';

const { Game } = await import('../src/core/Game');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');

const SIM_SECONDS = 120; // 2 min czasu symulacji na tor
const TICK = 1 / 120;
const BUDGET_MS = 4;

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

for (const id of TRACK_IDS) {
  const t0 = performance.now();
  const geometry = loadGeometry(id);
  const buildMs = performance.now() - t0;

  const track = { id, name: id, country: 'XX', length: geometry.length, laps: 12,
    character: 'power' as const, geometry, sourcePath: '' };
  const game = new Game(track, DRIVERS, TEAMS);
  const inner = game as any;
  inner._state.phase = 'racing';

  const samples: number[] = [];
  let t = 0;
  const ticks = Math.round(SIM_SECONDS / TICK);
  for (let i = 0; i < ticks; i++) {
    const a = performance.now();
    inner.tick(TICK, (t += TICK));
    samples.push(performance.now() - a);
  }
  const sorted = [...samples].sort((x, y) => x - y);
  const mean = samples.reduce((s, x) => s + x, 0) / samples.length;
  const p95 = percentile(sorted, 0.95);
  const max = sorted[sorted.length - 1];
  const verdict = p95 <= BUDGET_MS ? 'OK (poniżej budżetu)' : 'UWAGA: rozważ Web Worker';
  console.log(`${id}: geometria ${buildMs.toFixed(1)} ms (jednorazowo) | tik: średnio ${mean.toFixed(3)} ms, p95 ${p95.toFixed(3)} ms, max ${max.toFixed(3)} ms | ${verdict}`);
}
