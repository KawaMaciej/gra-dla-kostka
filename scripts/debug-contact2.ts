/** Debug: pełna historia stanu pasów dla dwóch bolidów przed kontaktem (argv: tor, A, B, character). */
import './support/svgStub';
import { loadGeometry } from './support/fixtures';
const { Game } = await import('../src/core/Game');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');

const id = process.argv[2] ?? 'circuit-02';
const A = process.argv[3] ?? 'drv-rb-01';
const B = process.argv[4] ?? 'drv-haa-02';
const character = (process.argv[5] ?? 'power') as 'power' | 'technical';
const t0 = Number(process.argv[6] ?? 268); // od którego tdrukować (0 = nigdy)
const geometry = loadGeometry(id);
const track = { id, name: id, country: 'XX', length: geometry.length, laps: 12,
  character, geometry, sourcePath: '' };
const game = new Game(track, DRIVERS, TEAMS, { seed: 1 });
const inner = game as any;
let t = 0;
const firstIn = new Map<string, number>();
game.bus.on('carContact', ({ aId, bId }: any) => {
  console.log(`KONTAKT t=${t.toFixed(2)} ${aId} x ${bId}`);
  if ((aId === A && bId === B) || (aId === B && bId === A)) process.exit(0);
});
inner._state.phase = 'racing';
for (let i = 0; i < 120 * 3000 && game.state.phase === 'racing'; i++) {
  inner.tick(1 / 120, (t += 1 / 120));
  for (const cid of [A, B]) {
    const c = game.state.cars.get(cid)!;
    if (c.inPit && !firstIn.has(cid)) {
      firstIn.set(cid, t);
      console.log(`>>> ${cid} WJAZD do pit t=${t.toFixed(2)} pitS=${c.pitS.toFixed(1)} v=${c.speed.toFixed(1)} track=${c.trackDistance.toFixed(0)}`);
    }
  }
  if (t < t0) continue;
  if (t0 > 1000 && t >= t0 + 4 && t <= t0 + 4.8) {
    // pełne okno: każdy tick, WSZYSTKIE auta w pit lane
    for (const c of game.state.cars.values()) {
      if (c.inPit) console.log(`  [${t.toFixed(3)}] ${c.driverId} ${c.pitLane}/${c.pitPhase} pitS=${c.pitS.toFixed(1)} v=${c.speed.toFixed(1)}`);
    }
    continue;
  }
  if (i % 12 !== 0) continue; // co 0.1 s
  const pit = inner.pit;
  const line = (cid: string) => {
    const c = game.state.cars.get(cid)!;
    if (!c.inPit) return `main v=${c.speed.toFixed(0)}`;
    const cap = pit.queueCap(c, game.state.cars.values());
    return `${c.pitLane[0]}${c.pitPhase[0]} pitS=${c.pitS.toFixed(1)} v=${c.speed.toFixed(1)} cap=${cap.toFixed(1)}`;
  };
  console.log(`t=${t.toFixed(2)} ${A}: ${line(A)} | ${B}: ${line(B)}`);
}