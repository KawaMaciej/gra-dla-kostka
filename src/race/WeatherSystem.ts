/**
 * Pogoda wyścigu (faza 2A): warunki zmieniają się w trakcie wyścigu (Markov na okrążeniach),
 * a wilgoć toru rośnie w deszczu i powoli wysycha. Losowanie jest deterministyczne z ziarna.
 */
import {
  TRACK_DRY_PER_S,
  TRACK_WET_RISE_MIXED_PER_S,
  TRACK_WET_RISE_PER_S,
  WEATHER_CHANGE_PER_LAP,
  WEATHER_START_MIXED_CHANCE,
  WEATHER_START_WET_CHANCE,
} from '../config/settings';
import { clamp, seededRandom } from '../utils/MathUtils';

export type WeatherCondition = 'DRY' | 'MIXED' | 'WET';

export class WeatherSystem {
  private readonly rng: () => number;
  private condition: WeatherCondition;
  private wetness: number;
  private lastLap = 0;

  constructor(seed: number) {
    this.rng = seededRandom((seed ^ 0x5a17) >>> 0 || 1);
    const r = this.rng();
    if (r < WEATHER_START_WET_CHANCE) this.condition = 'WET';
    else if (r < WEATHER_START_WET_CHANCE + WEATHER_START_MIXED_CHANCE) this.condition = 'MIXED';
    else this.condition = 'DRY';
    this.wetness = this.condition === 'WET' ? 0.3 : this.condition === 'MIXED' ? 0.1 : 0;
  }

  get current(): WeatherCondition {
    return this.condition;
  }

  /** Wilgoć toru 0..1 (0 = suchy). */
  get trackWetness(): number {
    return this.wetness;
  }

  /** Krok czasu (s) i numer okrążenia lidera. Zmiana warunków losowana tylko przy nowym okrążeniu. */
  advance(dt: number, leaderLap: number): void {
    if (this.condition === 'WET') this.wetness += TRACK_WET_RISE_PER_S * dt;
    else if (this.condition === 'MIXED') this.wetness += TRACK_WET_RISE_MIXED_PER_S * dt;
    else this.wetness -= TRACK_DRY_PER_S * dt;
    this.wetness = clamp(this.wetness, 0, 1);

    if (leaderLap > this.lastLap) {
      this.lastLap = leaderLap;
      if (this.rng() < WEATHER_CHANGE_PER_LAP) this.condition = this.nextCondition();
    }
  }

  private nextCondition(): WeatherCondition {
    const r = this.rng();
    switch (this.condition) {
      case 'DRY': return r < 0.7 ? 'MIXED' : 'WET';
      case 'MIXED': return r < 0.4 ? 'DRY' : 'WET';
      case 'WET': return r < 0.6 ? 'MIXED' : 'DRY';
    }
  }
}
