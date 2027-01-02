/**
 * Worker wyścigu (worker_threads). Jeden worker = jeden wyścig.
 *
 * Symulacja idzie w czasie rzeczywistym × tempo (0 = pauza, 1, 2, 4, 8), niezależnie od tego,
 * czy ktoś jest podłączony. Snapshot wysyłany co 12 tików (10 Hz). Po mecie worker kończy się sam.
 */

import { parentPort, workerData } from 'node:worker_threads';
import { DOMParser as LinkedDOMParser } from 'linkedom';
import { Game } from '../src/core/Game';
import { buildTrack } from '../src/tracks/TrackBuild';
import { loadTrackSources } from './tracks';
import { DRIVERS } from '../src/data/drivers';
import { TEAMS } from '../src/data/teams';
import { carBuildFor, sanitizeCarSpec, type CarSpecification } from '../src/teams/CarSpecification';
import type { RaceSnapshot, WorkerCommand, WorkerMessage } from './protocol';

export interface RaceJob {
  seed: number;
  trackId: string;
  /** Tempo startowe (0 = pauza). */
  speed: number;
  /** Nadpisania garażu po id kierowcy (już zwalidowane przy zapisie). */
  overrides: Record<string, Partial<CarSpecification>>;
}

const TICK_HZ = 120;
const SNAP_EVERY_TICKS = 12;
/** Limit tików w jednym przebiegu timera, żeby wolna maszyna nie zawiesiła pętli. */
const MAX_TICKS_PER_PASS = 600;
/** Maksymalne nadrabianie zaległości (po zawieszeniu procesu) — w tikach. */
const MAX_LAG_TICKS = TICK_HZ * 2;
const PASS_MS = 20;

function round(v: number, digits = 1): number {
  const k = 10 ** digits;
  return Math.round(v * k) / k;
}

function post(msg: WorkerMessage): void {
  parentPort?.postMessage(msg);
}

function main(): void {
  const job = workerData as RaceJob;

  // buildTrack czyta SVG przez DOMParser; w Node podstawiamy implementację z linkedom.
  if (!(globalThis as { DOMParser?: unknown }).DOMParser) {
    Object.assign(globalThis, { DOMParser: LinkedDOMParser });
  }

  const sources = loadTrackSources();
  const source = sources.find((s) => s.id === job.trackId) ?? sources[0];
  if (!source) throw new Error('Brak torów.');
  const { track } = buildTrack(source);

  const carSpecs = new Map<string, CarSpecification>();
  for (const d of DRIVERS) {
    const team = TEAMS.find((t) => t.id === d.teamId);
    if (!team) continue;
    const base = carBuildFor(team.car, d.id);
    const o = job.overrides[d.id];
    carSpecs.set(d.id, o ? sanitizeCarSpec({ ...base, ...o }) : base);
  }

  const game = new Game(track, DRIVERS, TEAMS, { seed: job.seed, carSpecs });

  const snapshot = (): RaceSnapshot => {
    const s = game.state;
    const cars = [...s.cars.values()].map((c) => ({
      id: c.driverId,
      x: round(c.position.x, 2),
      y: round(c.position.y, 2),
      h: round(c.heading, 3),
      v: round(c.speed, 1),
      rank: c.position_rank,
      lap: c.lapsCompleted,
      dist: round(c.totalDistance, 1),
      tc: c.tyreCompound,
      pit: c.pitPhase,
      ret: c.retired,
      fin: c.finishTime === null ? null : round(c.finishTime, 2),
      inPit: c.inPit,
      off: c.offTrack,
      lo: round(c.lateralOffset, 2),
      g: round(Math.abs(c.vehicle.ay) / 9.81, 2),
      tw: round(c.tireWear, 3),
      tt: round(c.tireTemp, 1),
      fuel: round(c.fuel, 2),
      tech: round(c.techCondition, 3),
      lt: round(c.currentLapTime, 2),
      bl: Number.isFinite(c.bestLapTime) ? round(c.bestLapTime, 2) : null,
      st: c.sectorTimes.map((t) => round(t, 2)),
      bst: c.bestSectorTimes.map((t) => (Number.isFinite(t) ? round(t, 2) : null)),
      ps: c.pitStops,
      pst: round(c.pitStopTimer, 1),
      pr: c.pitRepair,
      pa: c.pitStopAfterLap,
    }));
    return {
      t: round(s.raceTime, 2),
      phase: s.phase,
      lap: s.currentLap,
      totalLaps: s.totalLaps,
      weather: s.weather,
      wet: round(s.trackWetness, 2),
      sc: s.safetyCar,
      fs: s.records.fastestSectors.map((r) => (r ? round(r.time, 2) : null)),
      cars,
    };
  };

  game.startSimulation();

  let speed = job.speed;
  let ticks = 0;
  let acc = 0; // tiki „należne” według zegara i tempa (ułamkowe)
  let done = false;
  let lastWall = Date.now();

  parentPort?.on('message', (cmd: WorkerCommand) => {
    if (cmd.type === 'speed') speed = cmd.speed;
    else if (cmd.type === 'safetyCar') game.setSafetyCarManual(cmd.deploy);
  });

  const timer = setInterval(() => {
    if (done) return;
    const now = Date.now();
    acc += ((now - lastWall) / 1000) * speed * TICK_HZ;
    lastWall = now;
    if (acc - ticks > MAX_LAG_TICKS) acc = ticks + MAX_LAG_TICKS;

    let budget = Math.min(Math.floor(acc) - ticks, MAX_TICKS_PER_PASS);
    while (budget-- > 0 && !done) {
      ticks++;
      const racing = game.stepSimulation();
      if (!racing) {
        done = true;
        clearInterval(timer);
        post({ type: 'finished', snap: snapshot(), result: game.raceResult() });
        return;
      }
      if (ticks % SNAP_EVERY_TICKS === 0) post({ type: 'snapshot', snap: snapshot() });
    }
  }, PASS_MS);
}

main();
