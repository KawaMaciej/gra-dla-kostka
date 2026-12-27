/**
 * Testy ETAPU 4: kolizje, banda toru, AI kierowców (projekt.md §5.7, §6, §12).
 * Uruchomienie: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGeometry } from './support/fixtures';
import { makeCarState, type CarState } from '../src/core/GameState';
import { resolveCollisions } from '../src/physics/CollisionSystem';
import { DriverAI } from '../src/physics/DriverAI';
import { TrackFrame } from '../src/physics/TrackFrame';
import { CAR_RADIUS, FOLLOW_GAP_M, RACING_LINE_MAX_OFFSET } from '../src/physics/constants';
import { makeVehicleState } from '../src/physics/VehicleDynamics';

const { Game } = await import('../src/core/Game');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');

/** Stałe ziarno wyścigów w testach: wynik jest powtarzalny (demo losuje ziarno przy każdym wyścigu). */
const TEST_SEED = 1;

/** Bolid na prostej: pozycja świata = (x, y), kierunek 0 rad (w prawo). */
function carAt(id: string, x: number, y: number, vx: number, vy = 0, lapsCompleted = 0): CarState {
  const car = makeCarState(id, 3);
  car.position.set(x, y);
  car.vehicle = { ...makeVehicleState(x, y, 0), vx, vy };
  car.speed = Math.hypot(vx, vy);
  car.lapsCompleted = lapsCompleted;
  return car;
}

// ── Kolizje ───────────────────────────────────────────────────────────────────

test('kolizja: bolidy nie przenikają — po rozdzieleniu dystans ≥ 2·CAR_RADIUS', () => {
  const a = carAt('a', 0, 0, 30);
  const b = carAt('b', 2, 0, 30);          // nakładają się o 1,2 m
  for (let i = 0; i < 10; i++) resolveCollisions([a, b]);
  const dist = Math.hypot(b.position.x - a.position.x, b.position.y - a.position.y);
  assert.ok(dist >= 2 * CAR_RADIUS - 1e-6, `dystans ${dist.toFixed(3)} m`);
});

test('kolizja: impuls zmniejsza prędkość zbliżania (odbicie, nie przeciąganie)', () => {
  const a = carAt('a', 0, 0, 30);
  const b = carAt('b', 2.5, 0, 20);        // b wolniejszy — a dogania od tyłu w osi
  const before = a.vehicle.vx - b.vehicle.vx;
  const [c] = resolveCollisions([a, b]);
  assert.ok(c, 'kontakt wykryty');
  assert.ok(c.closingSpeed > 0);
  assert.ok(a.vehicle.vx - b.vehicle.vx < before, 'względna prędkość wzdłuż osi zmalała');
});

test('kolizja: tarcie zmniejsza różnicę prędkości bocznych (regresja znaku)', () => {
  // Bolidy obok siebie, zbliżają się i mają różne prędkości boczne.
  const a = carAt('a', 0, 0, 30, 2);
  const b = carAt('b', 0, 2.5, 30, -2);
  const before = Math.abs(a.vehicle.vy - b.vehicle.vy);
  resolveCollisions([a, b]);
  const after = Math.abs(a.vehicle.vy - b.vehicle.vy);
  assert.ok(after < before, `różnica vy ${before.toFixed(2)} → ${after.toFixed(2)}`);
});

test('kolizja: bez kontaktu bolidy daleko od siebie nie zmieniają stanu', () => {
  const a = carAt('a', 0, 0, 30);
  const b = carAt('b', 50, 0, 30);
  assert.deepEqual(resolveCollisions([a, b]), []);
  assert.equal(a.vehicle.vx, 30);
});

// ── Banda toru ────────────────────────────────────────────────────────────────

test('banda: bolid nie wyjeżdża poza asfalt w pełnym wyścigu (circuit-01, 2 okrążenia)', () => {
  const geometry = loadGeometry('circuit-01');
  const track = { id: 'circuit-01', name: 'c', country: 'XX', length: geometry.length, laps: 2,
    character: 'power' as const, geometry, sourcePath: '' };
  const game = new Game(track, DRIVERS, TEAMS, { seed: TEST_SEED });
  const inner = game as any;
  inner._state.phase = 'racing';
  let t = 0;
  let maxAbs = 0;
  while (game.state.phase !== 'finished' && t < 400) {
    inner.tick(1 / 120, (t += 1 / 120));
    for (const c of game.state.cars.values()) {
      if (c.lapsCompleted >= 0 && c.finishTime === null) maxAbs = Math.max(maxAbs, Math.abs(c.lateralOffset));
    }
  }
  assert.equal(game.state.phase, 'finished');
  const halfWidth = geometry.width / 2 || 6;
  assert.ok(maxAbs <= halfWidth + 0.05, `największe odchylenie ${maxAbs.toFixed(2)} m`);
});

// ── AI kierowców ──────────────────────────────────────────────────────────────

function aiFixture() {
  const frame = new TrackFrame(loadGeometry('circuit-01'));
  const ai = new DriverAI(frame);
  const s0 = 500; // środek prostej — bezpiecznie
  const pt = frame.pointAt(frame.indexAt(s0));
  return { frame, ai, s0, pt };
}

function onStraight(id: string, s: number, d: number, v: number, pt: { x: number; y: number }, heading: number): CarState {
  const car = makeCarState(id, 3);
  car.trackDistance = s;
  car.lateralOffset = d;
  car.speed = v;
  car.lapsCompleted = 1;
  car.position.set(pt.x, pt.y);
  car.vehicle = { ...makeVehicleState(pt.x, pt.y, heading), vx: v };
  return car;
}

test('AI: regulator odstępu — za blisko daje limit poniżej prędkości lidera, daleko powyżej', () => {
  const { ai, s0, pt } = aiFixture();
  const frame = (ai as any).frame as TrackFrame;
  const heading = frame.headingAt(frame.indexAt(s0));
  const follower = onStraight('f', s0, 0, 50, pt, heading);
  const leaderNear = onStraight('l', s0 + 4, 0, 50, pt, heading);
  const near = ai.decide(follower, [follower, leaderNear], 1).speedCap;
  assert.ok(near < 50, `przy 4 m limit ${near.toFixed(1)} m/s powinien być < 50`);

  const leaderFar = onStraight('l', s0 + 4 + 40, 0, 50, pt, heading);
  const far = ai.decide(follower, [follower, leaderFar], 2).speedCap;
  assert.ok(far > 50, `przy 44 m limit ${far.toFixed(1)} m/s powinien być > 50`);
  assert.ok(FOLLOW_GAP_M > 4);
});

test('AI: przy wyprzedzaniu nie wybiera strony zajętej przez bolid obok', () => {
  const { ai, s0, pt } = aiFixture();
  const frame = (ai as any).frame as TrackFrame;
  const heading = frame.headingAt(frame.indexAt(s0));
  const me = onStraight('me', s0, 0, 60, pt, heading);
  const target = onStraight('t', s0 + 20, 0, 50, pt, heading);
  const left = onStraight('left', s0, 3.0, 60, pt, heading); // obok, po lewej
  const decision = ai.decide(me, [me, target, left], 1);
  assert.ok(decision.laneAdjust <= 0.001, `manewr w lewo mimo zajętej strony: ${decision.laneAdjust.toFixed(2)}`);
});

test('AI: cel jazdy (linia + korekta) nie wypycha bolidu poza ograniczenie linii', () => {
  const { ai, s0, pt } = aiFixture();
  const frame = (ai as any).frame as TrackFrame;
  const heading = frame.headingAt(frame.indexAt(s0));
  const me = onStraight('me', s0, RACING_LINE_MAX_OFFSET, 60, pt, heading);
  const target = onStraight('t', s0 + 10, 0, 50, pt, heading);
  const decision = ai.decide(me, [me, target], 1);
  assert.ok(Math.abs(me.lateralOffset + decision.laneAdjust) <= RACING_LINE_MAX_OFFSET + 1e-9);
});
