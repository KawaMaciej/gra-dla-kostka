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
} from './constants';
import { TYRE_COMPOUNDS, type TyreCompound } from './Tyres';

/**
 * Współczynnik przyczepności opony w danym stanie (ETAP 5: zależny od mieszanki).
 * Temperatura: poza oknem mieszanki przyczepność spada do −30 %.
 * Zużycie: do −25 %, a powyżej klifu mieszanki dodatkowo do −15 %.
 */
export function gripCoefficient(
  baseGrip: number,
  tireTemp: number,
  wear: number,
  compound: TyreCompound = 'MEDIUM',
): number {
  const c = TYRE_COMPOUNDS[compound];
  const deviation = (tireTemp - c.optTemp) / c.tempWindow;
  const tempFactor = 1 - 0.3 * Math.min(1, deviation * deviation);
  const w = clamp(wear, 0, 1);
  const cliff = w > c.cliffWear ? 0.15 * (w - c.cliffWear) / (1 - c.cliffWear) : 0;
  const wearFactor = 1 - 0.25 * w - cliff;
  return baseGrip * c.gripMul * tempFactor * wearFactor;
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
