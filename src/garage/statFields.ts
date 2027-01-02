/**
 * Trzy statystyki edytowalne w garażu — wspólne dla klienta i serwera.
 *
 * Plik nie może importować niczego z przeglądarki (localStorage), bo serwer też go używa
 * do walidacji zapisów.
 */

import type { CarSpecification } from '../teams/CarSpecification';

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
