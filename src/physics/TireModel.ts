/**
 * Model opony (ETAP 2).
 *
 *  - przyczepność zależy od bazowej mieszanki, temperatury, zużycia,
 *  - siła boczna: nasycenie tangensem — przy dużym kącie poślizgu siła
 *    przestaje rosnąć (poślizg),
 *  - koło tarcia: wzdłużna siła jest ograniczona resztą przyczepności.
 */
import { clamp } from '../utils/MathUtils';
import {
  AMBIENT_TEMP,
  TIRE_COOL_COEF,
  TIRE_HEAT_COEF,
  TIRE_TEMP_OPTIMUM,
  TIRE_TEMP_WINDOW,
} from './constants';

/** Współczynnik przyczepności opony w danym stanie. */
export function gripCoefficient(baseGrip: number, tireTemp: number, wear: number): number {
  const deviation = (tireTemp - TIRE_TEMP_OPTIMUM) / TIRE_TEMP_WINDOW;
  const tempFactor = 1 - 0.3 * Math.min(1, deviation * deviation);
  const wearFactor = 1 - 0.25 * clamp(wear, 0, 1);
  return baseGrip * tempFactor * wearFactor;
}

/** Siła boczna opony (N); przeciwna do kąta poślizgu, nasycona na `maxForce`. */
export function lateralTyreForce(slipAngle: number, stiffness: number, maxForce: number): number {
  if (maxForce <= 0) return 0;
  return -maxForce * Math.tanh((stiffness * slipAngle) / maxForce);
}

/** Ogranicza siłę wzdłużną do tego, co zostaje z koła tarcia po uwzględnieniu siły bocznej. */
export function longitudinalLimit(fx: number, fy: number, maxForce: number): number {
  const available = Math.sqrt(Math.max(0, maxForce * maxForce - fy * fy));
  return clamp(fx, -available, available);
}

/** Nowa temperatura opon po kroku czasu `dt` (s). */
export function updateTyreTemperature(
  temp: number,
  fx: number,
  fy: number,
  speed: number,
  dt: number,
): number {
  const heating = (Math.abs(fx) + Math.abs(fy)) * speed * TIRE_HEAT_COEF;
  const cooling = TIRE_COOL_COEF * (temp - AMBIENT_TEMP) * (1 + speed / 50);
  return temp + (heating - cooling) * dt;
}
