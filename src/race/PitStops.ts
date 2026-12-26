/**
 * Pit stopy (ETAP 5).
 *
 * Model uproszczony: bolid zjeżdża na stanowisko w wybranym miejscu toru (boks),
 * hamuje do zera, stoi `PIT_STOP_S` sekund, po czym dostaje nową mieszankę,
 * świeże zużycie, temperaturę startową i paliwo na pozostałe okrążenia.
 * Pit lane nie jest osobną trasą — przed i po boksie obowiązuje limit prędkości.
 *
 * Moduł nie zna fizyki: zwraca limity prędkości i zmienia stan bolidu.
 */

import type { CarState, PitPhase } from '../core/GameState';
import { TYRE_COMPOUNDS, type TyreCompound } from '../physics/Tyres';

/** Limit prędkości w pit lane (m/s) — 80 km/h. */
export const PIT_LANE_SPEED = 80 / 3.6;
/** Ile metrów przed boksem zaczyna się strefa zjazdu. */
export const PIT_APPROACH_M = 200;
/** Ile metrów za boksem trwa strefa wyjazdu z limitem. */
export const PIT_EXIT_M = 150;
/** Czas stania w boksie (s): zmiana kół i tankowanie. */
export const PIT_STOP_S = 2.5;
/** Prędkość uznawana za zatrzymanie (m/s). */
const STOPPED_SPEED = 0.6;
/** Tolerancja zatrzymania przed/za punktem boksu (m). */
const BOX_WINDOW_BEFORE_M = 60;
const BOX_WINDOW_AFTER_M = 40;
/** Paliwo na okrążenie (kg) — do obliczenia tankowania; zgodne z FUEL_BURN_PER_METER. */
const FUEL_PER_LAP_KG = 2.6;
const FUEL_RESERVE_KG = 2;
const FUEL_CAPACITY_KG = 110;

/**
 * Plan pit stopu dla bolidu o indeksie `gridIndex` (deterministyczny).
 * Wszyscy zjeżdżają raz, w różnych okrążeniach (4–8), na zmianę SOFT/HARD.
 * Zwraca { afterLap, compound } — po ilu okrążeniach i na jaką mieszankę.
 */
export function planPitStop(gridIndex: number, totalLaps: number): { afterLap: number; compound: TyreCompound } {
  const afterLap = Math.min(totalLaps - 2, 4 + (gridIndex % 5));
  const compound: TyreCompound = gridIndex % 2 === 0 ? 'HARD' : 'SOFT';
  return { afterLap, compound };
}

export class PitStopController {
  /** Dystans (m) punktu boksu na torze. */
  readonly boxDistance: number;
  readonly trackLength: number;

  constructor(boxDistance: number, trackLength: number) {
    this.boxDistance = boxDistance;
    this.trackLength = trackLength;
  }

  /** Odległość wzdłuż toru od punktu boksu do przodu (m), cyklicznie. */
  private aheadOfBox(s: number): number {
    const L = this.trackLength;
    let d = s - this.boxDistance;
    if (d < -L / 2) d += L;
    else if (d > L / 2) d -= L;
    return d;
  }

  /**
   * Limit prędkości z przepisów pit lane dla tego bolidu (m/s), Infinity = brak.
   * Wywoływany co tik przed fizyką.
   */
  speedCap(car: CarState): number {
    if (car.pitPhase === 'approach') {
      const d = this.aheadOfBox(car.trackDistance);
      // Od wejścia w strefę: limit; tuż przed boksem: zero (hamowanie do postoju).
      if (d < -BOX_WINDOW_BEFORE_M) return PIT_LANE_SPEED;
      return 0;
    }
    if (car.pitPhase === 'done') {
      const d = this.aheadOfBox(car.trackDistance);
      if (d >= -BOX_WINDOW_BEFORE_M && d <= PIT_EXIT_M) return PIT_LANE_SPEED;
    }
    return Infinity;
  }

  /**
   * Aktualizuje fazę pit stopu. Zwraca true, gdy bolid właśnie zakończył postój
   * (wtedy `service` już został wykonany).
   */
  update(car: CarState, dt: number, speed: number, remainingLaps: number, fuelCapacity = FUEL_CAPACITY_KG): boolean {
    // Start zjazdu: po ukończeniu zaplanowanego okrążenia, w strefie przed boksem.
    if (car.pitPhase === 'none' && car.pitStopAfterLap > 0 && car.pitStops === 0 && car.lapsCompleted >= car.pitStopAfterLap) {
      const d = this.aheadOfBox(car.trackDistance);
      if (d >= -PIT_APPROACH_M && d < 0) car.pitPhase = 'approach';
    }

    if (car.pitPhase === 'approach') {
      const d = this.aheadOfBox(car.trackDistance);
      if (speed < STOPPED_SPEED && d >= -BOX_WINDOW_BEFORE_M && d <= BOX_WINDOW_AFTER_M) {
        car.pitPhase = 'stopping';
        car.pitStopTimer = PIT_STOP_S;
      } else if (d > BOX_WINDOW_AFTER_M) {
        // Przejechał boks bez zatrzymania (awaria planu) — obsłuż jak postój, nie blokuj wyścigu.
        car.pitPhase = 'stopping';
        car.pitStopTimer = PIT_STOP_S;
      }
      return false;
    }

    if (car.pitPhase === 'stopping') {
      car.pitStopTimer -= dt;
      car.pitStopTime += dt;
      if (car.pitStopTimer <= 0) {
        this.service(car, remainingLaps, fuelCapacity);
        return true;
      }
      return false;
    }

    if (car.pitPhase === 'done') {
      const d = this.aheadOfBox(car.trackDistance);
      if (d > PIT_EXIT_M) car.pitPhase = 'none';
    }
    return false;
  }

  /** Wymiana opon i tankowanie po postoju. */
  private service(car: CarState, remainingLaps: number, fuelCapacity: number): void {
    car.tyreCompound = car.nextCompound;
    car.tireWear = 0;
    car.tireTemp = TYRE_COMPOUNDS[car.tyreCompound].optTemp - 10;
    const needed = Math.max(0, remainingLaps) * FUEL_PER_LAP_KG + FUEL_RESERVE_KG;
    car.fuel = Math.min(fuelCapacity, Math.max(car.fuel, needed));
    car.pitStops += 1;
    car.pitStopTimer = 0;
    car.pitPhase = 'done';
  }

  /** Czy bolid jest w boksie (do zatrzymania fizyki). */
  static isStopped(phase: PitPhase): boolean {
    return phase === 'stopping';
  }
}

/**
 * Punkt boksu: środek najprostszego odcinka toru w zakresie 20–80 % długości
 * (najmniejsza średnia krzywizna na ±150 m). Bolidy zatrzymują się na prostej.
 */
export function findStraightBox(frame: { count: number; length: number; curvature: Float64Array; distanceAt(i: number): number }): number {
  const L = frame.length;
  const window = 150;
  let bestS = L * 0.5;
  let bestCurv = Infinity;
  for (let i = 0; i < frame.count; i += 10) {
    const s = frame.distanceAt(i);
    if (s < 0.2 * L || s > 0.8 * L) continue;
    let sum = 0;
    let n = 0;
    for (let j = 0; j < frame.count; j += 5) {
      let ds = frame.distanceAt(j) - s;
      if (ds < -L / 2) ds += L;
      else if (ds > L / 2) ds -= L;
      if (Math.abs(ds) <= window) {
        sum += Math.abs(frame.curvature[j]);
        n++;
      }
    }
    const mean = n > 0 ? sum / n : Infinity;
    if (mean < bestCurv) {
      bestCurv = mean;
      bestS = s;
    }
  }
  return bestS;
}
