/**
 * Narzędzia matematyczne używane przez silnik fizyczny i geometrię toru.
 *
 * Konwencje:
 *  - kąty w radianach (chyba że nazwa zawiera `Deg`),
 *  - jednostki SI (metry, sekundy, kilogramy, niutony, m/s).
 */

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function degToRad(deg: number): number {
  return deg * DEG2RAD;
}

export function radToDeg(rad: number): number {
  return rad * RAD2DEG;
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function inverseLerp(a: number, b: number, value: number): number {
  if (b === a) return 0;
  return (value - a) / (b - a);
}

export function mapRange(
  value: number,
  inMin: number,
  inMax: number,
  outMin: number,
  outMax: number,
): number {
  return lerp(outMin, outMax, inverseLerp(inMin, inMax, value));
}

/** Najkrótsza różnica kątowa między dwoma kątami (wynik w zakresie -PI..PI). */
export function shortestAngle(from: number, to: number): number {
  let delta = to - from;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  return delta;
}

/**
 * Interpolacja cykliczna (kąty / wartości okresowe). `t` z zakresu 0..1.
 * Zapobiega skokom pozycji przy przejściu przez 0 lub 2*PI.
 */
export function lerpCyclic(a: number, b: number, t: number): number {
  return a + shortestAngle(a, b) * t;
}

export function smoothstep(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

/**
 * Odległość euklidesowa między punktami. `b` musi mieć pola x i y.
 */
export function distance(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

export function distanceSquared(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

/** Suma kontrolna (djb2) — używana do stabilnych, odtwarzalnych hashy danych toru. */
export function hashString(input: string): number {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 33) ^ input.charCodeAt(i);
  }
  return hash >>> 0;
}

/** Liczba pseudolosowa z ziarna — deterministyczna, bez zależności od `Math.random`. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 0xffffffff;
  };
}

export function formatSeconds(value: number, decimals = 3): string {
  if (!Number.isFinite(value)) return '—';
  return value.toFixed(decimals);
}

export function formatLapDelta(seconds: number): string {
  if (!Number.isFinite(seconds)) return '—';
  const sign = seconds > 0.0005 ? '+' : seconds < -0.0005 ? '-' : '';
  return `${sign}${Math.abs(seconds).toFixed(3)}`;
}

export function formatClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds)) return '--:--.--';
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const ss = s.toFixed(3).padStart(6, '0');
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${ss}` : `${pad(m)}:${ss}`;
}