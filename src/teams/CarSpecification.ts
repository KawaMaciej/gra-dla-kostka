/**
 * Specyfikacja bolidu — parametry fizyczne i aerodynamiczne.
 *
 * Jednostki SI:
 *  - masa: kg
 *  - moc: W
 *  - moment obrotowy: N·m
 *  - docisk/opór: N (przy prędkości referencyjnej)
 *  - rozstaw osi: m
 *
 * Aerodynamika (ETAP 2): `dragCoefficient` = Cd·A, `downforceCoefficient` = Cl·A (m²).
 *   opór   F = ½·ρ·Cd·A·v²,   docisk F = ½·ρ·Cl·A·v².
 * `referenceSpeed` nie jest używany przez model fizyczny (współczynniki są podane wprost);
 * pole zostaje dla zgodności z danymi zespołów.
 */
export interface CarSpecification {
  /** Masa bolidu w kg (bez paliwa). */
  mass: number;
  /** Maksymalna moc silnika w W. */
  power: number;
  /** Maksymalny moment obrotowy silnika w N·m. */
  torque: number;
  /** Opór aerodynamiczny: Cd·A (m²). */
  dragCoefficient: number;
  /** Docisk aerodynamiczny: Cl·A (m²); docisk rośnie z kwadratem prędkości. */
  downforceCoefficient: number;
  /** Prędkość referencyjna (m/s) — nieużywana w ETAP 2, zachowana dla zgodności. */
  referenceSpeed: number;
  /** Rozstaw osi (m) — używany w modelu rowerowym. */
  wheelbase: number;
  /** Średnica koła (m) — do obliczania prędkości kątowej. */
  wheelRadius: number;
  /** Opór toczenia — współczynnik (roll). */
  rollingResistance: number;
  /** Maksymalna siła hamowania całego bolidu (N). */
  brakeForceMax: number;
  /** Udział hamowania przypadający na oś przednią (0..1). */
  brakeTorqueBias: number;
  /** Konfiguracja aerodynamiczna (low/high downforce). */
  aeroConfig: 'low' | 'neutral' | 'high';
  /** Bazowy współczynnik przyczepności opony μ (suchy asfalt). */
  baseGrip: number;
  /** zużycie/opór konstrukcyjny — wpływ na masę efekt. */
  coolingEfficiency: number;
}

/** Domyślna specyfikacja — używana gdy zespół nie definiuje własnej. */
export const DEFAULT_CAR_SPEC: CarSpecification = {
  mass: 798,
  power: 520_000,
  torque: 480,
  dragCoefficient: 0.75,
  downforceCoefficient: 2.4,
  referenceSpeed: 60,
  wheelbase: 3.6,
  wheelRadius: 0.33,
  rollingResistance: 0.014,
  brakeForceMax: 38_000,
  brakeTorqueBias: 0.62,
  aeroConfig: 'neutral',
  baseGrip: 1.35,
  coolingEfficiency: 0.9,
};

/**
 * Indywidualna budowa bolidu: rozrzut parametrów względem bazy zespołu (± ułamek wartości).
 * Każdy bolid ma własne, stałe odchylenia (wyliczone z id kierowcy), więc dwa bolidy jednego
 * zespołu różnią się masą, mocą, aerodynamiką i hamulcami, ale wynik zależy od zespołu i kierowcy.
 */
export const BUILD_SPREAD: Partial<Record<keyof CarSpecification, number>> = {
  mass: 0.015,
  power: 0.03,
  torque: 0.03,
  dragCoefficient: 0.03,
  downforceCoefficient: 0.03,
  rollingResistance: 0.03,
  brakeForceMax: 0.03,
  baseGrip: 0.01,
  coolingEfficiency: 0.03,
};

/** Stała liczba z [-1, 1) dla pary (tekst, sól) — FNV-1a, bez zależności od `Math.random`. */
function unitHash(text: string, salt: string): number {
  let h = 0x811c9dc5;
  for (const ch of `${text}:${salt}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h % 20000) / 10000 - 1;
}

/** Specyfikacja konkretnego bolidu: baza zespołu z indywidualnym rozrzutem (stałym dla kierowcy). */
export function carBuildFor(base: CarSpecification, driverId: string): CarSpecification {
  const out: Record<string, unknown> = { ...base };
  for (const [key, spread] of Object.entries(BUILD_SPREAD)) {
    const value = base[key as keyof CarSpecification];
    if (typeof value !== 'number' || spread === undefined) continue;
    out[key] = value * (1 + spread * unitHash(driverId, key));
  }
  return out as unknown as CarSpecification;
}

/** Klampuje specyfikację do wartości sensownych (ochrona przed złymi danymi). */
export function sanitizeCarSpec(spec: Partial<CarSpecification>): CarSpecification {
  const num = (v: number | undefined, fallback: number) =>
    v !== undefined && Number.isFinite(v) ? v : fallback;

  return {
    mass: num(spec.mass, DEFAULT_CAR_SPEC.mass),
    power: num(spec.power, DEFAULT_CAR_SPEC.power),
    torque: num(spec.torque, DEFAULT_CAR_SPEC.torque),
    dragCoefficient: num(spec.dragCoefficient, DEFAULT_CAR_SPEC.dragCoefficient),
    downforceCoefficient: num(spec.downforceCoefficient, DEFAULT_CAR_SPEC.downforceCoefficient),
    referenceSpeed: num(spec.referenceSpeed, DEFAULT_CAR_SPEC.referenceSpeed),
    wheelbase: num(spec.wheelbase, DEFAULT_CAR_SPEC.wheelbase),
    wheelRadius: num(spec.wheelRadius, DEFAULT_CAR_SPEC.wheelRadius),
    rollingResistance: num(spec.rollingResistance, DEFAULT_CAR_SPEC.rollingResistance),
    brakeForceMax: num(spec.brakeForceMax, DEFAULT_CAR_SPEC.brakeForceMax),
    brakeTorqueBias: num(spec.brakeTorqueBias, DEFAULT_CAR_SPEC.brakeTorqueBias),
    aeroConfig: spec.aeroConfig ?? DEFAULT_CAR_SPEC.aeroConfig,
    baseGrip: num(spec.baseGrip, DEFAULT_CAR_SPEC.baseGrip),
    coolingEfficiency: num(spec.coolingEfficiency, DEFAULT_CAR_SPEC.coolingEfficiency),
  };
}