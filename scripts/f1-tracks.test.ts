/**
 * Testy ETAPU 7-b: prawdziwe układy torów F1 (Monza, Spa-Francorchamps) z danych MIT.
 * Uruchomienie: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadGeometry } from './support/fixtures';
import { validateTrackGeometry } from '../src/tracks/TrackValidator';
import { buildPitLayout } from '../src/race/PitStops';

const { Game } = await import('../src/core/Game');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');

/** Stałe ziarno wyścigów w testach: wynik jest powtarzalny (demo losuje ziarno przy każdym wyścigu). */
const TEST_SEED = 1;

// Długości z pliku źródłowego GeoJSON (m): Monza 5786, Spa 6978; tolerancja 1,5 %.
const EXPECTED = { 'circuit-03': 5786, 'circuit-04': 6978 } as const;

for (const [id, expected] of Object.entries(EXPECTED)) {
  test(`${id}: geometria przechodzi walidację, długość zgodna z danymi źródłowymi`, () => {
    const geometry = loadGeometry(id);
    const v = validateTrackGeometry(geometry);
    assert.ok(v.ok, `${id}: ${v.errors.join('; ')}`);
    assert.ok(Math.abs(geometry.length - expected) / expected < 0.015, `${id}: ${geometry.length.toFixed(0)} m`);
    assert.equal(geometry.sectors.length, 3);
  });

  test(`${id}: pit lane z dwoma pasami, pas szybki 8–20 m od toru`, () => {
    const geometry = loadGeometry(id);
    const layout = buildPitLayout(geometry);
    assert.ok(layout, `${id}: brak pit lane`);
    assert.ok(geometry.pitLane.workGeometry, `${id}: brak pasa roboczego`);
    // Strefa boksów (±80 m od środka): pas szybki 14 m od toru. Rampy wjazdu i wyjścia pomijamy.
    for (const p of geometry.pitLane.geometry!.points) {
      if (Math.abs(p.distance - layout.boxS) > 80) continue;
      let best = Infinity;
      for (const m of geometry.points) best = Math.min(best, Math.hypot(p.position.x - m.position.x, p.position.y - m.position.y));
      assert.ok(best >= 8 && best <= 20, `${id}: ${best.toFixed(1)} m od toru w strefie boksów`);
    }
  });
}

for (const id of Object.keys(EXPECTED)) {
  test(`wyścig ${id}: wszyscy kończą, każdy jeden pit stop, pit lane bez kontaktów`, () => {
    const geometry = loadGeometry(id);
    const track = { id, name: id, country: 'XX', length: geometry.length, laps: 12,
      character: 'technical' as const, geometry, sourcePath: '' };
    const game = new Game(track, DRIVERS, TEAMS, { seed: TEST_SEED });
    const inner = game as any;
    let pitPit = 0;
    game.bus.on('carContact', ({ aId, bId }) => {
      if (game.state.cars.get(aId)!.inPit && game.state.cars.get(bId)!.inPit) pitPit++;
    });
    inner._state.phase = 'racing';
    // Prędkość przy wjeździe do pit lane: limit to 22 m/s; dopuszczamy zapas na hamowanie (ETAP 7-b).
    const entrySpeeds: number[] = [];
    const wasIn = new Map<string, boolean>();
    let t = 0;
    for (let i = 0; i < 120 * 3000 && game.state.phase === 'racing'; i++) {
      inner.tick(1 / 120, (t += 1 / 120));
      for (const c of game.state.cars.values()) {
        if (c.inPit && !wasIn.get(c.driverId)) entrySpeeds.push(c.speed);
        wasIn.set(c.driverId, c.inPit);
      }
    }
    assert.equal(game.state.phase, 'finished', `${id}: wyścig nie zakończył się w 3000 s`);
    assert.equal(pitPit, 0, `${id}: kontakty w pit lane`);
    assert.equal(entrySpeeds.length, DRIVERS.length, `${id}: nie wszyscy wjechali do pit lane`);
    assert.ok(Math.max(...entrySpeeds) <= 36, `${id}: wjazd z ${Math.max(...entrySpeeds).toFixed(1)} m/s`);
    for (const c of game.state.cars.values()) {
      assert.equal(c.pitStops, 1, `${id}: ${c.driverId} ma ${c.pitStops} postojów`);
      assert.ok(Number.isFinite(c.totalDistance) && Number.isFinite(c.speed), `${id}: NaN`);
    }
  });
}
