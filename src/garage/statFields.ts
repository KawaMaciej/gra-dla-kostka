/**
 * Trzy statystyki bolidu sterowane poziomami 1–10 — wspólne dla klienta i serwera.
 *
 * Poziom 1 odpowiada `min`, poziom 10 — `max`, wartości pośrednie są liniowe (patrz `levelValue`
 * w `economy.ts`). Zakresy są dobrane wokół obecnych wartości bolidów, więc poziomy 3–8 dają
 * realne, ale nie absurdalne różnice.
 *
 * Plik nie może importować niczego z przeglądarki (localStorage), bo serwer też go używa.
 */

export type LevelKey = 'power' | 'downforceCoefficient' | 'brakeForceMax';

export interface StatField {
  key: LevelKey;
  label: string;
  /** Jednostka wyświetlana (po przeskalowaniu). */
  unit: string;
  /** Wartość SI dla poziomu 1. */
  min: number;
  /** Wartość SI dla poziomu 10. */
  max: number;
  /** Mnożnik do wyświetlania (np. 0,001: W → kW). */
  scale: number;
  /** Miejsca po przecinku przy wyświetlaniu wartości. */
  decimals: number;
  /** Krótki opis, po co ta statystyka. */
  hint: string;
}

/** Liczba poziomów na pasku. */
export const LEVEL_COUNT = 10;

export const STAT_FIELDS: StatField[] = [
  {
    key: 'power',
    label: 'Moc silnika',
    unit: 'kW',
    min: 500_000,
    max: 600_000,
    scale: 0.001,
    decimals: 0,
    hint: 'Prędkość na prostych',
  },
  {
    key: 'downforceCoefficient',
    label: 'Docisk',
    unit: '',
    min: 2.3,
    max: 3.2,
    scale: 1,
    decimals: 2,
    hint: 'Przyczepność w zakrętach',
  },
  {
    key: 'brakeForceMax',
    label: 'Hamulce',
    unit: 'kN',
    min: 30_000,
    max: 46_000,
    scale: 0.001,
    decimals: 0,
    hint: 'Krótsze hamowanie',
  },
];
