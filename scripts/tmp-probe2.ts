/** Probe: która reguła canSwitchToFast blokuje powrót bolidu (argv[2] = driver id, default drv-ast-02). */
import './support/svgStub';
import { loadGeometry, makeTrack } from './support/fixtures';

const { Game } = await import('../src/core/Game');
const { DRIVERS } = await import('../src/data/drivers');
const { TEAMS } = await import('../src/data/teams');
const { MERGE_SLIDE_TIME_S, MERGE_RETURN_ACCEL_MSS, PIT_BOX_DECEL, PIT_QUEUE_GAP_M, RETURN_ENTRY_CLEARANCE_M, PIT_LANE_SPEED } =
  await import('../src/race/PitStops');
// stałe prywatne z PitStops.ts — lITERALNIE (importował by undefined):
const MERGE_PASS_MARGIN_M = 5;
const STOPPED_SPEED = 0.6;
const BOX_TOLERANCE_M = 2;

const TEST_SEED = 1;
const CIRCUIT = 'circuit-01';
const chosenId = process.argv[2] ?? 'drv-ast-02';

const track = makeTrack(CIRCUIT, 12);
const game = new Game(track, DRIVERS, TEAMS, { seed: TEST_SEED });
const inner = game as any;
inner._state.phase = 'racing';
const car = game.state.cars.get(chosenId)!;
const pit = inner.pit;
let t = 0;
let printed = 0;

for (let i = 0; i < 120 * 1500 && game.state.phase === 'racing'; i++) {
  inner.tick(1 / 120, (t += 1 / 120));
  if (!(car.inPit && car.pitLane === 'work' && car.pitPhase === 'exiting')) continue;
  if (printed >= 300) break;
  const all = [...game.state.cars.values()];
  if (pit.canSwitchToFast(car, all)) continue; // blokada tylko gdy faktycznie false
  printed++;
  const reasons: string[] = [];
  if (car.pitS < car.pitBoxS + BOX_TOLERANCE_M + 2) reasons.push('GATE: za blisko własnego boksu');
  for (const o of all) {
    if (o === car || o.retired) continue;
    if (!o.inPit) {
      const closing = Math.max(0, Math.min(PIT_LANE_SPEED, o.speed) - car.speed);
      const d = pit.distanceToEntry(o.trackDistance);
      if (pit.isPlanned(o) && d < RETURN_ENTRY_CLEARANCE_M + closing * MERGE_SLIDE_TIME_S) {
        reasons.push(`WEJŚCIE: ${o.driverId} planuje, d=${d.toFixed(0)}m < ${(RETURN_ENTRY_CLEARANCE_M + closing * MERGE_SLIDE_TIME_S).toFixed(0)}m v=${o.speed.toFixed(0)}`);
      }
      continue;
    }
    const behind = car.pitS - o.pitS;
    const gap = -behind;
    const closing = Math.max(0, o.speed - car.speed);
    const catchUp = Math.max(0, car.speed - o.speed);
    if (Math.abs(behind) <= MERGE_PASS_MARGIN_M) {
      reasons.push(`OBOK: ${o.driverId} ${o.pitLane} pitS=${o.pitS.toFixed(1)} v=${o.speed.toFixed(1)} ph=${o.pitPhase} |behind|=${Math.abs(behind).toFixed(1)}`);
      continue;
    }
    if (o.pitLane === 'fast') {
      if (behind > 0 && closing > 0 && behind - (closing * closing) / (2 * MERGE_RETURN_ACCEL_MSS) < MERGE_PASS_MARGIN_M) {
        reasons.push(`ZA-FAST: ${o.driverId} pitS=${o.pitS.toFixed(1)} v=${o.speed.toFixed(1)} ph=${o.pitPhase} za=${behind.toFixed(1)} dmin=${(behind - closing * closing / (2 * MERGE_RETURN_ACCEL_MSS)).toFixed(1)}`);
      }
      if (catchUp > 0 && gap < catchUp * MERGE_SLIDE_TIME_S + PIT_QUEUE_GAP_M / 2) {
        reasons.push(`PRZED-FAST: ${o.driverId} pitS=${o.pitS.toFixed(1)} v=${o.speed.toFixed(1)} ph=${o.pitPhase} przed=${gap.toFixed(1)} catchUp=${catchUp.toFixed(1)}`);
      }
      if (o.speed < STOPPED_SPEED + 2 && behind < 0 && gap <= 2 * PIT_QUEUE_GAP_M) {
        reasons.push(`STOĄC-FAST: ${o.driverId} pitS=${o.pitS.toFixed(1)} v=${o.speed.toFixed(1)} ph=${o.pitPhase} przed=${gap.toFixed(1)}`);
      }
    } else if (o.pitLane === 'work') {
      if (behind > 0 && closing > 0 && behind - (closing * closing) / (2 * MERGE_RETURN_ACCEL_MSS) < MERGE_PASS_MARGIN_M) {
        reasons.push(`ZA-WORK: ${o.driverId} pitS=${o.pitS.toFixed(1)} v=${o.speed.toFixed(1)} ph=${o.pitPhase} za=${behind.toFixed(1)} dmin=${(behind - closing * closing / (2 * MERGE_RETURN_ACCEL_MSS)).toFixed(1)}`);
      }
      if (o.pitPhase === 'exiting') {
        if (catchUp > 0 && gap < catchUp * MERGE_SLIDE_TIME_S + PIT_QUEUE_GAP_M / 2) {
          reasons.push(`PRZED-WORK-EXIT: ${o.driverId} pitS=${o.pitS.toFixed(1)} v=${o.speed.toFixed(1)} przed=${gap.toFixed(1)} catchUp=${catchUp.toFixed(1)}`);
        }
      } else {
        const toStop = gap + (o.speed * o.speed) / (2 * PIT_BOX_DECEL);
        if (toStop < PIT_QUEUE_GAP_M + car.speed * MERGE_SLIDE_TIME_S) {
          reasons.push(`PRZED-WORK-BOX: ${o.driverId} pitS=${o.pitS.toFixed(1)} v=${o.speed.toFixed(1)} ph=${o.pitPhase} toStop=${toStop.toFixed(1)}`);
        }
      }
    }
  }
  console.log(`t=${t.toFixed(1)} pitS=${car.pitS.toFixed(1)} v=${car.speed.toFixed(1)} | ${reasons.join(' | ') || 'NIE ZNANĄ POWODU (sprawdź regex)'}`);
}
console.log(`\n${chosenId}: wyleciał z pit, tików z blokadą exit-work: ${printed}`);