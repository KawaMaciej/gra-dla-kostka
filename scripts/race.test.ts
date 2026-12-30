/**
 * Testy ETAPU 3: system wyścigu (projekt.md §7, §12 „Testy wyścigu”).
 * Uruchomienie: npm test
 *
 * Część jednostkowa działa na syntetycznych danych (Timing, Classification).
 * Część integracyjna uruchamia pełny wyścig 20 bolidów na torze circuit-01;
 * wynik jest liczony raz i współdzielony między testami.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGeometry } from './support/fixtures';
import { makeCarState, makeRaceState } from '../src/core/GameState';
import type { CarState, RaceRecords } from '../src/core/GameState';
import { Timing } from '../src/race/Timing';
import type { TimingEvent } from '../src/race/Timing';
import { classify, assignPositions } from '../src/race/Classification';

const { Game } = await import('../src/core/Game');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');

/** Stałe ziarno wyścigów w testach: wynik jest powtarzalny (demo losuje ziarno przy każdym wyścigu). */
const TEST_SEED = 1;

const DT = 1 / 120;

// ── Część jednostkowa: timing ─────────────────────────────────────────────────

function timingFixture() {
  const state = makeRaceState('t', 1000, 2, 3);
  const timing = new Timing(state.records, 3);
  const car = makeCarState('d1', 3);
  return { records: state.records, timing, car };
}

test('timing: pierwsze przecięcie linii z pola startowego nie liczy okrążenia', () => {
  const { timing, car } = timingFixture();
  car.lapsCompleted = -1;
  const events = timing.crossLine(car, 7.5);
  assert.deepEqual(events, []);
  assert.equal(car.lapsCompleted, 0);
  assert.equal(car.lapStartTime, 7.5, 'pierwsze okrążenie liczy się od linii, nie od startu');
  assert.equal(car.sectorStartTime, 7.5);
});

test('timing: czas okrążenia równa się sumie czasów sektorów', () => {
  const { timing, car } = timingFixture();
  car.lapsCompleted = -1;
  timing.crossLine(car, 5);                 // start okrążenia 1
  timing.enterSector(car, 1, 20);           // koniec sektora 0 = 15 s
  timing.enterSector(car, 2, 40);           // koniec sektora 1 = 20 s
  const events = timing.crossLine(car, 60); // koniec sektora 2 = 20 s, okrążenie = 55 s

  const sector = events.find((e) => e.type === 'sectorCompleted');
  const lap = events.find((e) => e.type === 'lapCompleted');
  assert.ok(sector && sector.type === 'sectorCompleted');
  assert.ok(lap && lap.type === 'lapCompleted');
  assert.equal(sector.sector, 2);
  assert.equal(sector.sectorTime, 20);
  assert.equal(lap.lap, 1);
  assert.equal(lap.lapTime, 55);

  const sum = car.sectorTimes.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - lap.lapTime) < 1e-9, `suma sektorów ${sum} ≠ okrążenie ${lap.lapTime}`);
  assert.equal(car.lapsCompleted, 1);
  assert.equal(car.bestLapTime, 55);
});

test('timing: najlepszy czas osobisty i rekord wyścigu są rozróżniane', () => {
  const { timing, records, car } = timingFixture();
  const other = makeCarState('d2', 3);

  car.lapsCompleted = -1;
  timing.crossLine(car, 0);
  const lap1 = timing.crossLine(car, 50).find((e) => e.type === 'lapCompleted')!;
  assert.equal(lap1.type === 'lapCompleted' && lap1.personalBest, true);
  assert.equal(lap1.type === 'lapCompleted' && lap1.raceBest, true);

  const lap2 = timing.crossLine(car, 100).find((e) => e.type === 'lapCompleted')!; // 50 s, nie lepsze
  assert.equal(lap2.type === 'lapCompleted' && lap2.personalBest, false);
  assert.equal(lap2.type === 'lapCompleted' && lap2.raceBest, false);

  other.lapsCompleted = -1;
  timing.crossLine(other, 0);
  const fast = timing.crossLine(other, 45).find((e) => e.type === 'lapCompleted')!;
  assert.equal(fast.type === 'lapCompleted' && fast.raceBest, true);
  assert.equal(records.fastestLap?.driverId, 'd2');
  assert.equal(records.fastestLap?.time, 45);
  assert.equal(car.bestLapTime, 50, 'rekord wyścigu nie zmienia czasu osobistego');
});

test('timing: rekordy sektorów wskazują właściwego kierowcę', () => {
  const { timing, records, car } = timingFixture();
  const other = makeCarState('d2', 3);
  const collect: TimingEvent[] = [];

  car.lapsCompleted = -1;
  timing.crossLine(car, 0);
  collect.push(...timing.enterSector(car, 1, 10), ...timing.enterSector(car, 2, 30));
  // d2 szybszy w sektorze 1 (wejście w sektor 1 po 10 s, sektor 0 zamknięty przy 10 s)
  other.lapsCompleted = -1;
  timing.crossLine(other, 0);
  collect.push(...timing.enterSector(other, 1, 9));

  assert.equal(records.fastestSectors[0]?.driverId, 'd2');
  assert.equal(records.fastestSectors[0]?.time, 9);
  assert.equal(other.bestSectorTimes[0], 9);
  assert.equal(car.bestSectorTimes[0], 10, 'osobisty rekord kierowcy zachowany');
  assert.equal(collect.length, 3, 'dwa zamknięte sektory kierowcy d1 i jeden kierowcy d2');
});

test('timing: granice sektorów nie działają przed pierwszym przecięciem linii', () => {
  const { timing, car } = timingFixture();
  car.lapsCompleted = -1;
  assert.deepEqual(timing.enterSector(car, 1, 3), []);
  assert.equal(car.currentSector, 0);
});

// ── Część jednostkowa: klasyfikacja ───────────────────────────────────────────

function carAt(id: string, patch: Partial<CarState>): CarState {
  return { ...makeCarState(id, 3), ...patch };
}

test('klasyfikacja: meta > jazda w trakcie > wycofane', () => {
  const retired = carAt('r', { totalDistance: 99999, retired: true });
  const running = carAt('run', { totalDistance: 5000, lapsCompleted: 1 });
  const finishedLate = carAt('f2', { lapsCompleted: 12, finishTime: 1000, totalDistance: 12000 });
  const finishedEarly = carAt('f1', { lapsCompleted: 12, finishTime: 990, totalDistance: 12000 });
  const ordered = classify([retired, running, finishedLate, finishedEarly]).map((c) => c.driverId);
  assert.deepEqual(ordered, ['f1', 'f2', 'run', 'r']);
});

test('klasyfikacja: w trakcie wyścigu decyduje dystans, nie numer kierowcy', () => {
  const a = carAt('a', { totalDistance: 1000 });
  const b = carAt('b', { totalDistance: 1500 });
  const c = carAt('c', { totalDistance: 1200 });
  const sorted = assignPositions([a, b, c]);
  assert.deepEqual(sorted.map((x) => x.driverId), ['b', 'c', 'a']);
  assert.deepEqual([a, b, c].map((x) => x.position_rank), [3, 1, 2]);

  b.totalDistance = 900; // wyprzedzenie zmienia pozycje
  assignPositions([a, b, c]);
  assert.deepEqual([a, b, c].map((x) => x.position_rank), [2, 3, 1]); // c=1200, a=1000, b=900
});

// ── Część integracyjna: pełny wyścig ──────────────────────────────────────────

interface RaceRun {
  game: InstanceType<typeof Game>;
  lapEvents: Map<string, { lap: number; lapTime: number }[]>;
  sectorEvents: Map<string, { sector: number; sectorTime: number }[]>;
  /** Klasyfikacja próbkowana co sekundę symulacji: kolejność id. */
  orderSamples: { t: number; order: string[] }[];
  records: RaceRecords;
  /** Czas symulacji, po którym wszystkie bolidy startowały (pierwsze tiki). */
  startDistances: Map<string, number>;
  duration: number;
}

let cachedRun: RaceRun | null = null;

function runFullRace(): RaceRun {
  if (cachedRun) return cachedRun;

  const geometry = loadGeometry('circuit-01');
  const track = { id: 'circuit-01', name: 'circuit-01', country: 'XX', length: geometry.length, laps: 12,
    character: 'power' as const, geometry, sourcePath: '' };
  const game = new Game(track, DRIVERS, TEAMS, { seed: TEST_SEED });
  const inner = game as any;
  inner._state.phase = 'racing';

  const lapEvents = new Map<string, { lap: number; lapTime: number }[]>();
  const sectorEvents = new Map<string, { sector: number; sectorTime: number }[]>();
  game.bus.on('lapCompleted', (e) => {
    const list = lapEvents.get(e.driverId) ?? [];
    list.push({ lap: e.lap, lapTime: e.lapTime });
    lapEvents.set(e.driverId, list);
  });
  game.bus.on('sectorCompleted', (e) => {
    const list = sectorEvents.get(e.driverId) ?? [];
    list.push({ sector: e.sector, sectorTime: e.sectorTime });
    sectorEvents.set(e.driverId, list);
  });

  const startDistances = new Map<string, number>();
  for (const car of game.state.cars.values()) startDistances.set(car.driverId, car.totalDistance);

  const orderSamples: RaceRun['orderSamples'] = [];
  let time = 0;
  let tick = 0;
  const limit = 120 * 1500;
  while (game.state.phase !== 'finished' && tick < limit) {
    inner.tick(DT, (time += DT));
    tick++;
    if (tick % 120 === 0) {
      orderSamples.push({ t: time, order: game.getCarsSortedByRank().map((c) => c.driverId) });
    }
  }

  cachedRun = {
    game,
    lapEvents,
    sectorEvents,
    orderSamples,
    records: game.state.records,
    startDistances,
    duration: time,
  };
  return cachedRun;
}

test('wyścig: wszyscy bolidi startują i każdy wykonuje ruch', () => {
  const { game, startDistances } = runFullRace();
  assert.equal(game.state.cars.size, DRIVERS.length);
  for (const car of game.state.cars.values()) {
    const moved = car.totalDistance - startDistances.get(car.driverId)!;
    assert.ok(moved > 1000, `${car.driverId} przejechał tylko ${moved.toFixed(0)} m`);
  }
});

test('wyścig: pozycje to permutacja 1..N zgodna z dystansem', () => {
  const { game } = runFullRace();
  const cars = game.getCarsSortedByRank();
  assert.deepEqual(cars.map((c) => c.position_rank), Array.from({ length: DRIVERS.length }, (_, i) => i + 1));
  const finished = cars.filter((c) => c.finishTime !== null);
  const running = cars.filter((c) => c.finishTime === null);
  assert.ok(finished.length > 0);
  assert.equal(finished.length + running.length, DRIVERS.length);
  for (let i = 1; i < running.length; i++) {
    assert.ok(running[i - 1].totalDistance >= running[i].totalDistance);
  }
});

test('wyścig: klasyfikacja zmienia się zależnie od dystansu', () => {
  const { orderSamples } = runFullRace();
  const first = orderSamples[0].order.join(',');
  const distinct = new Set(orderSamples.map((s) => s.order.join(',')));
  assert.ok(distinct.size > 10, `klasyfikacja zmieniła się tylko ${distinct.size - 1} razy`);
  assert.notEqual(orderSamples[orderSamples.length - 1].order.join(','), first);
});

test('wyścig: okrążenia naliczane poprawnie, zwycięzca kończy 12 okrążeń', () => {
  const { game, lapEvents } = runFullRace();
  for (const car of game.state.cars.values()) {
    const laps = lapEvents.get(car.driverId) ?? [];
    assert.equal(laps.length, car.lapsCompleted, `${car.driverId}: zdarzeń ${laps.length}, okrążeń ${car.lapsCompleted}`);
    laps.forEach((l, i) => assert.equal(l.lap, i + 1));
    assert.ok(car.lapsCompleted <= 12);
  }
  const winner = game.getCarsSortedByRank()[0];
  assert.equal(winner.lapsCompleted, 12);
  assert.equal(game.state.phase, 'finished');
});

test('wyścig: pierwsze okrążenie mierzone od linii (nie od startu)', () => {
  const { lapEvents } = runFullRace();
  for (const [driverId, laps] of lapEvents) {
    const lap1 = laps[0].lapTime;
    assert.ok(lap1 > 40 && lap1 < 80, `${driverId}: okrążenie 1 = ${lap1.toFixed(2)} s`);
  }
});

test('wyścig: czas okrążenia = suma jego sektorów (sektory 0,1,2 po kolei)', () => {
  const { lapEvents, sectorEvents } = runFullRace();
  for (const [driverId, sectors] of sectorEvents) {
    const laps = lapEvents.get(driverId) ?? [];
    sectors.forEach((s, i) => assert.equal(s.sector, i % 3, `${driverId}: sektor ${s.sector} na pozycji ${i}`));
    // Każde okrążenie ma 3 sektory; grupujemy po 3 zdarzeniach sektora.
    laps.forEach((lap, k) => {
      const group = sectors.slice(k * 3, k * 3 + 3);
      const sum = group.reduce((acc, s) => acc + s.sectorTime, 0);
      assert.ok(Math.abs(sum - lap.lapTime) < 1e-6, `${driverId} okr. ${lap.lap}: ${sum} ≠ ${lap.lapTime}`);
    });
  }
});

test('wyścig: rekordy wyścigu = najlepsze czasy kierowców', () => {
  const { game, records } = runFullRace();
  const cars = Array.from(game.state.cars.values());
  const bestLap = Math.min(...cars.map((c) => c.bestLapTime));
  assert.equal(records.fastestLap?.time, bestLap);
  assert.equal(cars.find((c) => c.driverId === records.fastestLap?.driverId)?.bestLapTime, bestLap);

  for (let s = 0; s < 3; s++) {
    const best = Math.min(...cars.map((c) => c.bestSectorTimes[s]));
    assert.equal(records.fastestSectors[s]?.time, best, `sektor ${s}`);
    assert.ok(Number.isFinite(best));
  }
});
