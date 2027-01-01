/**
 * Mieszanki opon (ETAP 5, projekt.md §5.5).
 *
 * Trzy demonstracyjne mieszanki. Każda ma inną przyczepność bazową, inne optimum
 * temperaturowe i okno, oraz inną szybkość degradacji (zużycia).
 *
 *  - SOFT:   najwięcej przyczepności, najszybciej się zużywa, wąskie okno temperatur,
 *  - MEDIUM: kompromis, referencja (mnożniki = 1),
 *  - HARD:   najmniej przyczepności, wolno się zużywa, wyższe optimum (trudniej rozgrzać).
 *
 * Zużycie powyżej `cliffWear` („klif”) dodatkowo obniża przyczepność.
 */

export type TyreCompound = 'SOFT' | 'MEDIUM' | 'HARD' | 'INTER' | 'WET';

export interface CompoundSpec {
  /** Etykieta w UI. */
  label: string;
  /** Kolor w UI (zgodny z konwencją: czerwony / żółty / biały). */
  color: string;
  /** Mnożnik przyczepności bazowej. */
  gripMul: number;
  /** Optymalna temperatura (°C). */
  optTemp: number;
  /** Połowa szerokości okna temperatur (°C) — poza nim przyczepność spada. */
  tempWindow: number;
  /** Mnożnik degradacji (zużycie na metr = TIRE_WEAR_PER_METER × wearMul). */
  wearMul: number;
  /** Zużycie (0..1), od którego zaczyna się „klif” przyczepności. */
  cliffWear: number;
  /** Mnożnik przyczepności na suchym torze (opony przejściowe/deszczowe są słabsze na sucho). */
  dryGripMul: number;
  /** Mnożnik przyczepności na w pełni mokrym torze (przed korektą umiejętności kierowcy). */
  wetGripMul: number;
}

export const TYRE_COMPOUNDS: Record<TyreCompound, CompoundSpec> = {
  SOFT:   { label: 'SOFT',   color: '#ff3b3b', gripMul: 1.04, optTemp: 94, tempWindow: 20, wearMul: 1.8, cliffWear: 0.55, dryGripMul: 1, wetGripMul: 0.6 },
  MEDIUM: { label: 'MEDIUM', color: '#ffd23f', gripMul: 1.00, optTemp: 90, tempWindow: 30, wearMul: 1.0, cliffWear: 0.70, dryGripMul: 1, wetGripMul: 0.6 },
  HARD:   { label: 'HARD',   color: '#e8e8e8', gripMul: 0.96, optTemp: 100, tempWindow: 36, wearMul: 0.6, cliffWear: 0.80, dryGripMul: 1, wetGripMul: 0.55 },
  INTER:  { label: 'INTER',  color: '#3ddc84', gripMul: 1.00, optTemp: 70, tempWindow: 25, wearMul: 1.3, cliffWear: 0.75, dryGripMul: 0.85, wetGripMul: 0.9 },
  WET:    { label: 'WET',    color: '#3b9bff', gripMul: 1.00, optTemp: 65, tempWindow: 25, wearMul: 1.5, cliffWear: 0.80, dryGripMul: 0.7, wetGripMul: 1.0 },
};

/** Mieszanka startowa wszystkich bolidów. */
export const STARTING_COMPOUND: TyreCompound = 'MEDIUM';

/**
 * Korekta przyczepności za warunki (faza 2A). `wetness` 0 = suchy tor, 1 = w pełni mokry.
 * Między tymi punktami mnożnik jest liniowy. Umiejętność jazdy na mokrym (0..1) podnosi
 * przyczepność na mokrym torze o ±4 %.
 */
export function weatherGripFactor(compound: TyreCompound, wetness: number, wetSkill: number): number {
  const c = TYRE_COMPOUNDS[compound];
  const w = Math.min(1, Math.max(0, wetness));
  const wet = c.wetGripMul * (1 + 0.08 * (Math.min(1, Math.max(0, wetSkill)) - 0.5));
  return c.dryGripMul + (wet - c.dryGripMul) * w;
}
