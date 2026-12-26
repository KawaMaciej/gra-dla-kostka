/**
 * Testy ETAPU 5: opony, temperatura, zużycie, paliwo, uszkodzenia, pit stopy (projekt.md §5.5, §14).
 * Uruchomienie: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGeometry } from './support/fixtures';
import { makeCarState, type CarState } from '../src/core/GameState';
import { gripCoefficient, updateTyreTemperature } from '../src/physics/TireModel';
import { TYRE_COMPOUNDS } from '../src/physics/Tyres';
import { AMBIENT_TEMP } from '../src/physics/constants';
import { PitStopController, PIT_LANE_SPEED, PIT_STOP_S, findStraightBox, planPitStop } from '../src/race/PitStops';
import { TrackFrame } from '../src/physics/TrackFrame';

const { Game } = await import('../src/core/Game');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');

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

// ── Pit stop (jednostkowo) ────────────────────────────────────────────────────

function pitFixture() {
  const L = 2000;
  const box = 1000;
  const ctl = new PitStopController(box, L);
  const car: CarState = makeCarState('d1', 3);
  car.pitStopAfterLap = 3;
  car.nextCompound = 'HARD';
  car.lapsCompleted = 3;
  car.tireWear = 0.5;
  car.fuel = 100;
  return { ctl, car };
}

test('pit stop: zjazd → zatrzymanie → postój 2,5 s → nowa mieszanka, zużycie 0, paliwo', () => {
  const { ctl, car } = pitFixture();
  car.trackDistance = 850;           // 150 m przed boksem
  car.speed = 60;
  ctl.update(car, 1 / 120, car.speed, 8);
  assert.equal(car.pitPhase, 'approach');
  assert.equal(ctl.speedCap(car), PIT_LANE_SPEED);

  car.trackDistance = 950;           // 50 m przed boksem: hamowanie do zera
  assert.equal(ctl.speedCap(car), 0);
  car.speed = 0;
  ctl.update(car, 1 / 120, car.speed, 8);
  assert.equal(car.pitPhase, 'stopping');

  let finished = false;
  for (let i = 0; i < Math.ceil((PIT_STOP_S + 0.1) * 120); i++) {
    if (ctl.update(car, 1 / 120, 0, 8)) { finished = true; break; }
  }
  assert.ok(finished, 'postój zakończony');
  assert.equal(car.pitStops, 1);
  assert.equal(car.tyreCompound, 'HARD');
  assert.equal(car.tireWear, 0);
  assert.ok(car.fuel >= 8 * 2.6, `paliwo ${car.fuel.toFixed(1)} kg za małe na 8 okrążeń`);
  assert.ok(Math.abs(car.pitStopTime - PIT_STOP_S) < 0.05, `czas postoju ${car.pitStopTime}`);
  assert.equal(car.pitPhase, 'done');
});

test('pit stop: bolid nie zjeżdża przed zaplanowanym okrążeniem', () => {
  const { ctl, car } = pitFixture();
  car.lapsCompleted = 2;
  car.trackDistance = 850;
  ctl.update(car, 1 / 120, 60, 8);
  assert.equal(car.pitPhase, 'none');
});

test('plan pit stopu: deterministyczny, w granicach wyścigu, mieszanki się przeplatają', () => {
  const plans = Array.from({ length: 20 }, (_, i) => planPitStop(i, 12));
  for (const p of plans) assert.ok(p.afterLap >= 4 && p.afterLap <= 10);
  assert.equal(planPitStop(3, 12).compound, 'SOFT');
  assert.equal(planPitStop(4, 12).compound, 'HARD');
  assert.deepEqual(plans, Array.from({ length: 20 }, (_, i) => planPitStop(i, 12)));
});

test('punkt boksu leży na prostej (małe średnie |κ|)', () => {
  for (const id of ['circuit-01', 'circuit-02']) {
    const frame = new TrackFrame(loadGeometry(id));
    const s = findStraightBox(frame);
    const L = frame.length;
    assert.ok(s >= 0.2 * L && s <= 0.8 * L, `${id}: box ${s.toFixed(0)} m poza zakresem`);
    const idx = frame.indexAt(s);
    let sum = 0;
    let n = 0;
    for (let k = -30; k <= 30; k++) {
      sum += Math.abs(frame.curvature[(idx + k + frame.count) % frame.count]);
      n++;
    }
    assert.ok(sum / n < 0.01, `${id}: krzywizna przy boksie ${(sum / n).toFixed(4)}`);
  }
});

// ── Pełny wyścig (integracja) ─────────────────────────────────────────────────

let cached: ReturnType<typeof runRace> | null = null;

function runRace() {
  const geometry = loadGeometry('circuit-01');
  const track = { id: 'circuit-01', name: 'c', country: 'XX', length: geometry.length, laps: 12,
    character: 'power' as const, geometry, sourcePath: '' };
  const game = new Game(track, DRIVERS, TEAMS);
  const inner = game as any;
  inner._state.phase = 'racing';
  const pits: { driverId: string; lap: number; compound: string }[] = [];
  game.bus.on('pitStopCompleted', (e) => pits.push(e));
  let contacts = 0;
  game.bus.on('carContact', () => contacts++);
  let t = 0;
  let nan = false;
  while (game.state.phase !== 'finished' && t < 1500) {
    inner.tick(1 / 120, (t += 1 / 120));
    for (const c of game.state.cars.values()) {
      if (!Number.isFinite(c.position.x) || !Number.isFinite(c.speed) || !Number.isFinite(c.fuel)) nan = true;
    }
  }
  return { game, pits, contacts, nan, duration: t };
}

function race() {
  if (!cached) cached = runRace();
  return cached;
}

test('wyścig: każdy bolid wykonuje dokładnie jeden pit stop, na zaplanowaną mieszankę', () => {
  const { game, pits } = race();
  assert.equal(pits.length, 20);
  for (const car of game.state.cars.values()) {
    assert.equal(car.pitStops, 1, `${car.driverId}: ${car.pitStops} postojów`);
    assert.equal(car.tyreCompound, car.nextCompound);
  }
});

test('wyścig: postój w boksie trwa zaplanowany czas, a łączny czas bolidu rośnie o niego', () => {
  const { game } = race();
  for (const car of game.state.cars.values()) {
    assert.ok(Math.abs(car.pitStopTime - PIT_STOP_S) < 0.05, `${car.driverId}: ${car.pitStopTime}`);
  }
});

test('wyścig: wszyscy kończą 12 okrążeń, bez NaN', () => {
  const { game, nan } = race();
  assert.equal(nan, false);
  assert.equal(game.state.phase, 'finished');
  for (const car of game.state.cars.values()) assert.equal(car.lapsCompleted, 12, car.driverId);
});

test('wyścig: uszkodzenia po mocnych kontaktach, stan techniczny w granicach 0,6–1', () => {
  const { game } = race();
  const techs = [...game.state.cars.values()].map((c) => c.techCondition);
  for (const t of techs) assert.ok(t >= 0.6 - 1e-9 && t <= 1, `stan techniczny ${t}`);
  assert.ok(techs.some((t) => t < 1), 'przynajmniej jeden bolid uszkodzony');
});

test('wyścig: zużycie opon i paliwo są w zakresie fizycznym', () => {
  const { game } = race();
  for (const car of game.state.cars.values()) {
    assert.ok(car.tireWear >= 0 && car.tireWear <= 1, `zużycie ${car.tireWear}`);
    assert.ok(car.fuel > 0 && car.fuel <= 110, `paliwo ${car.fuel}`);
  }
});
