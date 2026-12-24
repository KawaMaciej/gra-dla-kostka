/**
 * SimulationClock — zarządza czasem symulacji.
 *
 * Rozróżnia czas ścienny (wall time, ms z `performance.now()`) od czasu
 * symulacji (simTime, sekundy). Mnożnik `speed` skaluje simTime.
 *
 * Algorytm fixed-timestep:
 *   accumulator += wallDelta * speed
 *   while (accumulator >= fixedDt) { tick(); accumulator -= fixedDt; }
 *   interpolationAlpha = accumulator / fixedDt   (dla renderu)
 *
 * `fixedHz` = 120 → fixedDt ≈ 8.33 ms (zgodnie z projekt.md §11).
 * Clamp wallDelta do 100 ms zapobiega "spiral of death" po focus-blur.
 */
export class SimulationClock {
  readonly fixedDt: number;

  private _simTime = 0;
  private _accumulator = 0;
  private _speed = 1;
  private _paused = false;
  private _lastWall = 0;
  private _started = false;

  constructor(fixedHz = 120) {
    this.fixedDt = 1 / fixedHz;
  }

  // ── gettery ──────────────────────────────────────────────────────────────

  get simTime(): number {
    return this._simTime;
  }

  get speed(): number {
    return this._speed;
  }

  get paused(): boolean {
    return this._paused;
  }

  /**
   * Frakcja bieżącego kroku (0..1) — do interpolacji stanu wizualnego
   * między poprzednim a bieżącym tikiem fizyki.
   */
  get interpolationAlpha(): number {
    return this._accumulator / this.fixedDt;
  }

  // ── kontrola ─────────────────────────────────────────────────────────────

  setSpeed(speed: number): void {
    this._speed = Math.max(0.0625, speed); // minimum 1/16×
  }

  setPaused(paused: boolean): void {
    this._paused = paused;
    if (!paused) {
      // Po wznowieniu resetujemy lastWall, by nie "zsumować" pauzy do dt.
      this._lastWall = performance.now();
    }
  }

  reset(): void {
    this._simTime = 0;
    this._accumulator = 0;
    this._paused = false;
    this._started = false;
    this._lastWall = 0;
  }

  // ── ticking ──────────────────────────────────────────────────────────────

  /**
   * Wywołaj raz na klatkę (z `requestAnimationFrame`).
   * Zwraca liczbę tików fizyki wykonanych w tej klatce (0 lub więcej).
   * Callback `onTick(dt, simTime)` jest wołany dla każdego tiku.
   */
  update(wallNow: number, onTick: (dt: number, simTime: number) => void): number {
    if (!this._started) {
      this._lastWall = wallNow;
      this._started = true;
      return 0;
    }

    if (this._paused) {
      this._lastWall = wallNow;
      return 0;
    }

    const wallDeltaMs = wallNow - this._lastWall;
    this._lastWall = wallNow;

    // Clamp: ignoruj klatki dłuższe niż 100 ms (np. po utracie focusu).
    const wallDelta = Math.min(wallDeltaMs / 1000, 0.1);

    this._accumulator += wallDelta * this._speed;

    let ticks = 0;
    while (this._accumulator >= this.fixedDt) {
      this._accumulator -= this.fixedDt;
      this._simTime += this.fixedDt;
      onTick(this.fixedDt, this._simTime);
      ticks++;
    }

    return ticks;
  }
}
