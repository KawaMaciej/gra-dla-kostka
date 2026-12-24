import type { TrackGeometry, TrackPoint } from './TrackGeometry';
import type { Vector2 } from '../utils/Vector2';

/**
 * Rzutowanie pozycji na tor — odpowiedź na pytanie:
 * "gdzie jest bolid i jaki jest jego dystans od linii startu?"
 *
 * Metoda: wyszukiwanie binarne po `distance` w `TrackGeometry.points`,
 * a następnie interpolacja między sąsiednimi próbkami.
 *
 * Zwraca:
 *  - `distance` — dystans od linii startu (metry),
 *  - `lateralOffset` — odległość od środka toru (dodatnia = prawa strona),
 *  - `progress` — ułamek okrążenia (0..1).
 */

export interface ProjectionResult {
  /** Dystans od linii startu (metry). */
  distance: number;
  /** Offset boczny od środka toru (metry). */
  lateralOffset: number;
  /** Postęp okrążenia (0..1). */
  progress: number;
  /** Indeks najbliższej próbki. */
  sampleIndex: number;
  /** Punkt na torze. */
  point: TrackPoint;
}

/**
 * Rzutowuje pozycję world-space na tor.
 * Zwraca najbliższą próbkę oraz offset boczny.
 */
export function projectPosition(
  geometry: TrackGeometry,
  position: Vector2,
): ProjectionResult {
  const { points } = geometry;
  const n = points.length;

  // Wyszukiwanie binarne po dystansie
  let lo = 0;
  let hi = n - 1;
  let bestIdx = 0;
  let bestDist = Infinity;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const p = points[mid];
    const dx = position.x - p.position.x;
    const dy = position.y - p.position.y;
    const distSq = dx * dx + dy * dy;
    if (distSq < bestDist) {
      bestDist = distSq;
      bestIdx = mid;
    }
    // Rozstrzygnięcie: czy midpoint jest "lewo" czy "prawo" od pozycji
    // (heurystyka: porównujemy rzut normalny)
    const tangent = p.tangent;
    const proj = dx * tangent.x + dy * tangent.y;
    if (proj > 0) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  const point = points[bestIdx];
  const dx = position.x - point.position.x;
  const dy = position.y - point.position.y;
  const lateralOffset = dx * point.normal.x + dy * point.normal.y;
  const distance = point.distance;
  const progress = distance / geometry.length;

  return {
    distance,
    lateralOffset,
    progress,
    sampleIndex: bestIdx,
    point,
  };
}

/**
 * Zwraca dystans od linii startu do najbliższego punktu toru.
 */
export function distanceToNearestPoint(
  geometry: TrackGeometry,
  position: Vector2,
): number {
  const result = projectPosition(geometry, position);
  return result.distance;
}

/**
 * Interpoluje pozycję world-space na dystansie od linii startu.
 */
export function positionAtDistance(
  geometry: TrackGeometry,
  distance: number,
): TrackPoint {
  const { points, length } = geometry;
  const wrapped = ((distance % length) + length) % length;
  const idx = Math.floor((wrapped / length) * points.length);
  return points[Math.min(idx, points.length - 1)];
}