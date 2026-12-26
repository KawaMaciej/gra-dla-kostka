/**
 * Builder geometrii toru — zamienia surowe ścieżki SVG w `TrackGeometry`.
 *
 * Etapy:
 *  1. Wyciągamy ścieżkę `center` (linia środka toru).
 *  2. Aplanujemy ją na próbki (flattenPath).
 *  3. Obliczamy styczne, krzywiznę, normalne.
 *  4. Obliczamy dystanse (kumulatywnie).
 *  5. Wyznaczamy sektory, punkty pomiaru, granice.
 *  6. Budujemy `TrackGeometry`.
 */

import { buildWorkLaneGeometry } from '../race/PitLanes';
import type { TrackGeometry, TrackPoint, TrackSector, TimingPoint } from './TrackGeometry';
import { Vector2 } from '../utils/Vector2';
import { parseSvg, flattenPath, parsePathData, type PathCommand } from './TrackLoader';

export interface BuildOptions {
  id: string;
  name: string;
  country: string;
  /** Liczba sektorów. */
  sectorCount: number;
  /** Domyślna szerokość toru (metry). */
  defaultWidth: number;
  /** Kierunek jazdy (dodatni lub ujemny). */
  direction: 1 | -1;
}

/**
 * Buduje pełną geometrię toru z surowego SVG.
 */
export function buildTrackGeometry(
  svg: string,
  options: BuildOptions,
): TrackGeometry {
  const parsed = parseSvg(svg);
  const unitsPerPixel = parsed.unitsPerPixel;

  // Znajdź ścieżkę center
  const centerPath = parsed.paths.find((p) => p.role === 'center') ?? parsed.paths[0];
  if (!centerPath) {
    throw new Error(`TrackBuilder: brak ścieżek w SVG dla ${options.id}.`);
  }

  // Aplanuj ścieżkę
  const commands = parsePathDataSafe(centerPath.d);
  const rawPoints = flattenPath(commands, unitsPerPixel);

  if (rawPoints.length < 2) {
    throw new Error(`TrackBuilder: za mało punktów (${rawPoints.length}).`);
  }

  // Usuń duplikaty (pierwszy == ostatni dla zamkniętej pętli)
  const points = deduplicatePoints(rawPoints);

  // Oblicz styczne, krzywiznę, normalne, dystanse
  const trackPoints = computeTrackPoints(points);

  // Oblicz sektory
  const lastPoint = trackPoints[trackPoints.length - 1];
  const trackLength =
    lastPoint.distance +
    Math.hypot(
      trackPoints[0].position.x - lastPoint.position.x,
      trackPoints[0].position.y - lastPoint.position.y,
    );
  const sectors = computeSectors(trackLength, options.sectorCount);

  // Punkty pomiaru
  const timingPoints = computeTimingPoints(sectors);

  // Linia start/meta
  const startLine = computeStartLine(trackPoints);

  // Granice
  const limits = computeLimits(trackPoints, options.defaultWidth);

  // Bounds
  const bounds = computeBounds(trackPoints);

  return {
    id: options.id,
    name: options.name,
    country: options.country,
    length: trackLength,
    sampleCount: trackPoints.length,
    points: trackPoints,
    edges: [],
    sectors,
    timingPoints,
    startLine,
    limits,
    bounds,
    direction: options.direction,
    drsZones: [],
    pitLane: buildPitLane(parsed, unitsPerPixel, trackPoints, options),
    meta: {
      source: svg,
      formatVersion: '1.0',
      unitsPerPixel,
      closed: true,
    },
  };
}

/**
 * Parsuje atrybut `d` z aplanowaniem na komendy.
 * (Wrapper wokół `parsePathData` z `TrackLoader`.)
 */
function parsePathDataSafe(d: string): PathCommand[] {
  return parsePathData(d);
}

/**
 * Usuwa duplikaty punktów (pierwszy == ostatni).
 */
function deduplicatePoints(points: Vector2[]): Vector2[] {
  if (points.length < 2) return points;
  const first = points[0];
  const last = points[points.length - 1];
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist < 0.01) {
    return points.slice(0, -1);
  }
  return points;
}

/**
 * Oblicza styczne, krzywiznę, normalne i dystanse dla próbek toru.
 */
function computeTrackPoints(points: Vector2[]): TrackPoint[] {
  const n = points.length;
  const result: TrackPoint[] = [];

  let cumulativeDistance = 0;

  for (let i = 0; i < n; i++) {
    const pos = points[i];
    const prev = points[(i - 1 + n) % n];
    const next = points[(i + 1) % n];

    // Styczna (kierunek jazdy)
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const tLen = Math.sqrt(tx * tx + ty * ty);
    const tangent = new Vector2(tx / tLen, ty / tLen);

    // Normalna (prostopadła do stycznej)
    const normal = new Vector2(-tangent.y, tangent.x);

    // Krzywizna — przybliżenie drugą różnicą
    const dx1 = pos.x - prev.x;
    const dy1 = pos.y - prev.y;
    const dx2 = next.x - pos.x;
    const dy2 = next.y - pos.y;

    const cross = dx1 * dy2 - dy1 * dx2;
    const segLen1 = Math.sqrt(dx1 * dx1 + dy1 * dy1);
    const segLen2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);
    const avgSegLen = (segLen1 + segLen2) / 2;

    const signedCurvature = cross / (avgSegLen * avgSegLen * avgSegLen);
    const curvature = Math.abs(signedCurvature);

    // Promień
    const radius = curvature > 1e-6 ? 1 / curvature : Infinity;

    // Dystans kumulatywny
    if (i > 0) {
      const dx = pos.x - points[i - 1].x;
      const dy = pos.y - points[i - 1].y;
      cumulativeDistance += Math.sqrt(dx * dx + dy * dy);
    }

    result.push({
      index: i,
      position: new Vector2(pos.x, pos.y),
      distance: cumulativeDistance,
      tangent,
      normal,
      curvature,
      signedCurvature,
      radius,
      width: 12, // domyślna szerokość, nadpisana w computeLimits
      inDRS: false,
      inPitLane: false,
    });
  }

  return result;
}

/**
 * Oblicza sektory toru.
 */
function computeSectors(totalLength: number, count: number): TrackSector[] {
  const sectors: TrackSector[] = [];
  const sectorLength = totalLength / count;

  const colors = ['#00d4ff', '#ff6b35', '#f7c59f', '#00d4ff', '#ff6b35'];

  for (let i = 0; i < count; i++) {
    const start = i * sectorLength;
    const end = (i + 1) * sectorLength;
    sectors.push({
      id: i,
      label: `S${i + 1}`,
      startDistance: start,
      endDistance: end,
      color: colors[i % colors.length],
    });
  }

  return sectors;
}

/**
 * Oblicza punkty pomiaru czasu.
 */
function computeTimingPoints(sectors: TrackSector[]): TimingPoint[] {
  const timingPoints: TimingPoint[] = [];

  for (const sector of sectors) {
    timingPoints.push({
      id: sector.id,
      distance: sector.startDistance,
      label: sector.label,
    });
  }

  return timingPoints;
}

/**
 * Oblicza linię start/meta.
 */
function computeStartLine(points: TrackPoint[]) {
  const first = points[0];
  return {
    distance: 0,
    position: new Vector2(first.position.x, first.position.y),
    direction: new Vector2(first.normal.x, first.normal.y),
    width: 12,
  };
}

/**
 * Oblicza granice toru.
 */
function computeLimits(points: TrackPoint[], defaultWidth: number) {
  const innerOffsets: number[] = [];
  const outerOffsets: number[] = [];

  const halfWidth = defaultWidth / 2;

  for (const p of points) {
    innerOffsets.push(halfWidth);
    outerOffsets.push(halfWidth);
    p.width = defaultWidth;
  }

  const avgWidth = defaultWidth;

  return {
    minWidth: defaultWidth * 0.9,
    maxWidth: defaultWidth * 1.1,
    averageWidth: avgWidth,
    innerOffsets,
    outerOffsets,
  };
}

/**
 * Oblicza bounds (min/max X, Y).
 */
function computeBounds(points: TrackPoint[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const p of points) {
    minX = Math.min(minX, p.position.x);
    minY = Math.min(minY, p.position.y);
    maxX = Math.max(maxX, p.position.x);
    maxY = Math.max(maxY, p.position.y);
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/**
 * Pit lane z osobnej ścieżki `data-role="pit"` (ETAP 5).
 * Część robocza zaczyna się i kończy na osi toru (punkty z odległością ~0 od osi);
 * reszta ścieżki to zamknięcie pętli daleko od linii. Wejście/wyjście na osi toru
 * wyznaczane są jako najbliższe punkty osi.
 */
function buildPitLane(
  parsed: ReturnType<typeof parseSvg>,
  unitsPerPixel: number,
  mainPoints: TrackPoint[],
  options: BuildOptions,
): TrackGeometry['pitLane'] {
  const empty: TrackGeometry['pitLane'] = {
    entryDistance: 0, exitDistance: 0, points: [], geometry: null, workGeometry: null, exitPitDistance: 0, boxPitDistance: 0,
  };
  const pitPath = parsed.paths.find((p) => p.role === 'pit');
  if (!pitPath) return empty;

  const d = pitPath.d;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" data-units-per-pixel="${unitsPerPixel}"><path data-role="center" d="${d}"/></svg>`;
  const geometry = buildTrackGeometry(svg, { ...options, sectorCount: 1 });
  const pit = geometry.points;

  const nearestMain = (x: number, y: number) => {
    let best = Infinity;
    let bestS = 0;
    for (const p of mainPoints) {
      const dd = Math.hypot(p.position.x - x, p.position.y - y);
      if (dd < best) { best = dd; bestS = p.distance; }
    }
    return { dist: best, s: bestS };
  };

  // Wjazd i wyjście wskazane w SVG (data-entry / data-exit); najbliższe punkty pit lane.
  if (!pitPath.entry || !pitPath.exit) return empty;
  const nearestPit = (pt: { x: number; y: number }) => {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < pit.length; i++) {
      const d = Math.hypot(pit[i].position.x - pt.x, pit[i].position.y - pt.y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return { idx: best, dist: bestD };
  };
  const eIn = nearestPit(pitPath.entry);
  const xOut = nearestPit(pitPath.exit);
  const entryIdx = eIn.idx;
  const exitIdx = xOut.idx;
  if (exitIdx <= entryIdx || eIn.dist > 1 || xOut.dist > 1) return empty;

  const entry = nearestMain(pit[entryIdx].position.x, pit[entryIdx].position.y);
  const exit = nearestMain(pit[exitIdx].position.x, pit[exitIdx].position.y);
  const exitPitDistance = pit[exitIdx].distance;
  const boxPitDistance = (pit[entryIdx].distance + exitPitDistance) / 2;

  return {
    entryDistance: entry.s,
    exitDistance: exit.s,
    points: pit.map((p) => p.position),
    geometry,
    workGeometry: buildWorkLaneGeometry(geometry, boxPitDistance),
    exitPitDistance,
    boxPitDistance,
  };
}
