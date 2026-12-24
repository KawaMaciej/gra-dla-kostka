/**
 * GameLoop — spina SimulationClock z requestAnimationFrame.
 *
 * Odpowiada wyłącznie za rytm wywołań:
 *   rAF → clock.update() → onTick × N → onFrame(alpha)
 *
 * Logika gry (fizyka, AI, timing) trafia do callbacków, nie tutaj.
 */

import { SimulationClock } from './SimulationClock';

export interface GameLoopCallbacks {
  /**
   * Callback wywoływany dla każdego tiku fizyki (fixed timestep).
   * `dt` — rozmiar kroku w sekundach (const).
   * `simTime` — narastający czas symulacji po tym tiku.
   */
  onTick: (dt: number, simTime: number) => void;
  /**
   * Callback wywoływany raz na klatkę renderowania, po wszystkich tikach.
   * `alpha` — frakcja bieżącego kroku (0..1) do interpolacji renderu.
   * `wallTime` — czas ścienny z performance.now().
   */
  onFrame: (alpha: number, wallTime: number) => void;
}

export class GameLoop {
  private clock: SimulationClock;
  private callbacks: GameLoopCallbacks;
  private rafId: number | null = null;

  constructor(clock: SimulationClock, callbacks: GameLoopCallbacks) {
    this.clock = clock;
    this.callbacks = callbacks;
  }

  start(): void {
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private tick = (wallTime: number): void => {
    this.rafId = requestAnimationFrame(this.tick);

    this.clock.update(wallTime, this.callbacks.onTick);
    this.callbacks.onFrame(this.clock.interpolationAlpha, wallTime);
  };
}
