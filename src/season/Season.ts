/**
 * Sezon (ETAP 7-a): kalendarz rund, punktacja po każdym wyścigu i tabela kierowców.
 *
 * Moduł jest czysty — nie zna UI ani fizyki. Dane wejściowe to wynik wyścigu
 * (`Game.raceResult()`: kolejność mety + DNF), wynik to stan sezonu. Punkty przyznawane są
 * tylko za ukończenie wyścigu; bolid wycofany (DNF) nie dostaje punktów.
 */

/** Punktacja: miejsca 1–10 (25, 18, 15, 12, 10, 8, 6, 4, 2, 1); dalej 0. */
export const POINTS_TABLE: readonly number[] = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

/**
 * Kalendarz sezonu: każdy tor z listy torów dokładnie raz, w kolejności tej listy.
 * Liczba rund = liczba torów, więc dodanie toru wydłuża sezon automatycznie.
 * Zwraca indeksy do `TRACK_SVG_SOURCES`.
 */
export function buildCalendar(trackCount: number): number[] {
  if (!Number.isInteger(trackCount) || trackCount < 1) throw new Error(`Nieprawidłowa liczba torów: ${trackCount}`);
  return Array.from({ length: trackCount }, (_, i) => i);
}

/** Punkty za miejsce (1 = zwycięstwo). Miejsca poza tabelą i brak ukończenia — 0. */
export function pointsFor(position: number): number {
  if (!Number.isInteger(position) || position < 1) throw new Error(`Nieprawidłowe miejsce: ${position}`);
  return POINTS_TABLE[position - 1] ?? 0;
}

/** Wynik jednej rundy: ukończeni + wycofani (DNF) — razem pokrywają wszystkich kierowców. */
export interface RaceResult {
  /** Numer rundy, od 1. */
  round: number;
  /** Indeks toru w kalendarzu. */
  trackIndex: number;
  /** Kierowcy, którzy ukończyli wyścig, w kolejności mety. */
  order: string[];
  /** Kierowcy wycofani (DNF, ETAP 10) — bez punktów. */
  dnf: string[];
}

/** Wiersz tabeli sezonu. */
export interface StandingRow {
  driverId: string;
  points: number;
  wins: number;
  podiums: number;
  /** Miejsce w każdej rundzie; null, gdy kierowca nie ukończył wyścigu. */
  positions: (number | null)[];
  /** Najlepsze miejsce w sezonie; null, gdy brak ukończonego wyścigu. */
  bestFinish: number | null;
}

export class Season {
  private results: RaceResult[] = [];
  private readonly drivers: Set<string>;

  /**
   * @param calendar indeksy torów w kolejności rund
   * @param driverIds identyfikatory wszystkich kierowców sezonu
   */
  constructor(readonly calendar: readonly number[], driverIds: readonly string[]) {
    if (calendar.length === 0) throw new Error('Sezon bez rund');
    this.drivers = new Set(driverIds);
    if (this.drivers.size !== driverIds.length) throw new Error('Powtórzeni kierowcy w sezonie');
  }

  /** Liczba rund w kalendarzu. */
  get roundCount(): number {
    return this.calendar.length;
  }

  /** Liczba rozegranych rund. */
  get completedRounds(): number {
    return this.results.length;
  }

  /** Czy wszystkie rundy są rozegrane. */
  get isComplete(): boolean {
    return this.results.length >= this.calendar.length;
  }

  /** Indeks toru następnej rundy; null, gdy sezon zakończony. */
  get nextTrackIndex(): number | null {
    return this.isComplete ? null : this.calendar[this.results.length];
  }

  /** Wyniki rozegranych rund w kolejności. */
  get history(): readonly RaceResult[] {
    return this.results;
  }

  /**
   * Zapisuje wynik następnej rundy. `order` to kolejność na mecie, `dnf` kierowcy wycofani
   * (ETAP 10). Obie listy razem muszą pokrywać dokładnie raz wszystkich kierowców — wynik
   * niekompletny (np. niedokończony wyścig) jest błędem danych i zostaje odrzucony.
   */
  recordRace(order: readonly string[], dnf: readonly string[] = []): RaceResult {
    if (this.isComplete) throw new Error('Sezon jest już zakończony');
    const seen = new Set<string>();
    for (const id of [...order, ...dnf]) {
      if (!this.drivers.has(id)) throw new Error(`Nieznany kierowca w wyniku: ${id}`);
      if (seen.has(id)) throw new Error(`Kierowca ${id} występuje dwa razy`);
      seen.add(id);
    }
    if (seen.size !== this.drivers.size) {
      throw new Error(`Wynik niekompletny: brakuje ${this.drivers.size - seen.size} kierowców`);
    }
    const result: RaceResult = {
      round: this.results.length + 1,
      trackIndex: this.calendar[this.results.length],
      order: [...order],
      dnf: [...dnf],
    };
    this.results.push(result);
    return result;
  }

  /**
   * Tabela sezonu: punkty malejąco, potem więcej zwycięstw, potem lepsze najlepsze miejsce,
   * na końcu identyfikator (stabilna kolejność przy remisie).
   */
  standings(): StandingRow[] {
    const rows = new Map<string, StandingRow>();
    for (const id of this.drivers) {
      rows.set(id, { driverId: id, points: 0, wins: 0, podiums: 0, positions: [], bestFinish: null });
    }
    for (const race of this.results) {
      const pos = new Map(race.order.map((id, i) => [id, i + 1]));
      for (const row of rows.values()) {
        const p = pos.get(row.driverId) ?? null;
        row.positions.push(p);
        if (p === null) continue;
        row.points += pointsFor(p);
        if (p === 1) row.wins += 1;
        if (p <= 3) row.podiums += 1;
        row.bestFinish = row.bestFinish === null ? p : Math.min(row.bestFinish, p);
      }
    }
    return [...rows.values()].sort((a, b) =>
      b.points - a.points
      || b.wins - a.wins
      || (a.bestFinish ?? Infinity) - (b.bestFinish ?? Infinity)
      || a.driverId.localeCompare(b.driverId),
    );
  }
}
