/**
 * Testy ETAPU 2: fizyka bolidu (projekt.md §12) i jazda po szerokości toru.
 * Uruchomienie: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { makeTrack, loadGeometry, TRACK_IDS } from './support/fixtures';
import { DEFAULT_CAR_SPEC, type CarSpecification } from '../src/teams/CarSpecification';
import { makeVehicleParams, makeVehicleState, stepVehicle, type DriverInput, type VehicleState } from '../src/physics/VehicleDynamics';
import { gripCoefficient, lateralTyreForce } from '../src/physics/TireModel';
import { downforce, dragForce, maxDriveForce } from '../src/physics/Aerodynamics';
import { TrackFrame } from '../src/physics/TrackFrame';
import { buildSpeedProfile } from '../src/physics/SpeedProfile';
import { GRAVITY, RACING_LINE_MAX_OFFSET } from '../src/physics/constants';
import { Game } from '../src/core/Game';
import { DRIVERS } from '../src/data/drivers';
import { TEAMS } from '../src/data/teams';

/** Stałe ziarno wyścigów w testach: wynik jest powtarzalny (demo losuje ziarno przy każdym wyścigu). */
const TEST_SEED = 1;

const DT = 1 / 120;
const SUB = 1 / 480;
const FUEL = 110;
const spec = DEFAULT_CAR_SPEC;

/** Jeden krok wejścia dla modelu (z podkrokami jak w silniku). */
function run(state: VehicleState, mass: number, input: DriverInput, seconds: number, carSpec = spec) {
  const params = makeVehicleParams(carSpec, mass - carSpec.mass);
  let last = { fx: 0, fy: 0 };
  const steps = Math.round(seconds / SUB);
  for (let i = 0; i < steps; i++) last = stepVehicle(state, params, input, SUB);
  return last;
}

const GRIP = gripCoefficient(spec.baseGrip, 90, 0);

// ── Dynamika i napęd ─────────────────────────────────────────────────────────

test('przyspiesza przy gazie z postoju', () => {
  const s = makeVehicleState(0, 0, 0);
  run(s, spec.mass + FUEL, { throttle: 1, brake: 0, steerCommand: 0, grip: GRIP }, 5);
  assert.ok(s.vx > 30, `vx po 5 s: ${s.vx.toFixed(1)} m/s`);
});

test('zwalnia przy hamowaniu', () => {
  const s = makeVehicleState(0, 0, 0);
  s.vx = 60;
  run(s, spec.mass + FUEL, { throttle: 0, brake: 1, steerCommand: 0, grip: GRIP }, 1);
  assert.ok(s.vx < 40, `vx po 1 s hamowania: ${s.vx.toFixed(1)} m/s`);
  assert.ok(s.ax < 0);
});

test('prędkość nigdy nie jest ujemna (także przy pełnym hamowaniu)', () => {
  const s = makeVehicleState(0, 0, 0);
  s.vx = 10;
  const params = makeVehicleParams(spec, FUEL);
  for (let i = 0; i < 120 * 20; i++) {
    stepVehicle(s, params, { throttle: 0, brake: 1, steerCommand: 0, grip: GRIP }, DT);
    assert.ok(s.vx >= 0, `vx = ${s.vx}`);
  }
});

test('reaguje na skręt kierownicą (prędkość kątowa rośnie)', () => {
  const s = makeVehicleState(0, 0, 0);
  s.vx = 30;
  run(s, spec.mass + FUEL, { throttle: 0, brake: 0, steerCommand: 0.05, grip: GRIP }, 0.5);
  assert.ok(s.yawRate > 0.1, `yawRate = ${s.yawRate.toFixed(3)} rad/s`);
});

test('siła boczna opony nasyca się (poślizg) i jest przeciwna do kąta', () => {
  const k = 25;
  const max = 6000;
  const small = lateralTyreForce(0.01, k * 1000, max);
  const huge = lateralTyreForce(1.0, k * 1000, max);
  assert.ok(small < 0, 'siła przeciwna do poślizgu');
  assert.ok(Math.abs(small) < max * 0.3, 'liniowo przy małym poślizgu');
  assert.ok(Math.abs(huge) > max * 0.999 && Math.abs(huge) <= max, 'nasycona przy dużym poślizgu');
});

test('przekroczenie przyczepności powoduje poślizg (kąt poślizgu tylnej osi rośnie)', () => {
  const s = makeVehicleState(0, 0, 0);
  s.vx = 50;
  run(s, spec.mass + FUEL, { throttle: 0, brake: 0, steerCommand: 0.3, grip: GRIP }, 1);
  const slipRear = Math.atan2(s.vy - 1.66 * s.yawRate, Math.max(s.vx, 3));
  assert.ok(Math.abs(slipRear) > 0.05 || Math.abs(s.vy) > 1, `vy=${s.vy.toFixed(2)} slipRear=${slipRear.toFixed(3)}`);
});

test('siła boczna nie przekracza koła tarcia (przyczepność ograniczona)', () => {
  const s = makeVehicleState(0, 0, 0);
  s.vx = 45;
  const mass = spec.mass + FUEL;
  const params = makeVehicleParams(spec, FUEL);
  for (let i = 0; i < 120 * 3; i++) {
    const f = stepVehicle(s, params, { throttle: 0.3, brake: 0, steerCommand: Math.sin(i / 40) * 0.35, grip: GRIP }, DT);
    const df = downforce(spec, s.vx);
    const limit = GRIP * (mass * GRAVITY + df);
    assert.ok(Math.hypot(f.fx, f.fy) <= limit * 1.05, `siła ${Math.hypot(f.fx, f.fy).toFixed(0)} > koło tarcia ${limit.toFixed(0)}`);
  }
});

test('zużycie opon zmniejsza przyczepność', () => {
  assert.ok(gripCoefficient(spec.baseGrip, 90, 1) < gripCoefficient(spec.baseGrip, 90, 0));
});

test('temperatura poza oknem pracy zmniejsza przyczepność', () => {
  assert.ok(gripCoefficient(spec.baseGrip, 60, 0) < gripCoefficient(spec.baseGrip, 90, 0));
  assert.ok(gripCoefficient(spec.baseGrip, 90, 0) >= gripCoefficient(spec.baseGrip, 105, 0));
});

test('większa masa wydłuża przyspieszanie (0–100 km/h)', () => {
  const timeTo = (fuel: number) => {
    const s = makeVehicleState(0, 0, 0);
    const params = makeVehicleParams(spec, fuel);
    let t = 0;
    while (s.vx < 27.78 && t < 20) {
      stepVehicle(s, params, { throttle: 1, brake: 0, steerCommand: 0, grip: GRIP }, DT);
      t += DT;
    }
    return t;
  };
  assert.ok(timeTo(110) > timeTo(0), `lekki ${timeTo(0).toFixed(2)} s, ciężki ${timeTo(110).toFixed(2)} s`);
});

test('prędkość maksymalna wynika z mocy i oporu (nie jest stałą)', () => {
  const top = (cdA: number) => {
    const carSpec: CarSpecification = { ...spec, dragCoefficient: cdA };
    const s = makeVehicleState(0, 0, 0);
    run(s, carSpec.mass + FUEL, { throttle: 1, brake: 0, steerCommand: 0, grip: GRIP }, 80, carSpec);
    return s.vx;
  };
  const low = top(spec.dragCoefficient);
  const high = top(spec.dragCoefficient * 1.6);
  assert.ok(low > 75 && low < 120, `vmax = ${low.toFixed(1)} m/s`);
  assert.ok(high < low - 5, `więcej oporu → mniejsza vmax (${low.toFixed(1)} vs ${high.toFixed(1)})`);
});

test('docisk rośnie z kwadratem prędkości; opór też', () => {
  assert.ok(Math.abs(downforce(spec, 60) / downforce(spec, 30) - 4) < 1e-9);
  assert.ok(Math.abs(dragForce(spec, 60) / dragForce(spec, 30) - 4) < 1e-9);
  assert.ok(maxDriveForce(spec, 10) > maxDriveForce(spec, 80));
});

// ── Profil prędkości i tor ───────────────────────────────────────────────────

test('profil: w zakręcie wolniej niż na prostej; hamowanie zaczyna się przed zakrętem', () => {
  const geometry = loadGeometry('circuit-02');
  const frame = new TrackFrame(geometry);
  const profile = buildSpeedProfile(frame, spec, spec.mass + FUEL, GRIP, { corner: 0.9, braking: 1 });
  const min = Math.min(...profile);
  const max = Math.max(...profile);
  assert.ok(max > min * 1.5, `zakres prędkości ${min.toFixed(1)}–${max.toFixed(1)} m/s`);
  const minIndex = profile.indexOf(min);
  // Przed najwolniejszym punktem prędkość spada (strefa hamowania).
  const before = frame.indexAt(frame.distanceAt(minIndex) - 60);
  assert.ok(profile[before] > profile[minIndex] + 3, 'hamowanie zaczyna się wcześniej, nie w ostatniej chwili');
});

test('więcej docisku → wyższa prędkość w zakręcie (przyczepność zależy od docisku)', () => {
  const frame = new TrackFrame(loadGeometry('circuit-02'));
  const low = buildSpeedProfile(frame, { ...spec, downforceCoefficient: 1.0 }, spec.mass + FUEL, GRIP, { corner: 0.9, braking: 1 });
  const high = buildSpeedProfile(frame, { ...spec, downforceCoefficient: 4.0 }, spec.mass + FUEL, GRIP, { corner: 0.9, braking: 1 });
  assert.ok(Math.min(...high) > Math.min(...low), `min low ${Math.min(...low).toFixed(1)} vs high ${Math.min(...high).toFixed(1)}`);
});

test('TrackFrame: rzut punktu osi daje d≈0 i s zgodne z dystansem', () => {
  const geometry = loadGeometry('circuit-01');
  const frame = new TrackFrame(geometry);
  const p = geometry.points[300];
  const proj = frame.project(p.position.x, p.position.y);
  assert.ok(Math.abs(proj.d) < 0.01, `d = ${proj.d}`);
  assert.ok(Math.abs(proj.s - p.distance) < 0.5, `s = ${proj.s}, oczekiwano ${p.distance}`);
  const off = frame.project(p.position.x + p.normal.x * 3, p.position.y + p.normal.y * 3, 300);
  assert.ok(Math.abs(off.d - 3) < 0.05, `odchylenie 3 m w lewo: d = ${off.d}`);
});

// ── Silnik i jazda po szerokości toru ─────────────────────────────────────────

for (const id of TRACK_IDS) {
  test(`${id}: bolidy jadą po całej szerokości toru, nie wypadają z asfaltu (2 okrążenia)`, () => {
    const game = new Game(makeTrack(id, 2), DRIVERS, TEAMS, { seed: TEST_SEED });
    const inner = game as any;
    inner._state.phase = 'racing';
    let time = 0;
    const range = new Map<string, [number, number]>();
    let offTicks = 0;
    let nanSeen = false;
    while (game.state.phase !== 'finished' && time < 600) {
      inner.tick(DT, (time += DT));
      for (const car of game.state.cars.values()) {
        if (!Number.isFinite(car.position.x) || !Number.isFinite(car.speed)) nanSeen = true;
        if (car.lapsCompleted < 0 || car.finishTime !== null) continue;
        const [lo, hi] = range.get(car.driverId) ?? [Infinity, -Infinity];
        range.set(car.driverId, [Math.min(lo, car.lateralOffset), Math.max(hi, car.lateralOffset)]);
        if (car.offTrack) offTicks++;
      }
    }
    assert.equal(nanSeen, false, 'brak NaN w stanie bolidów');
    assert.equal(game.state.phase, 'finished');
    assert.equal(offTicks, 0, `ticków poza asfaltem: ${offTicks}`);
    const spans = [...range.values()].map(([lo, hi]) => hi - lo);
    const minSpan = Math.min(...spans);
    assert.ok(minSpan >= 4, `najmniejszy zakres ruchu bocznego: ${minSpan.toFixed(1)} m (oczekiwano ≥ 4 m)`);
    for (const [lo, hi] of range.values()) {
      assert.ok(lo >= -6 && hi <= 6, `zakres [${lo.toFixed(2)}, ${hi.toFixed(2)}] wykracza poza szerokość toru`);
    }
  });
}

test('linia wyścigowa: odchylenie w granicach ±4,5 m (zapas od krawędzi toru)', () => {
  const frame = new TrackFrame(loadGeometry('circuit-01'));
  let max = 0;
  for (let i = 0; i < frame.count; i++) max = Math.max(max, Math.abs(frame.lineOffsetAt(i)));
  assert.ok(max <= RACING_LINE_MAX_OFFSET + 1e-9, `max ${max}`);
  assert.ok(max > 1, `linia nie wykorzystuje szerokości: ${max}`);
});
