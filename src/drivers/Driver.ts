import type { DriverAttributes } from './DriverAttributes';

/**
 * Kierowca — encja statyczna (profil).
 *
 * Stan bolidu przypisanego do kierowcy trzyma `CarState` w `src/physics`,
 * a `Driver` opisuje tylko abilities oraz metadane.
 */
export interface Driver {
  id: string;
  firstName: string;
  lastName: string;
  /** Numer na bolidzie i w kropce renderowanej na mapie. */
  number: number;
  /** Skrót używany w klasyfikacji i panelach (np. `VER`, `NOR`). */
  abbrev: string;
  /** Identyfikator zespołu (klucz do `Team.id`). */
  teamId: string;
  /** Kraj (ISO 3166-1 alpha-2) — prezentacja. */
  country: string;
  attributes: DriverAttributes;
  /** Wiek w latach — prezentacja / future scoring. */
  age: number;
}

export function driverFullName(d: Driver): string {
  return `${d.firstName} ${d.lastName}`;
}

/** Skrót nazwiska do wyświetlenia w kropce / liście. */
export function driverShortName(d: Driver): string {
  return d.abbrev;
}