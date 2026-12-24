/**
 * Atrybuty kierowcy.
 *
 * Skale:
 *  - `0..100` dla umiejętności (wartość bazowa, przed modyfikatorami),
 *  - `0..1` dla `riskTolerance` i `wetWeatherSkill` (profil psychologiczny).
 *
 * Uwaga architektoniczna: umiejętności NIE są bonusami do prędkości.
 * Wpływają na:
 *  - dobór prędkości docelowej w zakręcie (`DriverAI.targetSpeed`),
 *  - punkt hamowania (`DriverAI.brakePoint`),
 *  - jakość realizacji linii (`DriverAI.lineAccuracy`),
 *  - skłonność do ryzykownych manewrów i reakcję (`DriverAI.decision`).
 */
export interface DriverAttributes {
  /** Overall — wpływ na tempo w sektorach o niskim znaczeniu. */
  pace: number;
  /** Powtarzalność — mniej błędów, mniej wariacji tempa. */
  consistency: number;
  /** Umiejętności hamowania — późniejsze punkty hamowania. */
  braking: number;
  /** Umiejętności zakręania — wyższa docelowa przyspieszenie boczne. */
  cornering: number;
  /** Umiejętności wyprzedzania — jakość pozycjonowania do ataku. */
  overtaking: number;
  /** Umiejętności obrony pozycji. */
  defending: number;
  /** Reakja na start / zdarzenia. */
  reaction: number;
  /** Tolerancja ryzyka 0..1 — agresywność manewrów. */
  riskTolerance: number;
  /** Skilność na mokrej nawierzchni 0..1. */
  wetWeatherSkill: number;
}

export const DEFAULT_ATTRIBUTES: DriverAttributes = {
  pace: 50,
  consistency: 50,
  braking: 50,
  cornering: 50,
  overtaking: 50,
  defending: 50,
  reaction: 50,
  riskTolerance: 0.5,
  wetWeatherSkill: 0.5,
};

/** Klampowanie wszystkich atrybutów do zakresów dokumentowanych. */
export function normalizeAttributes(a: Partial<DriverAttributes>): DriverAttributes {
  const clamp100 = (v: number | undefined, fallback: number) =>
    v === undefined ? fallback : Math.max(0, Math.min(100, v));
  const clamp01 = (v: number | undefined, fallback: number) =>
    v === undefined ? fallback : Math.max(0, Math.min(1, v));

  return {
    pace: clamp100(a.pace, DEFAULT_ATTRIBUTES.pace),
    consistency: clamp100(a.consistency, DEFAULT_ATTRIBUTES.consistency),
    braking: clamp100(a.braking, DEFAULT_ATTRIBUTES.braking),
    cornering: clamp100(a.cornering, DEFAULT_ATTRIBUTES.cornering),
    overtaking: clamp100(a.overtaking, DEFAULT_ATTRIBUTES.overtaking),
    defending: clamp100(a.defending, DEFAULT_ATTRIBUTES.defending),
    reaction: clamp100(a.reaction, DEFAULT_ATTRIBUTES.reaction),
    riskTolerance: clamp01(a.riskTolerance, DEFAULT_ATTRIBUTES.riskTolerance),
    wetWeatherSkill: clamp01(a.wetWeatherSkill, DEFAULT_ATTRIBUTES.wetWeatherSkill),
  };
}