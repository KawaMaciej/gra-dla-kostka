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
while (game.state.phase !== 'finished' && time < 6.2) {
  inner.tick(DT, (time += DT));
  const car = game.state.cars.get(id);
  const rt = inner.physics.cars.get(id);
  if (time > 5.5 && time < 5.7) {
    const proj = inner.frame.project(car.vehicle.x, car.vehicle.y, rt.index);
    console.log(
      `t=${time.toFixed(3)} d=${car.lateralOffset.toFixed(3)} projD=${proj.d.toFixed(3)} ` +
      `rtIndex=${rt.index} projIndex=${proj.index} rtS=${rt.s.toFixed(2)} carS=${car.trackDistance.toFixed(2)} ` +
      `off=${car.offTrack} psi=${car.vehicle.psi.toFixed(3)} heading=${inner.frame.headingAt(rt.index).toFixed(3)}`
    );
  }
}