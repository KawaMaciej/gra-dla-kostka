/**
 * Testy ETAPU 1: geometria toru i logika wyścigu (bez przeglądarki).
 * Uruchomienie: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Minimalny zamiennik DOMParser — tylko to, czego używa parseSvg.
const element = (tag: string) => ({
  id: '',
  getAttribute: (name: string) =>
    tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? null,
});
(globalThis as any).DOMParser = class {
  parseFromString(svg: string) {
    const clean = svg.replace(/<!--[\s\S]*?-->/g, '');
    const root = element(clean.match(/<svg[^>]*>/)![0]);
    const paths = (clean.match(/<path[\s\S]*?\/>/g) ?? []).map(element);
    return { querySelector: () => ({ ...root, querySelectorAll: () => paths }) };
  }
};

const { buildTrackGeometry } = await import('../src/tracks/TrackBuilder');
const { Game } = await import('../src/core/Game');
const { SimulationClock } = await import('../src/core/SimulationClock');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');

const build = (id: string) =>
  buildTrackGeometry(fs.readFileSync(`src/tracks/svg/${id}.svg`, 'utf8'), {
    id, name: id, country: 'XX', sectorCount: 3, defaultWidth: 12, direction: 1,
  });

const DT = 1 / 120;

function newRace() {
  const geometry = build('circuit-01');
  const track = { id: 't', name: 't', country: 'XX', length: geometry.length, laps: 12,
    character: 'power' as const, geometry, sourcePath: '' };
  const game = new Game(track, DRIVERS, TEAMS);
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

test('krzywizna łuku R=120 m wynosi 1/120', () => {
  const curved = build('circuit-01').points.filter((p) => p.curvature > 1e-4);
  const hits = curved.filter((p) => Math.abs(p.radius - 120) < 2);
  assert.ok(hits.length > 100, `próbek o R≈120: ${hits.length}`);
});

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
  assert.equal(cars.length, 20);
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
