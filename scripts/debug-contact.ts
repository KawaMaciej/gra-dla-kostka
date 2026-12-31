/** Debug: kiedy i gdzie dochodzi do kontaktu w pit lane (po zmianie okien ETAP 14). */
import './support/svgStub';
import { loadGeometry } from './support/fixtures';
const { Game } = await import('../src/core/Game');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');

const id = process.argv[2] ?? 'circuit-01';
const character = (process.argv[3] ?? 'power') as 'power' | 'technical';
const geometry = loadGeometry(id);
const track = { id, name: id, country: 'XX', length: geometry.length, laps: 12,
  character, geometry, sourcePath: '' };
const game = new Game(track, DRIVERS, TEAMS, { seed: 1 });
const inner = game as any;
const history: string[] = [];
const L = geometry.length;
let t = 0;
game.bus.on('carContact', ({ aId, bId }: any) => {
  const a = game.state.cars.get(aId)!; const b = game.state.cars.get(bId)!;
  if (a.inPit && b.inPit) {
    console.log(`\nKONTAKT t=${t.toFixed(1)}: ${aId} x ${bId}`);
    for (const [id2, c] of [ [aId, a], [bId, b] ] as const) {
      console.log(`  ${id2}: lane=${c.pitLane} phase=${c.pitPhase} pitS=${c.pitS.toFixed(1)} boxS=${c.pitBoxS.toFixed(1)} v=${c.speed.toFixed(1)} lap=${c.lapsCompleted}`);
    }
    console.log('  historia:');
    for (const h of history.slice(-40)) console.log('   ', h);
    process.exit(0);
  }
});
inner._state.phase = 'racing';
for (let i = 0; i < 120 * 3000 && game.state.phase === 'racing'; i++) {
  inner.tick(1 / 120, (t += 1 / 120));
  for (const c of game.state.cars.values()) {
    if (!c.inPit) continue;
    if (history.length > 4000) history.splice(0, 2000);
    history.push(`t=${t.toFixed(1)} ${c.driverId} ${c.pitLane} ${c.pitPhase} pitS=${c.pitS.toFixed(0)} box=${c.pitBoxS.toFixed(0)} v=${c.speed.toFixed(1)}`);
  }
}
console.log('brak kontaktów w pit lane');
