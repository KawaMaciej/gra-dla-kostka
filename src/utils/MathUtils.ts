/**
 * Narzędzia matematyczne używane przez silnik fizyczny i geometrię toru.
 *
 * Konwencje:
 *  - kąty w radianach (chyba że nazwa zawiera `Deg`),
 *  - jednostki SI (metry, sekundy, kilogramy, niutony, m/s).
 */

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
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

export function formatClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds)) return '--:--.--';
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const ss = s.toFixed(3).padStart(6, '0');
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${ss}` : `${pad(m)}:${ss}`;
}