/**
 * Dwa pasy pit lane (ETAP 7-a, D2, projekt.md §4).
 *
 *  - pas szybki: linia pit lane z SVG (`data-role="pit"`) — bolidy bez postoju i te, które
 *    wyprzedzają zatrzymany bolid,
 *  - pas roboczy: ta sama linia przesunięta o WORK_LANE_OFFSET_M w stronę boksów.
 *    Tu stoją bolidy w boksach i tu wykonywany jest serwis.
 *
 * Przesunięcie narasta płynnie (smoothstep) na odcinku WORK_RAMP_M przed strefą boksów
 * i opada za nią, więc na początku i na końcu pit lane oba pasy się pokrywają. Dzięki temu
 * zmiana pasa w miejscu, gdzie przesunięcie wynosi 0, nie powoduje skoku bolidu.
 *
 * Moduł nie zależy od fizyki ani od stanu wyścigu — tylko geometria.
 */
import type { TrackGeometry, TrackPoint } from '../tracks/TrackGeometry';
import { Vector2 } from '../utils/Vector2';

/** Odsunięcie pasa roboczego od pasa szybkiego (m), w stronę boksów. */
export const WORK_LANE_OFFSET_M = 6;
/** Długość narastania / opadania przesunięcia (m, skala pit lane). */
export const WORK_RAMP_M = 25;
/** Liczba boksów w strefie serwisowej (jedno źródło prawdy — PitStops re-eksportuje). */
export const BOX_SLOTS = 20;
/** Rozstaw boksów wzdłuż linii pit lane (m, skala pit lane). */
export const BOX_SLOT_M = 8;
/**
 * Połowa strefy boksów (m, skala pit lane): WYPROWADZONA z BOX_SLOTS × BOX_SLOT_M / 2,
 * więc nie da się jej rozsynchronizować z rozstawem boksu (dawniej zaszyta 80 + test pilnujący).
 */
export const WORK_ZONE_HALF_M = (BOX_SLOTS * BOX_SLOT_M) / 2;

/**
 * Połowa strefy boksów dla dowolnej liczby slotów (m, skala pit lane). Domyślnie
 * WORK_ZONE_HALF_M (20 slotów); wyścigi z innym składką gridu przekazują własną liczbę
 * (np. 22 bolidy F1 2026 potrzebują 22 unikalnych boksów — modulo 20 zdublowałoby boksy).
 */
export function workZoneHalf(slots: number): number {
  return (slots * BOX_SLOT_M) / 2;
}

/** Płynne przejście 0→1 na [0,1] (smoothstep). */
export function smoothstep(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

/**
 * Przesunięcie pasa roboczego (m) w punkcie `sPit` linii pit lane. Zero poza strefą
 * z narastaniem, pełne WORK_LANE_OFFSET_M w strefie boksów.
 */
export function workLaneOffsetAt(sPit: number, boxS: number, zoneHalf: number = WORK_ZONE_HALF_M): number {
  const up = smoothstep((sPit - (boxS - zoneHalf - WORK_RAMP_M)) / WORK_RAMP_M);
  const down = smoothstep(((boxS + zoneHalf + WORK_RAMP_M) - sPit) / WORK_RAMP_M);
  return WORK_LANE_OFFSET_M * Math.min(up, down);
}

/**
 * Geometria pasa roboczego: każdy punkt pasa szybkiego przesunięty wzdłuż normalnej.
 * Liczba punktów, kolejność i dystanse są zachowane, więc profil prędkości policzony
 * dla pasa szybkiego pasuje indeksowo także do pasa roboczego.
 */
export function buildWorkLaneGeometry(fast: TrackGeometry, boxS: number, zoneHalf: number = WORK_ZONE_HALF_M): TrackGeometry {
  const points: TrackPoint[] = fast.points.map((p) => {
    const off = workLaneOffsetAt(p.distance, boxS, zoneHalf);
    return {
      ...p,
      position: new Vector2(p.position.x + p.normal.x * off, p.position.y + p.normal.y * off),
    };
  });
  return { ...fast, points };
}

/** Długość zjazdu z pasa szybkiego do boksu i powrotu na pas szybki (m, skala pit lane). */
export const BOX_RAMP_M = 12;
/** Odcinek przy samym boksie z pełnym odsunięciem (m po obu stronach środka boksu). */
export const BOX_HOLD_M = 1;

/**
 * Odsunięcie toru jazdy bolidu od pasa szybkiego (m) przy WŁASNYM boksie: poza boksem 0,
 * więc bolid jedzie pasem szybkim, zjeżdża tylko do swojego stanowiska i od razu wraca.
 */
export function boxLaneOffsetAt(sPit: number, boxS: number): number {
  const d = Math.abs(sPit - boxS) - BOX_HOLD_M;
  return WORK_LANE_OFFSET_M * (1 - smoothstep(d / BOX_RAMP_M));
}

/** Linia jazdy jednego bolidu przez pit lane (pas szybki z zatoką przy jego boksie). Indeksy jak w pasie szybkim. */
export function buildBoxLaneGeometry(fast: TrackGeometry, boxS: number): TrackGeometry {
  const points: TrackPoint[] = fast.points.map((p) => {
    const off = boxLaneOffsetAt(p.distance, boxS);
    return { ...p, position: new Vector2(p.position.x + p.normal.x * off, p.position.y + p.normal.y * off) };
  });
  return { ...fast, points };
}
