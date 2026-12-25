/**
 * Klasyfikacja wyścigu (ETAP 3, projekt.md §7).
 *
 * Pozycje wynikają wyłącznie z rzeczywistego dystansu pokonanego przez bolid
 * (`totalDistance`) albo z kolejności przejazdu mety — nigdy z numeru kierowcy.
 * Funkcja jest czysta: nie zmienia stanu poza polem `position_rank`.
 */

import type { CarState } from '../core/GameState';

/**
 * Porządek klasyfikacji:
 *  1. bolidy, które przekroczyły metę: więcej okrążeń, potem wcześniejszy czas mety;
 *  2. bolidy w trakcie wyścigu: większy dystans całkowity;
 *  3. bolidy wycofane: na końcu.
 */
export function compareCars(a: CarState, b: CarState): number {
  const aOut = a.retired;
  const bOut = b.retired;
  if (aOut !== bOut) return aOut ? 1 : -1;

  const aFinished = a.finishTime !== null;
  const bFinished = b.finishTime !== null;
  if (aFinished !== bFinished) return aFinished ? -1 : 1;

  if (aFinished && bFinished) {
    return b.lapsCompleted - a.lapsCompleted || a.finishTime! - b.finishTime!;
  }
  return b.totalDistance - a.totalDistance;
}

/** Zwraca nową tablicę bolidów posortowaną wg klasyfikacji (bez zmiany wejścia). */
export function classify(cars: Iterable<CarState>): CarState[] {
  return Array.from(cars).sort(compareCars);
}

/** Sortuje bolidy i zapisuje `position_rank` (1 = lider). Zwraca posortowaną tablicę. */
export function assignPositions(cars: Iterable<CarState>): CarState[] {
  const sorted = classify(cars);
  sorted.forEach((car, i) => { car.position_rank = i + 1; });
  return sorted;
}
