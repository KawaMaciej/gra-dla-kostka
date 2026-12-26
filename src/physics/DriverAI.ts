/**
 * DriverAI — decyzje wyścigowe kierowcy (ETAP 4).
 *
 * Warstwa NAD sterowaniem z ETAP 2 (DriverController):
 *  - wykrywanie bolidu przed sobą w korytarzu (s, d),
 *  - decyzja: tor wyprzedzania (zmiana linii) albo trzymanie toru (obrona),
 *  - adaptacja prędkości docelowej do bolidu przed (nie wjeżdżać w tyłek),
 *  - pamięć kontaktu: chwilowe odjechanie od linii po kolizji.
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
  AVOID_MEMORY_S,
  FOLLOW_GAIN,
  FOLLOW_GAP_M,
  FOLLOW_MAX_BRAKE,
  OVERTAKE_LOOKAHEAD_M,
  RACING_LINE_MAX_OFFSET,
  CAR_RADIUS,
  ALONGSIDE_M,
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
}

/** Stan pamięci kierowcy — per kierowca. */
interface AvoidMemory {
  /** Kierunek odjechania od linii po kontakcie (+1/-1). */
  direction: number;
  /** Czas wygaśnięcia pamięci (czas symulacji, s). */
  until: number;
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
    this.lastDecision.clear();
  }

  /** Decyzja po kontakcie: kierowca odjeżdża od linii w wolną stronę. */
  noteContact(driverId: string, otherLateral: number, myLateral: number, simTime: number): void {
    // Odjeżdżamy w stronę, po której jest więcej asfaltu.
    const direction = myLateral <= otherLateral ? 1 : -1;
    this.avoid.set(driverId, { direction, until: simTime + AVOID_MEMORY_S });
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
        if (mem && simTime < mem.until) {
          decision.laneAdjust = mem.direction * 1.2;
        } else if (mem) {
          this.avoid.delete(car.driverId);
        }

        // 2. Bolid przed: ten sam korytarz (|Δd| mały) i w zasięgu widzenia.
        // Na gridzie (lapsCompleted < 0) bolidy jadą kolumną — bez manewrów.
        const target = car.lapsCompleted >= 0 ? this.findCarAhead(car, cars) : null;
        if (target) {
      const gap = this.gapAhead(car, target);
      // Atrybuty decydujące o jakości manewru są celu (obrona) i atakującego.
      const attrs = this.attributesOf(target.driverId) ?? DEFAULT_ATTRIBUTES;

      decision.targetId = target.driverId;
      decision.mode = 'overtaking';

      // Prędkość: regulator odstępu. Poniżej bezpiecznego odstępu limit spada
      // poniżej prędkości celu, więc bolid odstaje i odstęp rośnie (bez tego
      // bolid za liderem jechał z jego prędkością i stykał się z nim w kółko).
      decision.speedCap = target.speed + clamp(FOLLOW_GAIN * (gap - FOLLOW_GAP_M), -FOLLOW_MAX_BRAKE, FOLLOW_MAX_BRAKE);

            // Linia: zmiana toru gdy atrybuty na to pozwalają i jest miejsce.
      const myAttrs = this.attributesOf(car.driverId) ?? DEFAULT_ATTRIBUTES;
      const overtakeSkill = clamp(myAttrs.overtaking / 100, 0, 1);
      const defendSkill = clamp(attrs.defending / 100, 0, 1);
      const room = this.roomOnSide(car, cars);
      if (gap < OVERTAKE_LOOKAHEAD_M && room.free > 1.5 && overtakeSkill > 0.35) {
        // Odjeżdżamy na zewnątrz linii celu (większy promień = szybciej).
        decision.laneAdjust = room.side * Math.min(2.5, room.free * 0.8) * (0.6 + 0.4 * overtakeSkill);
      } else if (defendSkill > 0.5 && gap < 25) {
        // Obrona: zasłaniamy linię celu, ale bez szaleństw.
        decision.mode = 'defending';
        decision.laneAdjust = room.side * Math.min(1.5, room.free * 0.5) * defendSkill;
      }
    }

        // 3. Ograniczenia: cel jazdy (linia + korekta) musi zostać na asfalcie.
    // laneBias jest już zklampowany do ±RACING_LINE_MAX_OFFSET w DriverController,
    // więc limitujemy sumę — inaczej korekta AI wypychałaby bolid poza krawędź.
    const base = clamp(car.lateralOffset, -RACING_LINE_MAX_OFFSET, RACING_LINE_MAX_OFFSET);
    const maxLane = Math.max(0, RACING_LINE_MAX_OFFSET - Math.abs(base));
    decision.laneAdjust = clamp(decision.laneAdjust, -maxLane, maxLane);

    this.lastDecision.set(car.driverId, decision);
    return decision;
  }

  // ── Pomocnicze ─────────────────────────────────────────────────────────────

  /**
   * Bolid przed `car`: najbliższy wzdłużny w tym samym korytarzu bocznym
   * (|Δd| < 2·CAR_RADIUS + 1) i w promieniu OVERTAKE_LOOKAHEAD_M.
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
      if (Math.abs(other.lateralOffset - car.lateralOffset) > 2 * CAR_RADIUS + 1) continue;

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

  /**
   * Strona do zmiany toru i wolne miejsce na niej:
   *  - free = min(zapas do krawędzi, odstęp do bolidu stojącego obok po tej stronie) − margines;
   *  - bolid obok (w zasięgu ±ALONGSIDE_M wzdłuż toru) po danej stronie blokuje ją.
   * Wcześniej liczono to względem celu, przez co dwa bolidy obok siebie
   * wybierały przeciwne strony i zderzały się bokiem (ETAP 4).
   */
  private roomOnSide(car: CarState, cars: CarState[]): { side: number; free: number } {
    const L = this.frame.length;
    const halfWidth = this.frame.width[this.frame.indexAt(car.trackDistance)] / 2;
    let best = { side: 1, free: -Infinity };

    for (const side of [1, -1]) {
      const edge = side > 0 ? halfWidth - car.lateralOffset : halfWidth + car.lateralOffset;
      let clearance = Infinity;
      for (const other of cars) {
        if (other.driverId === car.driverId || other.retired || other.finishTime !== null) continue;
        let ds = other.trackDistance - car.trackDistance;
        if (ds < -L / 2) ds += L;
        else if (ds > L / 2) ds -= L;
        if (Math.abs(ds) > ALONGSIDE_M) continue;
        const dLat = (other.lateralOffset - car.lateralOffset) * side;
        if (dLat > 0) clearance = Math.min(clearance, dLat - 2 * CAR_RADIUS);
      }
      const free = Math.min(edge - CAR_RADIUS, clearance);
      if (free > best.free) best = { side, free };
    }
    return best;
  }
}
