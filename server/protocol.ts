/**
 * Kontrakt wiadomości serwer ↔ klient (JSON). Współdzielony typami przez serwer i klienta.
 */

export type RacePhaseName = 'idle' | 'formation' | 'racing' | 'safety_car' | 'finished';

/** Jeden bolid w snapshocie. Skrócone nazwy, bo snapshot idzie ~10 razy na sekundę do każdego gracza. */
export interface CarSnapshot {
  /** id kierowcy */
  id: string;
  /** pozycja w świecie (m) */
  x: number;
  y: number;
  /** kąt (rad) */
  h: number;
  /** prędkość (m/s) */
  v: number;
  /** pozycja w klasyfikacji (1 = lider) */
  rank: number;
  /** ukończone okrążenia */
  lap: number;
  /** całkowity dystans (m) */
  dist: number;
  /** mieszanka */
  tc: string;
  /** faza pit stopu */
  pit: string;
  /** wycofany (DNF) */
  ret: boolean;
  /** czas mety (s) albo null */
  fin: number | null;
  /** na pit lane */
  inPit: boolean;
  /** poza asfaltem */
  off: boolean;
  /** odchylenie od osi toru (m, dodatnie = w lewo) */
  lo: number;
  /** przyspieszenie boczne (g) */
  g: number;
  /** zużycie opon 0..1 */
  tw: number;
  /** temperatura opon (°C) */
  tt: number;
  /** paliwo (kg) */
  fuel: number;
  /** stan techniczny 0..1 */
  tech: number;
  /** czas bieżącego okrążenia (s) */
  lt: number;
  /** najlepsze okrążenie (s) albo null */
  bl: number | null;
  /** czasy sektorów ostatniego okrążenia (s); 0 = brak */
  st: number[];
  /** najlepsze czasy sektorów tego kierowcy (s) albo null */
  bst: (number | null)[];
  /** wykonane pit stopy */
  ps: number;
  /** pozostały czas postoju (s) */
  pst: number;
  /** rodzaj naprawy: standard / long */
  pr: string;
  /** zaplanowany pit stop po tym okrążeniu (0 = brak) */
  pa: number;
}

export interface RaceSnapshot {
  /** czas wyścigu (s symulacji) */
  t: number;
  phase: RacePhaseName;
  lap: number;
  totalLaps: number;
  weather: 'DRY' | 'WET' | 'MIXED';
  /** wilgoć toru 0..1 */
  wet: number;
  sc: boolean;
  /** najszybsze czasy sektorów wyścigu (s) albo null */
  fs: (number | null)[];
  cars: CarSnapshot[];
}

export interface RaceResult {
  order: string[];
  dnf: string[];
}

export type RaceStatus = 'idle' | 'running' | 'finished';

/** Przypisanie wyścigu do rundy sezonu (null = wyścig poza sezonem). */
export interface SeasonRef {
  seasonId: number;
  round: number;
}

/** Dozwolone tempa wyścigu (0 = pauza). */
export const RACE_SPEEDS = [0, 1, 2, 4, 8] as const;
export type RaceSpeed = (typeof RACE_SPEEDS)[number];

/** Wiadomości od serwera do klienta. */
export type ServerMessage =
  | {
      type: 'state';
      status: RaceStatus;
      raceId: string | null;
      trackId: string | null;
      startedBy: string | null;
      speed: number;
      snap: RaceSnapshot | null;
      result: RaceResult | null;
    }
  | { type: 'raceStarted'; raceId: string; trackId: string; startedBy: string; speed: number }
  | { type: 'speed'; raceId: string; speed: number }
  | { type: 'snapshot'; raceId: string; snap: RaceSnapshot }
  | { type: 'finished'; raceId: string; snap: RaceSnapshot; result: RaceResult }
  | { type: 'raceError'; raceId: string; message: string }
  | { type: 'seasonUpdated' }
  | { type: 'pong' }
  | { type: 'error'; message: string };

/** Wiadomości od klienta do serwera. Wszystko inne jest ignorowane. */
export type ClientMessage = { type: 'hello' } | { type: 'ping' };

/** Wiadomości z workera wyścigu do hubu (wewnętrzne). */
export type WorkerMessage =
  | { type: 'snapshot'; snap: RaceSnapshot }
  | { type: 'finished'; snap: RaceSnapshot; result: RaceResult };

/** Polecenia hubu do workera (wewnętrzne). */
export type WorkerCommand = { type: 'speed'; speed: number } | { type: 'safetyCar'; deploy: boolean };

// ── Sezon ────────────────────────────────────────────────────────────────

export interface SeasonRoundView {
  round: number;
  trackId: string;
  status: 'done' | 'next' | 'pending';
  /** Kolejność mety (id kierowców); tylko dla rund rozegranych. */
  order: string[];
  dnf: string[];
}

export interface SeasonStandingView {
  driverId: string;
  points: number;
  wins: number;
}

export interface TeamStandingView {
  teamId: string;
  /** Suma punktów kierowców zespołu. */
  points: number;
  wins: number;
}

/** Widok sezonu dla klientów (punkty liczone na serwerze). */
export interface SeasonView {
  season: { id: number; name: string; status: 'active' | 'finished'; total: number; done: number } | null;
  rounds: SeasonRoundView[];
  standings: SeasonStandingView[];
  teamStandings: TeamStandingView[];
  /** Czy można teraz wystartować kolejną rundę (sezon aktywny, brak wyścigu w toku). */
  canStartRound: boolean;
}
