/**
 * DriverAI — decyzje wyścigowe kierowcy (ETAP 4).
 *
 * Warstwa NAD sterowaniem z ETAP 2 (DriverController):
 *  - wykrywanie bolidu przed sobą w korytarzu (s, d),
 *  - decyzja: tor wyprzedzania (zmiana linii) albo trzymanie toru (obrona),
 *  - adaptacja prędkości docelowej do bolidu przed (nie wjeżdżać w tyłek),
 *  - pamięć kontaktu: chwilowe odjechanie od linii po kolizji.
 *
 * Trzy pasy ruchu (−4, 0, +4 m od osi):
 *  - bez przeszkód bolid jedzie linią wyścigową,
 *  - zablokowany wybiera wolny sąsiedni pas i trzyma go, aż minie cel,
 *  - z bolidem obok trzyma swój pas, więc można jechać po dwóch i trzech.
 *
 * Decyzje są deterministyczne (atrybuty kierowcy + stan wyścigu),
 * bez RNG — powtarzalność wyścigu jest założeniem projektowym.
 */
import type { CarState } from '../core/GameState';
import type { Driver } from '../drivers/Driver';
import { DEFAULT_ATTRIBUTES } from '../drivers/DriverAttributes';
import type { TrackFrame } from './TrackFrame';
import { clamp } from '../utils/MathUtils';
import {
  ALONGSIDE_M,
  ATTACK_SAFE_GAP_M,
  AVOID_MEMORY_S,
  BARRIER_MARGIN_M,
  CAR_RADIUS,
  FOLLOW_GAIN,
  FOLLOW_GAP_M,
  FOLLOW_MAX_BRAKE,
  LANE_CLOSING_TIME_S,
  LANE_GAIN_M,
  LANE_SEEK_GAP_M,
  OVERTAKE_COMMIT_TIMEOUT_S,
  OVERTAKE_GIVE_UP_M,
  OVERTAKE_LOOKAHEAD_M,
  TRACK_LANE_M,
} from './constants';

/** Tryb jazdy kierowcy w bieżącym odcinku. */
export type RaceMode = 'normal' | 'overtaking' | 'defending';

/** Decyzja AI dla jednego bolidu na jednym tiku. */
export interface AIDecision {
  /** Tryb, w którym bolid jedzie. */
  mode: RaceMode;
  /** Id bolidu, którego dotyczy decyzja (jeśli jest cel). */
  targetId: string | null;
  /** Dodatkowe przesunięcie linii (m), dodawane do laneBias. */
  laneAdjust: number;
  /** Limit prędkości docelowej (m/s) względem bolidu przed; Infinity = brak. */
  speedCap: number;
  /** Pas ruchu: cel odchylenia od osi toru (m); brak = linia wyścigowa. */
  laneTarget?: number;
}

/** Stan pamięci kierowcy — per kierowca. */
interface AvoidMemory {
  /** Kierunek odjechania od linii po kontakcie (+1/-1). */
  direction: number;
  /** Czas wygaśnięcia pamięci (czas symulacji, s). */
  until: number;
}

/** Zdecydowane wyprzedzanie (ETAP 13): manewr podjęty raz i podtrzymywany do końca. */
interface OvertakeCommit {
  /** Id bolidu, którego wyprzedzamy. */
  targetId: string;
  /** Wybrany pas: odchylenie od osi toru (m). */
  lane: number;
  /** Czas startu manewru (s symulacji) — limit OVERTAKE_COMMIT_TIMEOUT_S. */
  startedAt: number;
}

/**
 * Trwałe decyzje AI dla wszystkich bolidów.
 * Wywoływane raz na tik gry, przed fizyką każdego bolidu.
 */
export class DriverAI {
  private frame: TrackFrame;
  /** Atrybuty kierowców: driverId → Driver (dostarczane przez Game). */
  private drivers = new Map<string, Driver>();
  /** Pamięć unikania: driverId → ostatni kontakt. */
  private avoid = new Map<string, AvoidMemory>();
  /** Zdecydowane wyprzedzanie: driverId → trwający manewr (ETAP 13). */
  private commit = new Map<string, OvertakeCommit>();
  /** Ostatnia decyzja per kierowca (do UI/statystyk). */
  private lastDecision = new Map<string, AIDecision>();

  constructor(frame: TrackFrame) {
    this.frame = frame;
  }

  /** Rejestruje kierowców (dostęp do atrybutów przy decyzjach). */
  registerDrivers(drivers: Driver[]): void {
    for (const d of drivers) this.drivers.set(d.id, d);
  }

  /** Atrybuty kierowcy (jeśli znany). */
  private attributesOf(driverId: string): Driver['attributes'] | undefined {
    return this.drivers.get(driverId)?.attributes;
  }

  /** Reset pamięci (restart wyścigu). */
  reset(): void {
    this.avoid.clear();
    this.commit.clear();
    this.lastDecision.clear();
  }

  /** Decyzja po kontakcie: kierowca odjeżdża od linii w wolną stronę; manewr przerywany. */
  noteContact(driverId: string, otherLateral: number, myLateral: number, simTime: number): void {
    // Odjeżdżamy w stronę, po której jest więcej asfaltu.
    const direction = myLateral <= otherLateral ? 1 : -1;
    this.avoid.set(driverId, { direction, until: simTime + AVOID_MEMORY_S });
    // Kontakt w trakcie zdecydowanego wyprzedzania = manewr udaremniony (ETAP 13).
    this.commit.delete(driverId);
  }

  /** Ostatnia decyzja kierowcy (do UI/statystyk). */
  getDecision(driverId: string): AIDecision | undefined {
    return this.lastDecision.get(driverId);
  }

  /** Decyzja dla bolidu `car` przy czasie symulacji `simTime`. */
  decide(car: CarState, cars: CarState[], simTime: number): AIDecision {
    const decision: AIDecision = {
      mode: 'normal',
      targetId: null,
      laneAdjust: 0,
      speedCap: Infinity,
    };

    // 1. Pamięć po kontakcie — chwilowe odjechanie od linii.
    const mem = this.avoid.get(car.driverId);
    const memActive = mem !== undefined && simTime < mem.until;
    if (memActive && mem) {
      decision.laneAdjust = mem.direction * 1.2;
    } else if (mem) {
      this.avoid.delete(car.driverId);
    }

    // 2. Trwający commit: trzymamy wybrany pas, aż cel zostanie z tyłu lub daleko z przodu.
    const half = this.frame.width[this.frame.indexAt(car.trackDistance)] / 2;
    const limit = Math.max(0, half - BARRIER_MARGIN_M);
    const running = this.commit.get(car.driverId);
    if (running) {
      const target = cars.find((o) => o.driverId === running.targetId) ?? null;
      const alive = target !== null && !target.retired && target.finishTime === null;
      const ds = alive && target ? this.signedGap(car, target) : 0;
      // Po minięciu celu pas trzymamy, dopóki jest obok — powrót od razu na linię to kontakt bokiem.
      const stillWorth =
        alive && ds > -ALONGSIDE_M && ds <= OVERTAKE_GIVE_UP_M &&
        simTime - running.startedAt <= OVERTAKE_COMMIT_TIMEOUT_S;
      if (stillWorth && target) {
        decision.mode = 'overtaking';
        decision.targetId = target.driverId;
        decision.laneTarget = running.lane;
      } else {
        this.commit.delete(car.driverId);
      }
    }

    // 3. Bolid przed w tym samym korytarzu: szukamy wolnego pasa z trzech.
    // Na gridzie (lapsCompleted < 0) bolidy jadą kolumną — bez manewrów.
    const ahead = car.lapsCompleted >= 0 ? this.findCarAhead(car, cars) : null;
    const attacker = (this.attributesOf(car.driverId) ?? DEFAULT_ATTRIBUTES).overtaking / 100 > 0.35;
    if (ahead && !this.commit.has(car.driverId)) {
      const gap = this.gapAhead(car, ahead);
      decision.targetId = ahead.driverId;
      // Im szybciej się zbliżamy, tym wcześniej szukamy pasa (okno do OVERTAKE_LOOKAHEAD_M).
      const closing = Math.max(0, car.speed - ahead.speed);
      const seekGap = Math.min(OVERTAKE_LOOKAHEAD_M, LANE_SEEK_GAP_M + closing * LANE_CLOSING_TIME_S);
      if (!memActive && gap <= seekGap && attacker) {
        // Wolnego pasa może brakować — wtedy bierzemy ten z największą luką, byle inny niż obecny.
        const lane = this.freeLane(car, cars, gap, limit) ?? this.roomierLane(car, cars, limit);
        if (lane !== null) {
          this.commit.set(car.driverId, { targetId: ahead.driverId, lane, startedAt: simTime });
          decision.mode = 'overtaking';
          decision.laneTarget = lane;
        }
      }
    }

    // 4. Bez manewru, ale z bolidem obok: trzymamy swój pas, żeby na niego nie zjechać
    // (dzięki temu da się jechać po dwóch i trzech obok siebie).
    if (decision.laneTarget === undefined && !memActive && car.lapsCompleted >= 0 && this.hasNeighbour(car, cars)) {
      decision.laneTarget = clamp(this.laneNearest(car.lateralOffset), -limit, limit);
    }

    // 5. Regulator odstępu: względem najbliższego bolidu w swoim korytarzu. Poniżej bezpiecznego
    // odstępu limit spada poniżej jego prędkości, więc bolid nie wjeżdża w tył.
    // Atakujący, który wybrał pas na wyprzedzanie, nie hamuje do tempa lidera — jedzie dalej
    // i szuka miejsca; hamuje dopiero, gdy luka spadnie poniżej ATTACK_SAFE_GAP_M.
    if (ahead) {
      const gap = this.gapAhead(car, ahead);
      const attacking = attacker && decision.mode === 'overtaking' && decision.targetId === ahead.driverId;
      if (!attacking || gap < ATTACK_SAFE_GAP_M) {
        decision.speedCap = ahead.speed + clamp(FOLLOW_GAIN * (gap - FOLLOW_GAP_M), -FOLLOW_MAX_BRAKE, FOLLOW_MAX_BRAKE);
      }
    }

    // 6. Odjazd po kontakcie mieści się na asfalcie.
    const maxPlus = Math.max(0, limit - car.lateralOffset);
    const maxMinus = Math.max(0, limit + car.lateralOffset);
    decision.laneAdjust = clamp(decision.laneAdjust, -maxMinus, maxPlus);

    this.lastDecision.set(car.driverId, decision);
    return decision;
  }

  // ── Pomocnicze ─────────────────────────────────────────────────────────────

  /**
   * Bolid przed `car`: najbliższy wzdłużny w tym samym korytarzu bocznym
   * (|Δd| < 2·CAR_RADIUS + 0,4 — węziej niż rozstaw pasów) i w promieniu OVERTAKE_LOOKAHEAD_M.
   */
  private findCarAhead(car: CarState, cars: CarState[]): CarState | null {
    const L = this.frame.length;
    let best: CarState | null = null;
    let bestGap = Infinity;

    for (const other of cars) {
      if (other.driverId === car.driverId) continue;
      if (other.retired || other.finishTime !== null) continue;

      // Dystans wzdłużny od `car` do `other` (cyklicznie, w przód).
      let gap = other.trackDistance - car.trackDistance;
      if (gap < -L / 2) gap += L;
      else if (gap > L / 2) gap -= L;
      if (gap <= 0 || gap > OVERTAKE_LOOKAHEAD_M) continue;

      // Ten sam korytarz?
      if (Math.abs(other.lateralOffset - car.lateralOffset) > 2 * CAR_RADIUS + 0.4) continue;

      if (gap < bestGap) {
        bestGap = gap;
        best = other;
      }
    }
    return best;
  }

  /** Dystans wzdłużny od `car` do `target` (m), w przód po torze. */
  private gapAhead(car: CarState, target: CarState): number {
    const L = this.frame.length;
    let gap = target.trackDistance - car.trackDistance;
    if (gap < -L / 2) gap += L;
    else if (gap > L / 2) gap -= L;
    return Math.max(0, gap);
  }

  /** Dystans wzdłużny ze znakiem od `car` do `other` (dodatni: `other` przed nami). */
  private signedGap(car: CarState, other: CarState): number {
    const L = this.frame.length;
    let gap = other.trackDistance - car.trackDistance;
    if (gap < -L / 2) gap += L;
    else if (gap > L / 2) gap -= L;
    return gap;
  }

  /** Najbliższy z trzech pasów (−TRACK_LANE_M, 0, +TRACK_LANE_M). */
  private laneNearest(offset: number): number {
    return clamp(Math.round(offset / TRACK_LANE_M), -1, 1) * TRACK_LANE_M;
  }

  /**
   * Pas z największą wolną przestrzenią przed bolidem — tylko sąsiedni lub bieżący, bez bolidu
   * obok i bez nadjeżdżającego tuż z tyłu. null, gdy żaden nie daje wyraźnie więcej niż obecne `gap`.
   */
  private freeLane(car: CarState, cars: CarState[], gap: number, limit: number): number | null {
    const current = this.laneNearest(car.lateralOffset);
    let best: number | null = null;
    let bestFree = gap + LANE_GAIN_M;
    for (const lane of [current - TRACK_LANE_M, current, current + TRACK_LANE_M]) {
      if (Math.abs(lane) > TRACK_LANE_M) continue;
      const aim = clamp(lane, -limit, limit);
      let free = OVERTAKE_LOOKAHEAD_M;
      for (const other of cars) {
        if (other.driverId === car.driverId || other.retired || other.finishTime !== null) continue;
        if (Math.abs(other.lateralOffset - aim) >= 2 * CAR_RADIUS) continue;
        const ds = this.signedGap(car, other);
        if (ds > ALONGSIDE_M) free = Math.min(free, ds);
        else if (ds >= -ALONGSIDE_M - Math.max(0, other.speed - car.speed)) free = -1;
      }
      if (free > bestFree) {
        best = aim;
        bestFree = free;
      }
    }
    return best;
  }

  /**
   * Pas o największej wolnej przestrzeni, gdy żaden nie daje wyraźnego zysku (freeLane → null).
   * Zwraca null, jeśli najlepszy to pas obecny (zmiana nic nie daje) albo żaden nie jest wolny.
   */
  private roomierLane(car: CarState, cars: CarState[], limit: number): number | null {
    const current = this.laneNearest(car.lateralOffset);
    let best: number | null = null;
    let bestFree = 0;
    for (const lane of [current - TRACK_LANE_M, current + TRACK_LANE_M]) {
      if (Math.abs(lane) > TRACK_LANE_M) continue;
      const aim = clamp(lane, -limit, limit);
      let free = OVERTAKE_LOOKAHEAD_M;
      for (const other of cars) {
        if (other.driverId === car.driverId || other.retired || other.finishTime !== null) continue;
        if (Math.abs(other.lateralOffset - aim) >= 2 * CAR_RADIUS) continue;
        const ds = this.signedGap(car, other);
        if (ds > ALONGSIDE_M) free = Math.min(free, ds);
        else if (ds >= -ALONGSIDE_M - Math.max(0, other.speed - car.speed)) free = -1;
      }
      if (free > bestFree) {
        best = aim;
        bestFree = free;
      }
    }
    return best;
  }

  /** Czy tuż obok (wzdłużnie i bocznie) jedzie inny bolid. */
  private hasNeighbour(car: CarState, cars: CarState[]): boolean {
    for (const other of cars) {
      if (other.driverId === car.driverId || other.retired || other.finishTime !== null) continue;
      if (Math.abs(this.signedGap(car, other)) > ALONGSIDE_M) continue;
      const dLat = Math.abs(other.lateralOffset - car.lateralOffset);
      if (dLat >= CAR_RADIUS && dLat < TRACK_LANE_M + 1) return true;
    }
    return false;
  }
}
