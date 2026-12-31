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

/** Edytowalne statystyki bolidu wraz z zakresami (zakresy chronią balans przed wartościami z kosmosu). */
export const STAT_FIELDS: StatField[] = [
  { key: 'mass', label: 'Masa', unit: 'kg', min: 600, max: 1000, step: 1 },
  { key: 'power', label: 'Moc', unit: 'kW', min: 300_000, max: 800_000, step: 1000, scale: 0.001 },
  { key: 'torque', label: 'Moment obrotowy', unit: 'N·m', min: 300, max: 700, step: 1 },
  { key: 'dragCoefficient', label: 'Opór (Cd·A)', unit: 'm²', min: 0.4, max: 1.2, step: 0.01 },
  { key: 'downforceCoefficient', label: 'Docisk (Cl·A)', unit: 'm²', min: 1, max: 4, step: 0.01 },
  { key: 'rollingResistance', label: 'Opór toczenia', unit: '', min: 0.005, max: 0.03, step: 0.001 },
  { key: 'brakeForceMax', label: 'Siła hamowania', unit: 'kN', min: 20_000, max: 60_000, step: 500, scale: 0.001 },
  { key: 'brakeTorqueBias', label: 'Hamulce — przód', unit: '0–1', min: 0.4, max: 0.8, step: 0.01 },
  { key: 'baseGrip', label: 'Przyczepność (μ)', unit: '', min: 0.9, max: 1.8, step: 0.01 },
  { key: 'coolingEfficiency', label: 'Chłodzenie', unit: '', min: 0.5, max: 1.2, step: 0.01 },
  { key: 'wheelbase', label: 'Rozstaw osi', unit: 'm', min: 3.2, max: 3.8, step: 0.01 },
  { key: 'wheelRadius', label: 'Promień koła', unit: 'm', min: 0.3, max: 0.36, step: 0.001 },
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

  /** Zapisuje edycję kierowcy; wartości są przycinane do zakresów `STAT_FIELDS`. */
  save(driverId: string, spec: CarSpecification): void {
    const clean: Partial<CarSpecification> = {};
    const record = clean as Record<string, unknown>;
    for (const f of STAT_FIELDS) {
      const raw = Number(spec[f.key]);
      record[f.key] = Number.isFinite(raw) ? Math.min(f.max, Math.max(f.min, raw)) : spec[f.key];
    }
    clean.aeroConfig = spec.aeroConfig;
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
