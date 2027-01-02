/**
 * Game — orkiestrator wyścigu (ETAP 2–3).
 *
 * Łączy:
 *   SimulationClock + GameLoop → stały timestep 120 Hz
 *   GameState (RaceState, CarState[])
 *   EventBus (tick, frame, lapCompleted, sectorCompleted …)
 *   PhysicsEngine — model rowerowy, opony, aerodynamika, sterowanie kierowcy.
 *     Bolidy jeżdżą po całej szerokości toru: linia wyścigowa, indywidualne
 *     tory kierowców i odchylenie boczne wynikają z sił, nie z przesuwania po torze.
 *   Timing (src/race) — okrążenia, sektory, rekordy.
 *   Classification (src/race) — pozycje z rzeczywistego dystansu.
 *
 * Dostęp do aktualnego stanu: `game.state` (read-only snapshot do UI/renderu).
 */

import { SimulationClock } from './SimulationClock';
import { GameLoop } from './GameLoop';
import { EventBus } from './EventBus';
import type { GameEvents } from './EventBus';
import {
  makeRaceState,
  makeCarState,
} from './GameState';
import type { RaceState, CarState } from './GameState';
import type { Track } from '../tracks/Track';
import type { Driver } from '../drivers/Driver';
import type { Team } from '../teams/Team';
import { clamp, seededRandom } from '../utils/MathUtils';
import { WeatherSystem } from '../race/WeatherSystem';
import { SafetyCarController } from '../race/SafetyCar';
import type { TyreCompound } from '../physics/Tyres';
import {
  ACCIDENT_DNF_CHANCE,
  ACCIDENT_MS,
  FULL_WET_TYRE_THRESHOLD,
  SC_PIT_FACTOR,
  WET_TYRE_THRESHOLD,
} from '../config/settings';
import type { TrackPoint } from '../tracks/TrackGeometry';
import { TrackFrame } from '../physics/TrackFrame';
import { PhysicsEngine } from '../physics/PhysicsEngine';
import { DriverAI } from '../physics/DriverAI';
import { resolveCollisions } from '../physics/CollisionSystem';
import { PACE_SPREAD, PIT_REACTION_MAX_S } from '../physics/constants';
import { DEFAULT_CAR_SPEC, carBuildFor, type CarSpecification } from '../teams/CarSpecification';
import type { ProfileDriverFactors } from '../physics/SpeedProfile';
import { Timing } from '../race/Timing';
import { PitStopController, buildPitLayout, planPitStop } from '../race/PitStops';
import type { TimingEvent } from '../race/Timing';
import { assignPositions } from '../race/Classification';
import {
  CRASH_RETIRE_MS,
  DAMAGE_PER_MS,
  DAMAGE_THRESHOLD_MS,
  MIN_TECH_CONDITION,
  RACE_FORM_SPREAD,
  RETIRE_TECH_CONDITION,
  STUCK_SPEED_MS,
  STUCK_TIMEOUT_S,
} from '../config/settings';

/** Opcje wyścigu. `seed` pozwala odtworzyć wyścig (testy); bez niego ziarno jest losowe. */
export interface GameOptions {
  seed?: number;
  /** Specyfikacje bolidów po id kierowcy (garaż). Brak wpisu → domyślna budowa zespołu. */
  carSpecs?: Map<string, CarSpecification>;
}

export class Game {
  readonly bus: EventBus<GameEvents>;
  private clock: SimulationClock;
  private loop: GameLoop;

  private _state: RaceState;
  private track: Track;
  private driverMap: Map<string, Driver>;
  private teamMap: Map<string, Team>;
    private frame: TrackFrame;
  private physics: PhysicsEngine;
  private timing: Timing;
  /** Pit stopy (ETAP 5); null, gdy tor nie ma linii pit lane. */
  private pit: PitStopController | null;
  /** Czas (s symulacji), po którym bolid w boksie rusza na wolny pas (reakcja kierowcy). */
  private pitReleaseAt = new Map<string, number>();
  private carSpecs: Map<string, CarSpecification> | null;
  /** Decyzje wyścigowe kierowców (ETAP 4): wyprzedzanie, obrona, pamięć kontaktu. */
  private ai: DriverAI;
  /** Pary bolidów w kontakcie w poprzednim tiku (klucz „a|b”). */
  private activeContacts = new Set<string>();
  /** Czas (s) przebyty przez bolid poniżej STUCK_SPEED_MS — detekcja utknięcia (DNF). */
  private stuckTimers = new Map<string, number>();
  private raceSeed = 0;
  private raceForm = new Map<string, number>();
  /** Pogoda i samochód bezpieczeństwa tego wyścigu (faza 2A). */
  private weather: WeatherSystem | null = null;
  private safety: SafetyCarController | null = null;
  private incidentRng: () => number = () => 0.5;
  /** Wilgoć i warunki, dla których ostatnio przeliczono profile prędkości. */
  private profileWetness = -1;
  private profileCondition = '';
  /** Czas symulacji dla trybu bez rAF (`stepSimulation`). */
  private headlessTime = 0;

  /** Callback wywoływany po każdej klatce (do renderu w App). */
  onFrame: ((alpha: number) => void) | null = null;

  constructor(track: Track, drivers: Driver[], teams: Team[], options: GameOptions = {}) {
    this.track = track;
    this.bus = new EventBus<GameEvents>();
    this.clock = new SimulationClock(120);

    this.driverMap = new Map(drivers.map((d) => [d.id, d]));
    this.teamMap = new Map(teams.map((t) => [t.id, t]));
    this.carSpecs = options.carSpecs ?? null;
        this.frame = new TrackFrame(track.geometry);
    this.physics = new PhysicsEngine(this.frame);
    this.ai = new DriverAI(this.frame);
    this.ai.registerDrivers(drivers);

    this._state = makeRaceState(track.id, track.geometry.length, track.laps, this.sectorCount);
    this.timing = new Timing(this._state.records, this.sectorCount);
    // Liczba boksów = składka gridu (22 bolidy F1 2026 → 22 unikalne boksy, bez modulacji po 20).
    const pitLayout = buildPitLayout(track.geometry, drivers.length);
    this.pit = pitLayout ? new PitStopController(pitLayout) : null;

    // Inicjalizacja stanów bolidów
    for (const driver of drivers) {
      const car = makeCarState(driver.id, this.sectorCount);
      this._state.cars.set(driver.id, car);
    }

    this.rollRace(options.seed ?? newRaceSeed());
    this.positionCarsOnGrid();

    this.loop = new GameLoop(this.clock, {
      onTick: (dt, simTime) => this.tick(dt, simTime),
      onFrame: (alpha, wallTime) => {
        this.bus.emit('frame', { timestamp: wallTime });
        this.onFrame?.(alpha);
      },
    });
  }

  // ── Publiczne API ─────────────────────────────────────────────────────────

  /** Liczba sektorów toru (z geometrii). */
  private get sectorCount(): number {
    return this.track.geometry.sectors.length;
  }

  get state(): Readonly<RaceState> {
    return this._state;
  }

  start(): void {
    this.startSimulation();
    this.loop.start();
  }

  /**
   * Start wyścigu bez pętli rAF — do symulacji po stronie serwera (worker).
   * Czas liczy `stepSimulation`, a nie zegar przeglądarki.
   */
  startSimulation(): void {
    this._state.phase = 'racing';
    this._state.raceTime = 0;
    this.clock.reset();
    this.headlessTime = 0;
    // Inicjalizacja timerów
    for (const car of this._state.cars.values()) {
      car.lapStartTime = 0;
      car.sectorStartTime = 0;
    }
    this.bus.emit('raceStarted', { lap: 1 });
  }

  /**
   * Jeden stały tik (1/120 s) bez pętli rAF. Zwraca false, gdy wyścig już się zakończył.
   */
  stepSimulation(): boolean {
    if (this._state.phase !== 'racing') return false;
    const dt = 1 / 120;
    this.headlessTime += dt;
    this.tick(dt, this.headlessTime);
    return this._state.phase === 'racing';
  }

  pause(): void {
    this.clock.setPaused(true);
    this.bus.emit('pauseChanged', { paused: true });
  }

  resume(): void {
    this.clock.setPaused(false);
    this.bus.emit('pauseChanged', { paused: false });
  }

  setSpeed(speed: number): void {
    this.clock.setSpeed(speed);
    this.bus.emit('speedChanged', { speed });
  }

  /**
   * Zatrzymuje pętlę i zegar oraz odłącza render (przy zmianie toru, ETAP 6).
   * Po wywołaniu obiektu nie wolno już używać; tworzy się nową instancję `Game`.
   */
  dispose(): void {
    this.loop.stop();
    this.clock.setPaused(true);
    this.onFrame = null;
  }

  /** Ziarno bieżącego wyścigu (do odtworzenia przez `new Game(..., { seed })`). */
  get seed(): number {
    return this.raceSeed;
  }

  /** Losuje formę kierowców dla wyścigu z ziarna. Kolejność kierowców z `driverMap` jest stała. */
  private rollRace(seed: number): void {
    this.raceSeed = seed >>> 0 || 1;
    this.ai.setRaceSeed(this.raceSeed);
    const rng = seededRandom(this.raceSeed);
    this.raceForm = new Map([...this.driverMap.keys()].map((id) => [id, (rng() * 2 - 1) * RACE_FORM_SPREAD]));
    // Pogoda, SC i wypadki losowane z osobnych strumieni tego samego ziarna (powtarzalne per start).
    this.weather = new WeatherSystem(this.raceSeed);
    this.safety = new SafetyCarController(this.raceSeed, this._state.totalLaps);
    this.incidentRng = seededRandom((this.raceSeed ^ 0xacc1) >>> 0 || 1);
    this._state.weather = this.weather.current;
    this._state.trackWetness = this.weather.trackWetness;
    this.profileWetness = -1;
    this.profileCondition = '';
    this.ai.setSafetyCar(false);
  }

  restart(): void {
    this.loop.stop();
    this.clock.reset();
        this._state = makeRaceState(this.track.id, this.track.geometry.length, this.track.laps, this.sectorCount);
    this.timing = new Timing(this._state.records, this.sectorCount);
    for (const driver of this.driverMap.values()) {
      this._state.cars.set(driver.id, makeCarState(driver.id, this.sectorCount));
    }
    this.physics = new PhysicsEngine(this.frame);
    this.ai.reset();
    this.activeContacts = new Set();
    this.stuckTimers = new Map();
    // Każdy restart to nowy wyścig: nowe ziarno, więc wynik się nie powtarza.
    this.rollRace(newRaceSeed());
    this.positionCarsOnGrid();
    this.bus.emit('raceRestarted', {});
    this.start();
  }

  selectDriver(driverId: string | null): void {
    this._state.selectedDriverId = driverId;
    this.bus.emit('driverSelected', { driverId });
  }

  stop(): void {
    this.loop.stop();
  }

  // ── Grid startowy ─────────────────────────────────────────────────────────

  private positionCarsOnGrid(): void {
    const { startLine, points, length } = this.track.geometry;
    const gridSpacing = 10;
    const laneOffset = 4;
    let i = 0;

    for (const car of this._state.cars.values()) {
      const driver = this.driverMap.get(car.driverId);
      const team = this.getTeamByDriver(car.driverId);
      const row = Math.floor(i / 2);
      const side = i % 2 === 0 ? -1 : 1;
      // Prawa strona rzędu cofnięta o 4 m (jak na prawdziwym gridzie) — boki nie stykają się na starcie.
      const stagger = side > 0 ? 4 : 0;
      const distBack = -(row + 1) * gridSpacing - stagger;
      const targetDist = ((startLine.distance + distBack) % length + length) % length;
      const sample = sampleAtDistance(points, targetDist);

      const px = sample.position.x + sample.normal.x * side * laneOffset;
      const py = sample.position.y + sample.normal.y * side * laneOffset;

      car.position.set(px, py);
      car.prevPosition.set(px, py);
      car.trackDistance = targetDist;
      car.lateralOffset = side * laneOffset;
      // Plan pit stopu (ETAP 5): po którym okrążeniu i na jaką mieszankę.
      const plan = this.pit ? planPitStop(i, this._state.totalLaps) : null;
      car.pitStopAfterLap = plan?.afterLap ?? 0;
      car.nextCompound = plan?.compound ?? car.tyreCompound;
      car.pitBoxS = this.pit ? this.pit.boxFor(i) : 0;
      // Za linią startu: pierwsze przekroczenie zaczyna okrążenie 1, nie kończy go.
      car.lapsCompleted = -1;
      car.totalDistance = targetDist - length;
      car.heading = sample.tangent.angle;

      // Fizyka: bolid startuje z postoju; linia jazdy i profil zależą od kierowcy i zespołu.
      this.physics.attach(car, {
        spec: this.carSpecs?.get(car.driverId) ?? carBuildFor(team?.car ?? DEFAULT_CAR_SPEC, car.driverId),
        factors: driverFactors(driver, this.raceForm.get(car.driverId) ?? 0),
        laneBias: laneBiasFor(i),
      });
      i++;
    }

    this.updateRanks();
  }

  // ── Tik fizyki ────────────────────────────────────────────────────────────

  private tick(dt: number, simTime: number): void {
    if (this._state.phase !== 'racing') return;

        this._state.raceTime = simTime;

    const running = [...this._state.cars.values()].filter((c) => !c.retired && c.finishTime === null);

    // ETAP 4: decyzje AI (wyprzedzanie/obrona/pamięć kontaktu) — raz na tik,
    // na spójnym stanie wszystkich bolidów.
    // Bolidy na pit lane nie biorą udziału w decyzjach wyścigowych toru (ich s jest na linii pit lane).
    const onTrack = running.filter((c) => !c.inPit);
    for (const car of onTrack) {
      this.ai.decide(car, onTrack, simTime);
    }

    // Kolejność wg klasyfikacji: lider przetwarzany pierwszy (flaga w szachownicę).
    for (const car of this.getCarsSortedByRank()) {
      if (car.retired) continue;
      if (car.finishTime !== null) {
        car.prevPosition.copy(car.position);
        continue;
      }
      this.tickCar(car, dt, simTime);
    }

    // ETAP 4: kolizje po ruchu wszystkich bolidów w tym tiku.
    // Zdarzenie i pamięć unikania tylko na początku kontaktu pary (nie co tik).
    // Pit lane i tor to osobne pasy (przy wjeździe i wyjściu linie się nakładają), więc bolid
    // zjeżdżający nie zderza się z przejeżdżającym. Bolidy w pit lane jadą po szynie, a odstępy
    // pilnuje kolejka (queueCap); zderzenie między nimi tylko zamrażało kolejkę (zator przy wjeździe).
    const contacts = resolveCollisions(running.filter((c) => !c.inPit));
    const activeNow = new Set<string>();
    this.stepWeather(dt);
    for (const c of contacts) {
      const key = c.aId < c.bId ? `${c.aId}|${c.bId}` : `${c.bId}|${c.aId}`;
      activeNow.add(key);
      if (this.activeContacts.has(key)) continue;
      const a = this._state.cars.get(c.aId)!;
      const b = this._state.cars.get(c.bId)!;
      this.ai.noteContact(c.aId, b.lateralOffset, a.lateralOffset, simTime);
      this.ai.noteContact(c.bId, a.lateralOffset, b.lateralOffset, simTime);
      this.bus.emit('carContact', { aId: c.aId, bId: c.bId, closingSpeed: c.closingSpeed });
      // ETAP 5: mocne uderzenia uszkadzają bolid (stan techniczny).
      this.applyDamage(a, c.closingSpeed);
      this.applyDamage(b, c.closingSpeed);
      if (c.closingSpeed >= ACCIDENT_MS) this.onAccident(a, b, c.closingSpeed);
    }
    this.activeContacts = activeNow;

    // Detekcja utknięcia (DNF, ETAP 10): bolid na torze głównym poniżej STUCK_SPEED_MS
    // przez STUCK_TIMEOUT_S traci szansę na dokończenie wyścigu. Pit lane i metę pomijamy.
    for (const car of running) {
      if (car.inPit || car.finishTime !== null) continue;
      if (car.speed >= STUCK_SPEED_MS) {
        this.stuckTimers.delete(car.driverId);
        continue;
      }
      const stuck = (this.stuckTimers.get(car.driverId) ?? 0) + dt;
      if (stuck >= STUCK_TIMEOUT_S) this.retire(car, 'stuck');
      else this.stuckTimers.set(car.driverId, stuck);
    }

        this.updateRanks();
    const anyRunning = [...this._state.cars.values()].some((c) => !c.retired && c.finishTime === null);
    if (!anyRunning) {
      this._state.phase = 'finished';
      const { order, dnf } = this.raceResult();
      this.bus.emit('raceFinished', { order, dnf });
    }
    this.bus.emit('tick', { dt, simTime });
  }

  /**
   * Jeden krok fizyki bolidu (ETAP 2): sterowanie → dynamika → rzut na tor.
   * Linia jazdy, prędkość i odchylenie boczne wynikają z sił opon i aerodynamiki.
   */
    /** Uszkodzenie po mocnym kontakcie: powyżej 3 m/s zbliżania, nie niżej niż MIN_TECH. */
  private applyDamage(car: CarState, closingSpeed: number): void {
    // Pojedynczy kataklizmatyczny cios — natychmiastowa rewelacja (DNF).
    if (closingSpeed >= CRASH_RETIRE_MS) {
      car.techCondition = MIN_TECH_CONDITION;
      this.retire(car, 'damage');
      return;
    }
    const excess = closingSpeed - DAMAGE_THRESHOLD_MS;
    if (excess <= 0) return;
    car.techCondition = Math.max(MIN_TECH_CONDITION, car.techCondition - DAMAGE_PER_MS * excess);
    if (car.techCondition < RETIRE_TECH_CONDITION) this.retire(car, 'damage');
  }

  /**
   * Wycofanie bolidu (DNF, ETAP 10): przestaje być tickowany (pętla `tick`, kolizje i AI
   * pomijają `retired`), w klasyfikacji lduje na końcu, w wyniku sezonu trafia do `dnf`.
   */
  private retire(car: CarState, reason: 'damage' | 'stuck'): void {
    if (car.retired || car.finishTime !== null) return;
    car.retired = true;
    this.stuckTimers.delete(car.driverId);
    this.bus.emit('carRetired', { driverId: car.driverId, reason });
    // Bolid stojący na torze (wypadek/utknięcie) wyprowadza samochód bezpieczeństwa.
    if (!car.inPit && this.safety?.onRetiredOnTrack(this._state.currentLap)) this.onSafetyCarChanged();
  }

  /** Pogoda i SC krok po kroku (faza 2A). Profile prędkości przeliczane tylko przy istotnej zmianie. */
  private stepWeather(dt: number): void {
    if (!this.weather || !this.safety) return;
    const lap = this._state.currentLap;
    const prev = this.weather.current;
    this.weather.advance(dt, lap);
    const wetness = this.weather.trackWetness;
    const condition = this.weather.current;
    this.physics.setTrackWetness(wetness);
    this._state.weather = condition;
    this._state.trackWetness = wetness;
    if (condition !== prev) this.bus.emit('weatherChanged', { condition, wetness });

    if (Math.abs(wetness - this.profileWetness) > 0.05 || condition !== this.profileCondition) {
      this.profileWetness = wetness;
      this.profileCondition = condition;
      for (const car of this._state.cars.values()) {
        if (car.retired || car.finishTime !== null || car.inPit) continue;
        this.refreshProfile(car);
      }
    }

    if (this.safety.update(lap, condition)) this.onSafetyCarChanged();
  }

  /** Ręczne wezwanie (true) albo zjazd (false) samochodu bezpieczeństwa — z panelu admina. */
  setSafetyCarManual(deploy: boolean): boolean {
    if (this._state.phase !== 'racing' || !this.safety) return false;
    const changed = deploy
      ? this.safety.forceDeploy(this._state.currentLap)
      : this.safety.forceEnd();
    if (changed) this.onSafetyCarChanged();
    return changed;
  }

  private onSafetyCarChanged(): void {
    const deployed = this.safety?.deployed ?? false;
    this._state.safetyCar = deployed;
    this.ai.setSafetyCar(deployed);
    this.bus.emit('safetyCarChanged', { deployed, lap: this._state.currentLap });
  }

  /** Mocny kontakt: może wywołać SC i z małą szansą wycofać oba bolidy (faza 2A). */
  private onAccident(a: CarState, b: CarState, closingSpeed: number): void {
    if (this.safety?.onContact(closingSpeed, this._state.currentLap)) this.onSafetyCarChanged();
    for (const car of [a, b]) {
      if (!car.retired && !car.inPit && this.incidentRng() < ACCIDENT_DNF_CHANCE) this.retire(car, 'damage');
    }
  }

  /** Mieszanka po pit stopie zależy od wilgoci toru: przejściowe/deszczowe, gdy mokro. */
  private compoundForWeather(planned: TyreCompound): TyreCompound {
    const w = this._state.trackWetness;
    if (w >= FULL_WET_TYRE_THRESHOLD) return 'WET';
    if (w >= WET_TYRE_THRESHOLD) return 'INTER';
    if (planned === 'INTER' || planned === 'WET') return 'MEDIUM';
    return planned;
  }

  private tickCar(car: CarState, dt: number, simTime: number): void {
    const length = this.track.geometry.length;
    car.prevPosition.copy(car.position);

    if (car.pitPhase === 'stopping') {
      // Postój w boksie (ETAP 5): bolid stoi, czas biegnie, serwis odlicza.
      this.physics.halt(car);
      if (this.pit!.tickStop(car, dt, this.remainingLaps(car))) this.onPitServiceDone(car);
    } else if (car.inPit) {
      this.tickInPit(car, dt, simTime);
    } else {
      this.tickOnTrack(car, dt, simTime);
    }

    car.totalDistance = car.lapsCompleted * length + car.trackDistance;
    // Przed przecięciem linii startu czas okrążenia jeszcze nie biegnie.
    car.currentLapTime = car.lapsCompleted < 0 ? 0 : (car.finishTime ?? simTime) - car.lapStartTime;
  }

  /** Profil prędkości toru bolidu: z limitem przed wjazdem, gdy bolid planuje zjazd (ETAP 7-b). */
  private refreshProfile(car: CarState): void {
    const cap = this.pit && this.pit.isPlannedSoon(car) ? this.pit.approachCapProfile(this.frame) : undefined;
    this.physics.refreshProfile(car, cap);
  }

  /** Liczba okrążeń pozostałych do mety (do planu tankowania). */
  private remainingLaps(car: CarState): number {
    return Math.max(0, this._state.totalLaps - Math.max(0, car.lapsCompleted));
  }

  /** Krok bolidu na torze głównym; przy przekroczeniu wjazdu przełącza go na linię pit lane. */
  private tickOnTrack(car: CarState, dt: number, simTime: number): void {
    const pit = this.pit;

    // Decyzja AI z tego tiku oraz limit hamowania przed wjazdem do pit lane (ETAP 5).
    const ai = this.ai.getDecision(car.driverId);
    const pitCap = pit ? pit.approachCap(car) : Infinity;
    const decision = {
      mode: ai?.mode ?? 'normal',
      targetId: ai?.targetId ?? null,
      laneAdjust: ai?.laneAdjust ?? 0,
      speedCap: Math.min(ai?.speedCap ?? Infinity, pitCap),
    } as const;
    const prevS = car.trackDistance;
    const result = this.physics.step(car, dt, { decision });
    let s = result.s;

    if (pit && pit.reachesEntry(car, prevS, result.s)) {
      // Wjazd: bolid nie jest teleportowany — przechodzi na linię pit lane w miejscu, w którym jest.
      const sPit = this.physics.enterPit(car, pit.layout);
      car.pitPhase = 'toBox';
      car.pitLane = 'fast';
      car.pitS = sPit;
      s = pit.mapToMain(sPit);
    }
    car.trackDistance = s;

    if (result.crossedLine) {
      // Linia start/meta: moment przecięcia wyznaczamy z odległości za linią.
      const crossTime = this.timeAtDistance(simTime, result.s, car.speed);
      const events = this.timing.crossLine(car, crossTime);
      this.publish(events);
      if (events.some((e) => e.type === 'lapCompleted')) this.afterLapCounted(car, crossTime);
    } else {
      this.tickSectors(car, s, result.deltaS, simTime);
    }
  }

  /**
   * Krok bolidu na linii pit lane (ETAP 5): jazda do boksu, postój (faza `stopping`
   * obsługuje tickCar) i jazda do wyjścia. Dystans mapowany na skalę toru głównego,
   * dzięki czemu klasyfikacja i sektory działają bez zmian.
   */
  private tickInPit(car: CarState, dt: number, simTime: number): void {
    const pit = this.pit!;
    // Po serwisie bolid stoi w swoim boksie, aż pas szybki będzie wolny.
    // Reakcja kierowcy: po zwolnieniu pasa rusza z opóźnieniem (reaction), o ile pas nadal wolny.
    if (pit.waitingInBox(car)) {
      const clear = pit.releaseClear(car, this._state.cars.values());
      if (clear && !this.pitReleaseAt.has(car.driverId)) {
        const driver = this.driverMap.get(car.driverId);
        const delay = PIT_REACTION_MAX_S * (1 - clamp(driver?.attributes.reaction ?? 50, 0, 100) / 100);
        this.pitReleaseAt.set(car.driverId, simTime + delay);
      }
      const at = this.pitReleaseAt.get(car.driverId);
      if (clear && at !== undefined && simTime >= at) {
        car.pitReleased = true;
        this.pitReleaseAt.delete(car.driverId);
      }
    }
    const speedCap = pit.waitingInBox(car) ? 0 : pit.queueCap(car, this._state.cars.values());
    car.pitLane = pit.onLine(car) ? 'fast' : 'work';
    const decision = { mode: 'normal', targetId: null, laneAdjust: 0, speedCap } as const;
    const result = this.physics.step(car, dt, { decision });
    const sPit = result.s;
    car.pitS = sPit;

    if (car.pitPhase === 'toBox' && pit.reachedBox(car, sPit, car.speed)) {
      this.physics.halt(car);
      car.pitReleased = false;
      this.pitReleaseAt.delete(car.driverId);
      car.pitLane = 'work';
      car.nextCompound = this.compoundForWeather(car.nextCompound);
      pit.startStop(car, this.safety?.deployed ? SC_PIT_FACTOR : 1);
      car.trackDistance = pit.mapToMain(sPit);
      return;
    }
    if (car.pitPhase === 'exiting' && pit.reachedExit(sPit)) {
      // Wyjście: powrót na tor główny w punkcie wyjścia.
      this.physics.exitPit(car);
      car.pitPhase = 'done';
      car.pitLane = 'fast';
      return;
    }

    const s = pit.mapToMain(sPit);
    car.trackDistance = s;
    this.tickSectors(car, s, result.deltaS * pit.scale, simTime);
  }

  /** Koniec postoju: powiadomienie i przeliczenie profilu toru (nowa masa i opony). */
  private onPitServiceDone(car: CarState): void {
    this.refreshProfile(car);
    this.physics.setPitExitProfile(car);
    this.bus.emit('pitStopCompleted', {
      driverId: car.driverId,
      lap: Math.max(0, car.lapsCompleted),
      compound: car.tyreCompound,
    });
  }

  /** Wejście w sektor następuje, gdy dystans przekracza granicę `startDistance` sektora. */
  private tickSectors(car: CarState, s: number, deltaS: number, simTime: number): void {
    if (car.lapsCompleted < 0) return;
    const sectors = this.track.geometry.sectors;
    const next = car.currentSector + 1;
    if (next >= sectors.length) return;

    const boundary = sectors[next].startDistance;
    if (s - deltaS < boundary && s >= boundary) {
      const time = this.timeAtDistance(simTime, s - boundary, car.speed);
      this.publish(this.timing.enterSector(car, next, time));
    }
  }

  /** Czas symulacji, w którym bolid był `distanceAhead` metrów przed bieżącym położeniem. */
  private timeAtDistance(simTime: number, distanceAhead: number, speed: number): number {
    return simTime - distanceAhead / Math.max(speed, 1);
  }

  private publish(events: TimingEvent[]): void {
    for (const e of events) {
      if (e.type === 'sectorCompleted') {
        this.bus.emit('sectorCompleted', {
          driverId: e.driverId,
          sector: e.sector,
          sectorTime: e.sectorTime,
          personalBest: e.personalBest,
          raceBest: e.raceBest,
        });
      } else {
        this.bus.emit('lapCompleted', {
          driverId: e.driverId,
          lap: e.lap,
          lapTime: e.lapTime,
          personalBest: e.personalBest,
          raceBest: e.raceBest,
        });
      }
    }
  }

  /** Po zaliczeniu okrążenia: meta albo profil prędkości na następne okrążenie. */
  private afterLapCounted(car: CarState, crossTime: number): void {
    // Meta: po dojeździe zwycięzcy każdy kończy na swoim następnym przejeździe.
    const flagOut = [...this._state.cars.values()].some((c) => c.finishTime !== null);
    if (flagOut || car.lapsCompleted >= this._state.totalLaps) {
      car.finishTime = crossTime;
      this.physics.halt(car);
    } else {
      // Nowe okrążenie: profil prędkości zależy od aktualnej masy i stanu opon.
      this.refreshProfile(car);
    }
  }

  // ── Klasyfikacja ──────────────────────────────────────────────────────────

  /** Kolejność na mecie: kierowcy, którzy ukończyli wyścig, wg klasyfikacji (ETAP 7-a, sezon). */
  finishOrder(): string[] {
    return this.getCarsSortedByRank()
      .filter((c) => !c.retired && c.finishTime !== null)
      .map((c) => c.driverId);
  }

  /** Pełny wynik wyścigu (ETAP 10): ukończeni wg klasyfikacji + wycofani (DNF) wg klasyfikacji. */
  raceResult(): { order: string[]; dnf: string[] } {
    const sorted = this.getCarsSortedByRank();
    return {
      order: sorted.filter((c) => !c.retired && c.finishTime !== null).map((c) => c.driverId),
      dnf: sorted.filter((c) => c.retired).map((c) => c.driverId),
    };
  }

  private updateRanks(): void {
    const cars = assignPositions(this._state.cars.values());

    // Okrążenie lidera
    const leader = cars[0];
    if (leader) {
      this._state.currentLap = clamp(leader.lapsCompleted + 1, 1, this._state.totalLaps);
    }
  }

  // ── Pomocnicze gettery ────────────────────────────────────────────────────

  getCarsSortedByRank(): CarState[] {
    return Array.from(this._state.cars.values()).sort(
      (a, b) => a.position_rank - b.position_rank,
    );
  }

  getDriver(driverId: string): Driver | undefined {
    return this.driverMap.get(driverId);
  }

  getTeam(teamId: string): Team | undefined {
    return this.teamMap.get(teamId);
  }

  getTeamByDriver(driverId: string): Team | undefined {
    const driver = this.driverMap.get(driverId);
    return driver ? this.teamMap.get(driver.teamId) : undefined;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Pierwsza próbka o dystansie >= `targetDist` (wyszukiwanie binarne). */
function sampleAtDistance(points: TrackPoint[], targetDist: number): TrackPoint {
  let lo = 0;
  let hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].distance < targetDist) lo = mid + 1;
    else hi = mid;
  }
  return points[lo] ?? points[0];
}

// ── Ustawienia kierowców ──────────────────────────────────────────────────────

/**
 * Część przyczepności, jaką kierowca wykorzystuje w zakręcie (0.6–0.7 μ).
 * Zapas jest konieczny przy uproszczonym modelu opony i sterowaniu — bez niego
 * bolidy przy granicy przyczepności tracą panowanie (patrz RAPORT_ETAP2.md).
 */
/** Nowe ziarno wyścigu (losowe przy każdym uruchomieniu i restarcie). */
function newRaceSeed(): number {
  return (Math.floor(Math.random() * 0x100000000) >>> 0) || 1;
}

// Ustawienia uszkodzeń/DNF i formy dnia: `src/config/settings.ts` (centralny plik konfiguracyjny).
const CORNER_MARGIN_BASE = 0.6;
const CORNER_MARGIN_SKILL = 0.1;

/** Mnożniki z atrybutów kierowcy (0..100 → 0..1). Lepszy kierowca hamuje później i trzyma większą przyczepność. */
function driverFactors(driver: Driver | undefined, form: number): ProfileDriverFactors {
  const braking = clamp((driver?.attributes.braking ?? 50) / 100, 0, 1);
  const cornering = clamp((driver?.attributes.cornering ?? 50) / 100, 0, 1);
  const pace = clamp(driver?.attributes.pace ?? 50, 0, 100);
  return {
    corner: clamp(CORNER_MARGIN_BASE + CORNER_MARGIN_SKILL * cornering + form, 0, 1),
    braking: 0.9 + 0.1 * braking,
    pace: 1 + PACE_SPREAD * (pace - 50) / 50,
    wetSkill: clamp(driver?.attributes.wetWeatherSkill ?? 0.5, 0, 1),
  };
}

/**
 * Indywidualne przesunięcie linii kierowcy (m), deterministyczne z pozycji w gridzie.
 * Bolid z lewej strony rzędu (side −1) jedzie w lewo od osi, z prawej — w prawo.
 * Dzięki temu cele dwóch bolidów z jednego rzędu nie krzyżują się (ETAP 4: kontakty
 * na starcie wynikały z krzyżujących się linii). Odległość 1,6–2,5 m od osi daje
 * rozstaw ≥ 3,2 m (2·CAR_RADIUS) między bolidami z przeciwnych stron.
 */
function laneBiasFor(gridIndex: number): number {
  const side = gridIndex % 2 === 0 ? -1 : 1;
  const spread = (gridIndex * 0.618034) % 1;
  return side * (1.6 + 0.9 * spread);
}
