/**
 * DriverAI — decyzje wyścigowe kierowcy (ETAP 4).
 *
 * Warstwa NAD sterowaniem z ETAP 2 (DriverController):
 *  - wykrywanie bolidu przed sobą w korytarzu (s, d),
 *  - decyzja: tor wyprzedzania (zmiana linii) albo trzymanie toru (obrona),
 *  - adaptacja prędkości docelowej do bolidu przed (nie wjeżdżać w tyłek),
 *  - pamięć kontaktu: chwilowe odjechanie od linii po kolizji.
 *
 * ETAP 13 — zdecydowane wyprzedzanie:
 *  - budżet boczny liczony od KRAWĘDZI asfaltu (tak samo ograniczenie, które
 *    egzekwuje PhysicsEngine), nie od linii jazdy — w zakręcie zawsze zostaje
 *    miejsce na odjazd, zamiast zera przy wewnętrznej linii,
 *  - manewr w dwóch fazach z histerezą: decyzja o commicie zapada się raz
 *    (wymagane miejsce ≥ pół korytarza + krzywizna „wyjście z zakrętu / prosta”)
 *    i TRWA, aż cel zniknie z przodu, minie timeout albo strona zostanie zamknięta
 *    — zamiast przeliczania co tik i ditheringu, który nie wynosił z korytarza.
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
  AVOID_MEMORY_S,
  BARRIER_MARGIN_M,
  CAR_RADIUS,
  FOLLOW_GAIN,
  FOLLOW_GAP_M,
  FOLLOW_MAX_BRAKE,
  OVERTAKE_AHEAD_M,
  OVERTAKE_COMMIT_MIN_M,
  OVERTAKE_COMMIT_ROOM_M,
  OVERTAKE_COMMIT_SHIFT_M,
  OVERTAKE_COMMIT_TIMEOUT_S,
  OVERTAKE_EXIT_DROP,
  OVERTAKE_GIVE_UP_M,
  OVERTAKE_LOOKAHEAD_M,
  OVERTAKE_STRAIGHT_KAPPA,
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

/** Zdecydowane wyprzedzanie (ETAP 13): manewr podjęty raz i podtrzymywany do końca. */
interface OvertakeCommit {
  /** Id bolidu, którego wyprzedzamy. */
  targetId: string;
  /** Wybrana strona (+1/−1). */
  side: number;
  /** Boczne przesunięcie (m) — wynoszenie spoza korytarza „tego samego pasa”. */
  shift: number;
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

    // 2. Trwający commit (ETAP 13): histereza — manewr podtrzymujemy, aż cel
    // zniknie z przodu (wygrane lub porzucone), minie timeout albo strona zostanie
    // zamknięta. Boczny odjazd jest zdecydowany (bez przeliczania co tik), ale
    // regulator odstępu zostaje: nearest-ahead może być kimś innym niż cel
    // (np. autem w linii odjazdu), a wjazd z pełną prędkością w tył koledzy
    // kończył się tarciem.
    const running = this.commit.get(car.driverId);
    if (running) {
      const target = cars.find((o) => o.driverId === running.targetId) ?? null;
      const alive = target !== null && !target.retired && target.finishTime === null;
      const gap = alive && target ? this.gapAhead(car, target) : Infinity;
      const stillWorth =
        alive && gap > 0 && gap <= OVERTAKE_GIVE_UP_M &&
        simTime - running.startedAt <= OVERTAKE_COMMIT_TIMEOUT_S &&
        this.sideRoom(car, cars, running.side) >= OVERTAKE_COMMIT_ROOM_M;
      if (stillWorth && target) {
        decision.mode = 'overtaking';
        decision.targetId = target.driverId;
        // Regulator odstępu względem NAJBLIŻSZEGO bolidu przed (nie tylko celu):
        // przy dużym odstępie limit przewyższa prędkość celu, więc manewr nadal bisa,
        // ale przy zbliżaniu poniżej FOLLOW_GAP_M hamujemy zamiast wjeżdżać z tyłu.
        const ahead = this.findCarAhead(car, cars);
        decision.speedCap = ahead
          ? ahead.speed + clamp(FOLLOW_GAIN * (this.gapAhead(car, ahead) - FOLLOW_GAP_M), -FOLLOW_MAX_BRAKE, FOLLOW_MAX_BRAKE)
          : Infinity;
        decision.laneAdjust = running.side * running.shift;
      } else {
        this.commit.delete(car.driverId);
      }
    }

    // 3. Bolid przed: ten sam korytarz (|Δd| mały) i w zasięgu widzenia.
    // Na gridzie (lapsCompleted < 0) bolidy jadą kolumną — bez manewrów.
    const target = !this.commit.has(car.driverId) && car.lapsCompleted >= 0
      ? this.findCarAhead(car, cars)
      : null;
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

      const myAttrs = this.attributesOf(car.driverId) ?? DEFAULT_ATTRIBUTES;
      const overtakeSkill = clamp(myAttrs.overtaking / 100, 0, 1);
      const defendSkill = clamp(attrs.defending / 100, 0, 1);
      const room = this.roomOnSide(car, cars);
      // Start committed manewru (ETAP 13): miejsce na wyniesienie z korytarza,
      // atrybut wyprzedzania oraz krzywizna „wyjście z zakrętu / prosta” — nie
      // startujemy w strefie hamowania, gdzie bolidy i tak się zlewają. Świeży
      // kontakt też blokuje start: najpierw odjeżdżamy od linii (pamięć unikania).
      const exitReady = this.cornerExitReady(this.frame.indexAt(car.trackDistance));
      if (!memActive && room.free >= OVERTAKE_COMMIT_MIN_M && overtakeSkill > 0.35 && exitReady) {
        const shift = Math.min(room.free, OVERTAKE_COMMIT_SHIFT_M);
        this.commit.set(car.driverId, {
          targetId: target.driverId,
          side: room.side,
          shift,
          startedAt: simTime,
        });
        decision.laneAdjust = room.side * shift;
        // Uwaga: limit prędkości zostaje regulator odstępu z sekcji 3 — decyzyjny
        // jest odjazd boczny, nie jazda bez regulacji (patrz komentarz w sekcji 2).
      } else if (defendSkill > 0.5 && gap < 25) {
        // Obrona: zasłaniamy linię celu, ale bez szaleństw.
        decision.mode = 'defending';
        decision.laneAdjust = room.side * Math.min(1.5, room.free * 0.5) * defendSkill;
      }
    }

    // 4. Ograniczenia (ETAP 13): budżet boczny liczony od KRAWĘDZI asfaltu —
    // ten sam limit, który egzekwuje PhysicsEngine (pół szerokości minus
    // BARRIER_MARGIN_M). Wcześniej liczyliśmy od linii jazdy (±4.5 m), więc przy
    // wewnętrznej linii w zakręcie zostawało ~0 m i kolejki nie dało się rozjeżdżyć.
    const half = this.frame.width[this.frame.indexAt(car.trackDistance)] / 2;
    const limit = Math.max(0, half - BARRIER_MARGIN_M);
    const maxPlus = Math.max(0, limit - car.lateralOffset);
    const maxMinus = Math.max(0, limit + car.lateralOffset);
    decision.laneAdjust = clamp(decision.laneAdjust, -maxMinus, maxPlus);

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
   * Strona do zmiany toru i wolne miejsce na niej: ta ze zwycięskim `sideRoom`.
   * Wcześniej liczono to względem celu, przez co dwa bolidy obok siebie
   * wybierały przeciwne strony i zderzały się bokiem (ETAP 4).
   */
  private roomOnSide(car: CarState, cars: CarState[]): { side: number; free: number } {
    let best = { side: 1, free: -Infinity };
    for (const side of [1, -1]) {
      const free = this.sideRoom(car, cars, side);
      if (free > best.free) best = { side, free };
    }
    return best;
  }

  /**
   * Wolne miejsce (m) po danej stronie: min(zapas do krawędzi asfaltu − promień
   * bolidu, odstęp do bolidu jadącego obok po tej stronie − 2·promienie).
   * Bolid obok (w zasięgu ±ALONGSIDE_M wzdłuż toru) blokuje stronę.
   */
  private sideRoom(car: CarState, cars: CarState[], side: number): number {
    const L = this.frame.length;
    const halfWidth = this.frame.width[this.frame.indexAt(car.trackDistance)] / 2;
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
    return Math.min(edge - CAR_RADIUS, clearance);
  }

  /**
   * Czy tu (ETAP 13) można zaczynać zdecydowany manewr: wyjście z zakrętu —
   * krzywizna wyraźnie spada w zasięgu OVERTAKE_AHEAD_M — albo wystarczająco
   * prosta przed sobą. Nie startujemy w strefie hamowania: tam kolejki i tak
   * się zlewają, a zamykanie drzwi atakującego jest najgroźniejsze.
   */
  private cornerExitReady(index: number): boolean {
    const f = this.frame;
    const k0 = Math.abs(f.curvature[index]);
    let dist = 0;
    let idx = index;
    let kMin = Infinity;
    while (dist < OVERTAKE_AHEAD_M) {
      idx = (idx + 1) % f.count;
      dist += f.segmentLength(idx);
      kMin = Math.min(kMin, Math.abs(f.curvature[idx]));
    }
    return k0 - kMin >= OVERTAKE_EXIT_DROP || kMin <= OVERTAKE_STRAIGHT_KAPPA;
  }
}
