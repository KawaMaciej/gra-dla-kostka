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
const id = 'drv-ter-01';
let started = false;
while (game.state.phase !== 'finished' && time < 8) {
  inner.tick(DT, (time += DT));
  const car = game.state.cars.get(id);
  const rt = inner.physics.cars.get(id);
  const dec = inner.ai.getDecision(id);
  if (time > 4.5 && time < 6.2) {
    console.log(
      `t=${time.toFixed(2)} d=${car.lateralOffset.toFixed(2)} v=${car.speed.toFixed(1)} ` +
      `tgt=${car.targetSpeed.toFixed(1)} thr=${car.throttle.toFixed(2)} brk=${car.brake.toFixed(2)} ` +
      `laneBias=${rt.laneBias.toFixed(2)} laneAdj=${dec.laneAdjust.toFixed(2)} mode=${dec.mode} ` +
      `tgtId=${dec.targetId} cap=${dec.speedCap.toFixed(1)} off=${car.offTrack}`
    );
  }
}