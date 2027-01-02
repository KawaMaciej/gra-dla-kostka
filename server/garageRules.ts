/**
 * Walidacja zmian w garażu po stronie serwera. Klient nie jest zaufany.
 */

import { DRIVERS } from '../src/data/drivers';
import { STAT_FIELDS } from '../src/garage/statFields';
import type { CarOverride } from './db';

export type Validated<T> = { ok: true; value: T } | { ok: false; error: string };

export function isKnownDriver(driverId: string): boolean {
  return DRIVERS.some((d) => d.id === driverId);
}

/**
 * Oczekiwany kształt: dokładnie trzy pola z STAT_FIELDS, każde liczba skończona w zakresie.
 * Wartości w jednostkach SI (jak w CarSpecification).
 */
export function validateOverride(body: unknown): Validated<CarOverride> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'Oczekiwano obiektu z trzema statystykami.' };
  }
  const record = body as Record<string, unknown>;
  const allowed = new Set<string>(STAT_FIELDS.map((f) => f.key as string));
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) return { ok: false, error: `Niedozwolone pole: ${key}` };
  }

  const out: Record<string, number> = {};
  for (const f of STAT_FIELDS) {
    const raw = record[f.key as string];
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      return { ok: false, error: `Pole ${String(f.key)} musi być liczbą.` };
    }
    if (raw < f.min || raw > f.max) {
      return { ok: false, error: `Pole ${String(f.key)} poza zakresem ${f.min}–${f.max}.` };
    }
    out[f.key as string] = raw;
  }
  return { ok: true, value: out as unknown as CarOverride };
}
