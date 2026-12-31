/** Debug: czas bolidów na pasie roboczym po serwisie (faza exiting) + kto blokuje powrót. */
import './support/svgStub';
import { loadGeometry, makeTrack } from './support/fixtures';

const { Game } = await import('../src/core/Game');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');

const TEST_SEED = 1;

function run(id: string) {
  const track = makeTrack(id, 12);
  const game = new Game(track, DRIVERS, TEAMS, { seed: TEST_SEED });
  const inner = game as any;
  inner._state.phase = 'racing';

  const serviceDone = new Map<string, number>();
  const exitTimes = new Map<string, number>();
  const exitingTime = new Map<string, number>();
  const prevPhase = new Map<string, string>();
  let t = 0;

  for (let i = 0; i < 120 * 1500 && game.state.phase === 'racing'; i++) {
    inner.tick(1 / 120, (t += 1 / 120));
    for (const c of game.state.cars.values()) {
      const key = c.driverId;
      if (prevPhase.get(key) === 'stopping' && c.pitPhase === 'exiting') serviceDone.set(key, t);
      if (prevPhase.get(key) === 'exiting' && c.pitPhase === 'done') exitTimes.set(key, t);
      prevPhase.set(key, c.pitPhase);
      if (c.inPit && c.pitLane === 'work' && c.pitPhase === 'exiting') {
        exitingTime.set(key, (exitingTime.get(key) ?? 0) + 1 / 120);
      }
    }
  }

  const rows = [...serviceDone.keys()].map((k) => ({
    id: k,
    serviceAt: serviceDone.get(k)!,
    exitAt: exitTimes.get(k) ?? Infinity,
    delay: (exitTimes.get(k) ?? Infinity) - serviceDone.get(k)!,
    exitingWork: exitingTime.get(k) ?? 0,
  }));
  rows.sort((a, b) => b.exitingWork - a.exitingWork);
  console.log(`\n=== ${id} (seed ${TEST_SEED}) ===`);
  console.log('top 8 wg czasu w fazie exiting na pasie roboczym:');
  for (const r of rows.slice(0, 8)) {
    console.log(
      `  ${r.id}: serwis@${r.serviceAt.toFixed(1)}s  wyjazd@${r.exitAt === Infinity ? 'NIGDY' : r.exitAt.toFixed(1) + 's'}` +
      `  opóźnienie=${r.delay.toFixed(1)}s  czasExitingWork=${r.exitingWork.toFixed(1)}s`,
    );
  }
  const never = rows.filter((r) => r.exitAt === Infinity);
  console.log(`  bolidy bez wyjazdu z pit: ${never.length}`);
  console.log(`  faza wyścigu: ${game.state.phase}`);
  return { game, rows };
}

// Głęboka analiza najgorszego bolidu (lub wskazanego argv[2]): dlaczego nie wraca na pas szybki.
{
  const { game, rows } = run('circuit-01');
  const chosenId = process.argv[2];
  const chosen = chosenId ? rows.find((x) => x.id === chosenId) : undefined;
  const worst = chosen ?? rows.sort((a, b) => b.exitingWork - a.exitingWork)[0];
  console.log(`\n=== analiza ${worst.id} (circuit-01) ===`);
  const track = makeTrack('circuit-01', 12);
  const g2 = new Game(track, DRIVERS, TEAMS, { seed: TEST_SEED });
  const inner = g2 as any;
  inner._state.phase = 'racing';
  const car = g2.state.cars.get(worst.id)!;
  const pitCtrl = inner.pit;
  let t = 0;
  let logged = 0;
  for (let i = 0; i < 120 * 1500 && g2.state.phase === 'racing'; i++) {
    inner.tick(1 / 120, (t += 1 / 120));
    if (car.inPit && car.pitLane === 'work' && car.pitPhase === 'exiting' && logged < 2400) {
      // Kto blokuje powrót? (reguły ETAP 14: doganianie z rozbiegiem + toStop)
      const blockers: string[] = [];
      for (const o of g2.state.cars.values()) {
        if (o === car || o.retired || !o.inPit) continue;
        const behind = car.pitS - o.pitS;
        const closing = Math.max(0, o.speed - car.speed);
        const dmin = behind - (closing * closing) / 16;
        if (behind > 0 && dmin < 5) {
          blockers.push(`${o.pitLane.toUpperCase()} ${o.driverId} pitS=${o.pitS.toFixed(0)} phase=${o.pitPhase} v=${o.speed.toFixed(1)} za=${behind.toFixed(0)}m dmin=${dmin.toFixed(0)}`);
        } else if (behind < 0) {
          const toStop = -behind + (o.speed * o.speed) / 24;
          if (o.pitLane === 'fast' && (-behind <= 14 || (o.speed < 2.6 && -behind <= 28))) {
            blockers.push(`PRZED FAST ${o.driverId} pitS=${o.pitS.toFixed(0)} phase=${o.pitPhase} v=${o.speed.toFixed(1)}`);
          } else if (o.pitLane === 'work' && toStop < 14 + car.speed * 3) {
            blockers.push(`PRZED WORK ${o.driverId} pitS=${o.pitS.toFixed(0)} phase=${o.pitPhase} v=${o.speed.toFixed(1)} toStop=${toStop.toFixed(0)}`);
          }
        }
      }
      const qCap = pitCtrl.queueCap(car, g2.state.cars.values());
      if (logged % 24 === 0 || logged < 12) {
        console.log(
          `  t=${t.toFixed(1)} pitS=${car.pitS.toFixed(1)} boxS=${car.pitBoxS.toFixed(1)} v=${car.speed.toFixed(1)}` +
          ` qCap=${qCap.toFixed(1)} canFast=${pitCtrl.canSwitchToFast(car, g2.state.cars.values())}` +
          (blockers.length ? ` | blokery: ${blockers.join(' ; ')}` : ' | BRAK BLOKERÓW'),
        );
      }
      logged++;
    }
    if (!car.inPit && car.pitPhase === 'done' && logged > 0) break;
  }
  console.log(`  ${worst.id}: wyleciał z pit po ${logged} tikach fazy exiting-work`);
}
