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

export type TyreCompound = 'SOFT' | 'MEDIUM' | 'HARD';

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
}

export const TYRE_COMPOUNDS: Record<TyreCompound, CompoundSpec> = {
  SOFT:   { label: 'SOFT',   color: '#ff3b3b', gripMul: 1.04, optTemp: 94, tempWindow: 20, wearMul: 1.8, cliffWear: 0.55 },
  MEDIUM: { label: 'MEDIUM', color: '#ffd23f', gripMul: 1.00, optTemp: 90, tempWindow: 30, wearMul: 1.0, cliffWear: 0.70 },
  HARD:   { label: 'HARD',   color: '#e8e8e8', gripMul: 0.96, optTemp: 100, tempWindow: 36, wearMul: 0.6, cliffWear: 0.80 },
};

/** Mieszanka startowa wszystkich bolidów. */
export const STARTING_COMPOUND: TyreCompound = 'MEDIUM';
