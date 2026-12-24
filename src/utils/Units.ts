/**
 * Konwersje jednostek prezentacyjnych.
 *
 * Fizyka operuje wyłącznie w jednostkach SI. Konwersje dzieją się
 * wyłącznie w warstwie UI / renderingu.
 */

export const M_PER_KM = 1000;
export const M2S_PER_KMH = 1 / 3.6;
export const KMH_PER_M2S = 3.6;

export function metersToKilometers(meters: number): number {
  return meters / M_PER_KM;
}

export function mpsToKmh(mps: number): number {
  return mps * KMH_PER_M2S;
}

export function kmhToMps(kmh: number): number {
  return kmh * M2S_PER_KMH;
}

export function celsiusToFahrenheit(c: number): number {
  return c * 1.8 + 32;
}

export function fahrenheitToCelsius(f: number): number {
  return (f - 32) / 1.8;
}

/** Formatowanie odległości: metry lub kilometry w zależności od rzędu wielkości. */
export function formatDistance(meters: number): string {
  if (Math.abs(meters) >= M_PER_KM) {
    return `${metersToKilometers(meters).toFixed(2)} km`;
  }
  return `${meters.toFixed(0)} m`;
}

export function formatSpeed(mps: number): string {
  return `${mpsToKmh(mps).toFixed(0)} km/h`;
}

export function formatTemperature(celsius: number): string {
  return `${celsius.toFixed(1)} °C`;
}