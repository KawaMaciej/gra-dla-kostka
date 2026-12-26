// Cel: ustalić, SKĄD bierze się początkowy błąd kierunku drv-ter-01 (~0.4 rad)
// na wyjściu z zakrętu przed t=5.5. Debugujemy przebieg od startu: kierunek
// bolidu vs kierunek toru vs linia wyścigowa w kolejnych próbkach.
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
let lastPrint = 0;
while (game.state.phase !== 'finished' && time < 5.6) {
  inner.tick(DT, (time += DT));
  const car = game.state.cars.get(id);
  const rt = inner.physics.cars.get(id);
  // Co 0.25 s + zawsze gdy |błąd kierunku| przekroczy 0.15 rad.
  const hErr = Math.atan2(
    Math.sin(inner.frame.headingAt(rt.index) - car.vehicle.psi),
    Math.cos(inner.frame.headingAt(rt.index) - car.vehicle.psi),
  );
  if (time - lastPrint >= 0.25 || Math.abs(hErr) > 0.15) {
    lastPrint = time;
    const line = inner.frame.lineOffsetAt(rt.index);
    console.log(
      `t=${time.toFixed(2)} idx=${rt.index} d=${car.lateralOffset.toFixed(2)} line=${line.toFixed(2)} ` +
      `hErr=${hErr.toFixed(3)} v=${car.speed.toFixed(1)} thr=${car.throttle.toFixed(2)} brk=${car.brake.toFixed(2)} ` +
      `tgt=${car.targetSpeed.toFixed(1)} off=${car.offTrack}`
    );
  }
}