/**
 * Testy ETAPU 7-a: dwa pasy pit lane (pas szybki i roboczy), zmiana pasa, kolejka na wspólnej linii.
 * Uruchomienie: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGeometry } from './support/fixtures';
import { makeCarState, type CarState } from '../src/core/GameState';
import { BOX_SLOT_M, BOX_SLOTS, RETURN_CLEARANCE_M, RETURN_MERGE_BEHIND_M, PitStopController, buildPitLayout } from '../src/race/PitStops';
import { WORK_LANE_OFFSET_M, WORK_RAMP_M, WORK_ZONE_HALF_M, workLaneOffsetAt } from '../src/race/PitLanes';

const { Game } = await import('../src/core/Game');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');

/** Stałe ziarno wyścigów w testach: wynik jest powtarzalny (demo losuje ziarno przy każdym wyścigu). */
const TEST_SEED = 1;

function layoutFor(id: string) {
  const geometry = loadGeometry(id);
  const layout = buildPitLayout(geometry)!;
  assert.ok(layout, `${id}: brak pit lane`);
  return { geometry, layout, ctrl: new PitStopController(layout) };
}

function car(id: string, over: Partial<CarState>): CarState {
  return Object.assign(makeCarState(id, 3), { inPit: true, pitPhase: 'toBox', pitLane: 'fast', pitS: 0, pitBoxS: 0 }, over);
}

test('pas roboczy: strefa boksów ma tyle samo miejsca co 20 boksów (stałe zgodne)', () => {
  // Od ETAPU 11 WORK_ZONE_HALF_M jest wyprowadzone z BOX_SLOTS × BOX_SLOT_M — asercja zostaje
  // jako strażnik, gdyby ktoś zaszył z powrotem sztywną wartość.
  assert.equal(WORK_ZONE_HALF_M, (BOX_SLOT_M * BOX_SLOTS) / 2);
});

test('kolejka: queueCap mierzy lukę po linii pit lane, nie po skali toru głównego (ETAP 11)', () => {
  const { layout, ctrl } = layoutFor('circuit-01');
  // Bolid stojący A 20 m przed B w skali pit lane; trackDistance celowo sprzeczne (A "za" B na osi
  // toru — sygnatura wyjścia pit lane przecinającego s = 0 toru głównego, gdzie stare liczenie gubiło kolejność).
  const a = car('a', { pitS: 120, pitBoxS: 120, pitPhase: 'stopping', speed: 0, trackDistance: layout.entryS + 100 });
  const b = car('b', { pitS: 100, pitPhase: 'exiting', speed: 10, trackDistance: layout.entryS + 150 });
  // Luka pit lane = 20 m, PIT_QUEUE_GAP_M = 14 → limit z hamowania 5 m/s²: sqrt(2·5·6) ≈ 7,75 m/s.
  const cap = ctrl.queueCap(b, [a, b]);
  assert.ok(Number.isFinite(cap), 'kolejka musi ograniczać prędkość nawet przy sprzecznych trackDistance');
  assert.ok(Math.abs(cap - Math.sqrt(60)) < 1e-9, `cap=${cap}`);
});

test('pas roboczy: przesunięcie 0 na wjeździe i wyjściu, pełne 6 m w strefie boksów', () => {
  const boxS = 200;
  assert.equal(workLaneOffsetAt(0, boxS), 0);
  assert.equal(workLaneOffsetAt(boxS - WORK_ZONE_HALF_M - WORK_RAMP_M, boxS), 0);
  assert.equal(workLaneOffsetAt(boxS, boxS), WORK_LANE_OFFSET_M);
  assert.equal(workLaneOffsetAt(boxS + WORK_ZONE_HALF_M + WORK_RAMP_M, boxS), 0);
});

for (const id of ['circuit-01', 'circuit-02']) {
  test(`pas roboczy ${id}: odsunięty o 6 m od pasa szybkiego w strefie boksów, zgodny indeksowo`, () => {
    const { geometry, layout } = layoutFor(id);
    const fast = geometry.pitLane.geometry!.points;
    const work = geometry.pitLane.workGeometry!.points;
    assert.equal(work.length, fast.length, 'liczba punktów musi być równa');
    const i = fast.findIndex((p) => p.distance >= layout.boxS);
    const d = Math.hypot(work[i].position.x - fast[i].position.x, work[i].position.y - fast[i].position.y);
    assert.ok(Math.abs(d - WORK_LANE_OFFSET_M) < 0.05, `${id}: odsunięcie ${d.toFixed(2)} m`);
    assert.equal(layout.workFrame.count, layout.frame.count);
  });

  test(`pas roboczy ${id}: strefa boksów z narastaniem mieści się w pit lane`, () => {
    const { layout } = layoutFor(id);
    assert.ok(layout.boxS - WORK_ZONE_HALF_M - WORK_RAMP_M >= 0, 'narastanie zaczyna się przed wjazdem');
    assert.ok(layout.boxS + WORK_ZONE_HALF_M + WORK_RAMP_M <= layout.pitLength, 'opadanie kończy się po boksach');
    assert.equal(layout.fastStopS, layout.boxS + WORK_ZONE_HALF_M + WORK_RAMP_M);
    assert.ok(layout.fastStopS < layout.pitLength, 'koniec strefy zmiany przed wyjściem');
  });
}

test('zmiana pasa: dozwolona w strefie narastania, przed własnym boksem, nie wcześniej', () => {
  const { layout, ctrl } = layoutFor('circuit-01');
  const from = layout.boxS - WORK_ZONE_HALF_M - WORK_RAMP_M;
  const boxS = layout.boxS;
  assert.equal(ctrl.canSwitchToWork(car('a', { pitS: from - 5, pitBoxS: boxS })), false);
  assert.equal(ctrl.canSwitchToWork(car('a', { pitS: from + 1, pitBoxS: boxS })), true);
  assert.equal(ctrl.canSwitchToWork(car('a', { pitS: boxS + 30, pitBoxS: boxS })), false);
  assert.equal(ctrl.canSwitchToWork(car('a', { pitS: from + 1, pitBoxS: boxS, pitLane: 'work' })), false);
  assert.equal(ctrl.canSwitchToWork(car('a', { pitS: from + 1, pitBoxS: boxS, pitPhase: 'stopping' })), false);
});

test('zmiana pasa: pas roboczy zajęty między bolidem a jego boksem blokuje zmianę', () => {
  const { layout, ctrl } = layoutFor('circuit-01');
  const boxS = layout.boxS;
  const me = car('me', { pitS: boxS - 100, pitBoxS: boxS - 40, pitLane: 'fast' });
  const stopped = car('st', { pitS: boxS - 60, pitBoxS: boxS - 60, pitLane: 'work', pitPhase: 'stopping' });
  assert.equal(ctrl.workClear(me, [me, stopped]), false);
  const behind = car('bh', { pitS: boxS - 130, pitBoxS: boxS - 130, pitLane: 'work', pitPhase: 'stopping' });
  assert.equal(ctrl.workClear(me, [me, behind]), true, 'bolid za nami nie blokuje');
});

test('powrót: po serwisie bolid wraca na pas szybki zaraz za własnym boksem, gdy pas jest wolny', () => {
  const { layout, ctrl } = layoutFor('circuit-01');
  const boxS = layout.boxS;
  // W własnym boksie (w tolerancji) — jeszcze nie wraca.
  const inBox = car('a', { pitS: boxS, pitBoxS: boxS, pitLane: 'work', pitPhase: 'exiting' });
  assert.equal(ctrl.canSwitchToFast(inBox, [inBox]), false, 'w własnym boksie nie wraca');
  // Zaraz za boksem (próg: pitBoxS + tolerancja 2 m + 2 m) — wraca, gdy pasy są wolne.
  const past = car('a', { pitS: boxS + 10, pitBoxS: boxS, pitLane: 'work', pitPhase: 'exiting' });
  assert.equal(ctrl.canSwitchToFast(past, [past]), true);
  // Bolid na pasie szybkim tuż przed — wjazd na jego linię to kolizja.
  const blocker = car('b', { pitS: past.pitS + 5, pitBoxS: boxS, pitLane: 'fast' });
  assert.equal(ctrl.canSwitchToFast(past, [past, blocker]), false, 'pas szybki zajęty tuż przed');
  // Bolid na pasie roboczym w strefie zwolnienia przed wracającym (np. wjeżdżający do boksu) — czeka.
  const aheadWork = car('c', { pitS: past.pitS + 20, pitBoxS: boxS + 3 * BOX_SLOT_M, pitLane: 'work', pitPhase: 'toBox' });
  assert.ok(20 < RETURN_CLEARANCE_M, 'test zakłada bolid w zasięgu RETURN_CLEARANCE_M');
  assert.equal(ctrl.canSwitchToFast(past, [past, aheadWork]), false, 'pas roboczy zajęty przed');
  // Bolid tuż za wracającym na pasie roboczym (w zasięgu RETURN_MERGE_BEHIND_M) — wracający czeka.
  const behindWork = car('d', { pitS: past.pitS - 30, pitBoxS: boxS - 4 * BOX_SLOT_M, pitLane: 'work', pitPhase: 'toBox' });
  assert.equal(ctrl.canSwitchToFast(past, [past, behindWork]), false, 'bolid na pasie roboczym 30 m za blokuje zsunięcie');
  // Bolid 30 m za na pasie szybkim może zmienić pas na roboczy i dogonić wracającego w trakcie zsunięcia.
  const behindFast = car('e', { pitS: past.pitS - 30, pitBoxS: boxS + 2 * BOX_SLOT_M, pitLane: 'fast', pitPhase: 'toBox' });
  assert.equal(ctrl.canSwitchToFast(past, [past, behindFast]), false, 'bolid na pasie szybkim tuż za blokuje zsunięcie');
  // Dalej za strefą zsunięcia (> RETURN_MERGE_BEHIND_M) — nie blokuje.
  const farBehind = car('f', { pitS: past.pitS - RETURN_MERGE_BEHIND_M - 10, pitBoxS: boxS - 8 * BOX_SLOT_M, pitLane: 'work', pitPhase: 'toBox' });
  assert.equal(ctrl.canSwitchToFast(past, [past, farBehind]), true, 'bolid daleko za nie blokuje');
  // Stanący w boksie (faza inna niż exiting) — nie wraca.
  const stopping = car('a', { pitS: boxS + 10, pitBoxS: boxS, pitLane: 'work', pitPhase: 'stopping' });
  assert.equal(ctrl.canSwitchToFast(stopping, [stopping]), false, 'stojący nie wraca');
});

test('kolejka: na różnych pasach przed strefą połączenia bolidy nie tworzą kolejki', () => {
  const { layout, ctrl } = layoutFor('circuit-01');
  const a = car('a', { pitS: layout.boxS - 100, pitLane: 'fast' });
  const b = car('b', { pitS: layout.boxS - 60, pitLane: 'work', pitPhase: 'stopping', pitBoxS: layout.boxS - 60 });
  assert.equal(ctrl.sharesLine(a, b), false);
  assert.equal(ctrl.queueCap(a, [a, b]), Infinity);
  const c = car('c', { pitS: layout.boxS + 100, pitLane: 'work' });
  assert.equal(ctrl.sharesLine(a, c), true, 'za strefą boksów pasy się łączą');
});

for (const id of ['circuit-01', 'circuit-02']) {
  test(`wyścig ${id}: bolidy zmieniają pas na roboczy, nie ma kontaktów w pit lane, wszyscy kończą`, () => {
    const geometry = loadGeometry(id);
    const track = { id, name: id, country: 'XX', length: geometry.length, laps: 12,
      character: 'power' as const, geometry, sourcePath: '' };
    const game = new Game(track, DRIVERS, TEAMS, { seed: TEST_SEED });
    const inner = game as any;
    let pitPitContacts = 0;
    game.bus.on('carContact', ({ aId, bId }) => {
      const a = game.state.cars.get(aId)!;
      const b = game.state.cars.get(bId)!;
      if (a.inPit && b.inPit) pitPitContacts++;
    });
    inner._state.phase = 'racing';
    const workEntries = new Set<string>();
    let t = 0;
    for (let i = 0; i < 120 * 1000 && game.state.phase === 'racing'; i++) {
      inner.tick(1 / 120, (t += 1 / 120));
      for (const c of game.state.cars.values()) {
        if (c.inPit && c.pitLane === 'work') workEntries.add(c.driverId);
      }
    }
    assert.equal(game.state.phase, 'finished', `${id}: wyścig nie zakończył się`);
    assert.equal(workEntries.size, DRIVERS.length, `${id}: nie wszyscy wjechali na pas roboczy`);
    assert.equal(pitPitContacts, 0, `${id}: kontakty w pit lane`);
    for (const c of game.state.cars.values()) {
      assert.equal(c.pitStops, 1, `${id}: ${c.driverId} ma ${c.pitStops} postojów`);
      assert.ok(Number.isFinite(c.totalDistance) && Number.isFinite(c.speed), `${id}: NaN`);
    }
  });
}
