/**
 * Samochód bezpieczeństwa (faza 2A). Wyjeżdża po wycofaniu bolidu na torze, po mocnym kontakcie
 * lub losowo w deszczu. Prowadzi stawkę przez SC_MIN_LAPS okrążeń, potem zielona flaga.
 */
import { seededRandom } from '../utils/MathUtils';
import {
  SC_CONTACT_CHANCE,
  SC_CONTACT_TRIGGER_MS,
  SC_COOLDOWN_LAPS,
  SC_MIN_LAPS,
  SC_RAIN_CHANCE_PER_LAP,
  SC_RETIRE_CHANCE,
} from '../config/settings';
import type { WeatherCondition } from './WeatherSystem';

export class SafetyCarController {
  private readonly rng: () => number;
  private deployedAtLap = 0;
  private active = false;
  private lastLap = 0;
  /** Okrążenie, na którym SC zjechał (start: poza zasięgiem cooldownu). */
  private endedAtLap = -SC_COOLDOWN_LAPS;

  constructor(seed: number, private readonly totalLaps: number) {
    this.rng = seededRandom((seed ^ 0x5c0a) >>> 0 || 1);
  }

  get deployed(): boolean {
    return this.active;
  }

  /** Wywołanie z Game: aktualne okrążenie lidera i warunki pogodowe. Zwraca true, gdy stan się zmienił. */
  update(leaderLap: number, weather: WeatherCondition): boolean {
    const before = this.active;
    if (this.active && leaderLap >= this.deployedAtLap + SC_MIN_LAPS) {
      this.active = false;
      this.endedAtLap = leaderLap;
    }
    if (leaderLap > this.lastLap) {
      this.lastLap = leaderLap;
      if (weather === 'WET' && this.rng() < SC_RAIN_CHANCE_PER_LAP) this.deploy(leaderLap);
    }
    return before !== this.active;
  }

  /** Bolid wycofany na torze (wypadek lub utknięcie). */
  onRetiredOnTrack(leaderLap: number): boolean {
    if (this.rng() >= SC_RETIRE_CHANCE) return false;
    return this.deploy(leaderLap);
  }

  /** Mocny kontakt: losowo wywołuje SC. */
  onContact(closingSpeed: number, leaderLap: number): boolean {
    if (closingSpeed < SC_CONTACT_TRIGGER_MS) return false;
    if (this.rng() >= SC_CONTACT_CHANCE) return false;
    return this.deploy(leaderLap);
  }

  /** Ręczny wjazd SC (admin). Działa też na ostatnich okrążeniach. Zwraca true, gdy stan się zmienił. */
  forceDeploy(leaderLap: number): boolean {
    if (this.active) return false;
    this.active = true;
    this.deployedAtLap = leaderLap;
    return true;
  }

  /** Ręczny zjazd SC (admin). Zwraca true, gdy stan się zmienił. */
  forceEnd(): boolean {
    if (!this.active) return false;
    this.active = false;
    this.endedAtLap = this.lastLap;
    return true;
  }

  /** Automatyczny wjazd (deszcz, kontakt, wycofanie). Po zjeździe obowiązuje cooldown. */
  private deploy(leaderLap: number): boolean {
    // Bez SC na ostatnich okrążeniach — nie ma sensu, a wyścig by się przeciągał.
    if (this.active || leaderLap >= this.totalLaps - 1) return false;
    if (leaderLap < this.endedAtLap + SC_COOLDOWN_LAPS) return false;
    this.active = true;
    this.deployedAtLap = leaderLap;
    return true;
  }
}
