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
  if (time > 5.5 && time < 5.62) {
    const idx = rt.index;
    const line = inner.frame.lineOffsetAt(idx);
    const aim = Math.max(-4.5, Math.min(4.5, line + rt.laneBias));
    const kappa = inner.frame.signedLineCurvatureAt(idx, aim);
    const wheelbase = 5.5; // przybliżenie
    const ff = Math.atan(kappa * wheelbase);
    const headingError = Math.atan2(Math.sin(inner.frame.headingAt(idx) - car.vehicle.psi), Math.cos(inner.frame.headingAt(idx) - car.vehicle.psi));
    const p = inner.frame.pointAt(idx);
    const lateralError = (car.vehicle.x - p.x) * p.nx + (car.vehicle.y - p.y) * p.ny - aim;
    const speed = car.speed;
    const fb = headingError - Math.atan((0.8 * lateralError) / (speed + 2));
    console.log(
      `t=${time.toFixed(3)} idx=${idx} line=${line.toFixed(2)} bias=${rt.laneBias.toFixed(2)} aim=${aim.toFixed(2)} ` +
      `kappa=${kappa.toFixed(4)} ff=${ff.toFixed(3)} hErr=${headingError.toFixed(3)} latErr=${lateralError.toFixed(2)} ` +
      `fb=${fb.toFixed(3)} steer=${(ff + fb).toFixed(3)} v=${speed.toFixed(1)} d=${car.lateralOffset.toFixed(2)}`
    );
  }
}