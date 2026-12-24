/**
 * GameState — typy opisujące mutowalny stan wyścigu w czasie rzeczywistym.
 *
 * Zasada: GameState NIE zawiera logiki — tylko dane.
 * Game, GameLoop i fizyka go mutują; UI i renderer tylko go czytają.
 *
 * ETAP 1: stan uproszczony (ruch kinematyczny po torze, bez fizyki).
 * ETAP 2+: CarState rozbudowany o model rowerowym.
 */

import { Vector2 } from '../utils/Vector2';

// ── Fazy wyścigu ─────────────────────────────────────────────────────────────

export type RacePhase =
  | 'idle'       // przed startem
  | 'formation'  // lap formacyjny / grid
  | 'racing'     // wyścig trwa
  | 'safety_car' // samochód bezpieczeństwa
  | 'finished';  // wyścig zakończony

// ── Stan pojedynczego bolidu ──────────────────────────────────────────────────

export interface CarState {
  /** Identyfikator kierowcy (klucz do Driver). */
  driverId: string;

  // Pozycja na torze
  /** Dystans pokonany od startu (metry, cyklicznie mod trackLength). */
  trackDistance: number;
  /** Liczba ukończonych okrążeń; -1 na polach startowych (przed linią). */
  lapsCompleted: number;
  /** Całkowity dystans pokonany (trackDistance + lapsCompleted × trackLength). */
  totalDistance: number;

  // Pozycja w świecie (metry)
  position: Vector2;
  /** Poprzednia pozycja — do interpolacji renderu. */
  prevPosition: Vector2;
  /** Kąt ustawienia bolidu (radiany). */
  heading: number;

  // Kinematyka ETAP 1 (uproszczona)
  /** Prędkość wzdłuż toru (m/s). */
  speed: number;
  /** Targetowa prędkość wyznaczana przez AI/silnik (m/s). */
  targetSpeed: number;

  // Klasyfikacja
  position_rank: number;

  // Timing
  /** Czas startu bieżącego okrążenia (czas symulacji, s). */
  lapStartTime: number;
  /** Czas bieżącego okrążenia (s, aktualizowany co tick). */
  currentLapTime: number;
  /** Najlepszy czas okrążenia (s). */
  bestLapTime: number;
  /** Czasy sektorów bieżącego okrążenia [s1, s2, s3]. */
  sectorTimes: number[];
  /** Czas wejścia w bieżący sektor (czas symulacji, s). */
  sectorStartTime: number;
  /** Indeks bieżącego sektora (0, 1, 2). */
  currentSector: number;

  // Uproszczony stan techniczny (ETAP 1)
  /** Zużycie opon 0..1 (0 = nowe). */
  tireWear: number;
  /** Temperatura opon (°C). */
  tireTemp: number;
  /** Paliwo (kg, spada z prędkością). */
  fuel: number;
  /** Stan techniczny 0..1 (1 = idealny). */
  techCondition: number;

  /** Offset od środka toru (m) — z pola startowego, zanika w trakcie jazdy. */
  lateralOffset: number;
  /** Czas przekroczenia mety (s); null = jeszcze jedzie. */
  finishTime: number | null;

  // Stan
  retired: boolean;
  inPit: boolean;
}

// ── Stan całego wyścigu ───────────────────────────────────────────────────────

export interface RaceState {
  phase: RacePhase;
  /** Aktualny numer okrążenia lidera. */
  currentLap: number;
  /** Całkowita liczba okrążeń wyścigu. */
  totalLaps: number;
  /** Czas symulacji (s) od startu wyścigu. */
  raceTime: number;
  /** Warunki pogodowe (uproszczone). */
  weather: 'DRY' | 'WET' | 'MIXED';
  /** Id toru. */
  trackId: string;
  /** Długość toru (m). */
  trackLength: number;
  /** Stany bolidów — jeden per kierowca. */
  cars: Map<string, CarState>;
  /** Id wybranego kierowcy. */
  selectedDriverId: string | null;
}

// ── Fabryki ───────────────────────────────────────────────────────────────────

export function makeCarState(driverId: string): CarState {
  return {
    driverId,
    trackDistance: 0,
    lapsCompleted: 0,
    totalDistance: 0,
    position: new Vector2(0, 0),
    prevPosition: new Vector2(0, 0),
    heading: 0,
    speed: 0,
    targetSpeed: 0,
    position_rank: 0,
    lapStartTime: 0,
    currentLapTime: 0,
    bestLapTime: Infinity,
    sectorTimes: [0, 0, 0],
    sectorStartTime: 0,
    currentSector: 0,
    tireWear: 0,
    tireTemp: 80,
    fuel: 110,
    techCondition: 1,
    lateralOffset: 0,
    finishTime: null,
    retired: false,
    inPit: false,
  };
}

export function makeRaceState(trackId: string, trackLength: number, totalLaps: number): RaceState {
  return {
    phase: 'idle',
    currentLap: 1,
    totalLaps,
    raceTime: 0,
    weather: 'DRY',
    trackId,
    trackLength,
    cars: new Map(),
    selectedDriverId: null,
  };
}
