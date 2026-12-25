/**
 * Game — orkiestrator wyścigu (ETAP 2).
 *
 * Łączy:
 *   SimulationClock + GameLoop → stały timestep 120 Hz
 *   GameState (RaceState, CarState[])
 *   EventBus (tick, frame, lapCompleted, sectorCompleted …)
 *   PhysicsEngine — model rowerowy, opony, aerodynamika, sterowanie kierowcy.
 *     Bolidy jeżdżą po całej szerokości toru: linia wyścigowa, indywidualne
 *     tory kierowców i odchylenie boczne wynikają z sił, nie z przesuwania po torze.
 *
 * Dostęp do aktualnego stanu: `game.state` (read-only snapshot do UI/renderu).
 */

import { SimulationClock } from './SimulationClock';
import { GameLoop } from './GameLoop';
import { EventBus } from './EventBus';
import type { GameEvents } from './EventBus';
import {
  makeRaceState,
  makeCarState,
} from './GameState';
import type { RaceState, CarState } from './GameState';
import type { Track } from '../tracks/Track';
import type { Driver } from '../drivers/Driver';
import type { Team } from '../teams/Team';
import { clamp } from '../utils/MathUtils';
import type { TrackPoint } from '../tracks/TrackGeometry';
import { TrackFrame } from '../physics/TrackFrame';
import { PhysicsEngine } from '../physics/PhysicsEngine';
import { DEFAULT_CAR_SPEC } from '../teams/CarSpecification';
import type { ProfileDriverFactors } from '../physics/SpeedProfile';

export class Game {
  readonly bus: EventBus<GameEvents>;
  private clock: SimulationClock;
  private loop: GameLoop;

  private _state: RaceState;
  private track: Track;
  private driverMap: Map<string, Driver>;
  private teamMap: Map<string, Team>;
  private frame: TrackFrame;
  private physics: PhysicsEngine;

  /** Callback wywoływany po każdej klatce (do renderu w App). */
  onFrame: ((alpha: number) => void) | null = null;

  constructor(track: Track, drivers: Driver[], teams: Team[]) {
    this.track = track;
    this.bus = new EventBus<GameEvents>();
    this.clock = new SimulationClock(120);

    this.driverMap = new Map(drivers.map((d) => [d.id, d]));
    this.teamMap = new Map(teams.map((t) => [t.id, t]));
    this.frame = new TrackFrame(track.geometry);
    this.physics = new PhysicsEngine(this.frame);

    this._state = makeRaceState(track.id, track.geometry.length, track.laps);

    // Inicjalizacja stanów bolidów
    for (const driver of drivers) {
      const car = makeCarState(driver.id);
      this._state.cars.set(driver.id, car);
    }

    this.positionCarsOnGrid();

    this.loop = new GameLoop(this.clock, {
      onTick: (dt, simTime) => this.tick(dt, simTime),
      onFrame: (alpha, wallTime) => {
        this.bus.emit('frame', { timestamp: wallTime });
        this.onFrame?.(alpha);
      },
    });
  }

  // ── Publiczne API ─────────────────────────────────────────────────────────

  get state(): Readonly<RaceState> {
    return this._state;
  }

  start(): void {
    this._state.phase = 'racing';
    this._state.raceTime = 0;
    this.clock.reset();
    // Inicjalizacja timerów
    for (const car of this._state.cars.values()) {
      car.lapStartTime = 0;
      car.sectorStartTime = 0;
    }
    this.loop.start();
    this.bus.emit('raceStarted', { lap: 1 });
  }

  pause(): void {
    this.clock.setPaused(true);
    this.bus.emit('pauseChanged', { paused: true });
  }

  resume(): void {
    this.clock.setPaused(false);
    this.bus.emit('pauseChanged', { paused: false });
  }

  setSpeed(speed: number): void {
    this.clock.setSpeed(speed);
    this.bus.emit('speedChanged', { speed });
  }

  restart(): void {
    this.loop.stop();
    this.clock.reset();
    this._state = makeRaceState(this.track.id, this.track.geometry.length, this.track.laps);
    for (const driver of this.driverMap.values()) {
      this._state.cars.set(driver.id, makeCarState(driver.id));
    }
    this.physics = new PhysicsEngine(this.frame);
    this.positionCarsOnGrid();
    this.bus.emit('raceRestarted', {});
    this.start();
  }

  selectDriver(driverId: string | null): void {
    this._state.selectedDriverId = driverId;
    this.bus.emit('driverSelected', { driverId });
  }

  stop(): void {
    this.loop.stop();
  }

  // ── Grid startowy ─────────────────────────────────────────────────────────

  private positionCarsOnGrid(): void {
    const { startLine, points, length } = this.track.geometry;
    const gridSpacing = 10;
    const laneOffset = 4;
    let i = 0;

    for (const car of this._state.cars.values()) {
      const driver = this.driverMap.get(car.driverId);
      const team = this.getTeamByDriver(car.driverId);
      const row = Math.floor(i / 2);
      const side = i % 2 === 0 ? -1 : 1;
      const distBack = -(row + 1) * gridSpacing;
      const targetDist = ((startLine.distance + distBack) % length + length) % length;
      const sample = sampleAtDistance(points, targetDist);

      const px = sample.position.x + sample.normal.x * side * laneOffset;
      const py = sample.position.y + sample.normal.y * side * laneOffset;

      car.position.set(px, py);
      car.prevPosition.set(px, py);
      car.trackDistance = targetDist;
      car.lateralOffset = side * laneOffset;
      // Za linią startu: pierwsze przekroczenie zaczyna okrążenie 1, nie kończy go.
      car.lapsCompleted = -1;
      car.totalDistance = targetDist - length;
      car.heading = sample.tangent.angle;

      // Fizyka: bolid startuje z postoju; linia jazdy i profil zależą od kierowcy i zespołu.
      this.physics.attach(car, {
        spec: team?.car ?? DEFAULT_CAR_SPEC,
        factors: driverFactors(driver),
        laneBias: laneBiasFor(i),
      });
      i++;
    }

    this.updateRanks();
  }

  // ── Tik fizyki ────────────────────────────────────────────────────────────

  private tick(dt: number, simTime: number): void {
    if (this._state.phase !== 'racing') return;

    this._state.raceTime = simTime;

    // Kolejność wg klasyfikacji: lider przetwarzany pierwszy (flaga w szachownicę).
    for (const car of this.getCarsSortedByRank()) {
      if (car.retired) continue;
      if (car.finishTime !== null) {
        car.prevPosition.copy(car.position);
        continue;
      }
      this.tickCar(car, dt, simTime);
    }

    this.updateRanks();
    const running = [...this._state.cars.values()].some((c) => !c.retired && c.finishTime === null);
    if (!running) this._state.phase = 'finished';
    this.bus.emit('tick', { dt, simTime });
  }

  /**
   * Jeden krok fizyki bolidu (ETAP 2): sterowanie → dynamika → rzut na tor.
   * Linia jazdy, prędkość i odchylenie boczne wynikają z sił opon i aerodynamiki.
   */
  private tickCar(car: CarState, dt: number, simTime: number): void {
    const length = this.track.geometry.length;
    car.prevPosition.copy(car.position);

    const result = this.physics.step(car, dt);
    car.trackDistance = result.s;

    // Linia start/meta: moment przecięcia wyznaczamy z odległości za linią.
    if (result.crossedLine) {
      const crossTime = simTime - result.s / Math.max(car.speed, 1);
      this.completeLap(car, crossTime);
    }

    car.totalDistance = car.lapsCompleted * length + car.trackDistance;
    car.currentLapTime = (car.finishTime ?? simTime) - car.lapStartTime;

    // Timing sektorów
    this.tickSectors(car, result.deltaS, simTime);
  }

  private completeLap(car: CarState, crossTime: number): void {
    // Dojazd z pola startowego do linii nie jest okrążeniem.
    if (car.lapsCompleted < 0) {
      car.lapsCompleted = 0;
      car.currentSector = 0;
      return;
    }

    const lapTime = crossTime - car.lapStartTime;
    this.completeSector(car, crossTime, 0);
    car.lapsCompleted++;
    car.bestLapTime = Math.min(car.bestLapTime, lapTime);
    car.lapStartTime = crossTime;
    this.bus.emit('lapCompleted', { driverId: car.driverId, lap: car.lapsCompleted, lapTime });

    // Meta: po dojeździe zwycięzcy każdy kończy na swoim następnym przejeździe.
    const flagOut = [...this._state.cars.values()].some((c) => c.finishTime !== null);
    if (flagOut || car.lapsCompleted >= this._state.totalLaps) {
      car.finishTime = crossTime;
      this.physics.halt(car);
    } else {
      // Nowe okrążenie: profil prędkości zależy od aktualnej masy i stanu opon.
      this.physics.refreshProfile(car);
    }
  }

  private completeSector(car: CarState, time: number, nextSector: number): void {
    const sectorTime = time - car.sectorStartTime;
    this.bus.emit('sectorCompleted', {
      driverId: car.driverId,
      sector: car.currentSector,
      sectorTime,
    });
    car.sectorTimes[car.currentSector] = sectorTime;
    car.currentSector = nextSector;
    car.sectorStartTime = time;
  }

  private tickSectors(car: CarState, stepDist: number, simTime: number): void {
    const sectors = this.track.geometry.sectors;
    const nextSector = car.currentSector + 1;
    // Ostatni sektor zamyka linia mety (completeLap).
    if (car.lapsCompleted < 0 || nextSector >= sectors.length) return;

    const boundary = sectors[nextSector].startDistance;
    if (car.trackDistance >= boundary && car.trackDistance - stepDist < boundary) {
      this.completeSector(car, simTime, nextSector);
    }
  }

  // ── Klasyfikacja ──────────────────────────────────────────────────────────

  private updateRanks(): void {
    const cars = Array.from(this._state.cars.values());
    // Na mecie: więcej okrążeń, potem wcześniejszy czas. W trakcie: dystans.
    cars.sort((a, b) => {
      if (a.finishTime !== null && b.finishTime !== null) {
        return b.lapsCompleted - a.lapsCompleted || a.finishTime - b.finishTime;
      }
      return b.totalDistance - a.totalDistance;
    });
    cars.forEach((car, i) => { car.position_rank = i + 1; });

    // Okrążenie lidera
    const leader = cars[0];
    if (leader) {
      this._state.currentLap = clamp(leader.lapsCompleted + 1, 1, this._state.totalLaps);
    }
  }

  // ── Pomocnicze gettery ────────────────────────────────────────────────────

  getCarsSortedByRank(): CarState[] {
    return Array.from(this._state.cars.values()).sort(
      (a, b) => a.position_rank - b.position_rank,
    );
  }

  getDriver(driverId: string): Driver | undefined {
    return this.driverMap.get(driverId);
  }

  getTeam(teamId: string): Team | undefined {
    return this.teamMap.get(teamId);
  }

  getTeamByDriver(driverId: string): Team | undefined {
    const driver = this.driverMap.get(driverId);
    return driver ? this.teamMap.get(driver.teamId) : undefined;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Pierwsza próbka o dystansie >= `targetDist` (wyszukiwanie binarne). */
function sampleAtDistance(points: TrackPoint[], targetDist: number): TrackPoint {
  let lo = 0;
  let hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].distance < targetDist) lo = mid + 1;
    else hi = mid;
  }
  return points[lo] ?? points[0];
}

// ── Ustawienia kierowców ──────────────────────────────────────────────────────

/**
 * Część przyczepności, jaką kierowca wykorzystuje w zakręcie (0.6–0.7 μ).
 * Zapas jest konieczny przy uproszczonym modelu opony i sterowaniu — bez niego
 * bolidy przy granicy przyczepności tracą panowanie (patrz RAPORT_ETAP2.md).
 */
const CORNER_MARGIN_BASE = 0.6;
const CORNER_MARGIN_SKILL = 0.1;

/** Mnożniki z atrybutów kierowcy (0..100 → 0..1). Lepszy kierowca hamuje później i trzyma większą przyczepność. */
function driverFactors(driver: Driver | undefined): ProfileDriverFactors {
  const braking = clamp((driver?.attributes.braking ?? 50) / 100, 0, 1);
  const cornering = clamp((driver?.attributes.cornering ?? 50) / 100, 0, 1);
  return {
    corner: CORNER_MARGIN_BASE + CORNER_MARGIN_SKILL * cornering,
    braking: 0.9 + 0.1 * braking,
  };
}

/**
 * Indywidualne przesunięcie linii kierowcy (m), deterministyczne z pozycji w gridzie.
 * Rozkłada bolidy po szerokości toru zamiast jechać jeden za drugim.
 */
function laneBiasFor(gridIndex: number): number {
  const spread = (gridIndex * 0.618034) % 1;
  return (spread * 2 - 1) * 1.5;
}
