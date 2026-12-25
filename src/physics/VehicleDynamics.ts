/**
 * Dynamika pojazdu — model rowerowy (bicycle model), ETAP 2.
 *
 * Stan w układzie świata: pozycja (x, y), kąt ustawienia ψ (heading).
 * Stan w układzie bolidu: prędkości vx (wzdłuż), vy (bok), prędkość kątowa r.
 *
 * Siły:
 *  - napęd i hamowanie na osi (tylna napęd, hamulce wg `brakeTorqueBias`),
 *  - opór aerodynamiczny i toczenia,
 *  - siły boczne opon z poślizgiem (kąty poślizgu), nasycone kołem tarcia,
 *  - docisk zwiększa nacisk na osie, a więc limit przyczepności.
 *
 * Całkowanie: jawny Euler z podkrokami (PHYSICS_SUBSTEPS w silniku).
 * Położenie na torze NIE jest wpisane w ruch — wynika z tych sił.
 */
import type { CarSpecification } from '../teams/CarSpecification';
import { clamp } from '../utils/MathUtils';
import { dragForce, downforce, maxDriveForce } from './Aerodynamics';
import {
  CG_FROM_FRONT_RATIO,
  CORNER_STIFFNESS_PER_LOAD,
  DOWNFORCE_FRONT_SHARE,
  GRAVITY,
  LOW_SPEED_FLOOR,
  MAX_STEER_ANGLE,
  STEER_RATE_LIMIT,
} from './constants';
import { longitudinalLimit, lateralTyreForce } from './TireModel';

export interface VehicleState {
  /** Pozycja w świecie (m). */
  x: number;
  y: number;
  /** Kąt ustawienia bolidu (rad). */
  psi: number;
  /** Prędkość wzdłuż bolidu (m/s), zawsze ≥ 0 (bolid nie cofa). */
  vx: number;
  /** Prędkość boczna w układzie bolidu (m/s). */
  vy: number;
  /** Prędkość kątowa (rad/s). */
  yawRate: number;
  /** Aktualny kąt kół przednich (rad). */
  steerAngle: number;
  /** Przyspieszenie wzdłużne (m/s²) — do HUD. */
  ax: number;
  /** Przyspieszenie boczne (m/s²) — do HUD. */
  ay: number;
}

export interface VehicleParams {
  spec: CarSpecification;
  /** Masa całkowita: bolid + paliwo (kg). */
  mass: number;
  /** Odległość środka ciężkości od osi przedniej (m). */
  a: number;
  /** Odległość środka ciężkości od osi tylnej (m). */
  b: number;
  /** Moment bezwładności wokół osi pionowej (kg·m²). */
  inertia: number;
}

export interface DriverInput {
  /** Gaz 0..1. */
  throttle: number;
  /** Hamulec 0..1. */
  brake: number;
  /** Żądany kąt kół przednich (rad). */
  steerCommand: number;
  /** Aktualny współczynnik przyczepności (po temperaturze, zużyciu, toru). */
  grip: number;
}

export interface TyreForces {
  /** Suma sił wzdłużnych kół (N, w układzie bolidu). */
  fx: number;
  /** Suma sił bocznych kół (N, w układzie bolidu). */
  fy: number;
}

export function makeVehicleParams(spec: CarSpecification, fuelMass: number): VehicleParams {
  const mass = spec.mass + fuelMass;
  const a = CG_FROM_FRONT_RATIO * spec.wheelbase;
  const b = spec.wheelbase - a;
  return { spec, mass, a, b, inertia: mass * a * b };
}

export function makeVehicleState(x: number, y: number, psi: number): VehicleState {
  return { x, y, psi, vx: 0, vy: 0, yawRate: 0, steerAngle: 0, ax: 0, ay: 0 };
}

/**
 * Jeden podkrok dynamiki. Modyfikuje `state` i zwraca siły opon (N)
 * użyte w tym kroku — do nagrzewania i zużycia opon.
 */
export function stepVehicle(
  state: VehicleState,
  p: VehicleParams,
  input: DriverInput,
  dt: number,
): TyreForces {
  const { spec, mass, a, b, inertia } = p;
  const wheelbase = spec.wheelbase;
  const vx = Math.max(0, state.vx);
  const grip = input.grip;

  // Aktuator kierownicy: ograniczona szybkość skrętu i kąt maksymalny.
  const steerTarget = clamp(input.steerCommand, -MAX_STEER_ANGLE, MAX_STEER_ANGLE);
  const steerStep = clamp(steerTarget - state.steerAngle, -STEER_RATE_LIMIT * dt, STEER_RATE_LIMIT * dt);
  state.steerAngle += steerStep;
  const delta = state.steerAngle;

  // Nacisk na osie: statyczny (rozkład wg położenia CoG) + docisk.
  const df = downforce(spec, vx);
  const fzFront = mass * GRAVITY * (b / wheelbase) + DOWNFORCE_FRONT_SHARE * df;
  const fzRear = mass * GRAVITY * (a / wheelbase) + (1 - DOWNFORCE_FRONT_SHARE) * df;
  const maxFront = grip * fzFront;
  const maxRear = grip * fzRear;

  // Kąty poślizgu (mianownik ograniczony od dołu — brak osobliwości na postoju).
  const vxs = Math.max(vx, LOW_SPEED_FLOOR);
  const alphaFront = Math.atan2(state.vy + a * state.yawRate, vxs) - delta;
  const alphaRear = Math.atan2(state.vy - b * state.yawRate, vxs);

  // Siły boczne opon — nasycone, przeciwne do poślizgu.
  const fyFront = lateralTyreForce(alphaFront, CORNER_STIFFNESS_PER_LOAD * fzFront, maxFront);
  const fyRear = lateralTyreForce(alphaRear, CORNER_STIFFNESS_PER_LOAD * fzRear, maxRear);

  // Siły wzdłużne: napęd na tył, hamowanie wg podziału.
  const drive = input.throttle * maxDriveForce(spec, vx);
  const brakeTotal = input.brake * spec.brakeForceMax;
  const brakeFront = brakeTotal * spec.brakeTorqueBias;
  const brakeRear = brakeTotal - brakeFront;

  // Koło tarcia na każdej osi.
  const fxFrontWheel = longitudinalLimit(-brakeFront, fyFront, maxFront);
  const fxRear = longitudinalLimit(drive - brakeRear, fyRear, maxRear);

  // Siły przedniego koła — obrót do układu bolidu.
  const cosD = Math.cos(delta);
  const sinD = Math.sin(delta);
  const fxFront = fxFrontWheel * cosD - fyFront * sinD;
  const fyFrontBody = fxFrontWheel * sinD + fyFront * cosD;

  // Opory: aerodynamiczny i toczenia (toczenie tylko przy ruchu).
  const drag = dragForce(spec, vx);
  const rolling = spec.rollingResistance * (mass * GRAVITY + df) * clamp(vx / 0.5, 0, 1);

  const fx = fxFront + fxRear - drag - rolling;
  const fy = fyFrontBody + fyRear;

  // Równania ruchu w układzie bolidu.
  const ax = fx / mass + state.yawRate * state.vy;
  const ay = fy / mass - state.yawRate * vx;
  const yawAccel = (a * fyFrontBody - b * fyRear) / inertia;

  state.ax = ax;
  state.ay = ay;

  // Całkowanie (półjawne: nowe prędkości wpływają na położenie).
  state.vx = Math.max(0, vx + ax * dt);
  state.vy = state.vx > 0 ? state.vy + ay * dt : 0;
  state.yawRate = state.vx > 0 ? state.yawRate + yawAccel * dt : 0;
  state.psi += state.yawRate * dt;
  const cos = Math.cos(state.psi);
  const sin = Math.sin(state.psi);
  state.x += (state.vx * cos - state.vy * sin) * dt;
  state.y += (state.vx * sin + state.vy * cos) * dt;

  return { fx, fy };
}
