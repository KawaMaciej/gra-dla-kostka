import { Vector2 } from '../utils/Vector2';

/**
 * Loader toru — wczytuje surowy SVG i buduje `TrackGeometry`.
 *
 * Etapy:
 *  1. `parseSvg` — wyciąga ścieżki `<path>` z atrybutu `d`.
 *  2. `flattenPath` — zamienia komendy SVG na próbki liniowe (w metrach).
 *  3. `buildGeometry` — wyznacza styczne, krzywiznę, sektory, granice.
 *
 * Uwaga: parser używa `DOMParser` z przeglądarki (bez zależności).
 * W przyszłości można zastąpić `parseSvg` wersją Node w testach.
 */

export interface RawSvgPath {
  /** Id lub klasa ścieżki. */
  id: string;
  /** Atrybut `d`. */
  d: string;
  /** Etykieta (role: center, inner, outer, drs, pit). */
  role: string;
  /** Punkt wjazdu na oś toru (`data-entry="x y"`, tylko pit). */
  entry: { x: number; y: number } | null;
  /** Punkt wyjścia z osi toru (`data-exit="x y"`, tylko pit). */
  exit: { x: number; y: number } | null;
}

export interface ParsedSvg {
  /** Ścieżki. */
  paths: RawSvgPath[];
  /** viewBox. */
  viewBox: { minX: number; minY: number; width: number; height: number };
  /** units per SVG unit (z `data-units-per-pixel`). */
  unitsPerPixel: number;
}

/**
 * Parsuje surowy string SVG do struktury ścieżek.
 * Używa `DOMParser` z przeglądarki (lub globalnego `document`).
 */
export function parseSvg(svg: string): ParsedSvg {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svg, 'image/svg+xml');
  const svgRoot = doc.querySelector('svg');
  if (!svgRoot) throw new Error('TrackLoader: brak elementu <svg> w dokumencie.');

  const viewBoxAttr = svgRoot.getAttribute('viewBox');
  let viewBox = { minX: 0, minY: 0, width: 1000, height: 1000 };
  if (viewBoxAttr) {
    const parts = viewBoxAttr.trim().split(/\s+/).map(Number);
    if (parts.length === 4) {
      viewBox = { minX: parts[0], minY: parts[1], width: parts[2], height: parts[3] };
    }
  }

  const unitsPerPixel = Number(svgRoot.getAttribute('data-units-per-pixel') ?? '1');

  const pathEls = Array.from(svgRoot.querySelectorAll('path'));
  const pairAttr = (el: Element, name: string): { x: number; y: number } | null => {
    const raw = el.getAttribute(name);
    if (!raw) return null;
    const [x, y] = raw.trim().split(/\s+/).map(Number);
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  };
  const paths: RawSvgPath[] = pathEls.map((el, i) => ({
    id: el.id || `path-${i}`,
    d: el.getAttribute('d') ?? '',
    role: el.getAttribute('data-role') ?? 'center',
    entry: pairAttr(el, 'data-entry'),
    exit: pairAttr(el, 'data-exit'),
  }));

  return { paths, viewBox, unitsPerPixel };
}

/**
 * Rozbicie atrybutu `d` na komendy.
 * Zwraca tablicę `{ command, args }`.
 */
export interface PathCommand {
  command: string;
  args: number[];
}

export function parsePathData(d: string): PathCommand[] {
  const commands: PathCommand[] = [];
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz][^MmLlHhVvCcSsQqTtAaZz]*/g) ?? [];

  for (const token of tokens) {
    const cmd = token[0];
    const argStr = token.slice(1).trim();
    const args: number[] = [];

    if (cmd === 'Z' || cmd === 'z') {
      commands.push({ command: cmd, args: [] });
      continue;
    }

    // Args split: liczby + opcjonalne argumenty A (7 liczb)
    const isA = cmd === 'A' || cmd === 'a';
    if (isA) {
      const re = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
      let m: RegExpExecArray | null;
      while ((m = re.exec(argStr)) !== null) {
        args.push(Number(m[0]));
      }
      // Rozbij na 7-paki (A: rx ry rot largeArc sweep x y)
      for (let i = 0; i + 7 <= args.length; i += 7) {
        commands.push({ command: cmd, args: args.slice(i, i + 7) });
      }
    } else {
      const re = /[-+]?\d*\.?\d+(?:e-?\d+)?/gi;
      let m: RegExpExecArray | null;
      while ((m = re.exec(argStr)) !== null) {
        args.push(Number(m[0]));
      }
      // 2 args na grupę (M, L, T) lub więcej
      const arity =
        cmd === 'M' || cmd === 'L' || cmd === 'T' || cmd === 't' ? 2 :
        cmd === 'H' || cmd === 'V' || cmd === 'h' || cmd === 'v' ? 1 :
        cmd === 'C' || cmd === 'c' ? 6 :
        cmd === 'S' || cmd === 's' || cmd === 'Q' || cmd === 'q' ? 4 :
        2;
      for (let i = 0; i + arity <= args.length; i += arity) {
        commands.push({ command: cmd, args: args.slice(i, i + arity) });
      }
    }
  }

  return commands;
}

/** Maksymalny odstęp między próbkami toru (metry). */
export const MAX_SAMPLE_SPACING = 2;

/** Liczba segmentów potrzebna, by krok nie przekraczał `MAX_SAMPLE_SPACING`. */
function stepsFor(length: number): number {
  return Math.max(1, Math.ceil(length / MAX_SAMPLE_SPACING));
}

/** Dodaje odcinek prosty (bez punktu startowego), zagęszczony do próbek. */
function pushLine(points: Vector2[], x0: number, y0: number, x1: number, y1: number): void {
  const length = Math.hypot(x1 - x0, y1 - y0);
  if (length < 1e-6) return;
  const steps = stepsFor(length);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    points.push(new Vector2(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t));
  }
}

/**
 * Aplanuje ścieżkę SVG na próbki liniowe (w metrach).
 * Zwraca tablicę punktów w układzie świata.
 */
export function flattenPath(commands: PathCommand[], unitsPerPixel: number): Vector2[] {
  const points: Vector2[] = [];
  let cx = 0;
  let cy = 0;
  let startX = 0;
  let startY = 0;

  for (const cmd of commands) {
    const a = cmd.args.map((v) => v * unitsPerPixel);

    switch (cmd.command) {
      case 'M':
      case 'm': {
        const dx = cmd.command === 'M' ? a[0] : a[0];
        const dy = cmd.command === 'M' ? a[1] : a[1];
        if (cmd.command === 'M') {
          cx = dx;
          cy = dy;
        } else {
          cx += dx;
          cy += dy;
        }
        startX = cx;
        startY = cy;
        points.push(new Vector2(cx, cy));
        break;
      }
      case 'L':
      case 'l': {
        const px0 = cx;
        const py0 = cy;
        if (cmd.command === 'L') {
          cx = a[0];
          cy = a[1];
        } else {
          cx += a[0];
          cy += a[1];
        }
        pushLine(points, px0, py0, cx, cy);
        break;
      }
      case 'H':
      case 'h': {
        const px0 = cx;
        if (cmd.command === 'H') {
          cx = a[0];
        } else {
          cx += a[0];
        }
        pushLine(points, px0, cy, cx, cy);
        break;
      }
      case 'V':
      case 'v': {
        const py0 = cy;
        if (cmd.command === 'V') {
          cy = a[0];
        } else {
          cy += a[0];
        }
        pushLine(points, cx, py0, cx, cy);
        break;
      }
      case 'C':
      case 'c': {
        // Bezier kubowy — aplanujemy na 16 segmentów
        const x0 = cx;
        const y0 = cy;
        const x1 = cmd.command === 'C' ? a[0] : cx + a[0];
        const y1 = cmd.command === 'C' ? a[1] : cy + a[1];
        const x2 = cmd.command === 'C' ? a[2] : cx + a[2];
        const y2 = cmd.command === 'C' ? a[3] : cy + a[3];
        const x3 = cmd.command === 'C' ? a[4] : cx + a[4];
        const y3 = cmd.command === 'C' ? a[5] : cy + a[5];

        const steps = stepsFor(
          Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x3 - x2, y3 - y2),
        );
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const mt = 1 - t;
          const bx =
            mt * mt * mt * x0 +
            3 * mt * mt * t * x1 +
            3 * mt * t * t * x2 +
            t * t * t * x3;
          const by =
            mt * mt * mt * y0 +
            3 * mt * mt * t * y1 +
            3 * mt * t * t * y2 +
            t * t * t * y3;
          points.push(new Vector2(bx, by));
        }
        cx = x3;
        cy = y3;
        break;
      }
      case 'Q':
      case 'q': {
        const x0 = cx;
        const y0 = cy;
        const x1 = cmd.command === 'Q' ? a[0] : cx + a[0];
        const y1 = cmd.command === 'Q' ? a[1] : cy + a[1];
        const x2 = cmd.command === 'Q' ? a[2] : cx + a[2];
        const y2 = cmd.command === 'Q' ? a[3] : cy + a[3];

        const steps = stepsFor(Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x1, y2 - y1));
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const mt = 1 - t;
          const bx = mt * mt * x0 + 2 * mt * t * x1 + t * t * x2;
          const by = mt * mt * y0 + 2 * mt * t * y1 + t * t * y2;
          points.push(new Vector2(bx, by));
        }
        cx = x2;
        cy = y2;
        break;
      }
      case 'A':
      case 'a': {
        // Elliptical arc — SVG spec §F.6.5 (endpoint → center parametrization)
        // args (po 7): rx ry xAxisRotation largeArcFlag sweepFlag x y
        // Uwaga: rx/ry są już przeskalowane przez unitsPerPixel (w tablicy `a`),
        // ale flagi (a[2]=rot, a[3]=largeArc, a[4]=sweep) są skalowane przez ×upp
        // — trzeba użyć cmd.args dla wartości logicznych, a `a` dla długości.
        const raw = cmd.args;
        const isRelative = cmd.command === 'a';

        let rx = Math.abs(a[0]);
        let ry = Math.abs(a[1]);
        const phi = raw[2] * (Math.PI / 180); // obrót w radianach
        const largeArc = raw[3] !== 0;
        const sweep = raw[4] !== 0;
        const ex = isRelative ? cx + a[5] : a[5];
        const ey = isRelative ? cy + a[6] : a[6];

        // rx=0 lub ry=0 → traktuj jak linię prostą
        if (rx < 1e-6 || ry < 1e-6) {
          pushLine(points, cx, cy, ex, ey);
          cx = ex;
          cy = ey;
          break;
        }

        const x1 = cx;
        const y1 = cy;
        const x2 = ex;
        const y2 = ey;

        // Punkt startowy == końcowy → pomiń
        if (Math.abs(x1 - x2) < 1e-6 && Math.abs(y1 - y2) < 1e-6) {
          break;
        }

        // Przekształcenie do układu osi elipsy (SVG spec F.6.5.1)
        const cosPhi = Math.cos(phi);
        const sinPhi = Math.sin(phi);

        const dx2 = (x1 - x2) / 2;
        const dy2 = (y1 - y2) / 2;

        const x1p = cosPhi * dx2 + sinPhi * dy2;
        const y1p = -sinPhi * dx2 + cosPhi * dy2;

        // Korekta rx/ry gdy za małe (F.6.6.3)
        const x1p2 = x1p * x1p;
        const y1p2 = y1p * y1p;
        let rx2 = rx * rx;
        let ry2 = ry * ry;
        const lambda = x1p2 / rx2 + y1p2 / ry2;
        if (lambda > 1) {
          const sqrtL = Math.sqrt(lambda);
          rx *= sqrtL;
          ry *= sqrtL;
          rx2 = rx * rx;
          ry2 = ry * ry;
        }

        // Środek elipsy w układzie prim (F.6.5.2)
        const num = Math.max(0, rx2 * ry2 - rx2 * y1p2 - ry2 * x1p2);
        const den = rx2 * y1p2 + ry2 * x1p2;
        const sqrtFactor = den < 1e-10 ? 0 : Math.sqrt(num / den);
        const sign = largeArc !== sweep ? 1 : -1;
        const cxp = sign * sqrtFactor * (rx * y1p / ry);
        const cyp = sign * sqrtFactor * (-ry * x1p / rx);

        // Środek elipsy w układzie oryginalnym (F.6.5.3)
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const cx0 = cosPhi * cxp - sinPhi * cyp + mx;
        const cy0 = sinPhi * cxp + cosPhi * cyp + my;

        // Kąty startowy i zakres kąta (F.6.5.5–6)
        const ux = (x1p - cxp) / rx;
        const uy = (y1p - cyp) / ry;
        const vx = (-x1p - cxp) / rx;
        const vy = (-y1p - cyp) / ry;

        const angleStart = vectorAngle(1, 0, ux, uy);
        let angleDelta = vectorAngle(ux, uy, vx, vy);

        if (!sweep && angleDelta > 0) angleDelta -= 2 * Math.PI;
        if (sweep && angleDelta < 0) angleDelta += 2 * Math.PI;

        // Aplanowanie łuku — liczba segmentów zależna od długości
        const steps = stepsFor(Math.abs(angleDelta) * Math.max(rx, ry));
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const theta = angleStart + t * angleDelta;
          const cosT = Math.cos(theta);
          const sinT = Math.sin(theta);
          const px = cosPhi * rx * cosT - sinPhi * ry * sinT + cx0;
          const py = sinPhi * rx * cosT + cosPhi * ry * sinT + cy0;
          points.push(new Vector2(px, py));
        }
        cx = ex;
        cy = ey;
        break;
      }
      case 'Z':
      case 'z': {
        pushLine(points, cx, cy, startX, startY);
        cx = startX;
        cy = startY;
        break;
      }
      default:
        // Nieobsługiwane — pomijamy
        break;
    }
  }

  return points;
}

/**
 * Kąt między dwoma wektorami 2D (wynik w radianach, uwzględnia zwrot).
 * Używane w center-parametrization łuku eliptycznego (SVG spec F.6.5.6).
 */
function vectorAngle(ux: number, uy: number, vx: number, vy: number): number {
  const dot = ux * vx + uy * vy;
  const len = Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy));
  const cosA = Math.max(-1, Math.min(1, dot / len));
  const angle = Math.acos(cosA);
  return ux * vy - uy * vx < 0 ? -angle : angle;
}