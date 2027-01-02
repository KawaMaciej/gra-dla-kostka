/**
 * Bufor snapshotów z serwera i interpolacja. Snapshoty przychodzą ~10 razy na sekundę,
 * a klatki rysujemy ~60 razy, więc między dwoma snapshotami liczymy pozycje pośrednie.
 *
 * Rysujemy stan sprzed `INTERP_DELAY_MS`, żeby zawsze mieć dwa snapshoty do interpolacji.
 * Jeśli sieć się zacina i brakuje nowszych danych, zatrzymujemy się na ostatnim (bez ekstrapolacji).
 */

import type { CarSnapshot, RaceSnapshot } from '../../server/protocol';

export const INTERP_DELAY_MS = 100;
const MAX_KEEP = 40;

interface Timed {
  at: number;
  snap: RaceSnapshot;
}

function lerp(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}

/** Interpolacja kąta po najkrótszej drodze (bez przeskoku przez ±π). */
function lerpAngle(a: number, b: number, k: number): number {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * k;
}

function blend(a: RaceSnapshot, b: RaceSnapshot, k: number): RaceSnapshot {
  const before = new Map<string, CarSnapshot>(a.cars.map((c) => [c.id, c]));
  const cars = b.cars.map((cb): CarSnapshot => {
    const ca = before.get(cb.id);
    if (!ca) return cb;
    return {
      ...cb,
      x: lerp(ca.x, cb.x, k),
      y: lerp(ca.y, cb.y, k),
      h: lerpAngle(ca.h, cb.h, k),
      v: lerp(ca.v, cb.v, k),
    };
  });
  return { ...b, t: lerp(a.t, b.t, k), cars };
}

export class SnapshotBuffer {
  private items: Timed[] = [];

  reset(): void {
    this.items = [];
  }

  push(snap: RaceSnapshot, at: number = performance.now()): void {
    this.items.push({ at, snap });
    if (this.items.length > MAX_KEEP) this.items.shift();
  }

  /** Najnowszy otrzymany snapshot (bez interpolacji) — do panelu. */
  latest(): RaceSnapshot | null {
    return this.items.length ? this.items[this.items.length - 1]!.snap : null;
  }

  /** Stan w chwili `now - INTERP_DELAY_MS`. */
  sample(now: number): RaceSnapshot | null {
    const n = this.items.length;
    if (n === 0) return null;
    const target = now - INTERP_DELAY_MS;
    const first = this.items[0]!;
    const last = this.items[n - 1]!;
    if (target <= first.at) return first.snap;
    if (target >= last.at) return last.snap;

    for (let i = n - 1; i > 0; i--) {
      const a = this.items[i - 1]!;
      const b = this.items[i]!;
      if (a.at <= target && target <= b.at) {
        const span = b.at - a.at;
        const k = span > 0 ? (target - a.at) / span : 1;
        return blend(a.snap, b.snap, k);
      }
    }
    return last.snap;
  }
}
