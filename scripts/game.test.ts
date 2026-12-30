/**
 * Testy ETAPU 1–2: geometria toru i logika wyścigu (bez przeglądarki).
 * Uruchomienie: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGeometry } from './support/fixtures';

const { Game } = await import('../src/core/Game');
const { SimulationClock } = await import('../src/core/SimulationClock');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');

/** Stałe ziarno wyścigów w testach: wynik jest powtarzalny (demo losuje ziarno przy każdym wyścigu). */
const TEST_SEED = 1;

const build = loadGeometry;

const DT = 1 / 120;

function newRace() {
  const geometry = build('circuit-01');
  const track = { id: 't', name: 't', country: 'XX', length: geometry.length, laps: 12,
    character: 'power' as const, geometry, sourcePath: '' };
  const game = new Game(track, DRIVERS, TEAMS, { seed: TEST_SEED });
  const inner = game as any;
  inner._state.phase = 'racing';
  let time = 0;
  const step = () => inner.tick(DT, (time += DT));
  return { game, geometry, step };
}

for (const id of ['circuit-01', 'circuit-02']) {
  test(`${id}: próbki co najwyżej 2 m, pętla zamknięta`, () => {
    const g = build(id);
    for (let i = 0; i < g.points.length; i++) {
      const a = g.points[i].position;
      const b = g.points[(i + 1) % g.points.length].position;
      assert.ok(Math.hypot(b.x - a.x, b.y - a.y) <= 2.001);
    }
  });
}

test('krzywizna łuku R=100 m wynosi 1/100 (circuit-01)', () => {
  const curved = build('circuit-01').points.filter((p) => p.curvature > 1e-4);
  const hits = curved.filter((p) => Math.abs(p.radius - 100) < 2);
  assert.ok(hits.length > 100, `próbek o R≈100: ${hits.length}`);
});

for (const id of ['circuit-01', 'circuit-02']) {
  test(`${id}: styczność — brak skoków kierunku między próbkami (ETAP 2)`, () => {
    const pts = build(id).points;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i].tangent;
      const b = pts[(i + 1) % pts.length].tangent;
      const turn = Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y));
      // Najciaśniejszy łuk R=40 m przy próbkach co 2 m daje ~0,05 rad; kąt 90° byłby kolcem.
      assert.ok(turn < 0.06, `skok kierunku ${turn.toFixed(3)} rad przy próbce ${i}`);
    }
  });
}

test('siatka startowa: bez okrążenia przy pierwszym przejeździe linii', () => {
  const { game, step } = newRace();
  const laps: number[] = [];
  game.bus.on('lapCompleted', (e) => laps.push(e.lapTime));
  for (let i = 0; i < 120 * 15; i++) step();
  assert.equal(laps.length, 0);
  for (const car of game.state.cars.values()) assert.equal(car.lapsCompleted, 0);
});

test('bolidy nie przeskakują — także na starcie i na linii mety', () => {
  const { game, step } = newRace();
  for (let i = 0; i < 120 * 120; i++) {
    step();
    for (const car of game.state.cars.values()) {
      const d = Math.hypot(car.position.x - car.prevPosition.x, car.position.y - car.prevPosition.y);
      assert.ok(d < 3, `skok ${d.toFixed(1)} m`);
    }
  }
});

test('pełny wyścig: meta, 12 okrążeń, kolejność wg czasu, sektory', () => {
  const { game, step } = newRace();
  const sectors = new Set<number>();
  game.bus.on('sectorCompleted', (e) => sectors.add(e.sector));
  for (let i = 0; i < 120 * 1500 && game.state.phase !== 'finished'; i++) step();
  assert.equal(game.state.phase, 'finished');
  assert.deepEqual([...sectors].sort(), [0, 1, 2]);

  const cars = game.getCarsSortedByRank();
  assert.equal(cars.length, DRIVERS.length);
  assert.equal(cars[0].lapsCompleted, 12);
  assert.equal(game.state.currentLap, 12);
  for (let i = 1; i < cars.length; i++) {
    const [a, b] = [cars[i - 1], cars[i]];
    assert.ok(
      a.lapsCompleted > b.lapsCompleted ||
        (a.lapsCompleted === b.lapsCompleted && a.finishTime! <= b.finishTime!),
    );
  }
});

test('reset zegara zdejmuje pauzę (restart podczas pauzy)', () => {
  const clock = new SimulationClock();
  clock.setPaused(true);
  clock.reset();
  assert.equal(clock.paused, false);
});
