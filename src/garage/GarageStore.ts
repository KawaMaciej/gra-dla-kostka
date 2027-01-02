/**
 * Garaż — poziomy bolidów (1–10) i finanse zespołów.
 *
 * Bolid = baza zespołu (`Team.garageLevels`) + ewentualne zapisane poziomy gracza.
 * Dane są na serwerze (wspólne dla wszystkich graczy): `load()` pobiera poziomy i finanse,
 * `save()` wysyła zatwierdzone zmiany. Serwer jest źródłem prawdy — po każdej zmianie
 * stan jest pobierany ponownie, więc saldo i poziomy zawsze zgadzają się z bazą.
 */

import type { CarSpecification } from '../teams/CarSpecification';
import { carBuildFor, sanitizeCarSpec } from '../teams/CarSpecification';
import type { Team } from '../teams/Team';
import type { Driver } from '../drivers/Driver';
import { levelsToSpec, type Levels, type TeamFinanceView } from './economy';

export class GarageStore {
  private levels: Record<string, Levels> = {};
  private finance: Record<string, TeamFinanceView> = {};
  private rev = 0;
  /** Ostatni błąd zapisu (komunikat dla gracza) albo null. */
  lastError: string | null = null;

  /** Rośnie przy każdej zmianie — wyścig sprawdza, czy ma przebudować bolidy. */
  get revision(): number {
    return this.rev;
  }

  /** Pobiera poziomy i finanse z serwera. Zwraca false, gdy serwer niedostępny albo brak sesji. */
  async load(): Promise<boolean> {
    try {
      const res = await fetch('/api/garage', { credentials: 'same-origin' });
      if (!res.ok) return false;
      const body = (await res.json()) as { levels: Record<string, Levels>; finance: Record<string, TeamFinanceView> };
      this.levels = body.levels ?? {};
      this.finance = body.finance ?? {};
      this.rev++;
      return true;
    } catch {
      return false;
    }
  }

  /** Czy kierowca ma zapisane poziomy różne od bazy zespołu (powrót do bazy kasuje wpis). */
  isModified(driverId: string): boolean {
    return driverId in this.levels;
  }

  /** Poziomy obowiązujące kierowcę: zapisane albo bazowe zespołu. */
  levelsFor(team: Team, driverId: string): Levels {
    return this.levels[driverId] ?? { ...team.garageLevels };
  }

  /** Finanse zespołu (saldo, sumy, ostatnie wpisy) albo undefined przed pierwszym wczytaniem. */
  financeFor(teamId: string): TeamFinanceView | undefined {
    return this.finance[teamId];
  }

  /** Specyfikacja bolidu kierowcy: baza zespołu z rozrzutem + poziomy garażu. */
  specFor(team: Team, driverId: string): CarSpecification {
    const base = carBuildFor(team.car, driverId);
    return sanitizeCarSpec({ ...base, ...levelsToSpec(this.levelsFor(team, driverId)) });
  }

  /** Mapa id kierowcy → specyfikacja bolidu (dla `Game`). */
  specMap(teams: Team[], drivers: Driver[]): Map<string, CarSpecification> {
    const teamById = new Map(teams.map((t) => [t.id, t]));
    const out = new Map<string, CarSpecification>();
    for (const d of drivers) {
      const team = teamById.get(d.teamId);
      if (team) out.set(d.id, this.specFor(team, d.id));
    }
    return out;
  }

  /**
   * Zatwierdza poziomy kierowcy. Zwraca true, gdy serwer przyjął zmianę (koszt pobrany z budżetu).
   * Po błędzie (np. za mało środków) komunikat jest w `lastError`, a stan zostaje odświeżony.
   */
  async save(driverId: string, levels: Levels): Promise<boolean> {
    this.lastError = null;
    try {
      const res = await fetch(`/api/garage/${encodeURIComponent(driverId)}`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(levels),
      });
      if (!res.ok) {
        const detail = ((await res.json().catch(() => null)) as { error?: string } | null)?.error;
        this.lastError = detail ?? `Serwer odrzucił zmianę (kod ${res.status}).`;
      }
    } catch {
      this.lastError = 'Brak połączenia z serwerem — zmiana nie została zapisana.';
    }
    if (this.lastError) console.warn('[garaż]', this.lastError);
    await this.load();
    return this.lastError === null;
  }
}

/** Jedyna instancja garażu w aplikacji. */
export const garage = new GarageStore();
