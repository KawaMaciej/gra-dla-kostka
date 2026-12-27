/**
 * Testy ETAPU 6: tory SVG (oba), walidacja geometrii, linia pit lane, wyścig na obu torach
 * (projekt.md §12: testy toru i wyścigu). Uruchomienie: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import fs from 'node:fs';
import { loadGeometry, TRACK_IDS } from './support/fixtures';
import { validateTrackGeometry } from '../src/tracks/TrackValidator';
import { buildPitLayout } from '../src/race/PitStops';

const { Game } = await import('../src/core/Game');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');

/** Stałe ziarno wyścigów w testach: wynik jest powtarzalny (demo losuje ziarno przy każdym wyścigu). */
const TEST_SEED = 1;

test('tory: w aplikacji są cztery tory o różnych identyfikatorach (TrackSources.ts)', () => {
  // Plik importuje SVG przez ?raw (Vite), więc w Node czytamy go jako tekst.
  const src = fs.readFileSync('src/tracks/TrackSources.ts', 'utf8');
  const ids = [...src.matchAll(/id:\s*'(circuit-\d+)'/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, 4, `identyfikatory: ${ids.join(', ')}`);
  for (const id of TRACK_IDS) assert.ok(ids.includes(id), `brak toru ${id}`);
});

test('tory: SVG przechodzą walidację geometrii', () => {
  for (const id of TRACK_IDS) {
    const v = validateTrackGeometry(loadGeometry(id));
    assert.deepEqual(v.errors, [], `${id}: ${v.errors.join('; ')}`);
  }
});

test('tory: pętla jest zamknięta i kierunek jazdy określony', () => {
  for (const id of TRACK_IDS) {
    const g = loadGeometry(id);
    assert.equal(g.meta.closed, true, `${id}: pętla otwarta`);
    assert.ok(g.direction === 1 || g.direction === -1);
  }
});

test('tory: styczne są jednostkowe', () => {
  for (const id of TRACK_IDS) {
    const g = loadGeometry(id);
    for (const p of g.points) {
      const len = Math.hypot(p.tangent.x, p.tangent.y);
      assert.ok(Math.abs(len - 1) < 1e-6, `${id}: |styczna| = ${len} w próbce ${p.index}`);
    }
  }
});

test('tory: długość zgadza się z sumą odcinków próbek (±0,5 %)', () => {
  for (const id of TRACK_IDS) {
    const g = loadGeometry(id);
    let sum = 0;
    for (let i = 0; i < g.points.length; i++) {
      const a = g.points[i].position;
      const b = g.points[(i + 1) % g.points.length].position;
      sum += Math.hypot(b.x - a.x, b.y - a.y);
    }
    assert.ok(Math.abs(sum - g.length) / g.length < 0.005, `${id}: suma ${sum.toFixed(1)} vs ${g.length.toFixed(1)}`);
  }
});

test('tory: granice obejmują wszystkie próbki toru', () => {
  for (const id of TRACK_IDS) {
    const g = loadGeometry(id);
    for (const p of g.points) {
      assert.ok(p.position.x >= g.bounds.minX - 1e-6 && p.position.x <= g.bounds.maxX + 1e-6, `${id}: x`);
      assert.ok(p.position.y >= g.bounds.minY - 1e-6 && p.position.y <= g.bounds.maxY + 1e-6, `${id}: y`);
    }
  }
});

test('tory: 3 sektory, granice rosną i pokrywają całą długość toru', () => {
  for (const id of TRACK_IDS) {
    const g = loadGeometry(id);
    assert.equal(g.sectors.length, 3, id);
    assert.equal(g.sectors[0].startDistance, 0, id);
    for (let i = 1; i < g.sectors.length; i++) {
      assert.ok(g.sectors[i].startDistance > g.sectors[i - 1].startDistance, `${id}: sektor ${i}`);
    }
    assert.ok(Math.abs(g.sectors[g.sectors.length - 1].endDistance - g.length) < 1e-6, `${id}: koniec`);
  }
});

test('pit lane: linia odchodzi od toru o 8–20 m w części roboczej', () => {
  for (const id of TRACK_IDS) {
    const g = loadGeometry(id);
    const layout = buildPitLayout(g);
    assert.ok(layout, `${id}: brak pit lane`);
    const pit = g.pitLane.geometry!;
    const work = pit.points.filter((p) => p.distance > 40 && p.distance < g.pitLane.exitPitDistance - 40);
    assert.ok(work.length > 0, `${id}: pusta część robocza`);
    for (const p of work.filter((_, i) => i % 5 === 0)) {
      let best = Infinity;
      for (const m of g.points) best = Math.min(best, Math.hypot(p.position.x - m.position.x, p.position.y - m.position.y));
      assert.ok(best >= 8 && best <= 20, `${id}: odległość ${best.toFixed(1)} m od toru w pit lane`);
    }
  }
});

test('wyścig: na torze 2 wszystkie 20 bolidów rusza, a klasyfikacja zmienia się w czasie', () => {
  const geometry = loadGeometry('circuit-02');
  const track = { id: 'circuit-02', name: 'c2', country: 'XX', length: geometry.length, laps: 12,
    character: 'power' as const, geometry, sourcePath: '' };
  const game = new Game(track, DRIVERS, TEAMS, { seed: TEST_SEED });
  const inner = game as any;
  inner._state.phase = 'racing';
  const start = new Map([...game.state.cars.values()].map((c) => [c.driverId, c.totalDistance]));
  const orders = new Set<string>();
  let t = 0;
  for (let i = 0; i < 120 * 150; i++) {
    inner.tick(1 / 120, (t += 1 / 120));
    if (i % 240 === 0) orders.add(game.getCarsSortedByRank().map((c) => c.driverId).join(','));
  }
  for (const car of game.state.cars.values()) {
    assert.ok(car.totalDistance - (start.get(car.driverId) ?? 0) > 100, `${car.driverId} nie ruszył`);
  }
  assert.ok(orders.size > 1, 'klasyfikacja nie zmieniła się przez 150 s');
});
