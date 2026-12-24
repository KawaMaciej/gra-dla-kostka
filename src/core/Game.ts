/**
 * Game — orkiestrator ETAPU 1.
 *
 * Łączy:
 *   SimulationClock + GameLoop → stały timestep 120 Hz
 *   GameState (RaceState, CarState[])
 *   EventBus (tick, frame, lapCompleted, sectorCompleted …)
 *   uproszczona kinematyka (ETAP 1) — bolidy jadą po torze z prędkością
 *     wynikającą z atrybutów kierowcy i krzywizny toru; bez pełnej fizyki.
 *
 * ETAP 2 zastąpi `tickCar` modelem rowerowym w VehiclePhysics.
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

// ── Stałe kinematyki ETAP 1 ───────────────────────────────────────────────────

/** Prędkość bazowa na prostej (m/s) ≈ 290 km/h */
const BASE_SPEED_STRAIGHT = 80;
/** Minimalna prędkość w ciasnym zakręcie (m/s) ≈ 72 km/h */
const MIN_SPEED_CORNER = 20;
/** Przyspieszenie podłużne (m/s²) — uproszczone */
const ACCEL = 8;
/** Hamowanie podłużne (m/s²) */
const BRAKE = 20;
/** Zużycie paliwa na metr (kg/m) — uproszczone */
const FUEL_BURN_PER_METER = 0.00007;
/** Zużycie opon na metr (1/m) */
const TIRE_WEAR_PER_METER = 0.000003;
/** Zanik offsetu z pola startowego (m w bok na metr jazdy). */
const GRID_MERGE_RATE = 0.1;

export class Game {
  readonly bus: EventBus<GameEvents>;
  private clock: SimulationClock;
  private loop: GameLoop;

  private _state: RaceState;
  private track: Track;
  private driverMap: Map<string, Driver>;
  private teamMap: Map<string, Team>;

  /** Callback wywoływany po każdej klatce (do renderu w App). */
  onFrame: ((alpha: number) => void) | null = null;

  constructor(track: Track, drivers: Driver[], teams: Team[]) {
    this.track = track;
    this.bus = new EventBus<GameEvents>();
    this.clock = new SimulationClock(120);

    this.driverMap = new Map(drivers.map((d) => [d.id, d]));
    this.teamMap = new Map(teams.map((t) => [t.id, t]));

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
   * Uproszczona kinematyka ETAP 1.
   *
   * Prędkość docelowa wynika z krzywizny toru i atrybutów kierowcy.
   * Prędkość dąży do targetSpeed z przyspieszeniem / hamowaniem.
   * Bolid przesuwa się wzdłuż środka toru (bez odchyleń bocznych).
   *
   * ETAP 2 zastąpi tę metodę modelem rowerowym.
   */
  private tickCar(car: CarState, dt: number, simTime: number): void {
    const { points, length } = this.track.geometry;
    const driver = this.driverMap.get(car.driverId);

    // Prędkość docelowa — krzywizna + atrybuty kierowcy
    const sample = sampleAtDistance(points, car.trackDistance);
    const pace = driver ? driver.attributes.pace / 100 : 0.5;
    const cornering = driver ? driver.attributes.cornering / 100 : 0.5;

    // Prędkość w zakręcie: im wyższa krzywizna, tym niższa;
    // cornering i pace skalują poziom docelowy.
    const curvatureFactor = clamp(1 - sample.curvature * 180, 0, 1);
    const driverFactor = 0.85 + pace * 0.1 + cornering * 0.05;
    const targetSpeed =
      MIN_SPEED_CORNER + (BASE_SPEED_STRAIGHT - MIN_SPEED_CORNER) * curvatureFactor * driverFactor;

    car.targetSpeed = targetSpeed;

    // Dążenie do targetSpeed
    if (car.speed < targetSpeed) {
      car.speed = Math.min(car.speed + ACCEL * dt, targetSpeed);
    } else if (car.speed > targetSpeed) {
      car.speed = Math.max(car.speed - BRAKE * dt, targetSpeed);
    }

    // Ruch wzdłuż toru
    const stepDist = car.speed * dt;
    car.prevPosition.copy(car.position);
    car.trackDistance += stepDist;

    // Linia start/meta — wykryj przekroczenie
    if (car.trackDistance >= length) {
      car.trackDistance -= length;
      // Dokładny moment przecięcia linii wewnątrz kroku.
      const crossTime = car.speed > 0 ? simTime - car.trackDistance / car.speed : simTime;
      this.completeLap(car, crossTime);
    }

    car.totalDistance = car.lapsCompleted * length + car.trackDistance;
    car.currentLapTime = (car.finishTime ?? simTime) - car.lapStartTime;

    // Nowy próbek po przesunięciu
    const newSample = sampleAtDistance(points, car.trackDistance);
    const offset = car.lateralOffset;
    car.position.set(
      newSample.position.x + newSample.normal.x * offset,
      newSample.position.y + newSample.normal.y * offset,
    );
    car.lateralOffset =
      Math.sign(offset) * Math.max(0, Math.abs(offset) - stepDist * GRID_MERGE_RATE);
    car.heading = newSample.tangent.angle;

    // Timing sektorów
    this.tickSectors(car, stepDist, simTime);

    // Zużycie zasobów
    car.fuel = Math.max(0, car.fuel - stepDist * FUEL_BURN_PER_METER);
    car.tireWear = Math.min(1, car.tireWear + stepDist * TIRE_WEAR_PER_METER);
    // Temperatura opon — dąży do 90°C na prostych, obniża się na wolniejszych odcinkach
    const tempTarget = 60 + curvatureFactor * 50;
    car.tireTemp += (tempTarget - car.tireTemp) * dt * 0.5;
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
      car.speed = 0;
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
