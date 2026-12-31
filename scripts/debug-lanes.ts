/** Debug: kolejki na torze głównym — jak często bolidy jadą kolumną i gdzie. */
import './support/svgStub';
import { loadGeometry, makeTrack } from './support/fixtures';

const { Game } = await import('../src/core/Game');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');

const TEST_SEED = 1;

function run(id: string) {
  const track = makeTrack(id, 15);
  const game = new Game(track, DRIVERS, TEAMS, { seed: TEST_SEED });
  const inner = game as any;
  inner._state.phase = 'racing';
  let t = 0;
  // Czas w trybie 'overtaking' (ściga) per bolid + statystyka "train":
  // ≤3 s za kimś w promieniu 25 m i w tym samym korytarzu bocznym.
  let trainTicks = 0;
  let raceTicks = 0;
  const slowSpots = new Map<number, number>(); // koszyk po 100 m toru
  const gapHistogram = new Map<string, number>(); // '<5', '5-15', '15-30', '30+'

  for (let i = 0; i < 120 * 2000 && game.state.phase === 'racing'; i++) {
    inner.tick(1 / 120, (t += 1 / 120));
    raceTicks++;
    for (const c of game.state.cars.values()) {
      if (c.retired || c.inPit || c.finishTime !== null || c.lapsCompleted < 0) continue;
      // najbliższy bolid przed (dystans wzdłużny)
      let best = Infinity;
      let bestLat = 0;
      for (const o of game.state.cars.values()) {
        if (o === c || o.retired || o.inPit || o.finishTime !== null) continue;
        let gap = o.trackDistance - c.trackDistance;
        const L = track.geometry.length;
        if (gap < -L / 2) gap += L; else if (gap > L / 2) gap -= L;
        if (gap <= 0 || gap > 60) continue;
        if (Math.abs(o.lateralOffset - c.lateralOffset) > 4.2) continue; // inny korytarz
        if (gap < best) { best = gap; bestLat = o.lateralOffset - c.lateralOffset; }
      }
      const bucket = `b${Math.floor(c.trackDistance / 100)}`;
      if (best < 3) {
        trainTicks++;
        slowSpots.set(bucket, (slowSpots.get(bucket) ?? 0) + 1);
      }
      const bin = best < 5 ? '<5' : best < 15 ? '5-15' : best < 30 ? '15-30' : '30+';
      gapHistogram.set(bin, (gapHistogram.get(bin) ?? 0) + 1);
    }
  }

  console.log(`\n=== ${id} ===`);
  console.log(`  czas "w kolejce" (<3 m za bolidem w korytarzu): ${(100 * trainTicks / raceTicks).toFixed(1)}% ticków`);
  const top = [...slowSpots.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  console.log(`  gorące punkty kolejek (koszyk 100 m): ${top.map(([b, n]) => `${b}(${(n / 1000).toFixed(0)}k)`).join(', ')}`);
  console.log(`  rozkład luki do najbliższego: ${[...gapHistogram.entries()].map(([k, n]) => `${k}:${(100 * n / raceTicks).toFixed(0)}%`).join(' ')}`);
}

for (const id of ['circuit-01', 'circuit-03', 'circuit-04']) run(id);