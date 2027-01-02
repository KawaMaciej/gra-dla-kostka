/**
 * Garaż — edycja statystyk bolidów (każdy kierowca ma własny bolid).
 *
 * Domyślna specyfikacja = baza zespołu + indywidualna budowa (`carBuildFor`).
 * Edycje są na serwerze (wspólne dla wszystkich graczy): `load()` pobiera je po zalogowaniu,
 * `save`/`reset` aktualizują stan lokalnie od razu i wysyłają zmianę w tle.
 * Serwer jest źródłem prawdy — po błędzie zapisu stan jest pobierany ponownie.
 */

import type { CarSpecification } from '../teams/CarSpecification';
import { carBuildFor, sanitizeCarSpec } from '../teams/CarSpecification';
import type { Team } from '../teams/Team';
import type { Driver } from '../drivers/Driver';
import { STAT_FIELDS } from './statFields';

export type { StatField } from './statFields';
export { STAT_FIELDS } from './statFields';

type Overrides = Record<string, Partial<CarSpecification>>;

export class GarageStore {
  private overrides: Overrides = {};
  private rev = 0;
  /** Ostatni błąd zapisu (komunikat dla gracza) albo null. */
  lastError: string | null = null;

  /** Rośnie przy każdej zmianie — wyścig sprawdza, czy ma przebudować bolidy. */
  get revision(): number {
    return this.rev;
  }

  /** Pobiera edycje z serwera. Zwraca false, gdy serwer niedostępny albo brak sesji. */
  async load(): Promise<boolean> {
    try {
      const res = await fetch('/api/garage', { credentials: 'same-origin' });
      if (!res.ok) return false;
      const body = (await res.json()) as { overrides: Overrides };
      this.overrides = body.overrides ?? {};
      this.rev++;
      return true;
    } catch {
      return false;
    }
  }

  hasOverride(driverId: string): boolean {
    return driverId in this.overrides;
  }

  /** Specyfikacja bolidu kierowcy: zapisana edycja albo domyślna budowa zespołu. */
  specFor(team: Team, driverId: string): CarSpecification {
    const base = carBuildFor(team.car, driverId);
    const o = this.overrides[driverId];
    return o ? sanitizeCarSpec({ ...base, ...o }) : base;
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

  /** Zapisuje edycję kierowcy (tylko pola z `STAT_FIELDS`), przycinane do zakresów. */
  save(driverId: string, spec: CarSpecification): Promise<boolean> {
    // Zapisujemy tylko edytowane pola; reszta pochodzi z bazowej budowy (zmiany balansu nadal działają).
    const clean: Partial<CarSpecification> = {};
    const record = clean as Record<string, unknown>;
    for (const f of STAT_FIELDS) {
      const raw = Number(spec[f.key]);
      record[f.key] = Number.isFinite(raw) ? Math.min(f.max, Math.max(f.min, raw)) : spec[f.key];
    }
    this.overrides[driverId] = clean;
    this.rev++;
    return this.send(driverId, 'PUT', clean);
  }

  /** Przywraca domyślną budowę kierowcy. */
  reset(driverId: string): Promise<boolean> {
    delete this.overrides[driverId];
    this.rev++;
    return this.send(driverId, 'DELETE');
  }

  /**
   * Wysyła zmianę. Zwraca true, gdy serwer ją przyjął. Po błędzie pobiera stan z serwera
   * (odrzucona zmiana znika lokalnie) i zwraca false z komunikatem w `lastError`.
   */
  private async send(driverId: string, method: 'PUT' | 'DELETE', body?: Partial<CarSpecification>): Promise<boolean> {
    this.lastError = null;
    try {
      const res = await fetch(`/api/garage/${encodeURIComponent(driverId)}`, {
        method,
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.ok) return true;
      const detail = ((await res.json().catch(() => null)) as { error?: string } | null)?.error;
      this.lastError = detail ?? `Serwer odrzucił zmianę (kod ${res.status}).`;
    } catch {
      this.lastError = 'Brak połączenia z serwerem — zmiana nie została zapisana.';
    }
    console.warn('[garaż]', this.lastError);
    await this.load();
    return false;
  }
}

/** Jedyna instancja garażu w aplikacji. */
export const garage = new GarageStore();
