/**
 * Testy ETAPU 5: opony, temperatura, zużycie, paliwo, uszkodzenia, pit stopy na fizycznej linii
 * pit lane (projekt.md §4, §5.5, §14). Uruchomienie: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGeometry } from './support/fixtures';
import { makeCarState, type CarState } from '../src/core/GameState';
import { gripCoefficient, updateTyreTemperature } from '../src/physics/TireModel';
import { TYRE_COMPOUNDS } from '../src/physics/Tyres';
import { AMBIENT_TEMP } from '../src/physics/constants';
import { TrackFrame } from '../src/physics/TrackFrame';
import {
  PIT_APPROACH_M,
  PIT_ENTRY_DECEL,
  PIT_LANE_SPEED,
  PIT_QUEUE_DECEL,
  PIT_QUEUE_GAP_M,
  PIT_REPAIR_STANDARD,
  PIT_STOP_LONG_S,
  PIT_STOP_S,
  PitStopController,
  buildPitLayout,
  planPitStop,
} from '../src/race/PitStops';

const { Game } = await import('../src/core/Game');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');

/** Stałe ziarno wyścigów w testach: wynik jest powtarzalny (demo losuje ziarno przy każdym wyścigu). */
const TEST_SEED = 1;

// ── Mieszanki i opony ─────────────────────────────────────────────────────────

test('mieszanki: SOFT daje więcej przyczepności na swoim optimum niż HARD', () => {
  const soft = gripCoefficient(1.35, TYRE_COMPOUNDS.SOFT.optTemp, 0, 'SOFT');
  const hard = gripCoefficient(1.35, TYRE_COMPOUNDS.HARD.optTemp, 0, 'HARD');
  assert.ok(soft > hard, `SOFT ${soft.toFixed(3)} ≤ HARD ${hard.toFixed(3)}`);
});

test('mieszanki: SOFT zużywa się szybciej niż HARD', () => {
  assert.ok(TYRE_COMPOUNDS.SOFT.wearMul > TYRE_COMPOUNDS.MEDIUM.wearMul);
  assert.ok(TYRE_COMPOUNDS.MEDIUM.wearMul > TYRE_COMPOUNDS.HARD.wearMul);
});

test('temperatura: poza oknem mieszanki przyczepność spada', () => {
  const c = TYRE_COMPOUNDS.MEDIUM;
  const atOpt = gripCoefficient(1, c.optTemp, 0, 'MEDIUM');
  const cold = gripCoefficient(1, c.optTemp - 3 * c.tempWindow, 0, 'MEDIUM');
  const hot = gripCoefficient(1, c.optTemp + 3 * c.tempWindow, 0, 'MEDIUM');
  assert.ok(cold < atOpt && hot < atOpt);
});

test('zużycie: przyczepność maleje wraz z zużyciem, a za klifem gwałtowniej', () => {
  const g = (w: number) => gripCoefficient(1, 90, w, 'SOFT');
  assert.ok(g(0) > g(0.3) && g(0.3) > g(0.6) && g(0.6) > g(0.9));
  const cliff = TYRE_COMPOUNDS.SOFT.cliffWear;
  const slopeBefore = (g(cliff - 0.1) - g(cliff)) / 0.1;
  const slopeAfter = (g(cliff) - g(cliff + 0.1)) / 0.1;
  assert.ok(slopeAfter > slopeBefore, 'po klifie spadek przyczepności jest szybszy');
});

test('temperatura opon: nagrzewanie pod obciążeniem, stygnięcie do temperatury otoczenia', () => {
  let t = 60;
  for (let i = 0; i < 600; i++) t = updateTyreTemperature(t, 4000, 3000, 60, 1 / 120);
  assert.ok(t > 60, `po nagrzaniu ${t.toFixed(1)} °C`);
  for (let i = 0; i < 12000; i++) t = updateTyreTemperature(t, 0, 0, 0, 1 / 120);
  assert.ok(Math.abs(t - AMBIENT_TEMP) < 5, `po stygnięciu ${t.toFixed(1)} °C`);
});

// ── Pit lane (geometria i zasady) ─────────────────────────────────────────────

function layoutFor(id: string) {
  const geometry = loadGeometry(id);
  const layout = buildPitLayout(geometry);
  assert.ok(layout, `${id}: brak linii pit lane`);
  return { geometry, layout };
}

test('pit lane: wjazd, wyjście i box z SVG (circuit-01 i circuit-02)', () => {
  const a = layoutFor('circuit-01').layout!;
  assert.ok(Math.abs(a.entryS - 60) < 1 && Math.abs(a.exitS - 440) < 1, `c01 ${a.entryS}/${a.exitS}`);
  assert.ok(a.boxS > 0 && a.boxS < a.pitLength, 'c01 box w linii pit lane');
  const b = layoutFor('circuit-02').layout!;
  assert.ok(Math.abs(b.entryS - 280.8) < 1 && Math.abs(b.exitS - 500.8) < 1, `c02 ${b.entryS}/${b.exitS}`);
});

test('pit lane: boksy wszystkich 20 bolidów są różne i mieszczą się w linii pit lane', () => {
  for (const id of ['circuit-01', 'circuit-02']) {
    const { layout } = layoutFor(id);
    const controller = new PitStopController(layout!);
    const boxes = Array.from({ length: 20 }, (_, i) => controller.boxFor(i));
    assert.equal(new Set(boxes.map((b) => b.toFixed(3))).size, 20, `${id}: powtarzające się boksy`);
    for (const b of boxes) assert.ok(b > 10 && b < layout!.pitLength - 10, `${id}: box ${b.toFixed(1)} poza linią`);
  }
});

test('pit lane: zjazd jest wykrywany przy przejściu przez punkt wjazdu, nie wcześniej', () => {
  const { layout } = layoutFor('circuit-01');
  const ctl = new PitStopController(layout!);
  const car: CarState = makeCarState('d1', 3);
  car.pitStopAfterLap = 3;
  car.lapsCompleted = 3;
  assert.equal(ctl.reachesEntry(car, 59.5, 59.9), false);
  assert.equal(ctl.reachesEntry(car, 59.9, 60.2), true);
  car.lapsCompleted = 2;
  assert.equal(ctl.reachesEntry(car, 59.9, 60.2), false, 'przed zaplanowanym okrążeniem nie zjeżdża');
});

test('pit lane: limit hamowania przed wjazdem schodzi do prędkości pit lane', () => {
  const { layout } = layoutFor('circuit-01');
  const ctl = new PitStopController(layout!);
  const car: CarState = makeCarState('d1', 3);
  car.pitStopAfterLap = 3;
  car.lapsCompleted = 3;
  car.trackDistance = 60 - PIT_APPROACH_M + 1;
  assert.ok(Number.isFinite(ctl.approachCap(car)), 'w zasięgu hamowania jest limit');
  car.trackDistance = 60 - PIT_APPROACH_M - 50;
  assert.equal(ctl.approachCap(car), Infinity, 'daleko przed wjazdem brak limitu');
  car.trackDistance = 59.5;
  assert.ok(Math.abs(ctl.approachCap(car) - Math.sqrt(PIT_LANE_SPEED ** 2 + 2 * PIT_ENTRY_DECEL * 0.5)) < 1e-6);
});

test('pit lane: mapowanie linii pit lane na tor główny zachowuje wjazd i wyjście', () => {
  const { layout } = layoutFor('circuit-02');
  const ctl = new PitStopController(layout!);
  assert.ok(Math.abs(ctl.mapToMain(0) - layout!.entryS) < 1e-9);
  assert.ok(Math.abs(ctl.mapToMain(layout!.pitLength) - layout!.exitS) < 1e-6);
});

test('pit lane: zatrzymanie w boksie wymaga, by bolid stał w strefie boksu', () => {
  const { layout } = layoutFor('circuit-01');
  const ctl = new PitStopController(layout!);
  const car: CarState = makeCarState('d1', 3);
  car.pitBoxS = 150;
  assert.equal(ctl.reachedBox(car, 150, 0), true);
  assert.equal(ctl.reachedBox(car, 150, 10), false, 'w ruchu nie stoi');
  assert.equal(ctl.reachedBox(car, 140, 0), false, 'przed boksem');
  assert.equal(ctl.reachedBox(car, 175, 5), false, 'za boksem, ale jeszcze się toczy');
});

test('kolejka: bolid za stojącym bolidem hamuje do odstępu PIT_QUEUE_GAP_M', () => {
  const { layout } = layoutFor('circuit-01');
  const ctl = new PitStopController(layout!);
  const car: CarState = makeCarState('d1', 3);
  car.inPit = true;
  car.trackDistance = 100;
  car.speed = 20;
  const front: CarState = makeCarState('d2', 3);
  front.inPit = true;
  front.pitPhase = 'stopping';
  front.trackDistance = 130;
  front.speed = 0;
  const cap = ctl.queueCap(car, [car, front]);
  const expected = Math.sqrt(2 * PIT_QUEUE_DECEL * (30 - PIT_QUEUE_GAP_M));
  assert.ok(Math.abs(cap - expected) < 1e-9, `cap ${cap} ≠ ${expected}`);
  front.trackDistance = 100 + PIT_QUEUE_GAP_M;
  assert.equal(ctl.queueCap(car, [car, front]), 0, 'przy minimalnym odstępie stop');
});

test('kolejka: bolid nie reaguje na bolid za sobą ani na bolid spoza pit lane', () => {
  const { layout } = layoutFor('circuit-01');
  const ctl = new PitStopController(layout!);
  const car: CarState = makeCarState('d1', 3);
  car.inPit = true;
  car.trackDistance = 100;
  const behind: CarState = makeCarState('d2', 3);
  behind.inPit = true;
  behind.trackDistance = 90;
  const onTrack: CarState = makeCarState('d3', 3);
  onTrack.trackDistance = 110;
  assert.equal(ctl.queueCap(car, [car, behind, onTrack]), Infinity);
});

// ── Naprawa i czas postoju ────────────────────────────────────────────────────

function stopFixture(tech: number) {
  const { layout } = layoutFor('circuit-01');
  const ctl = new PitStopController(layout!);
  const car: CarState = makeCarState('d1', 3);
  car.pitBoxS = 150;
  car.pitStopAfterLap = 3;
  car.lapsCompleted = 3;
  car.tireWear = 0.5;
  car.fuel = 100;
  car.techCondition = tech;
  car.nextCompound = 'HARD';
  car.inPit = true;
  car.pitPhase = 'toBox';
  return { ctl, car };
}

function runStop(ctl: PitStopController, car: CarState): number {
  ctl.startStop(car);
  let time = 0;
  for (let i = 0; i < 2000; i++) {
    time += 1 / 120;
    if (ctl.tickStop(car, 1 / 120, 8)) break;
  }
  return time;
}

test('naprawa: przy wysokim stanie technicznym standardowy postój 2,5 s, +5 % stanu', () => {
  const { ctl, car } = stopFixture(0.95);
  const time = runStop(ctl, car);
  assert.equal(car.pitRepair, 'standard');
  assert.ok(Math.abs(time - PIT_STOP_S) < 0.02, `czas ${time.toFixed(3)} s`);
  assert.ok(Math.abs(car.techCondition - (0.95 + PIT_REPAIR_STANDARD)) < 1e-9);
});

test('naprawa: długi postój 3× dłuższy (7,5 s), +40 % stanu technicznego', () => {
  const { ctl, car } = stopFixture(0.7);
  const time = runStop(ctl, car);
  assert.equal(car.pitRepair, 'long');
  assert.ok(Math.abs(time - PIT_STOP_LONG_S) < 0.02, `czas ${time.toFixed(3)} s`);
  assert.ok(Math.abs(car.techCondition - 1) < 1e-9, `stan po naprawie ${car.techCondition}`);
});

test('naprawa: stan techniczny nie przekracza 1', () => {
  const { ctl, car } = stopFixture(0.99);
  runStop(ctl, car);
  assert.equal(car.techCondition, 1);
});

test('naprawa: każdy postój zmienia mieszankę na zaplanowaną, zeruje zużycie i tankuje', () => {
  const { ctl, car } = stopFixture(0.95);
  runStop(ctl, car);
  assert.equal(car.tyreCompound, 'HARD');
  assert.equal(car.tireWear, 0);
  assert.equal(car.pitStops, 1);
  assert.equal(car.pitPhase, 'exiting');
  assert.ok(car.fuel >= 8 * 2.6, `paliwo ${car.fuel.toFixed(1)} kg`);
});

test('plan pit stopu: deterministyczny, w granicach wyścigu, mieszanki się przeplatają', () => {
  const plans = Array.from({ length: 20 }, (_, i) => planPitStop(i, 12));
  for (const p of plans) assert.ok(p.afterLap >= 4 && p.afterLap <= 10);
  assert.equal(planPitStop(3, 12).compound, 'SOFT');
  assert.equal(planPitStop(4, 12).compound, 'HARD');
  assert.deepEqual(plans, Array.from({ length: 20 }, (_, i) => planPitStop(i, 12)));
});

// ── Pełny wyścig (integracja) ─────────────────────────────────────────────────

interface RaceRun {
  game: InstanceType<typeof Game>;
  nan: boolean;
  duration: number;
  /** Największe odsunięcie od toru głównego podczas jazdy po pit lane (m), per bolid. */
  maxPitOffset: Map<string, number>;
  /** Czas spędzony po pit lane (s), per bolid. */
  pitTime: Map<string, number>;
  pitStopCompleted: number;
}

const cache = new Map<string, RaceRun>();

function runRace(id: string): RaceRun {
  const cached = cache.get(id);
  if (cached) return cached;
  const geometry = loadGeometry(id);
  const track = { id, name: id, country: 'XX', length: geometry.length, laps: 12,
    character: 'power' as const, geometry, sourcePath: '' };
  const game = new Game(track, DRIVERS, TEAMS, { seed: TEST_SEED });
  const inner = game as any;
  inner._state.phase = 'racing';
  const mainFrame = new TrackFrame(geometry);
  const maxPitOffset = new Map<string, number>();
  const pitTime = new Map<string, number>();
  let pitStopCompleted = 0;
  game.bus.on('pitStopCompleted', () => pitStopCompleted++);
  let t = 0;
  let nan = false;
  let tick = 0;
  while (game.state.phase !== 'finished' && t < 1500) {
    inner.tick(1 / 120, (t += 1 / 120));
    tick++;
    for (const c of game.state.cars.values()) {
      if (!Number.isFinite(c.position.x) || !Number.isFinite(c.speed) || !Number.isFinite(c.fuel)) nan = true;
      if (c.inPit) {
        pitTime.set(c.driverId, (pitTime.get(c.driverId) ?? 0) + 1 / 120);
        if (tick % 6 === 0) {
          const off = Math.abs(mainFrame.project(c.position.x, c.position.y).d);
          maxPitOffset.set(c.driverId, Math.max(maxPitOffset.get(c.driverId) ?? 0, off));
        }
      }
    }
  }
  const run = { game, nan, duration: t, maxPitOffset, pitTime, pitStopCompleted };
  cache.set(id, run);
  return run;
}

test('wyścig circuit-01: każdy bolid wykonuje dokładnie jeden pit stop, na zaplanowaną mieszankę', () => {
  const { game, pitStopCompleted } = runRace('circuit-01');
  assert.equal(pitStopCompleted, 20);
  for (const car of game.state.cars.values()) {
    assert.equal(car.pitStops, 1, `${car.driverId}: ${car.pitStops} postojów`);
    assert.equal(car.tyreCompound, car.nextCompound, car.driverId);
  }
});

test('wyścig: zjazd jest fizyczny — bolid jedzie po linii pit lane, odsunięty od toru głównego', () => {
  const { game, maxPitOffset } = runRace('circuit-01');
  for (const car of game.state.cars.values()) {
    const off = maxPitOffset.get(car.driverId) ?? 0;
    assert.ok(off >= 8, `${car.driverId}: odsunięcie ${off.toFixed(1)} m`);
    // ETAP 7-a: pas szybki 14 m od toru, pas roboczy 20 m (14 + 6 m); bolid może lekko przekroczyć oś pasa.
    assert.ok(off <= 22, `${car.driverId}: odsunięcie ${off.toFixed(1)} m poza linią pit lane`);
  }
});

test('wyścig: czas postoju odpowiada wybranej naprawie (2,5 s albo 7,5 s)', () => {
  const { game } = runRace('circuit-01');
  for (const car of game.state.cars.values()) {
    const expected = car.pitRepair === 'long' ? PIT_STOP_LONG_S : PIT_STOP_S;
    assert.ok(Math.abs(car.pitStopTime - expected) < 0.05, `${car.driverId}: ${car.pitStopTime} vs ${expected}`);
  }
});

test('wyścig: postój w boksie wykonany, czas po pit lane większy niż sam postój', () => {
  const { game, pitTime } = runRace('circuit-01');
  for (const car of game.state.cars.values()) {
    assert.ok((pitTime.get(car.driverId) ?? 0) > car.pitStopTime + 5, `${car.driverId} po pit lane ${pitTime.get(car.driverId)}`);
  }
});

test('wyścig circuit-01: wszyscy kończą 12 okrążeń, bez NaN, stan techniczny w granicach 0,6–1', () => {
  const { game, nan } = runRace('circuit-01');
  assert.equal(nan, false);
  assert.equal(game.state.phase, 'finished');
  for (const car of game.state.cars.values()) {
    assert.equal(car.lapsCompleted, 12, car.driverId);
    assert.ok(car.techCondition >= 0.6 - 1e-9 && car.techCondition <= 1, `${car.driverId}: ${car.techCondition}`);
  }
});

test('wyścig circuit-02: pit lane działa także na drugim torze, wszyscy kończą', () => {
  const { game, nan, pitStopCompleted, maxPitOffset } = runRace('circuit-02');
  assert.equal(nan, false);
  assert.equal(pitStopCompleted, 20);
  assert.equal(game.state.phase, 'finished');
  for (const car of game.state.cars.values()) {
    assert.equal(car.pitStops, 1, car.driverId);
    assert.ok((maxPitOffset.get(car.driverId) ?? 0) >= 8, `${car.driverId} nie jechał pit lane`);
  }
});

test('wyścig: zużycie opon i paliwo są w zakresie fizycznym', () => {
  for (const id of ['circuit-01', 'circuit-02']) {
    const { game } = runRace(id);
    for (const car of game.state.cars.values()) {
      assert.ok(car.tireWear >= 0 && car.tireWear <= 1, `${id} zużycie ${car.tireWear}`);
      assert.ok(car.fuel > 0 && car.fuel <= 110, `${id} paliwo ${car.fuel}`);
    }
  }
});
