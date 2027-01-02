import type { CarSpecification } from './CarSpecification';
import type { Levels } from '../garage/economy';

/**
 * Zespół — encja statyczna.
 *
 * `color` jest kolorem kropki bolidu na mapie (kontrast na ciemnym tle).
 * `accentColor` wspiera UI (paski, ramki, wykresy).
 */
export interface Team {
  id: string;
  name: string;
  /** Kolor główny — kropka bolidu i akcent w UI. */
  color: string;
  /** Kolor drugoplanowy — obryw / wariant / tło panelu. */
  accentColor: string;
  /** Identyfikatory kierowców przypisanych do zespołu (2 na zespół). */
  driverIds: [string, string];
  /** Bazowe poziomy garażu (1–10) przed ulepszeniami. */
  garageLevels: Levels;
  /** Specyf. bolidu — dziedziczona z `DEFAULT_CAR_SPEC` jeśli brak. */
  car: CarSpecification;
  /** Kraj / siedziba — prezentacja. */
  country: string;
  /** Nazwa konstruktora w timingach (np. `MERCEDES`, `FERRARI`). */
  constructor: string;
}

export function teamDisplayName(team: Team): string {
  return team.name;
}