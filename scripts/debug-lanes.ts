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
  let sameLaneTicks = 0;
  let adjacentTicks = 0;
  let raceTicks = 0;
  const slowSpots = new Map<number, number>(); // koszyk po 100 m toru
  const gapHistogram = new Map<string, number>(); // '<5', '5-15', '15-30', '30+'

  for (let i = 0; i < 120 * 2000 && game.state.phase === 'racing'; i++) {
    inner.tick(1 / 120, (t += 1 / 120));
    raceTicks++;
    for (const c of game.state.cars.values()) {
      if (c.retired || c.inPit || c.finishTime !== null || c.lapsCompleted < 0) continue;
      // najbliższy bolid przed (dystans wzdłużny): stara metryka (korytarz 4,2 m) + rozbicie na
      // ten sam pas (|Δd| ≤ 2 m) i sąsiedni pas (2–4,2 m — obok siebie, nie kolejka)
      let best = Infinity;
      let bestSame = Infinity;
      let bestAdj = Infinity;
      let bestLat = 0;
      for (const o of game.state.cars.values()) {
        if (o === c || o.retired || o.inPit || o.finishTime !== null) continue;
        let gap = o.trackDistance - c.trackDistance;
        const L = track.geometry.length;
        if (gap < -L / 2) gap += L; else if (gap > L / 2) gap -= L;
        if (gap <= 0 || gap > 60) continue;
        const dLat = Math.abs(o.lateralOffset - c.lateralOffset);
        if (dLat > 4.2) continue; // inny korytarz
        if (gap < best) { best = gap; bestLat = o.lateralOffset - c.lateralOffset; }
        if (dLat <= 2) { if (gap < bestSame) bestSame = gap; }
        else if (gap < bestAdj) bestAdj = gap;
      }
      const bucket = `b${Math.floor(c.trackDistance / 100)}`;
      if (bestSame < 3) sameLaneTicks++;
      if (bestAdj < 8) adjacentTicks++;
      if (best < 3) {
        trainTicks++;
        slowSpots.set(bucket, (slowSpots.get(bucket) ?? 0) + 1);
      }
      const bin = best < 5 ? '<5' : best < 15 ? '5-15' : best < 30 ? '15-30' : '30+';
      gapHistogram.set(bin, (gapHistogram.get(bin) ?? 0) + 1);
    }
  }

  console.log(`\n=== ${id} ===`);
  console.log(`  kolejka STARA metryka (<3 m, korytarz 4,2 m): ${(100 * trainTicks / raceTicks).toFixed(1)}%`);
  console.log(`  kolejka TEN SAM PAS (<3 m, |Δd|≤2 m): ${(100 * sameLaneTicks / raceTicks).toFixed(1)}%`);
  console.log(`  obok w sąsiednim pasie (2<|Δd|≤4,2 m, luka<8 m): ${(100 * adjacentTicks / raceTicks).toFixed(1)}%`);
  const top = [...slowSpots.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  console.log(`  gorące punkty kolejek (koszyk 100 m): ${top.map(([b, n]) => `${b}(${(n / 1000).toFixed(0)}k)`).join(', ')}`);
  console.log(`  rozkład luki do najbliższego: ${[...gapHistogram.entries()].map(([k, n]) => `${k}:${(100 * n / raceTicks).toFixed(0)}%`).join(' ')}`);
}

const ids = process.argv.slice(2);
for (const id of (ids.length ? ids : ['circuit-01', 'circuit-03', 'circuit-04'])) run(id);