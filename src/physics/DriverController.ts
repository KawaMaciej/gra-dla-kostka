/**
 * Sterowanie kierowcy (ETAP 2) — DriverAI w wersji fizycznej.
 *
 * Kierowca NIE jest przypięty do toru. Wyjście to tylko polecenia:
 *  - skręt kół: wyprzedzająca krzywizna linii wyścigowej (feedforward) oraz
 *    korekta błędu kierunku i błędu bocznego (regulator Stanley),
 *  - gaz / hamulec dobrane do prędkości docelowej z profilu.
 *
 * Bolid sam „jedzie” wynikiem sił (VehicleDynamics); poślizg pojawia się
 * wtedy, gdy kierowca zażąda więcej, niż opony mogą przenieść.
 */
import type { TrackFrame } from './TrackFrame';
import type { VehicleState, VehicleParams } from './VehicleDynamics';
import { dragForce, maxDriveForce } from './Aerodynamics';
import { BARRIER_MARGIN_M, GRAVITY, MAX_STEER_ANGLE } from './constants';
import { clamp } from '../utils/MathUtils';

export interface ControlCommand {
  throttle: number;
  brake: number;
  steerCommand: number;
  /** Prędkość docelowa z profilu (m/s). */
  targetSpeed: number;
}

export interface ControlInput {
  vehicle: VehicleState;
  params: VehicleParams;
  frame: TrackFrame;
  /** Indeks punktu toru, na którym jest bolid (najbliższy rzut). */
  index: number;
  /** Profil prędkości docelowej (m/s) per punkt. */
  profile: Float64Array;
  /** Indywidualne przesunięcie kierowcy względem linii wyścigowej (m). */
  laneBias: number;
  /** Pas ruchu (m od osi); gdy podany, zastępuje linię wyścigową. */
  laneTarget?: number;
  /** Dodatkowy limit prędkości (m/s) z decyzji AI lub kolejki pit lane; wpływa na gaz i hamulec. */
  speedCap?: number;
}

/** Stała wzmocnienia regulatora prędkości (1/s). */
const SPEED_GAIN = 3;
/** Jak daleko w przód kierowca sprawdza wymagane hamowanie (m). */
const BRAKE_LOOKAHEAD_M = 200;
/**
 * Próg hamowania wyprzedzającego (m/s²): dopiero gdy wymagane opóźnienie
 * przekracza ten poziom (~1,2 g), kierowca zaczyna hamować przed zakrętem.
 * Poniżej — reguluje samym gazem/hamulcem wg profilu prędkości.
 */
const BRAKE_TRIGGER = 12;
/** Wzmocnienie korekty bocznej (Stanley): δ = ψ_błąd − atan(k·e / (v + v₀)). */
const LATERAL_GAIN = 0.8;
const LATERAL_SPEED_OFFSET = 2;
/** Maks. zadane opóźnienie / przyspieszenie (m/s²). */
const MAX_DECEL_CMD = 60;
const MAX_ACCEL_CMD = 30;

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/**
 * Najbardziej wymagające opóźnienie (m/s²) potrzebne, by w przyszłych punktach
 * w zasięgu BRAKE_LOOKAHEAD_M zdążyć z prędkością z profilu.
 * Zwraca 0, jeśli nie trzeba hamować. Dzięki temu hamowanie zaczyna się w
 * odpowiednim miejscu, a nie dopiero gdy prędkość już przekroczyła limit.
 */
export function brakingRequirement(
  frame: TrackFrame,
  profile: Float64Array,
  index: number,
  speed: number,
): number {
  let dist = 0;
  let idx = index;
  let worst = 0;
  while (dist < BRAKE_LOOKAHEAD_M) {
    dist += frame.segmentLength(idx);
    idx = (idx + 1) % frame.count;
    const vk = profile[idx];
    if (vk < speed) {
      const a = (vk * vk - speed * speed) / (2 * Math.max(dist, 0.5));
      if (a < worst) worst = a;
    }
    if (idx === index) break;
  }
  return worst;
}

/**
 * Sterowanie: kąt kół = wyprzedzająca krzywizna linii (feedforward)
 *   + korekta błędu kierunku i błędu bocznego (regulator Stanley).
 * Prędkość: regulator P wg profilu + hamowanie wyprzedzające przed zakrętem.
 */
export function computeControl(input: ControlInput): ControlCommand {
  const { vehicle, params, frame, index, profile, laneBias, laneTarget } = input;
  const speed = Math.hypot(vehicle.vx, vehicle.vy);
  const wheelbase = params.spec.wheelbase;

  // Odchylenie linii jazdy w tym punkcie. Limit (ETAP 13) to krawędź asfaltu —
  // pół szerokości minus BARRIER_MARGIN_M, dokładnie ten limit, który egzekwuje
  // PhysicsEngine — a nie ±4,5 m linii wyścigowej: dzięki temu zmiana toru
  // nakazana przez AI (wyprzedzanie, omijanie) faktycznie jest wykonalna.
  const aimLimit = frame.width[index] / 2 - BARRIER_MARGIN_M;
  const aim = clamp(laneTarget ?? frame.lineOffsetAt(index) + laneBias, -aimLimit, aimLimit);

  // Feedforward: kąt kół, który sam ustawia bolid na łuku linii jazdy.
  const kappa = frame.signedLineCurvatureAt(index, aim);
  const steerFeedforward = Math.atan(kappa * wheelbase);

  // Błąd kierunku względem osi toru i błąd boczny względem linii jazdy.
  const headingError = wrapAngle(frame.headingAt(index) - vehicle.psi);
  const point = frame.pointAt(index);
  const lateralError =
    (vehicle.x - point.x) * point.nx + (vehicle.y - point.y) * point.ny - aim;
  const steerFeedback = headingError - Math.atan((LATERAL_GAIN * lateralError) / (speed + LATERAL_SPEED_OFFSET));

  const steerCommand = clamp(steerFeedforward + steerFeedback, -MAX_STEER_ANGLE, MAX_STEER_ANGLE);

  // ── Prędkość ─────────────────────────────────────────────────────────────
  const targetSpeed = Math.min(profile[index], input.speedCap ?? Infinity);
  const drag = dragForce(params.spec, speed);
  const rolling = params.spec.rollingResistance * params.mass * GRAVITY;
  const proportional = SPEED_GAIN * (targetSpeed - speed);
  const required = brakingRequirement(frame, profile, index, speed);
  const anticipated = required < -BRAKE_TRIGGER ? required : Infinity;
  const aCmd = clamp(Math.min(proportional, anticipated), -MAX_DECEL_CMD, MAX_ACCEL_CMD);

  let throttle = 0;
  let brake = 0;
  if (aCmd >= 0) {
    const needed = aCmd * params.mass + drag + rolling;
    throttle = clamp(needed / Math.max(1, maxDriveForce(params.spec, speed)), 0, 1);
  } else {
    const needed = -aCmd * params.mass - drag;
    brake = clamp(needed / params.spec.brakeForceMax, 0, 1);
  }

  return { throttle, brake, steerCommand, targetSpeed };
}
