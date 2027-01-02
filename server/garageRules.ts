/**
 * Walidacja zmian w garażu po stronie serwera. Klient nie jest zaufany.
 */

import { DRIVERS } from '../src/data/drivers';
import { LEVEL_COUNT, STAT_FIELDS } from '../src/garage/statFields';
import type { Levels } from '../src/garage/economy';

export type Validated<T> = { ok: true; value: T } | { ok: false; error: string };

export function isKnownDriver(driverId: string): boolean {
  return DRIVERS.some((d) => d.id === driverId);
}

/**
 * Oczekiwany kształt: dokładnie trzy pola z STAT_FIELDS, każde liczba całkowita 1–10 (poziom).
 */
export function validateLevels(body: unknown): Validated<Levels> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'Oczekiwano obiektu z trzema poziomami.' };
  }
  const record = body as Record<string, unknown>;
  const allowed = new Set<string>(STAT_FIELDS.map((f) => f.key));
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) return { ok: false, error: `Niedozwolone pole: ${key}` };
  }

  const out = {} as Levels;
  for (const f of STAT_FIELDS) {
    const raw = record[f.key];
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > LEVEL_COUNT) {
      return { ok: false, error: `Poziom „${f.label}” musi być liczbą całkowitą 1–${LEVEL_COUNT}.` };
    }
    out[f.key] = raw;
  }
  return { ok: true, value: out };
}
