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
const trace = [];
let tick = 0;
while (game.state.phase !== 'finished' && time < 30) {
  inner.tick(DT, (time += DT));
  tick++;
  const car = game.state.cars.get('drv-ter-01');
  if (car.offTrack && trace.length < 40) {
    const dec = inner.ai.getDecision('drv-ter-01');
    trace.push({
      t: +time.toFixed(2), d: +car.lateralOffset.toFixed(2), vx: +car.vehicle.vx.toFixed(1),
      lane: dec ? +dec.laneAdjust.toFixed(2) : null, mode: dec?.mode,
      target: dec?.targetId, cap: dec ? +dec.speedCap.toFixed(1) : null,
    });
  }
}
console.log(JSON.stringify(trace, null, 0));
