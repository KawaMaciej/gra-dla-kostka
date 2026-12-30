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
import { BOX_SLOT_M, BOX_SLOTS, WORK_RAMP_M, buildWorkLaneGeometry, workZoneHalf } from './PitLanes';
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
/** Ile metrów (skala pit lane) przed wracającym bolidem na pasie roboczym musi być wolne przy powrocie na pas szybki. */
export const RETURN_CLEARANCE_M = 40;
/**
 * Zapas (m, skala toru głównego) od wjazdu do pit lane: bolid planujący postój, który jest bliżej
 * niż ta odległość, wjeżdża z prędkości do PIT_LANE_SPEED i zdąży dogonić wracający bolid zanim
 * skończy boczne zsunięcie na pas szybki (zsunięcie 6 m zajmuje ~15-20 m jazdy). Wracający czeka.
 */
export const RETURN_ENTRY_CLEARANCE_M = 80;
/**
 * Zapas za wracającym bolidem (m, skala pit lane) na OBU pasach: bolid jadący tuż za wracającym
 * (pasem szybkim lub roboczym, z prędkości do PIT_LANE_SPEED ≈ 22 m/s) zdąży dojechać do strefy
 * zsunięcia, zanim wracający skończy boczne zjeżdżanie na pas szybki (~2-3 s jazdy).
 * Bolid za wracającym wyprzedaje zatrzymane boksy pasem szybkim i może zmienić pas na roboczy —
 * okno 14 m (PIT_QUEUE_GAP_M) tego nie łapie.
 */
export const RETURN_MERGE_BEHIND_M = 70;
/** Hamowanie w kolejce pit lane (m/s²) — zapas względem realnego hamowania. */
export const PIT_QUEUE_DECEL = 5;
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
 *    `pitLength`, `boxS`, `fastStopS` oraz `CarState.pitS` / `CarState.pitBoxS`,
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
  /** Ramka pasa roboczego (ETAP 7-a): ta sama indeksacja co `frame`, przesunięta w strefie boksów. */
  workFrame: TrackFrame;
  /** Liczba slotów boksów w strefie serwisowej (domyślnie BOX_SLOTS; grid 22 bolidów → 22 boksy). */
  slots: number;
  /** Połowa strefy boksów (m, skala PIT LANE) — wyprowadzona z `slots` (workZoneHalf). */
  zoneHalf: number;
  /**
   * Koniec strefy zmiany pasów (m, skala PIT LANE): tu pas roboczy znów pokrywa się z szybkim.
   * Bolid jadący pasem szybkim, który nie zdążył zmienić pasa, zatrzymuje się dopiero tutaj.
   */
  fastStopS: number;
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
  return {
    frame,
    // Geometria pasa roboczego w danych toru jest wypalona dla domyślnych 20 slotów;
    // dla innej liczby slotów przeliczamy ją z geometrii pasa szybkiego.
    workFrame: slots === BOX_SLOTS
      ? new TrackFrame(p.workGeometry ?? p.geometry)
      : new TrackFrame(buildWorkLaneGeometry(p.geometry, p.boxPitDistance, zoneHalf)),
    fastStopS: p.boxPitDistance + zoneHalf + WORK_RAMP_M,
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

  /**
   * Czy dwa bolidy jadą po wspólnej linii, więc jeden może za drugim tworzyć kolejkę.
   * Na pasach równoległych (przed strefą połączenia) tylko bolidy na tym samym pasie.
   * Od końca strefy boksów pasy się łączą — wtedy wszystkie bolidy jadą jedną linią.
   */
  sharesLine(a: CarState, b: CarState): boolean {
    if (a.pitLane === b.pitLane) return true;
    return Math.max(a.pitS, b.pitS) >= this.layout.boxS + this.layout.zoneHalf;
  }

  /**
   * Czy bolid może przejść z pasa szybkiego na roboczy. Dozwolone w strefie narastania
   * (przesunięcie 0, bez skoku) i przed własnym boksem. Sprawdzane osobno dla każdego tiku.
   */
  canSwitchToWork(car: CarState): boolean {
    if (car.pitLane !== 'fast' || car.pitPhase !== 'toBox') return false;
    const from = this.layout.boxS - this.layout.zoneHalf - WORK_RAMP_M;
    return car.pitS >= from && car.pitS <= car.pitBoxS + BOX_TOLERANCE_M;
  }

  /**
   * Czy bolid po serwisie może wrócić na pas szybki: jest za strefą zmiany (pasy się pokrywają)
   * i pas szybki jest wolny tuż przed nim i za nim.
   */
  canSwitchToFast(car: CarState, cars: Iterable<CarState>): boolean {
    if (car.pitLane !== 'work' || car.pitPhase !== 'exiting') return false;
    // Po wymianie opon wraca od razu, gdy opuścił własny boks (nie czeka na koniec strefy),
    // żeby nie zostawać na pasie roboczym za bolidami stojącymi w kolejnych boksach.
    if (car.pitS < car.pitBoxS + BOX_TOLERANCE_M + 2) return false;
    for (const other of cars) {
      if (other === car || other.retired) continue;
      if (!other.inPit) {
        // Bolid planujący postój tuż przed wjazdem: wjedzie z prędkości do PIT_LANE_SPEED i dogoni
        // wracającego w trakcie bocznego zsunięcia na pas szybki — wracający czeka przed zsunięciem.
        if (this.isPlanned(other) && this.distanceToEntry(other.trackDistance) < RETURN_ENTRY_CLEARANCE_M) return false;
        continue;
      }
      if (other.pitLane === 'fast') {
        // Bolid na pasie szybkim za wracającym może zmienić pas na roboczy i dogonić go w trakcie
        // zsunięcia — zapas RETURN_MERGE_BEHIND_M zamiast samej kolejki; przed: tuż za linią kolizja.
        if (other.pitS >= car.pitS - RETURN_MERGE_BEHIND_M && other.pitS <= car.pitS + PIT_QUEUE_GAP_M) return false;
      } else if (other.pitS >= car.pitS - RETURN_MERGE_BEHIND_M && other.pitS <= car.pitS + RETURN_CLEARANCE_M) {
        // Bolid na pasie roboczym tuż za lub przed wracającym (np. wjeżdżający do boksu): przecięcie
        // linii w jego pobliżu grozi kontaktem, więc czeka, aż pas będzie wolny.
        return false;
      }
    }
    return true;
  }

  /**
   * Czy pas roboczy jest wolny do własnego boksu: żaden bolid na pasie roboczym nie stoi
   * ani nie jedzie między bieżącą pozycją a boksem. Bolid, który zatrzymał się wcześniej
   * w boksie, blokuje; wtedy wyprzedza go pasem szybkim i wraca na pas roboczy za nim.
   */
  workClear(car: CarState, cars: Iterable<CarState>): boolean {
    for (const other of cars) {
      if (other === car || !other.inPit || other.retired || other.pitLane !== 'work') continue;
      if (other.pitS >= car.pitS - BOX_TOLERANCE_M && other.pitS <= car.pitBoxS + BOX_TOLERANCE_M) return false;
    }
    return true;
  }

  /**
   * Limit prędkości w pit lane wynikający z kolejki: bolid nie wyprzedza innego
   * bolidu na wspólnej linii pit lane. Bolid jadący do boksu traktowany jest jako zatrzymujący
   * się w swoim boksie (predykcja), a bolid stojący lub wyjeżdżający — po bieżącej prędkości.
   * Hamuje tak, by zatrzymać się PIT_QUEUE_GAP_M za nim.
   *
   * Cała kalkulacja w SKALI PIT LANE (ETAP 11): limity prędkości i hamowanie dotyczą ruchu
   * po linii pit lane, więc dystans też liczymy po tej samej linii (`pitS`), a nie po zmapowanym
   * dystansie toru głównego. Poprzednio mieszało to jednostki (luka w skali toru, prędkość w
   * skali pit lane) i gubiło kolejność przy wyjściu pit lane przecinającym s = 0 toru głównego.
   */
  queueCap(car: CarState, cars: Iterable<CarState>): number {
    let best = Infinity;
    for (const other of cars) {
      if (other === car || !other.inPit || other.retired) continue;
      if (!this.sharesLine(car, other)) continue;
      const gap = other.pitS - car.pitS;
      if (gap <= 0) continue;
      let cap: number;
      if (other.pitPhase === 'toBox') {
        // Zatrzyma się w swoim boksie (albo dalej, jeśli już go minął) — oba w skali pit lane.
        const stopAt = Math.max(other.pitS, other.pitBoxS);
        const predicted = Math.sqrt(2 * PIT_QUEUE_DECEL * Math.max(0, stopAt - car.pitS - PIT_QUEUE_GAP_M));
        // Bolid zwalniający przed boksem może stanąć wcześniej niż przewidywano, więc ograniczamy też
        // jego bieżącą prędkością. Stojący bolid nie zmienia przewidywania (inaczej dwa stojące by się blokowały).
        const gapNow = Math.max(0, gap - PIT_QUEUE_GAP_M);
        const current = Math.sqrt(other.speed * other.speed + 2 * PIT_QUEUE_DECEL * gapNow);
        cap = other.speed > STOPPED_SPEED ? Math.min(predicted, current) : predicted;
      } else {
        const g = Math.max(0, gap - PIT_QUEUE_GAP_M);
        cap = Math.sqrt(other.speed * other.speed + 2 * PIT_QUEUE_DECEL * g);
      }
      best = Math.min(best, cap);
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
   * Wolny box przed bolidem (ETAP 7-b): bolid, który minął swój box, jadąc pasem szybkim,
   * zajmuje najbliższy box przed sobą, jeśli nie jest zajęty przez inny bolid. Zwraca null,
   * gdy takiego boksu nie ma w strefie zmiany.
   */
  freeBoxAhead(car: CarState, cars: Iterable<CarState>): number | null {
    const others = [...cars].filter((c) => c !== car && c.inPit && !c.retired);
    // Box zarezerwowany przez bolid w pit lane (jedzie do niego, stoi w nim albo już go minął).
    // Bolidy spoza pit lane nie rezerwują boksów — zajmą wolny, gdy tam dojadą.
    const occupied = (b: number) => others.some((o) => Math.abs(o.pitBoxS - b) < 1);
    // Kandydaci: sloty strefy oraz 3 dodatkowe pozycje w rampie (offset pasa roboczego już maleje),
    // żeby bolid, który minął środek strefy, miał jeszcze gdzie stanąć.
    const limit = this.layout.fastStopS - BOX_SLOT_M / 2;
    const slots = this.layout.slots;
    for (let n = -slots / 2; n < slots / 2 + 3; n++) {
      const b = this.layout.boxS + (n + 0.5) * BOX_SLOT_M;
      if (b <= car.pitS + BOX_TOLERANCE_M) continue;
      if (b > limit) break;
      if (occupied(b)) continue;
      return b;
    }
    return null;
  }

  /** Czy przydzielony box bolidu jest już zajęty przez inny bolid (stoi w nim lub jedzie na pas roboczy). */
  boxTaken(car: CarState, cars: Iterable<CarState>): boolean {
    for (const o of cars) {
      if (o === car || !o.inPit || o.retired) continue;
      if (Math.abs(o.pitBoxS - car.pitBoxS) < 1 && (o.pitLane === 'work' || o.pitPhase === 'stopping' || o.pitPhase === 'exiting')) return true;
    }
    return false;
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
  startStop(car: CarState): void {
    car.pitRepair = this.repairFor(car);
    car.pitPhase = 'stopping';
    car.pitStopTimer = car.pitRepair === 'long' ? PIT_STOP_LONG_S : PIT_STOP_S;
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
