/**
 * Testy ETAPU 7-a: sezon — punktacja, tabela, kalendarz, wyniki wyścigu z symulacji.
 * Uruchomienie: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGeometry } from './support/fixtures';
import { POINTS_TABLE, Season, buildCalendar, pointsFor } from '../src/season/Season';

const { Game } = await import('../src/core/Game');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');

/** Stałe ziarno wyścigów w testach: wynik jest powtarzalny (demo losuje ziarno przy każdym wyścigu). */
const TEST_SEED = 1;

const IDS = ['a', 'b', 'c'];

test('punktacja: 25-18-15-12-10-8-6-4-2-1, dalej 0', () => {
  assert.deepEqual([...POINTS_TABLE], [25, 18, 15, 12, 10, 8, 6, 4, 2, 1]);
  assert.equal(pointsFor(1), 25);
  assert.equal(pointsFor(10), 1);
  assert.equal(pointsFor(11), 0);
  assert.equal(pointsFor(20), 0);
  assert.throws(() => pointsFor(0));
  assert.throws(() => pointsFor(1.5));
});

test('kalendarz: każdy tor raz, liczba rund = liczba torów', () => {
  assert.deepEqual(buildCalendar(1), [0]);
  assert.deepEqual(buildCalendar(4), [0, 1, 2, 3]);
  assert.equal(buildCalendar(6).length, 6);
  assert.throws(() => buildCalendar(0));
  assert.throws(() => buildCalendar(2.5));
});

test('sezon zbudowany z kalendarza kończy się po ostatnim torze', () => {
  const s = new Season(buildCalendar(4), IDS);
  assert.equal(s.roundCount, 4);
  for (let i = 0; i < 4; i++) {
    assert.equal(s.nextTrackIndex, i);
    s.recordRace(['a', 'b', 'c']);
  }
  assert.ok(s.isComplete);
  assert.equal(s.nextTrackIndex, null);
});

test('sezon: punkty za rundę zapisują się wg kolejności mety', () => {
  const s = new Season([0, 1], IDS);
  s.recordRace(['a', 'b', 'c']);
  const rows = s.standings();
  assert.deepEqual(rows.map((r) => [r.driverId, r.points]), [['a', 25], ['b', 18], ['c', 15]]);
});

test('sezon: kierowca, który nie ukończył wyścigu, nie dostaje punktów', () => {
  const s = new Season([0, 1], IDS);
  s.recordRace(['a', 'b', 'c']);
  s.recordRace(['b']); // a i c wycofani
  const rows = Object.fromEntries(s.standings().map((r) => [r.driverId, r]));
  assert.equal(rows.b.points, 43);
  assert.equal(rows.a.points, 25);
  assert.equal(rows.c.points, 15);
  assert.deepEqual(rows.c.positions, [3, null]);
  assert.equal(rows.a.bestFinish, 1);
});

test('sezon: przy różnej liczbie punktów wygrywa więcej punktów, nie więcej zwycięstw', () => {
  const s = new Season([0, 1, 0], ['a', 'b']);
  s.recordRace(['b', 'a']); // b 25, a 18
  s.recordRace(['a', 'b']); // a 25, b 18 → po 43
  s.recordRace(['b']);      // b 68, a 43
  const rows = s.standings();
  assert.deepEqual(rows.map((r) => [r.driverId, r.points, r.wins]), [['b', 68, 2], ['a', 43, 1]]);
});

test('sezon: remis punktowy i zwycięstw — lepsze najlepsze miejsce, potem identyfikator', () => {
  const s = new Season([0, 1], ['x', 'y']);
  s.recordRace(['x', 'y']); // x 25, y 18
  s.recordRace(['y', 'x']); // y 25, x 18 → 43 po 43, po jednym zwycięstwie, najlepsze 1 u obu
  const rows = s.standings();
  assert.deepEqual(rows.map((r) => r.driverId), ['x', 'y']);
});

test('sezon: nieznany kierowca, powtórzenie i nadmiarowa runda są odrzucane', () => {
  const s = new Season([0], IDS);
  assert.throws(() => s.recordRace(['zz']));
  assert.throws(() => s.recordRace(['a', 'a']));
  s.recordRace(['a']);
  assert.ok(s.isComplete);
  assert.equal(s.nextTrackIndex, null);
  assert.throws(() => s.recordRace(['b']));
});

test('sezon: kolejna runda wskazuje tor z kalendarza', () => {
  const s = new Season([1, 0], IDS);
  assert.equal(s.nextTrackIndex, 1);
  s.recordRace(['a']);
  assert.equal(s.nextTrackIndex, 0);
  assert.equal(s.completedRounds, 1);
  assert.equal(s.roundCount, 2);
});

test('sezon: pełny wyścig z symulacji — 20 kierowców na mecie zapisuje się w rundzie', () => {
  const geometry = loadGeometry('circuit-01');
  const track = { id: 'circuit-01', name: 'c1', country: 'XX', length: geometry.length, laps: 12,
    character: 'power' as const, geometry, sourcePath: '' };
  const game = new Game(track, DRIVERS, TEAMS, { seed: TEST_SEED });
  const inner = game as any;
  let finished: string[] | null = null;
  game.bus.on('raceFinished', ({ order }) => { finished = order; });
  inner._state.phase = 'racing';
  let t = 0;
  for (let i = 0; i < 120 * 1000 && game.state.phase === 'racing'; i++) {
    inner.tick(1 / 120, (t += 1 / 120));
  }
  assert.equal(game.state.phase, 'finished', 'wyścig nie zakończył się w 1000 s symulacji');
  assert.ok(finished, 'brak zdarzenia raceFinished');
  const order: string[] = finished!;
  assert.equal(order.length, DRIVERS.length);
  assert.equal(new Set(order).size, DRIVERS.length);

  const s = new Season([0], DRIVERS.map((d) => d.id));
  const result = s.recordRace(order);
  assert.equal(result.round, 1);
  const top = s.standings()[0];
  assert.equal(top.driverId, order[0]);
  assert.equal(top.points, 25);
});
