import './support/svgStub';
import { makeTrack } from './support/fixtures';
const { Game } = await import('../src/core/Game');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');
const { PitStopController } = await import('../src/race/PitStops');
const track = makeTrack('circuit-02', 12);
const game = new Game(track, DRIVERS, TEAMS, { seed: 1 });
const inner = game as any;
inner._state.phase = 'racing';
const prevLane = new Map<string, string>();
let t = 0;
for (let i = 0; i < 120 * 500 && game.state.phase === 'racing'; i++) {
  const before = new Map<string, { lane: string; s: number; v: number; ph: string }>();
  for (const c of game.state.cars.values()) before.set(c.driverId, { lane: c.pitLane, s: c.pitS, v: c.speed, ph: c.pitPhase });
  inner.tick(1 / 120, (t += 1 / 120));
  for (const c of game.state.cars.values()) {
    const b = before.get(c.driverId)!;
    if (b.lane === 'work' && c.pitLane === 'fast' && c.driverId === 'drv-rb-02') {
      console.log(`SWITCH t=${t.toFixed(3)} rb-02 s=${c.pitS.toFixed(1)} v=${c.speed.toFixed(1)} ph=${c.pitPhase}`);
      for (const o of game.state.cars.values()) {
        if (o === c || !o.inPit) continue;
        if (Math.abs(o.pitS - c.pitS) < 60) {
          const ob = before.get(o.driverId)!;
          console.log(`  other ${o.driverId}: lane ${ob.lane}->${o.pitLane} s=${o.pitS.toFixed(1)} v=${o.speed.toFixed(1)} ph=${o.pitPhase} behind=${(c.pitS - o.pitS).toFixed(1)}`);
        }
      }
    }
    if (b.lane === 'fast' && c.pitLane === 'work' && c.driverId === 'drv-cad-02') {
      console.log(`SWITCH t=${t.toFixed(3)} cad-02 TO WORK s=${c.pitS.toFixed(1)} v=${c.speed.toFixed(1)} ph=${c.pitPhase} box=${c.pitBoxS.toFixed(1)}`);
      for (const o of game.state.cars.values()) {
        if (o === c || !o.inPit) continue;
        if (Math.abs(o.pitS - c.pitS) < 60) {
          const ob = before.get(o.driverId)!;
          console.log(`  other ${o.driverId}: lane ${ob.lane}->${o.pitLane} s=${o.pitS.toFixed(1)} v=${o.speed.toFixed(1)} ph=${o.pitPhase}`);
        }
      }
    }
  }
  if (t > 350) break;
}
