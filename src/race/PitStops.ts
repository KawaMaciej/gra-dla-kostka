/**
 * Pit stopy (ETAP 5, projekt.md §4, §14).
 *
 * Pit lane to osobna linia obok toru (ścieżka `data-role="pit"` w SVG). Bolid:
 *   1. hamuje na torze do prędkości wjazdu i skręca na linię pit lane (`toBox`),
 *   2. jedzie po linii pit lane do boksu i zatrzymuje się (`stopping`),
 *   3. stoi, a serwis wymienia opony i naprawia bolid (`exiting` po postoju),
 *   4. jedzie pit lane do wyjścia i wraca na tor (`done`).
 *
 * Serwis:
 *   - standardowy postój (2,5 s): zmiana opon, naprawa +5 % stanu technicznego,
 *   - długi postój (3× dłużej, 7,5 s): zmiana opon, naprawa +40 % stanu technicznego.
 *   Długi postój wybierany, gdy stan techniczny spadł poniżej PIT_REPAIR_THRESHOLD.
 *
 * Moduł nie wykonuje fizyki — wyznacza limity i stan. Fizykę przełącza PhysicsEngine.
 */

import type { CarState } from '../core/GameState';
import type { TrackGeometry } from '../tracks/TrackGeometry';
import { TrackFrame } from '../physics/TrackFrame';
import { TYRE_COMPOUNDS, type TyreCompound } from '../physics/Tyres';
import { BOX_SLOT_M, BOX_SLOTS, buildBoxLaneGeometry, boxLaneOffsetAt, workZoneHalf } from './PitLanes';
import {
  FUEL_CAPACITY_KG,
  FUEL_PER_LAP_KG,
  FUEL_RESERVE_KG,
  PIT_REPAIR_LONG,
  PIT_REPAIR_STANDARD,
  PIT_REPAIR_THRESHOLD,
  PIT_STOP_LONG_S,
  PIT_STOP_S,
} from '../config/settings';

/**
 * Stałe geometrii boksu żyją w PitLanes (jedno źródło prawdy dla pasa roboczego i strefy).
 * Re-eksport zachowuje dotychczasowe ścieżki importu (`PitStops`).
 */
export { BOX_SLOT_M, BOX_SLOTS } from './PitLanes';

/**
 * Czasy postoju, naprawy i model paliwa żyją w `src/config/settings.ts` (centralny plik
 * konfiguracyjny). Re-eksport zachowuje dotychczasowe ścieżki importu (testy).
 */
export {
  FUEL_CAPACITY_KG,
  FUEL_PER_LAP_KG,
  FUEL_RESERVE_KG,
  PIT_REPAIR_LONG,
  PIT_REPAIR_STANDARD,
  PIT_REPAIR_THRESHOLD,
  PIT_STOP_LONG_S,
  PIT_STOP_S,
} from '../config/settings';

/** Limit prędkości w pit lane (m/s) — 80 km/h. */
export const PIT_LANE_SPEED = 80 / 3.6;
/** Hamowanie na torze przed wjazdem (m/s²), by zdjąć prędkość do limitu pit lane. Niższa niż realne hamowanie bolidu — zapas na opóźnienie regulatora przy śledzeniu krzywej i na lekkie kontakty tuż przed wjazdem (ETAP 13). */
export const PIT_ENTRY_DECEL = 8;
/** Hamowanie w pit lane przed boksem (m/s²) — profil prędkości na linii pit lane. */
export const PIT_BOX_DECEL = 12;
/** Tolerancja zatrzymania w boksie (m) i prędkość uznawana za postój (m/s). */
const BOX_TOLERANCE_M = 2;
/** Odstęp (m, skala pit lane) utrzymywany za bolidem stojącym lub jadącym przed nim w pit lane. */
export const PIT_QUEUE_GAP_M = 14;
/** Hamowanie w kolejce pit lane (m/s²) — zapas względem realnego hamowania. */
export const PIT_QUEUE_DECEL = 5;
/** Od tego odsunięcia (m) od pasa szybkiego bolid nie blokuje już przejazdu. */
export const PIT_OFF_LINE_M = 4;
/** Wyjazd z boksu: minimalny wolny odstęp na pasie szybkim przed boksem (m). */
export const RELEASE_AHEAD_M = 10;
/** Wyjazd z boksu: minimalny odstęp za boksem (m) i dodatkowy zapas w sekundach jazdy nadjeżdżającego. */
export const RELEASE_BEHIND_M = 14;
export const RELEASE_BEHIND_S = 1.6;
const STOPPED_SPEED = 0.6;
/** Odległość (m) przed wjazdem, od której bolid zaczyna hamować na torze. */
export const PIT_APPROACH_M = 300;

/** Plan pit stopu dla bolidu o indeksie `gridIndex`: po którym okrążeniu i jaka mieszanka. */
export function planPitStop(gridIndex: number, totalLaps: number): { afterLap: number; compound: TyreCompound } {
  const afterLap = Math.min(totalLaps - 2, 4 + (gridIndex % 5));
  const compound: TyreCompound = gridIndex % 2 === 0 ? 'HARD' : 'SOFT';
  return { afterLap, compound };
}

/**
 * Geometria pit lane przygotowana do fizyki i mapowania na tor główny.
 *
 * Dwie skale dystansów (ETAP 11 — ujednolicone oznaczenia):
 *  - skala pit lane (metry wzdłuż linii pit lane, 0 na wjazde, `pitLength` na wyjściu):
 *    `pitLength`, `boxS` oraz `CarState.pitS` / `CarState.pitBoxS`,
 *  - skala toru głównego (oś toru): `entryS`, `exitS`, `mainLength` oraz `CarState.trackDistance`.
 * Jednostkowe przejście między skalami: `mapToMain` / `scale` (PitStopController).
 */
export interface PitLaneLayout {
  /** Ramka linii pit lane (zamknięta pętla z odcinkiem zamykającym daleko od linii). */
  frame: TrackFrame;
  /** Limit prędkości po wyjściu z boksu: stały PIT_LANE_SPEED na całej linii (m/s). */
  exitProfile: Float64Array;
  /** Dystans na TORZE GŁÓWNYM: wjazd i wyjście. */
  entryS: number;
  exitS: number;
  /** Długość części roboczej pit lane (m, skala PIT LANE) — od wjazdu do wyjścia. */
  pitLength: number;
  /** Dystans na linii pit lane środka strefy boksów (m, skala PIT LANE). */
  boxS: number;
  /** Długość toru głównego (m). */
  mainLength: number;
  /** Linia jazdy bolidu z boksem w `boxS`: pas szybki z krótkim zjazdem do boksu (ta sama indeksacja co `frame`). */
  boxFrame: (boxS: number) => TrackFrame;
  /** Liczba slotów boksów w strefie serwisowej (domyślnie BOX_SLOTS; grid 22 bolidów → 22 boksy). */
  slots: number;
  /** Połowa strefy boksów (m, skala PIT LANE) — wyprowadzona z `slots` (workZoneHalf). */
  zoneHalf: number;
}

/**
 * Profil prędkości jazdy do boksu: limit PIT_LANE_SPEED, hamowanie tak, by zatrzymać się
 * w punkcie `boxS`. Za boksem prędkość docelowa to 0 — bolid, który go minął, hamuje
 * (a nie przyspiesza) i zatrzymuje się tuż za nim.
 */
export function buildPitProfile(frame: TrackFrame, boxS: number): Float64Array {
  const profile = new Float64Array(frame.count);
  for (let i = 0; i < frame.count; i++) {
    const s = frame.distanceAt(i);
    profile[i] = s <= boxS
      ? Math.min(PIT_LANE_SPEED, Math.sqrt(2 * PIT_BOX_DECEL * Math.max(0, boxS - s)))
      : 0;
  }
  return profile;
}

/**
 * Układ pit lane z geometrii toru; null, gdy tor nie ma pit lane. `slots` to liczba boksów
 * w strefie serwisowej (domyślnie BOX_SLOTS = 20). Wyścig z większą składką gridu przekazuje
 * własną liczbę slotów — dla 22 bolidów modulo 20 zdublowałoby boksy startowe (ETAP 13 / patch 11).
 */
export function buildPitLayout(geometry: TrackGeometry, slots: number = BOX_SLOTS): PitLaneLayout | null {
  const p = geometry.pitLane;
  if (!p.geometry) return null;
  const frame = new TrackFrame(p.geometry);
  const zoneHalf = workZoneHalf(slots);
  const fast = p.geometry;
  const boxFrames = new Map<number, TrackFrame>();
  return {
    frame,
    boxFrame: (boxS: number) => {
      let f = boxFrames.get(boxS);
      if (!f) boxFrames.set(boxS, (f = new TrackFrame(buildBoxLaneGeometry(fast, boxS))));
      return f;
    },
    exitProfile: new Float64Array(frame.count).fill(PIT_LANE_SPEED),
    entryS: p.entryDistance,
    exitS: p.exitDistance,
    pitLength: p.exitPitDistance,
    boxS: p.boxPitDistance,
    mainLength: geometry.length,
    slots,
    zoneHalf,
  };
}

export class PitStopController {
  constructor(readonly layout: PitLaneLayout) {}

  private get L(): number {
    return this.layout.mainLength;
  }

  /** Dystans boksu bolidu o numerze `slot` (0..slots−1) na linii pit lane (m). */
  boxFor(slot: number): number {
    const slots = this.layout.slots;
    const centred = (slot % slots) - (slots - 1) / 2;
    return this.layout.boxS + centred * BOX_SLOT_M;
  }

  /** Odsunięcie bolidu od pasa szybkiego (m) wynikające z jego zjazdu do boksu. */
  offsetOf(car: CarState): number {
    return boxLaneOffsetAt(car.pitS, car.pitBoxS);
  }

  /** Czy bolid po serwisie czeka jeszcze w boksie na wolny pas szybki. */
  waitingInBox(car: CarState): boolean {
    return car.pitPhase === 'exiting' && !car.pitReleased;
  }

  /** Czy bolid zajmuje pas szybki (nie stoi w boksie i nie jest odsunięty w zatokę). */
  onLine(car: CarState): boolean {
    if (car.pitPhase === 'stopping' || this.waitingInBox(car)) return false;
    return this.offsetOf(car) < PIT_OFF_LINE_M;
  }

  /**
   * Czy bolid po serwisie może ruszyć z boksu: na pasie szybkim nikt nie jest tuż przed boksem
   * ani nie nadjeżdża z tyłu, także bolid, który właśnie rusza z sąsiedniego boksu.
   * Czekający stoi w zatoce, więc nikogo nie blokuje i nie może dojść do zakleszczenia.
   */
  releaseClear(car: CarState, cars: Iterable<CarState>): boolean {
    for (const other of cars) {
      if (other === car || !other.inPit || other.retired) continue;
      if (other.pitPhase === 'stopping' || this.waitingInBox(other)) continue;
      // Odsunięty głęboko w swoją zatokę i dopiero do niej wjeżdżający nie przeszkadza.
      if (other.pitPhase === 'toBox' && !this.onLine(other)) continue;
      const d = other.pitS - car.pitS;
      if (d >= 0 && d < RELEASE_AHEAD_M) return false;
      if (d < 0 && -d < RELEASE_BEHIND_M + other.speed * RELEASE_BEHIND_S) return false;
    }
    return true;
  }

  /**
   * Limit prędkości w pit lane wynikający z kolejki: bolid nie wyprzedza innego bolidu
   * jadącego pasem szybkim. Bolidy w zatokach boksów są pomijane. Hamuje tak, by zatrzymać
   * się PIT_QUEUE_GAP_M za bolidem przed sobą.
   *
   * Cała kalkulacja w SKALI PIT LANE (ETAP 11): limity prędkości i hamowanie dotyczą ruchu
   * po linii pit lane, więc dystans też liczymy po tej samej linii (`pitS`), a nie po zmapowanym
   * dystansie toru głównego. Poprzednio mieszało to jednostki (luka w skali toru, prędkość w
   * skali pit lane) i gubiło kolejność przy wyjściu pit lane przecinającym s = 0 toru głównego.
   */
  queueCap(car: CarState, cars: Iterable<CarState>): number {
    if (!this.onLine(car)) return Infinity;
    let best = Infinity;
    for (const other of cars) {
      if (other === car || !other.inPit || other.retired || !this.onLine(other)) continue;
      const gap = other.pitS - car.pitS;
      if (gap <= 0) continue;
      const g = Math.max(0, gap - PIT_QUEUE_GAP_M);
      best = Math.min(best, Math.sqrt(other.speed * other.speed + 2 * PIT_QUEUE_DECEL * g));
    }
    return best;
  }

  /** Przelicznik drogi pit lane na skalę toru głównego (m na m). */
  get scale(): number {
    return ((this.layout.exitS - this.layout.entryS + this.L) % this.L) / this.layout.pitLength;
  }

  /** Czy bolid planuje zjazd na tym okrążeniu (jeszcze nie zjechał). */
  isPlanned(car: CarState): boolean {
    return car.pitStopAfterLap > 0 && car.pitStops === 0 && car.lapsCompleted >= car.pitStopAfterLap;
  }

  /**
   * Czy bolid zaplanował zjazd na najbliższym okrążeniu, przygotowuje się na nie
   * na okrążeniu poprzedzającym lub już je wykonuje. Używane do profilu prędkości.
   * Okno obejmuje okrążenie poprzednie (ETAP 13): punkt wjazdu do pit lane leży
   * dziesiątki metrów ZA linią startu/meta, a profil odświeżamy przy przecięciu
   * linii — bez tego bolid musiałby hamować z pełnej prędkości w ~30 m i wjeżdżał
   * do boksu zbyt szybko. Wjazd sam w sobie nadal wymaga `isPlanned` (właściwe
   * okrążenie postoju), więc „okrążenie przygotowania" tylko zwalnia przed wjazdem.
   */
  isPlannedSoon(car: CarState): boolean {
    return car.pitStopAfterLap > 0 && car.pitStops === 0 && car.lapsCompleted + 2 >= car.pitStopAfterLap;
  }

  /** Odległość (m) od bolidu do wjazdu do pit lane, w przód po torze. */
  distanceToEntry(s: number): number {
    return (this.layout.entryS - s + this.L) % this.L;
  }

  /**
   * Krzywa limitu przed wjazdem jako profil po indeksach toru głównego (ETAP 7-b).
   * Wpisana w profil prędkości bolidu planującego zjazd, więc hamowanie wyprzedzające
   * widzi ją z odpowiednim zapasem. Bez tego bolid hamuje za późno i wjeżdża za szybko.
   */
  approachCapProfile(frame: TrackFrame): Float64Array {
    const cap = new Float64Array(frame.count).fill(Infinity);
    for (let i = 0; i < frame.count; i++) {
      const d = this.distanceToEntry(frame.distanceAt(i));
      if (d <= PIT_APPROACH_M) cap[i] = Math.sqrt(PIT_LANE_SPEED * PIT_LANE_SPEED + 2 * PIT_ENTRY_DECEL * d);
    }
    return cap;
  }

  /**
   * Limit prędkości na torze głównym przed wjazdem: krzywa hamowania do
   * PIT_LANE_SPEED w punkcie wjazdu. Infinity, gdy bolid nie zjeżdża.
   */
  approachCap(car: CarState): number {
    if (car.inPit || car.pitPhase !== 'none' || !this.isPlanned(car)) return Infinity;
    const d = this.distanceToEntry(car.trackDistance);
    if (d > PIT_APPROACH_M) return Infinity;
    return Math.sqrt(PIT_LANE_SPEED * PIT_LANE_SPEED + 2 * PIT_ENTRY_DECEL * d);
  }

  /** Odległość ze znakiem do wjazdu: dodatnia przed wjazdem, ujemna po nim (w (−L/2, L/2]). */
  private signedToEntry(s: number): number {
    const L = this.L;
    const w = (((this.layout.entryS - s) % L) + L) % L;
    return w > L / 2 ? w - L : w;
  }

  /** Czy bolid przekroczył punkt wjazdu w kroku z `prevS` do `nowS` (dystans toru głównego). */
  reachesEntry(car: CarState, prevS: number, nowS: number): boolean {
    if (car.inPit || car.pitPhase !== 'none' || !this.isPlanned(car)) return false;
    return this.signedToEntry(prevS) > 0 && this.signedToEntry(nowS) <= 0;
  }

  /**
   * Mapowanie położenia na linii pit lane (skala pit lane) na dystans toru głównego (między
   * wjazdem a wyjściem). Mapowanie liniowe (przybliżenie): proporcja sPit/pitLength rozłożona
   * na oś toru między entryS a exitS. Linia pit lane jest dłuższa od cięciwy osi, ale na torach
   * testowych stosunek długości pit lane do odcinka osi mieści się w 0,98-0,99.
   */
  mapToMain(sPit: number): number {
    const span = (this.layout.exitS - this.layout.entryS + this.L) % this.L;
    const t = Math.min(1, Math.max(0, sPit / this.layout.pitLength));
    return (this.layout.entryS + t * span) % this.L;
  }

  /**
   * Czy bolid zatrzymał się w swoim boksie: stoi (prędkość bliska zera) w strefie
   * tolerancji wokół boksu. Samo przejechanie boksu nie zatrzymuje bolidu.
   */
  reachedBox(car: CarState, sPit: number, speed: number): boolean {
    const d = sPit - car.pitBoxS;
    return d >= -BOX_TOLERANCE_M && speed < STOPPED_SPEED;
  }

  /** Czy bolid dojechał do wyjścia z pit lane. */
  reachedExit(sPit: number): boolean {
    return sPit >= this.layout.pitLength - 1;
  }

  /** Wybór rodzaju naprawy: długi postój, gdy stan techniczny jest poniżej progu. */
  repairFor(car: CarState): 'standard' | 'long' {
    return car.techCondition < PIT_REPAIR_THRESHOLD ? 'long' : 'standard';
  }

  /** Rozpoczyna postój w boksie: czas zależy od wybranej naprawy. */
  startStop(car: CarState, serviceFactor = 1): void {
    car.pitRepair = this.repairFor(car);
    car.pitPhase = 'stopping';
    car.pitStopTimer = (car.pitRepair === 'long' ? PIT_STOP_LONG_S : PIT_STOP_S) * serviceFactor;
  }

  /**
   * Odlicza postój. Zwraca true, gdy postój się zakończył (serwis wykonany,
   * bolid przechodzi do fazy `exiting`).
   */
  tickStop(car: CarState, dt: number, remainingLaps: number, fuelCapacity = FUEL_CAPACITY_KG): boolean {
    car.pitStopTimer -= dt;
    car.pitStopTime += dt;
    if (car.pitStopTimer > 0) return false;

    car.tyreCompound = car.nextCompound;
    car.tireWear = 0;
    car.tireTemp = TYRE_COMPOUNDS[car.tyreCompound].optTemp - 10;
    const repair = car.pitRepair === 'long' ? PIT_REPAIR_LONG : PIT_REPAIR_STANDARD;
    car.techCondition = Math.min(1, car.techCondition + repair);
    const needed = Math.max(0, remainingLaps) * FUEL_PER_LAP_KG + FUEL_RESERVE_KG;
    car.fuel = Math.min(fuelCapacity, Math.max(car.fuel, needed));
    car.pitStops += 1;
    car.pitStopTimer = 0;
    car.pitPhase = 'exiting';
    return true;
  }
}
