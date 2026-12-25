/**
 * TrackFrame — tor jako układ współrzędnych (s, d) dla fizyki (ETAP 2).
 *
 *  - s: dystans wzdłuż osi toru od linii startu (m), 0 ≤ s < L,
 *  - d: odchylenie boczne od osi (m); dodatnie = w lewo od kierunku jazdy
 *    (tu: w stronę normalnej `TrackPoint.normal`, czyli środka krzywizny dla κ > 0).
 *
 * Zawiera też:
 *  - krzywiznę wygładzoną (sygnowaną),
 *  - linię wyścigową: dla każdego punktu preferowane odchylenie boczne
 *    (na zewnątrz nadchodzącego zakrętu, większy promień = wyższa prędkość).
 *
 * Rzutowanie przeszukuje lokalne okno wokół poprzedniego indeksu — bolid
 * przemieszcza się o ~1 m na tik, więc to wystarcza i jest tanie.
 */
import type { TrackGeometry } from '../tracks/TrackGeometry';
import {
  RACING_LINE_LOOKAHEAD_M,
  RACING_LINE_MAX_OFFSET,
  RACING_LINE_REF_CURVATURE,
  RACING_LINE_SMOOTH_M,
} from './constants';

export interface FrameProjection {
  /** Dystans wzdłuż toru (m), w [0, L). */
  s: number;
  /** Odchylenie boczne od osi (m), dodatnie = w lewo. */
  d: number;
  /** Indeks segmentu (od punktu `index` do `index + 1`). */
  index: number;
  /** Punkt na osi toru (rzut). */
  x: number;
  y: number;
  /** Kierunek jazdy toru w punkcie rzutu (rad). */
  heading: number;
}

/** Ile próbek przeszukujemy w każdą stronę od poprzedniego położenia. */
const SEARCH_WINDOW = 80;
/** Połowa okna wygładzania krzywizny (próbki). */
const CURVATURE_SMOOTH_HALF = 6;

export class TrackFrame {
  readonly length: number;
  readonly count: number;
  /** Lewa/prawa współrzędna próbek osi. */
  private readonly xs: Float64Array;
  private readonly ys: Float64Array;
  private readonly nxs: Float64Array;
  private readonly nys: Float64Array;
  private readonly txs: Float64Array;
  private readonly tys: Float64Array;
  private readonly ss: Float64Array;
  /** Długość segmentu od punktu i do i+1 (m). */
  private readonly segLen: Float64Array;
  /** Krzywizna sygnowana, wygładzona (1/m). */
  readonly curvature: Float64Array;
  /** Preferowane odchylenie linii wyścigowej (m) dla każdego punktu. */
  readonly racingLine: Float64Array;
  /** Szerokość toru w punkcie (m). */
  readonly width: Float64Array;

  constructor(geometry: TrackGeometry) {
    const pts = geometry.points;
    const n = pts.length;
    this.count = n;
    this.length = geometry.length;
    this.xs = new Float64Array(n);
    this.ys = new Float64Array(n);
    this.nxs = new Float64Array(n);
    this.nys = new Float64Array(n);
    this.txs = new Float64Array(n);
    this.tys = new Float64Array(n);
    this.ss = new Float64Array(n);
    this.segLen = new Float64Array(n);
    this.width = new Float64Array(n);
    const raw = new Float64Array(n);

    for (let i = 0; i < n; i++) {
      const p = pts[i];
      this.xs[i] = p.position.x;
      this.ys[i] = p.position.y;
      this.nxs[i] = p.normal.x;
      this.nys[i] = p.normal.y;
      this.txs[i] = p.tangent.x;
      this.tys[i] = p.tangent.y;
      this.ss[i] = p.distance;
      this.width[i] = p.width;
      raw[i] = p.signedCurvature;
    }
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const nextDist = next === 0 ? this.length : this.ss[next];
      this.segLen[i] = nextDist - this.ss[i];
    }

    // Krzywizna wygładzona oknem kołowym — usuwa szum próbkowania.
    this.curvature = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = -CURVATURE_SMOOTH_HALF; k <= CURVATURE_SMOOTH_HALF; k++) {
        sum += raw[(i + k + n * 4) % n];
      }
      this.curvature[i] = sum / (2 * CURVATURE_SMOOTH_HALF + 1);
    }

    // Linia wyścigowa: na zewnątrz nadchodzącego zakrętu.
    // Większy promień po zewnętrznej = mniejsza krzywizna = wyższa prędkość w łuku.
    // Patrzymy RACING_LINE_LOOKAHEAD_M w przód na szczyt krzywizny i przesuwamy się
    // przeciwnie do jego znaku; wygładzenie usuwa skoki przy zmianie szczytu.
    const maxOffset = RACING_LINE_MAX_OFFSET;
    const lookSamples = Math.max(1, Math.round(RACING_LINE_LOOKAHEAD_M / 2));
    const peakOffset = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let peak = 0;
      for (let k = 0; k <= lookSamples; k++) {
        const c = this.curvature[(i + k) % n];
        if (Math.abs(c) > Math.abs(peak)) peak = c;
      }
      const magnitude = Math.min(maxOffset, (Math.abs(peak) / RACING_LINE_REF_CURVATURE) * maxOffset);
      peakOffset[i] = -Math.sign(peak) * magnitude;
    }
    this.racingLine = new Float64Array(n);
    const smoothHalf = Math.round(RACING_LINE_SMOOTH_M / 2);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = -smoothHalf; k <= smoothHalf; k++) sum += peakOffset[(i + k + n * 4) % n];
      this.racingLine[i] = sum / (2 * smoothHalf + 1);
    }
  }

  /** Indeks próbki o dystansie ≥ s (wyszukiwanie binarne). */
  indexAt(s: number): number {
    const target = ((s % this.length) + this.length) % this.length;
    let lo = 0;
    let hi = this.count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.ss[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    return lo >= this.count ? 0 : lo;
  }

  /** Dystans wzdłuż toru punktu o indeksie `index` (m). */
  distanceAt(index: number): number {
    return this.ss[index];
  }

  /**
   * Rzutuje punkt świata na tor. Podając `hint` (poprzedni indeks),
   * przeszukuje tylko okno wokół niego; bez podpowiedzi — cały tor.
   */
  project(x: number, y: number, hint?: number): FrameProjection {
    const n = this.count;
    let bestDist2 = Infinity;
    let bestIndex = 0;
    let bestT = 0;

    const test = (i: number) => {
      const j = (i + 1) % n;
      const ax = this.xs[i];
      const ay = this.ys[i];
      const abx = this.xs[j] - ax;
      const aby = this.ys[j] - ay;
      const len2 = abx * abx + aby * aby || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * abx + (y - ay) * aby) / len2));
      const qx = ax + t * abx - x;
      const qy = ay + t * aby - y;
      const d2 = qx * qx + qy * qy;
      if (d2 < bestDist2) {
        bestDist2 = d2;
        bestIndex = i;
        bestT = t;
      }
    };

    if (hint === undefined) {
      for (let i = 0; i < n; i++) test(i);
    } else {
      for (let k = -SEARCH_WINDOW; k <= SEARCH_WINDOW; k++) {
        test((((hint + k) % n) + n) % n);
      }
    }

    const i = bestIndex;
    const j = (i + 1) % n;
    const t = bestT;
    const qx = this.xs[i] + t * (this.xs[j] - this.xs[i]);
    const qy = this.ys[i] + t * (this.ys[j] - this.ys[i]);

    let s = this.ss[i] + t * this.segLen[i];
    if (s >= this.length) s -= this.length;

    // Normalna i styczna interpolowane między końcami segmentu.
    let nx = this.nxs[i] * (1 - t) + this.nxs[j] * t;
    let ny = this.nys[i] * (1 - t) + this.nys[j] * t;
    const nLen = Math.hypot(nx, ny) || 1;
    nx /= nLen;
    ny /= nLen;
    const tx = this.txs[i] * (1 - t) + this.txs[j] * t;
    const ty = this.tys[i] * (1 - t) + this.tys[j] * t;

    const d = (x - qx) * nx + (y - qy) * ny;

    return { s, d, index: i, x: qx, y: qy, heading: Math.atan2(ty, tx) };
  }

  /** Kierunek osi toru w punkcie o indeksie `index` (rad). */
  headingAt(index: number): number {
    return Math.atan2(this.tys[index], this.txs[index]);
  }

  /** Krzywizna sygnowana linii jazdy przy odchyleniu `offset` (1/m), dodatnia = zakręt w lewo. */
  signedLineCurvatureAt(index: number, offset: number): number {
    const k = this.curvature[index];
    const denom = 1 - offset * k;
    return Math.abs(denom) < 0.05 ? k / 0.05 : k / denom;
  }

  /** Odchylenie linii wyścigowej (m) w punkcie o indeksie `index`. */
  lineOffsetAt(index: number): number {
    return this.racingLine[index];
  }

  /** Krzywizna linii jazdy przy odchyleniu `offset` od osi (1/m). */
  lineCurvatureAt(index: number, offset: number): number {
    const k = this.curvature[index];
    const denom = 1 - offset * k;
    // Linia wewnątrz zakrętu o R mniejszym niż odchylenie: zabezpieczenie.
    return Math.abs(denom) < 0.05 ? k / 0.05 : k / denom;
  }

  /** Współrzędne osi toru w punkcie o indeksie `index`. */
  pointAt(index: number): { x: number; y: number; nx: number; ny: number } {
    return { x: this.xs[index], y: this.ys[index], nx: this.nxs[index], ny: this.nys[index] };
  }

  /** Długość segmentu od punktu `index` (m). */
  segmentLength(index: number): number {
    return this.segLen[index];
  }
}
