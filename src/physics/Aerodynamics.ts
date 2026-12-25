/**
 * Aerodynamika i napęd (ETAP 2).
 *
 * `dragCoefficient` = Cd·A (m²), `downforceCoefficient` = Cl·A (m²).
 * Siły w niutonach; prędkość w m/s.
 */
import type { CarSpecification } from '../teams/CarSpecification';
import { AIR_DENSITY, ENGINE_EFFICIENCY, GEAR_RATIO } from './constants';

/** Opór aerodynamiczny (N), proporcjonalny do v². */
export function dragForce(spec: CarSpecification, v: number): number {
  const speed = Math.max(0, v);
  return 0.5 * AIR_DENSITY * spec.dragCoefficient * speed * speed;
}

/** Docisk aerodynamiczny (N), proporcjonalny do v² — dodaje się do nacisku kół. */
export function downforce(spec: CarSpecification, v: number): number {
  const speed = Math.max(0, v);
  return 0.5 * AIR_DENSITY * spec.downforceCoefficient * speed * speed;
}

/**
 * Maksymalna siła napędowa na kołach (N) przy prędkości v.
 * Ograniczona momentem (przy niskiej prędkości) i mocą (przy wysokiej):
 *   F = min(M·G / r, η·P / v)
 * Prędkość maksymalna wynika z tej zależności i oporu — nie jest stałą.
 */
export function maxDriveForce(spec: CarSpecification, v: number): number {
  const torqueLimit = (spec.torque * GEAR_RATIO) / spec.wheelRadius;
  const powerLimit = (ENGINE_EFFICIENCY * spec.power) / Math.max(v, 1);
  return Math.min(torqueLimit, powerLimit);
}
