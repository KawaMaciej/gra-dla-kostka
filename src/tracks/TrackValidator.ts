/**
 * Walidator geometrii toru.
 *
 * Sprawdza:
 *  - czy pętla jest zamknięta,
 *  - czy kierunek jazdy jest określony,
 *  - czy długość jest dodatnia,
 *  - czy istnieją próbki stycznych,
 *  - czy krzywizna jest obliczalna,
 *  - czy szerokość jest zdefiniowana.
 */

import type { TrackGeometry } from './TrackGeometry';

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export function validateTrackGeometry(geometry: TrackGeometry): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (geometry.points.length < 2) {
    errors.push(`Brak wystarczających próbek (=${geometry.points.length}).`);
  }

  if (geometry.length <= 0) {
    errors.push(`Długość toru nie dodatnia (${geometry.length}).`);
  }

  if (!geometry.meta.closed) {
    warnings.push('Pętla nie jest zamknięta — możliwa otwarta pętla.');
  }

  if (geometry.direction !== 1 && geometry.direction !== -1) {
    errors.push(`Nieznany kierunek jazdy (${geometry.direction}).`);
  }

  // Sprawdź czy first i last point są blisko (zamknięta pętla)
  const first = geometry.points[0];
  const last = geometry.points[geometry.points.length - 1];
  if (first && last) {
    const dx = last.position.x - first.position.x;
    const dy = last.position.y - first.position.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > geometry.length * 0.01) {
      warnings.push(`Pętla otwarta — first/last rozstaw = ${dist.toFixed(2)}m.`);
    }
  }

  // Sprawdź czy tangenty są znormalizowane
  let badTangent = 0;
  for (const p of geometry.points) {
    const len = Math.sqrt(p.tangent.x * p.tangent.x + p.tangent.y * p.tangent.y);
    if (Math.abs(len - 1) > 0.01) {
      badTangent++;
    }
  }
  if (badTangent > 0) {
    warnings.push(`${badTangent} próbek ma nieznormalizowaną styczną.`);
  }

  // Sprawdź krzywiznę
  let zeroCurvature = 0;
  for (const p of geometry.points) {
    if (Math.abs(p.curvature) < 1e-6) zeroCurvature++;
  }
  if (zeroCurvature === geometry.points.length) {
    warnings.push('Wszystkie krzywizny = 0 — tor może być prosty.');
  }

  // Sprawdź szerokość
  if (geometry.limits.minWidth <= 0) {
    warnings.push(`Minimalna szerokość = ${geometry.limits.minWidth}.`);
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
  };
}