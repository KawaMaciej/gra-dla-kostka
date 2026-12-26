import fs from 'node:fs';
import './support/svgStub.js';

const { buildTrackGeometry } = await import('../src/tracks/TrackBuilder.ts');
const { Game } = await import('../src/core/Game.ts');
const { DRIVERS } = await import('../src/data/drivers.ts');
const { TEAMS } = await import('../src/data/teams.ts');

const geometry = buildTrackGeometry(fs.readFileSync('src/tracks/svg/circuit-01.svg', 'utf8'), {
  id: 'circuit-01', name: 'circuit-01', country: 'XX', sectorCount: 3, defaultWidth: 12, direction: 1,
});
const track = { id: 'circuit-01', name: 'circuit-01', country: 'XX', length: geometry.length, laps: 2, character: 'power', geometry, sourcePath: '' };
const game = new Game(track, DRIVERS, TEAMS);
const inner = game;
inner._state.phase = 'racing';

let time = 0;
const DT = 1 / 120;
const firstOff = new Map(); // driverId -> first off-track info
while (game.state.phase !== 'finished' && time < 60) {
  inner.tick(DT, (time += DT));
  for (const car of game.state.cars.values()) {
    if (!car.offTrack || firstOff.has(car.driverId)) continue;
    const dec = inner.ai.getDecision(car.driverId);
    firstOff.set(car.driverId, {
      t: +time.toFixed(2),
      d: +car.lateralOffset.toFixed(2),
      v: +car.speed.toFixed(1),
      laneBias: inner.physics.cars.get(car.driverId)?.laneBias,
      laneAdjust: dec ? +dec.laneAdjust.toFixed(2) : null,
      mode: dec?.mode,
      target: dec?.targetId,
      cap: dec ? +dec.speedCap.toFixed(1) : null,
    });
  }
}
console.log(JSON.stringify([...firstOff.entries()], null, 1));