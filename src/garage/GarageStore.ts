/**
 * Garaż — edycja statystyk bolidów (każdy kierowca ma własny bolid).
 *
 * Domyślna specyfikacja = baza zespołu + indywidualna budowa (`carBuildFor`).
 * Zmiany zapisują się w `localStorage` tej przeglądarki i obowiązują od następnego wyścigu.
 * Brak dostępu do `localStorage` (np. prywatne okno) nie blokuje gry — zmiany żyją wtedy w pamięci.
 */

import type { CarSpecification } from '../teams/CarSpecification';
import { carBuildFor, sanitizeCarSpec } from '../teams/CarSpecification';
import type { Team } from '../teams/Team';
import type { Driver } from '../drivers/Driver';

export interface StatField {
  key: keyof CarSpecification;
  label: string;
  unit: string;
  /** Zakresy i krok w jednostkach zapisu (SI). */
  min: number;
  max: number;
  step: number;
  /** Mnożnik do wyświetlania (np. 0,001: W → kW). Wpisana wartość dzielona przez niego. */
  scale?: number;
}

/**
 * Uproszczona edycja bolidu: tylko trzy statystyki, zrozumiałe bez znajomości techniki.
 * Pozostałe parametry zespołu nie są edytowalne w garażu.
 */
export const STAT_FIELDS: StatField[] = [
  { key: 'power', label: 'Moc silnika', unit: 'kW', min: 300_000, max: 800_000, step: 1000, scale: 0.001 },
  { key: 'downforceCoefficient', label: 'Docisk (większy = lepsza przyczepność w zakrętach)', unit: '', min: 1, max: 4, step: 0.01 },
  { key: 'brakeForceMax', label: 'Siła hamowania (większa = krótsze hamowanie)', unit: 'kN', min: 20_000, max: 60_000, step: 500, scale: 0.001 },
];

const STORAGE_KEY = 'f1manager.garage.v1';
type Overrides = Record<string, Partial<CarSpecification>>;

export class GarageStore {
  private overrides: Overrides;
  private rev = 0;

  constructor() {
    this.overrides = this.read();
  }

  /** Rośnie przy każdej zmianie — wyścig sprawdza, czy ma przebudować bolidy. */
  get revision(): number {
    return this.rev;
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
  save(driverId: string, spec: CarSpecification): void {
    // Zapisujemy tylko edytowane pola; reszta pochodzi z bazowej budowy (zmiany balansu nadal działają).
    const clean: Partial<CarSpecification> = {};
    const record = clean as Record<string, unknown>;
    for (const f of STAT_FIELDS) {
      const raw = Number(spec[f.key]);
      record[f.key] = Number.isFinite(raw) ? Math.min(f.max, Math.max(f.min, raw)) : spec[f.key];
    }
    this.overrides[driverId] = clean;
    this.write();
    this.rev++;
  }

  /** Przywraca domyślną budowę kierowcy. */
  reset(driverId: string): void {
    delete this.overrides[driverId];
    this.write();
    this.rev++;
  }

  private read(): Overrides {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Overrides) : {};
    } catch {
      return {};
    }
  }

  private write(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.overrides));
    } catch {
      // Brak localStorage — zmiany zostają w pamięci do odświeżenia strony.
    }
  }
}

/** Jedyna instancja garażu w aplikacji. */
export const garage = new GarageStore();
