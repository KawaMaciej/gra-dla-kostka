/**
 * GameState — typy opisujące mutowalny stan wyścigu w czasie rzeczywistym.
 *
 * Zasada: GameState NIE zawiera logiki — tylko dane.
 * Game, GameLoop i fizyka go mutują; UI i renderer tylko go czytają.
 *
 * ETAP 2: CarState zawiera stan dynamiki (model rowerowy) — prędkości, kąt
 * ustawienia, sterowanie i odchylenie od osi toru liczone przez fizykę.
 * ETAP 3: timing (okrążenia, sektory, rekordy) i klasyfikacja.
 */

import { Vector2 } from '../utils/Vector2';
import { makeVehicleState, type VehicleState } from '../physics/VehicleDynamics';
import { STARTING_COMPOUND, type TyreCompound } from '../physics/Tyres';
import { FUEL_CAPACITY_KG } from '../config/settings';

// ── Fazy wyścigu ─────────────────────────────────────────────────────────────

export type RacePhase =
  | 'idle'       // przed startem
  | 'formation'  // lap formacyjny / grid
  | 'racing'     // wyścig trwa
  | 'safety_car' // samochód bezpieczeństwa
  | 'finished';  // wyścig zakończony

/**
 * Faza pit stopu (ETAP 5): none → toBox (jazda po pit lane do boksu) → stopping (postój)
 * → exiting (jazda po pit lane do wyjścia) → done (z powrotem na torze).
 */
export type PitPhase = 'none' | 'toBox' | 'stopping' | 'exiting' | 'done';
/** Pas pit lane (ETAP 7-a): szybki (przejazd, kolejka wyprzedzania) albo roboczy (boksy). */
export type PitLane = 'fast' | 'work';
/** Rodzaj naprawy w bieżącym postoju. */
export type PitRepair = 'standard' | 'long';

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

  /** Stan dynamiki (model rowerowy): prędkości, kąt ustawienia, skręt. */
  vehicle: VehicleState;
  /** Prędkość bolidu (m/s) — moduł wektora prędkości. */
  speed: number;
  /** Prędkość docelowa z profilu toru (m/s). */
  targetSpeed: number;
  /** Gaz 0..1 i hamulec 0..1 — wyjście sterowania kierowcy. */
  throttle: number;
  brake: number;
  /** Czy bolid jest poza asfaltem. */
  offTrack: boolean;

  // Klasyfikacja
  position_rank: number;

  // Timing
  /** Czas startu bieżącego okrążenia (czas symulacji, s). */
  lapStartTime: number;
  /** Czas bieżącego okrążenia (s, aktualizowany co tick). */
  currentLapTime: number;
  /** Najlepszy czas okrążenia (s). */
  bestLapTime: number;
  /** Czasy sektorów bieżącego (ostatnio ukończonego) okrążenia [s1, s2, s3]. */
  sectorTimes: number[];
  /** Najlepsze czasy tego kierowcy w każdym sektorze (Infinity = jeszcze brak). */
  bestSectorTimes: number[];
  /** Czas wejścia w bieżący sektor (czas symulacji, s). */
  sectorStartTime: number;
  /** Indeks bieżącego sektora (0, 1, 2). */
  currentSector: number;

  // Opony i pit stopy (ETAP 5)
  /** Aktualna mieszanka. */
  tyreCompound: TyreCompound;
  /** Mieszanka, którą bolid założy w następnym pit stopie. */
  nextCompound: TyreCompound;
  /** Faza pit stopu. */
  pitPhase: PitPhase;
  /** Zaplanowany pit stop: po ukończeniu tylu okrążeń bolid zjeżdża (0 = bez pit stopu). */
  pitStopAfterLap: number;
  /** Pozostały czas postoju w boksie (s). */
  pitStopTimer: number;
  /** Dystans na linii pit lane środka boksu tego zespołu (m, skala PIT LANE — jak pitS). */
  pitBoxS: number;
  /** Pas pit lane, na którym jedzie bolid (ETAP 7-a). */
  pitLane: PitLane;
  /** Ostatni dystans na linii pit lane (m, skala pit lane) — do kolejki i zmiany pasa. */
  pitS: number;
  /** Czy bolid zajął box inny niż przydzielony na starcie (ETAP 7-b). */
  pitBoxReassigned: boolean;
  /** Czy bolid po serwisie dostał zgodę na wyjazd z boksu (pas szybki wolny). */
  pitReleased: boolean;
  /** Rodzaj naprawy w bieżącym/ostatnim postoju. */
  pitRepair: PitRepair;
  /** Liczba wykonanych pit stopów. */
  pitStops: number;
  /** Łączny czas postoju w boksie (s). */
  pitStopTime: number;

  // Stan techniczny
  /** Zużycie opon 0..1 (0 = nowe). */
  tireWear: number;
  /** Temperatura opon (°C). */
  tireTemp: number;
  /** Paliwo (kg, spada z prędkością). */
  fuel: number;
  /** Stan techniczny 0..1 (1 = idealny). */
  techCondition: number;

  /** Odchylenie boczne od osi toru (m); dodatnie = w lewo od kierunku jazdy. */
  lateralOffset: number;
  /** Czas przekroczenia mety (s); null = jeszcze jedzie. */
  finishTime: number | null;

  // Stan
  retired: boolean;
  inPit: boolean;
}

/** Rekord czasu wraz z kierowcą, który go osiągnął. */
export interface TimingRecord {
  driverId: string;
  time: number;
}

/** Rekordy wyścigu (fioletowe czasy). Sektory indeksowane jak `sectorTimes`. */
export interface RaceRecords {
  fastestLap: TimingRecord | null;
  fastestSectors: (TimingRecord | null)[];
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
  /** Warunki pogodowe (faza 2A: zmieniają się w trakcie wyścigu). */
  weather: 'DRY' | 'WET' | 'MIXED';
  /** Wilgoć toru 0..1 (0 = suchy). */
  trackWetness: number;
  /** Czy samochód bezpieczeństwa prowadzi stawkę (faza 2A). */
  safetyCar: boolean;
  /** Id toru. */
  trackId: string;
  /** Długość toru (m). */
  trackLength: number;
  /** Stany bolidów — jeden per kierowca. */
  cars: Map<string, CarState>;
  /** Rekordy wyścigu: najszybsze okrążenie i najszybsze sektory (wszyscy kierowcy). */
  records: RaceRecords;
  /** Id wybranego kierowcy. */
  selectedDriverId: string | null;
}

// ── Fabryki ───────────────────────────────────────────────────────────────────

export function makeCarState(driverId: string, sectorCount = 3): CarState {
  return {
    driverId,
    trackDistance: 0,
    lapsCompleted: 0,
    totalDistance: 0,
    position: new Vector2(0, 0),
    prevPosition: new Vector2(0, 0),
    heading: 0,
    vehicle: makeVehicleState(0, 0, 0),
    speed: 0,
    targetSpeed: 0,
    throttle: 0,
    brake: 0,
    offTrack: false,
    position_rank: 0,
    lapStartTime: 0,
    currentLapTime: 0,
    bestLapTime: Infinity,
    sectorTimes: new Array(sectorCount).fill(0),
    bestSectorTimes: new Array(sectorCount).fill(Infinity),
    sectorStartTime: 0,
    currentSector: 0,
    tireWear: 0,
    tireTemp: 80,
    fuel: FUEL_CAPACITY_KG,
    techCondition: 1,
    tyreCompound: STARTING_COMPOUND,
    nextCompound: STARTING_COMPOUND,
    pitPhase: 'none',
    pitStopAfterLap: 0,
    pitStopTimer: 0,
    pitLane: 'fast',
    pitS: 0,
    pitBoxReassigned: false,
    pitReleased: false,
    pitBoxS: 0,
    pitRepair: 'standard',
    pitStops: 0,
    pitStopTime: 0,
    lateralOffset: 0,
    finishTime: null,
    retired: false,
    inPit: false,
  };
}

export function makeRaceState(
  trackId: string,
  trackLength: number,
  totalLaps: number,
  sectorCount = 3,
): RaceState {
  return {
    phase: 'idle',
    currentLap: 1,
    totalLaps,
    raceTime: 0,
    weather: 'DRY',
    trackWetness: 0,
    safetyCar: false,
    trackId,
    trackLength,
    cars: new Map(),
    records: { fastestLap: null, fastestSectors: new Array(sectorCount).fill(null) },
    selectedDriverId: null,
  };
}
