/**
 * Profil prędkości docelowej (ETAP 2) — wyznacza, z jaką prędkością bolid
 * MOŻE przejechać każdy punkt linii jazdy, a stąd gdzie musi zacząć hamować.
 *
 *  1. Ograniczenie w łuku: m·v²·κ = μ·(m·g + ½·ρ·Ca·v²)  → v_max(κ)
 *     (przyczepność zależy od docisku, więc rośnie z prędkością).
 *  2. Przebieg wsteczny: z każdego punktu nie wolno hamować słabiej niż
 *     pozwala przyczepność i hamulce → zaczyna się hamowanie „wcześnie”.
 *  3. Przebieg w przód: nie wolno przyspieszać szybciej niż silnik i przyczepność.
 *
 * Profil liczony jest na linii jazdy (krzywizna z przesunięciem), więc
 * zakręty ciaśniejsze z linii wewnętrznej ograniczają prędkość mocniej.
 */
import type { CarSpecification } from '../teams/CarSpecification';
import type { TrackFrame } from './TrackFrame';
import { dragForce, downforce, maxDriveForce } from './Aerodynamics';
import { AIR_DENSITY, GRAVITY, PROFILE_VMAX } from './constants';

export interface ProfileDriverFactors {
  /** Mnożnik przyczepności wykorzystywanej w zakręcie (0..1). */
  corner: number;
  /** Mnożnik hamowania (0..1) — im niżej, tym wcześniej kierowca hamuje. */
  braking: number;
  /** Mnożnik prędkości maksymalnej (pace), domyślnie 1. */
  pace?: number;
  /** Umiejętność jazdy na mokrym 0..1 (faza 2A), domyślnie 0,5. */
  wetSkill?: number;
}

/**
 * Buduje profil v_target[i] (m/s) dla każdego punktu osi toru.
 * `mass` = masa całkowita (bolid + paliwo), `grip` = aktualna przyczepność.
 */
export function buildSpeedProfile(
  frame: TrackFrame,
  spec: CarSpecification,
  mass: number,
  grip: number,
  factors: ProfileDriverFactors,
): Float64Array {
  const n = frame.count;
  const g = GRAVITY;
  const cornerGrip = grip * factors.corner;
  const vmax = PROFILE_VMAX * (factors.pace ?? 1);
  const rolling = spec.rollingResistance;
  const brakeLimitAccel = spec.brakeForceMax / mass;

  // 1. Ograniczenie w łuku.
  const v = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const offset = frame.lineOffsetAt(i);
    const kappa = Math.abs(frame.lineCurvatureAt(i, offset));
    const denom = mass * kappa - 0.5 * cornerGrip * AIR_DENSITY * spec.downforceCoefficient;
    const vCorner = denom > 0 ? Math.sqrt((cornerGrip * mass * g) / denom) : vmax;
    v[i] = Math.min(vmax, vCorner);
  }

  // 2. Przebieg wsteczny (dwa okrążenia, by domknąć pętlę).
  for (let pass = 0; pass < 2; pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const j = (i + 1) % n;
      const vNext = v[j];
      const ds = frame.segmentLength(i);
      const aBrake = brakeDecel(vNext, spec, mass, cornerGrip, factors.braking, brakeLimitAccel, rolling);
      const reachable = Math.sqrt(vNext * vNext + 2 * aBrake * ds);
      if (reachable < v[i]) v[i] = reachable;
    }
  }

  // 3. Przebieg w przód (dwa okrążenia).
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const prev = (i - 1 + n) % n;
      const vPrev = v[prev];
      const ds = frame.segmentLength(prev);
      const aAcc = accelerationAt(vPrev, spec, mass, cornerGrip, rolling);
      const reachable = Math.sqrt(vPrev * vPrev + 2 * aAcc * ds);
      if (reachable < v[i]) v[i] = reachable;
    }
  }

  return v;
}

/** Maksymalne opóźnienie (m/s²) przy prędkości v, z marginesem kierowcy. */
function brakeDecel(
  v: number,
  spec: CarSpecification,
  mass: number,
  grip: number,
  brakingFactor: number,
  brakeLimitAccel: number,
  rolling: number,
): number {
  const df = downforce(spec, v);
  const gripAccel = (grip * (mass * GRAVITY + df)) / mass;
  const braking = Math.min(brakeLimitAccel, gripAccel) * brakingFactor;
  const resistance = (dragForce(spec, v) + rolling * mass * GRAVITY) / mass;
  return braking + resistance;
}

/** Maksymalne przyspieszenie (m/s²) przy prędkości v. */
function accelerationAt(
  v: number,
  spec: CarSpecification,
  mass: number,
  grip: number,
  rolling: number,
): number {
  const df = downforce(spec, v);
  const tractionLimit = grip * (mass * GRAVITY + df);
  const drive = Math.min(maxDriveForce(spec, v), tractionLimit);
  const resistance = dragForce(spec, v) + rolling * (mass * GRAVITY + df);
  return Math.max(0.1, (drive - resistance) / mass);
}
