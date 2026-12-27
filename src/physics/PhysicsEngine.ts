/**
 * PhysicsEngine — spina moduły fizyki dla wszystkich bolidów (ETAP 2).
 *
 * Na każdy tik gry, dla każdego bolidu:
 *   1. sterowanie kierowcy (DriverController) → gaz, hamulec, skręt,
 *   2. kilka podkroków dynamiki (VehicleDynamics) z przyczepnością opony,
 *   3. rzutowanie nowej pozycji na tor (TrackFrame) → s i odchylenie boczne d,
 *   4. zużycie paliwa, opon i temperatura opon.
 *
 * Pozycja bolidu, prędkość, kąt ustawienia i odchylenie boczne są wynikiem
 * sił — nie są interpolowane po torze.
 */
import type { CarSpecification } from '../teams/CarSpecification';
import type { CarState } from '../core/GameState';
import { TrackFrame } from './TrackFrame';
import { buildSpeedProfile, type ProfileDriverFactors } from './SpeedProfile';
import { computeControl } from './DriverController';
import type { AIDecision } from './DriverAI';
import {
  makeVehicleParams,
  makeVehicleState,
  stepVehicle,
  type DriverInput,
  type VehicleParams,
  type VehicleState,
} from './VehicleDynamics';
import { gripCoefficient, updateTyreTemperature } from './TireModel';
import { TYRE_COMPOUNDS } from './Tyres';
import { buildPitProfile, type PitLaneLayout } from '../race/PitStops';
import {
  BARRIER_MARGIN_M,
  FUEL_BURN_PER_METER,
  OFF_TRACK_GRIP_FACTOR,
  PHYSICS_SUBSTEPS,
  TIRE_WEAR_PER_METER,
} from './constants';

/** Stan pomocniczy fizyki dla jednego bolidu (nie trafia do GameState). */
interface CarPhysics {
  spec: CarSpecification;
  factors: ProfileDriverFactors;
  laneBias: number;
  /** Profil prędkości toru głównego (przeliczany po zmianach masy i opon). */
  mainProfile: Float64Array;
  /** Aktywna ramka i profil: tor główny albo linia pit lane (ETAP 5). */
  frame: TrackFrame;
  profile: Float64Array;
  /** Układ pit lane, gdy bolid jedzie po pit lane; null na torze. */
  pit: PitLaneLayout | null;
  /** Ostatni indeks punktu aktywnej ramki (podpowiedź dla rzutowania). */
  index: number;
  /** Ostatnie s (m) na aktywnej ramce — do wyliczenia przesunięcia. */
  s: number;
  /** Czy bolid jest poza asfaltem w poprzednim kroku. */
  offTrack: boolean;
}

export interface PhysicsStepResult {
  /** Nowy dystans wzdłuż toru (m), w [0, L). */
  s: number;
  /** Przebyta droga w tym kroku (m), zawsze ≥ 0 przy normalnej jeździe. */
  deltaS: number;
  /** Czy bolid przekroczył linię start/meta w tym kroku. */
  crossedLine: boolean;
}

export interface AttachOptions {
  spec: CarSpecification;
  factors: ProfileDriverFactors;
  /** Indywidualne przesunięcie linii kierowcy (m). */
  laneBias: number;
}

/** Opcjonalne wejście decyzji AI (ETAP 4) dla kroku fizyki. */
export interface StepOptions {
  /** Decyzja DriverAI dla tego bolidu w tym tiku. */
  decision?: AIDecision;
}

export class PhysicsEngine {
  readonly frame: TrackFrame;
  private cars = new Map<string, CarPhysics>();

  constructor(frame: TrackFrame) {
    this.frame = frame;
  }

  /**
   * Podłącza bolid do fizyki. Stan ruchu startuje z postoju w pozycji
   * `car.position` i kierunku `car.heading` (np. z pola startowego).
   */
  attach(car: CarState, options: AttachOptions): void {
    const proj = this.frame.project(car.position.x, car.position.y);
    car.vehicle = makeVehicleState(car.position.x, car.position.y, car.heading);
    car.trackDistance = proj.s;
    car.lateralOffset = proj.d;
    const runtime: CarPhysics = {
      spec: options.spec,
      factors: options.factors,
      laneBias: options.laneBias,
      mainProfile: new Float64Array(this.frame.count),
      frame: this.frame,
      profile: new Float64Array(this.frame.count),
      pit: null,
      index: proj.index,
      s: proj.s,
      offTrack: false,
    };
    this.cars.set(car.driverId, runtime);
    this.refreshProfile(car);
  }

  /** Czy bolid jest obecnie na linii pit lane (fizyka pit lane, bez bandy i AI). */
  isInPit(driverId: string): boolean {
    return this.requireRuntime(driverId).pit !== null;
  }

  /**
   * Przełącza bolid z toru głównego na linię pit lane. Pozycja świata się nie zmienia —
   * bolid nie jest teleportowany. Na pasie szybkim profil prowadzi do końca strefy zmiany
   * (`fastStopS`); profil do boksu ustawia `setPitLane`, gdy bolid przejdzie na pas roboczy.
   * Zwraca s (m) na linii pit lane.
   */
  enterPit(car: CarState, layout: PitLaneLayout): number {
    const rt = this.requireRuntime(car.driverId);
    const v = car.vehicle;
    const proj = layout.frame.project(v.x, v.y);
    // Linia pit lane jest zamknięta pętlą: punkt startu może wypaść tuż przed s = 0 (czyli przy końcu pętli).
    // Zawijamy s do (−L/2, L/2], żeby wjazd z toru zaczynał się od ~0.
    const L = layout.frame.length;
    const s = proj.s > L / 2 ? proj.s - L : proj.s;
    rt.pit = layout;
    rt.frame = layout.frame;
    // Na pasie szybkim bolid nie zatrzymuje się przed boksem: jedzie do końca strefy zmiany
    // i dopiero tam (jeśli nie zmienił pasa) się zatrzyma. Profil do boksu ustawia setPitLane.
    rt.profile = buildPitProfile(layout.frame, layout.fastStopS);
    rt.index = proj.index;
    rt.s = s;
    rt.offTrack = false;
    car.inPit = true;
    return s;
  }

  /**
   * Zmiana pasa w pit lane (ETAP 7-a): bolid przechodzi na ramkę pasa roboczego (`'work'`)
   * albo z powrotem na szybki (`'fast'`). Pozycja świata się nie zmienia — zmienia się
   * linia, po której sterowanie prowadzi bolid. Zwraca s (m) na nowej ramce.
   */
  setPitLane(car: CarState, lane: 'fast' | 'work', boxS: number): number {
    const rt = this.requireRuntime(car.driverId);
    if (!rt.pit) throw new Error(`Bolid ${car.driverId} nie jest w pit lane`);
    const frame = lane === 'work' ? rt.pit.workFrame : rt.pit.frame;
    const v = car.vehicle;
    // Ramki obu pasów mają ten sam układ punktów: szukamy w pobliżu bieżącego indeksu, bo globalna
    // projekcja w pobliżu wjazdu potrafi trafić w odległy fragment pętli (bolid stawał w miejscu).
    const proj = frame.project(v.x, v.y, rt.index);
    const L = frame.length;
    const s = proj.s > L / 2 ? proj.s - L : proj.s;
    rt.frame = frame;
    rt.index = proj.index;
    rt.s = s;
    // Na pasie roboczym bolid hamuje do swojego boksu; na szybkim profil nie zmienia się.
    if (lane === 'work') rt.profile = buildPitProfile(rt.pit.frame, boxS);
    return s;
  }

  /** Po serwisie: profil prędkości prowadzi już do wyjścia z pit lane (bez zatrzymania w boksie). */
  setPitExitProfile(car: CarState): void {
    const rt = this.requireRuntime(car.driverId);
    if (rt.pit) rt.profile = rt.pit.exitProfile;
  }

  /** Przełącza bolid z linii pit lane z powrotem na tor główny (w miejscu, bez teleportu). */
  exitPit(car: CarState): void {
    const rt = this.requireRuntime(car.driverId);
    if (!rt.pit) return;
    const v = car.vehicle;
    const proj = this.frame.project(v.x, v.y);
    rt.pit = null;
    rt.frame = this.frame;
    rt.profile = rt.mainProfile;
    rt.index = proj.index;
    rt.s = proj.s;
    rt.offTrack = Math.abs(proj.d) > this.frame.width[proj.index] / 2;
    car.inPit = false;
    car.trackDistance = proj.s;
    car.lateralOffset = proj.d;
  }

  /** Przelicza profil prędkości toru głównego (np. po zmianie masy lub stanu opon). */
  refreshProfile(car: CarState, extraCap?: Float64Array): void {
    const rt = this.requireRuntime(car.driverId);
    const params = this.paramsFor(car, rt);
    const spec = this.specFor(car, rt);
    const grip = gripCoefficient(spec.baseGrip, car.tireTemp, car.tireWear, car.tyreCompound);
    rt.mainProfile = buildSpeedProfile(this.frame, spec, params.mass, grip, rt.factors);
    // ETAP 7-b: limit przed wjazdem do pit lane wchodzi do profilu (hamowanie wyprzedzające).
    if (extraCap) {
      for (let i = 0; i < rt.mainProfile.length; i++) {
        if (extraCap[i] < rt.mainProfile[i]) rt.mainProfile[i] = extraCap[i];
      }
    }
    if (!rt.pit) rt.profile = rt.mainProfile;
  }

  /** Zatrzymuje bolid na miejscu (po mecie). */
  halt(car: CarState): void {
    const v = car.vehicle;
    v.vx = 0;
    v.vy = 0;
    v.yawRate = 0;
    v.ax = 0;
    v.ay = 0;
    car.speed = 0;
    car.throttle = 0;
    car.brake = 1;
  }

    /** Krok fizyki dla jednego bolidu. Mutuje `car` i zwraca wynik ruchu. */
  step(car: CarState, dt: number, options?: StepOptions): PhysicsStepResult {
    const rt = this.requireRuntime(car.driverId);
    const v = car.vehicle;
    const params = this.paramsFor(car, rt);
    const frame = rt.frame;
    const frameLength = frame.length;
    const inPit = rt.pit !== null;

    const grip =
      gripCoefficient(this.specFor(car, rt).baseGrip, car.tireTemp, car.tireWear, car.tyreCompound) *
      (rt.offTrack ? OFF_TRACK_GRIP_FACTOR : 1);

    // ETAP 4: decyzja AI przesuwa linię jazdy kierowcy.
    const decision = options?.decision;
    // ETAP 4/5: limit prędkości z decyzji AI (following) lub kolejki pit lane wchodzi do sterowania,
    // więc wpływa na gaz i hamulec (a nie tylko na raportowaną wartość).
    const control = computeControl({
      vehicle: v,
      params,
      frame,
      index: rt.index,
      profile: rt.profile,
      laneBias: inPit ? 0 : rt.laneBias + (decision?.laneAdjust ?? 0),
      speedCap: decision && Number.isFinite(decision.speedCap) ? decision.speedCap : undefined,
    });

    const input: DriverInput = {
      throttle: control.throttle,
      brake: control.brake,
      steerCommand: control.steerCommand,
      grip,
    };

    const sub = dt / PHYSICS_SUBSTEPS;
    let sumFx = 0;
    let sumFy = 0;
    for (let k = 0; k < PHYSICS_SUBSTEPS; k++) {
      const f = stepVehicle(v, params, input, sub);
      sumFx += f.fx;
      sumFy += f.fy;
    }
    const avgFx = sumFx / PHYSICS_SUBSTEPS;
    const avgFy = sumFy / PHYSICS_SUBSTEPS;

    // Rzut na tor: nowe s, odchylenie boczne, indeks do podpowiedzi.
    // Na linii pit lane bandy nie ma (bolid jedzie po własnym pasie).
    let proj = frame.project(v.x, v.y, rt.index);
    if (!inPit && this.applyBarrier(v, proj, frame)) proj = frame.project(v.x, v.y, proj.index);
    // Linia pit lane to pętla: s tuż za startem może wyjść przy końcu pętli — zawijamy do (−L/2, L/2].
    let sNow = proj.s;
    if (inPit && sNow > frameLength / 2) sNow -= frameLength;
    let deltaS = sNow - rt.s;
    if (deltaS > frameLength / 2) deltaS -= frameLength;
    else if (deltaS < -frameLength / 2) deltaS += frameLength;
    const crossedLine = !inPit && rt.s + deltaS >= frameLength;

    rt.index = proj.index;
    rt.s = sNow;
    rt.offTrack = !inPit && Math.abs(proj.d) > frame.width[proj.index] / 2;

    // Stan bolidu dla UI / rysowania / klasyfikacji.
    car.position.set(v.x, v.y);
    car.heading = v.psi;
    car.speed = Math.hypot(v.vx, v.vy);
    car.targetSpeed = control.targetSpeed;
    car.throttle = control.throttle;
    car.brake = control.brake;
    car.lateralOffset = proj.d;
    car.offTrack = rt.offTrack;
    car.inPit = inPit;

    // Zużycie zasobów — proporcjonalne do przejechanej drogi i obciążenia opon.
    const distance = Math.max(0, deltaS);
    car.fuel = Math.max(0, car.fuel - distance * FUEL_BURN_PER_METER);
    car.tireWear = Math.min(1, car.tireWear + distance * TIRE_WEAR_PER_METER * TYRE_COMPOUNDS[car.tyreCompound].wearMul);
    car.tireTemp = updateTyreTemperature(car.tireTemp, avgFx, avgFy, car.speed, dt);

    return { s: sNow, deltaS, crossedLine };
  }

  /**
   * Krawędź toru jako bandа (uproszczenie ETAP 4): bolid nie wyjeżdża poza
   * połowę szerokości toru minus BARRIER_MARGIN_M. Pakiet bolidów przy krawędzi
   * wypychał wcześniej bolidy poza asfalt na stałe; teraz odbijają się od bandy.
   * Zwraca true, gdy położenie zostało skorygowane.
   */
  private applyBarrier(v: VehicleState, proj: { d: number; heading: number; index: number }, frame: TrackFrame): boolean {
    const limit = frame.width[proj.index] / 2 - BARRIER_MARGIN_M;
    if (Math.abs(proj.d) <= limit) return false;

    const side = Math.sign(proj.d);
    const over = proj.d - side * limit;            // o ile za daleko (m), znak = strona
    // Normalna w lewo od kierunku toru (dodatnie d = w lewo).
    const nx = -Math.sin(proj.heading);
    const ny = Math.cos(proj.heading);
    v.x -= nx * over;
    v.y -= ny * over;

    // Składowa prędkości świata na zewnątrz zeruje się (odbicie bez utraty kierunku wzdłuż toru).
    const cos = Math.cos(v.psi);
    const sin = Math.sin(v.psi);
    const wx = v.vx * cos - v.vy * sin;
    const wy = v.vx * sin + v.vy * cos;
    const outward = (wx * nx + wy * ny) * side;
    if (outward > 0) {
      const rx = wx - side * outward * nx;
      const ry = wy - side * outward * ny;
      v.vx = rx * cos + ry * sin;
      v.vy = -rx * sin + ry * cos;
    }
    return true;
  }

  private requireRuntime(driverId: string): CarPhysics {
    const rt = this.cars.get(driverId);
    if (!rt) throw new Error(`Brak fizyki dla bolidu ${driverId}`);
    return rt;
  }

  private paramsFor(car: CarState, rt: CarPhysics): VehicleParams {
    return makeVehicleParams(this.specFor(car, rt), car.fuel);
  }

  /**
   * Specyfikacja bolidu z uwzględnieniem uszkodzeń (ETAP 5): przy stanie technicznym
   * < 1 spada moc (do −15 %) i przyczepność bazowa (do −5 %).
   */
  private specFor(car: CarState, rt: CarPhysics): CarSpecification {
    const tech = Math.min(1, Math.max(0, car.techCondition));
    if (tech >= 1) return rt.spec;
    return {
      ...rt.spec,
      power: rt.spec.power * (0.85 + 0.15 * tech),
      baseGrip: rt.spec.baseGrip * (0.95 + 0.05 * tech),
    };
  }
}
