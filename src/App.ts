/**
 * App — powłoka UI aplikacji (ETAP 1).
 *
 * Odpowiada za:
 *  - zbudowanie layoutu, canvasu, paneli UI,
 *  - utworzenie instancji Game i podpięcie jej do UI,
 *  - delegowanie pętli do Game (który używa GameLoop + SimulationClock),
 *  - obsługę zdarzeń (kliknięcie bolidu, przyciski kontrolek).
 *
 * Canvas jest pozycjonowany absolutnie w .app-center i dopasowuje swój
 * rozmiar pikselowy do rzeczywistych wymiarów kontenera (ResizeObserver).
 */

import { buildTrack } from './tracks/TrackData';
import { TRACK_SVG_SOURCES } from './tracks/TrackSources';
import { TrackRenderer } from './rendering/TrackRenderer';
import { Camera } from './rendering/Camera';
import { CarRenderer } from './rendering/CarRenderer';
import type { CarRenderData } from './rendering/CarRenderer';
import { AppLayout } from './ui/AppLayout';
import { RaceHUD, type RaceHudData } from './ui/RaceHUD';
import { Leaderboard, type LeaderboardEntry, type SeasonAction, type SeasonView } from './ui/Leaderboard';
import { Season, buildCalendar, pointsFor } from './season/Season';
import { DriverPanel, type DriverPanelData } from './ui/DriverPanel';
import { ControlsPanel } from './ui/ControlsPanel';
import { MapLegend } from './ui/MapLegend';
import { DRIVERS } from './data/drivers';
import { TEAMS } from './data/teams';
import { Game } from './core/Game';
import { formatClock } from './utils/MathUtils';
import type { Track } from './tracks/Track';
import type { CarState, RaceRecords } from './core/GameState';
import { TYRE_COMPOUNDS } from './physics/Tyres';
import { garage } from './garage/GarageStore';
import { makeButton } from './ui/HomeScreen';
import type { CarSpecification } from './teams/CarSpecification';

/** Opcje powłoki: kontener ekranu gry i nawigacja do menu/garażu (ekrany trzyma `main.ts`). */
export interface AppOptions {
  root: HTMLElement;
  onMenu: () => void;
  onGarage: () => void;
  carSpecs: () => Map<string, CarSpecification>;
}

export class App {
  private options: AppOptions;
  /** Rewizja garażu, z którą zbudowano bolidy bieżącego wyścigu. */
  private loadedRevision = -1;
  private layout: AppLayout;
  private hud: RaceHUD;
  private leaderboard: Leaderboard;
  private driverPanel: DriverPanel;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private centerPanel: HTMLElement;

  private camera: Camera;
  private carRenderer: CarRenderer;
  private game!: Game;
  private track!: Track;
  private trackRenderer!: TrackRenderer;
  private trackIndex = 0;
  private controls!: ControlsPanel;
  private legend!: MapLegend;
  /** Sezon (ETAP 7-a): null, gdy grana jest pojedynczy wyścig poza sezonem. */
  private season: Season | null = null;
  /** Ostatnia rozegrana runda do wyświetlenia w zakładce SEZON. */
  private lastRace: SeasonView['lastRace'] = null;
  /** Czy wynik bieżącej rundy został już zapisany w sezonie (restart nie może zapisać jej drugi raz). */
  private roundRecorded = false;

  constructor(options: AppOptions) {
    this.options = options;
    const root = options.root;
    root.classList.add('app-root');

    this.layout = new AppLayout({ root });
    this.centerPanel = this.layout.getCenterPanel();

    // Canvas — absolutne pozycjonowanie, rozmiar przez ResizeObserver
    this.canvas = document.createElement('canvas');
    this.canvas.classList.add('track-canvas');
    this.centerPanel.append(this.canvas);

    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('App: brak kontekstu 2D.');
    this.ctx = ctx;

    // UI panele
    this.hud = new RaceHUD(this.layout.getTopBar());
    const nav = document.createElement('div');
    nav.className = 'app-nav';
    nav.append(
      makeButton('Menu', 'secondary', () => this.options.onMenu()),
      makeButton('Garaż', 'secondary', () => this.options.onGarage()),
    );
    this.layout.getTopBar().append(nav);
    this.leaderboard = new Leaderboard(this.layout.getLeftPanel(), {
      onSeasonAction: (kind) => this.onSeasonAction(kind),
    });
    this.driverPanel = new DriverPanel(this.layout.getRightPanel());
    this.controls = new ControlsPanel(this.layout.getBottomBar(), {
      onPause:    () => this.game.pause(),
      onResume:   () => this.game.resume(),
      onSpeed:    (s) => this.game.setSpeed(s),
      onRestart:  () => this.restartRace(),
      tracks:     TRACK_SVG_SOURCES.map((t) => ({ id: t.id, name: t.name })),
      onTrack:    (i) => this.switchTrack(i),
    });

    // Kamera i renderery — inicjalizowane z rozmiarami tymczasowymi,
    // ResizeObserver natychmiast wywoła onResize z prawdziwymi wymiarami.
    this.camera = new Camera();
    this.carRenderer = new CarRenderer(this.ctx, this.camera);
    this.legend = new MapLegend(this.centerPanel);

    this.loadTrack(0);
    this.renderSeason();

    // Obserwuj zmiany rozmiaru centrum i dopasuj canvas
    const ro = new ResizeObserver(() => this.onResize());
    ro.observe(this.centerPanel);
    this.onResize(); // natychmiast przy starcie

    // Obsługa kliknięcia bolidu
    this.canvas.addEventListener('click', (e) => this.onCanvasClick(e));
  }

  /** Wczytuje tor z `TRACK_SVG_SOURCES` i tworzy nową symulację (ETAP 6). */
  private loadTrack(index: number): void {
    if (this.game) this.game.dispose();
    this.roundRecorded = false;
    this.trackIndex = index;
    this.track = buildTrack(TRACK_SVG_SOURCES[index]).track;

    this.trackRenderer = new TrackRenderer({
      canvas: this.canvas,
      geometry: this.track.geometry,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
    });

    this.game = new Game(this.track, DRIVERS, TEAMS, { carSpecs: this.options.carSpecs() });
    this.loadedRevision = garage.revision;
    this.game.onFrame = (alpha) => this.render(alpha);
    this.game.bus.on('raceFinished', ({ order, dnf }) => this.onRaceFinished(order, dnf));

    // Log okrążeń w konsoli
    this.game.bus.on('lapCompleted', ({ driverId, lap, lapTime }) => {
      const driver = this.game.getDriver(driverId);
      if (driver) console.debug(`Lap ${lap} — ${driver.abbrev}: ${lapTime.toFixed(3)} s`);
    });

    this.legend.setTrack(this.track.geometry.sectors, this.track.geometry.pitLane.geometry !== null);
    this.onResize();
    this.game.start();
  }

  /** Zmiana toru: zatrzymuje starą symulację i uruchamia nową na wybranym torze (ETAP 6). */
  private switchTrack(index: number): void {
    if (index === this.trackIndex || this.season) return;
    this.loadTrack(index);
    this.controls.resetTransport();
  }

  // ── Sezon (ETAP 7-a) ──────────────────────────────────────────────────────

  /** RESTART: w sezonie po zapisaniu rundy nie wolno powtórzyć wyścigu (wynik jest już w tabeli). */
  private restartRace(): void {
    if (this.season && this.roundRecorded) return;
    // Po zmianach w garażu restart buduje wyścig od nowa, żeby wziąć nowe bolidy.
    if (this.loadedRevision !== garage.revision) {
      this.loadTrack(this.trackIndex);
      this.controls.resetTransport();
      return;
    }
    this.game.restart();
  }

  /** Wstrzymuje symulację, gdy użytkownik wychodzi do menu lub garażu. */
  suspend(): void {
    this.game.pause();
  }

  /** Wznawia symulację po powrocie na ekran gry. */
  resume(): void {
    this.game.resume();
  }

  private onSeasonAction(kind: SeasonAction): void {
    if (kind === 'start') {
      this.season = new Season(buildCalendar(TRACK_SVG_SOURCES.length), DRIVERS.map((d) => d.id));
      this.lastRace = null;
      this.controls.setTracksEnabled(false);
      this.loadTrack(this.season.nextTrackIndex!);
      this.controls.resetTransport();
    } else if (kind === 'next' && this.season && this.season.nextTrackIndex !== null) {
      this.loadTrack(this.season.nextTrackIndex);
      this.controls.resetTransport();
    } else if (kind === 'new') {
      this.season = null;
      this.lastRace = null;
      this.controls.setTracksEnabled(true);
    }
    this.renderSeason();
  }

  /** Po mecie: zapis punktów w sezonie i wynik rundy do panelu. */
  private onRaceFinished(order: string[], dnf: string[]): void {
    const season = this.season;
    if (!season || season.isComplete) return;
    const result = season.recordRace(order, dnf);
    this.roundRecorded = true;
    const track = TRACK_SVG_SOURCES[result.trackIndex];
    const rows = order.slice(0, 10).map((id, i) => ({
      position: i + 1,
      driver: this.game.getDriver(id)!,
      team: this.game.getTeamByDriver(id)!,
      points: pointsFor(i + 1),
    }));
    const dnfNames = dnf.map((id) => this.game.getDriver(id)?.abbrev ?? id).join(', ');
    const title = `Runda ${result.round}/${season.roundCount} · ${track.name}` +
      (dnf.length ? ` · DNF: ${dnfNames}` : '');
    this.lastRace = { title, rows };
    this.renderSeason();
  }

  /** Widok zakładki SEZON: status, przycisk akcji, ostatnia runda i tabela. Wywoływane tylko przy zmianie stanu. */
  private renderSeason(): void {
    const season = this.season;
    let view: SeasonView;
    if (!season) {
      view = {
        status: `Brak sezonu. Sezon: ${TRACK_SVG_SOURCES.length} rund, każdy tor raz.`,
        action: { label: '▶ START SEZONU', kind: 'start' },
        lastRace: null,
        standings: [],
      };
    } else {
      const standings = season.standings().map((row) => ({
        driver: this.game.getDriver(row.driverId)!,
        team: this.game.getTeamByDriver(row.driverId)!,
        position: 0,
        points: row.points,
        wins: row.wins,
      })).map((e, i) => ({ ...e, position: i + 1 }));
      const roundInfo = `Runda ${Math.min(season.completedRounds + 1, season.roundCount)}/${season.roundCount}`;
      if (season.isComplete) {
        view = { status: 'Sezon zakończony', action: { label: 'NOWY SEZON', kind: 'new' }, lastRace: this.lastRace, standings };
      } else if (this.game.state.phase === 'finished') {
        const next = TRACK_SVG_SOURCES[season.nextTrackIndex!].name;
        view = { status: `${roundInfo} zakończona`, action: { label: `NASTĘPNA RUNDA: ${next}`, kind: 'next' }, lastRace: this.lastRace, standings };
      } else {
        const current = TRACK_SVG_SOURCES[this.trackIndex].name;
        view = { status: `${roundInfo} · ${current} — w toku`, action: null, lastRace: this.lastRace, standings };
      }
    }
    this.leaderboard.updateSeason(view);
  }

  // ── Resize ────────────────────────────────────────────────────────────────

  private onResize(): void {
    const w = this.centerPanel.clientWidth;
    const h = this.centerPanel.clientHeight;
    if (w === 0 || h === 0) return;

    const dpr = Math.min(window.devicePixelRatio ?? 1, 2);
    this.canvas.width  = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);

    // Resetuj transform i ustaw skalę DPR (nie kumuluje się po każdym resize)
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Przelicz kamerę — pracuje w CSS px (bez DPR)
    this.camera.fitBounds(this.track.geometry.bounds, w, h, 32);

    // Zaktualizuj renderer toru
    this.trackRenderer.setTransform(
      this.camera.scale,
      this.camera.offsetX,
      this.camera.offsetY,
    );
  }

  // ── Render ────────────────────────────────────────────────────────────────

  private render(alpha: number): void {
    const state = this.game.state;

    // HUD
    const hudData: RaceHudData = {
      track: this.track,
      sessionName: 'RACE',
      weather: state.weather,
      lap: state.currentLap,
      clock: formatClock(state.raceTime),
    };
    this.hud.update(hudData);

    // Leaderboard
    const sorted = this.game.getCarsSortedByRank();
    const entries: LeaderboardEntry[] = sorted.map((car) => {
      const driver = this.game.getDriver(car.driverId)!;
      const team   = this.game.getTeamByDriver(car.driverId)!;
      return {
        driver,
        team,
        position: car.position_rank,
        distance: car.totalDistance,
        lapTime: car.currentLapTime,
        selected: car.driverId === state.selectedDriverId,
      };
    });
    this.leaderboard.update(entries);

    // Driver panel
    const selId    = state.selectedDriverId ?? DRIVERS[0].id;
    const selCar   = state.cars.get(selId);
    const selDriver = this.game.getDriver(selId);
    const selTeam  = this.game.getTeamByDriver(selId);
    if (selCar && selDriver && selTeam) {
      const panelData: DriverPanelData = {
        driver:   selDriver,
        team:     selTeam,
        speed:    selCar.speed * 3.6,
        lateralOffset: selCar.lateralOffset,
        lateralG:      Math.abs(selCar.vehicle.ay) / 9.81,
        tireTemp: selCar.tireTemp,
        tireWear: selCar.tireWear * 100,
        fuel:     selCar.fuel,
        tech:     selCar.techCondition * 100,
        lap:      Math.min(Math.max(selCar.lapsCompleted + 1, 1), state.totalLaps),
        lapTime:  selCar.currentLapTime,
        bestLap:  selCar.bestLapTime === Infinity ? null : selCar.bestLapTime,
        tyreLabel: TYRE_COMPOUNDS[selCar.tyreCompound].label,
        tyreColor: TYRE_COMPOUNDS[selCar.tyreCompound].color,
        pitText:   pitStatusText(selCar),
        sectors:  selCar.sectorTimes.map((time, i) => ({
          time: selCar.lapsCompleted >= 0 && time > 0 ? time : null,
          best: sectorBest(selCar, state.records, i),
        })),
        rank:     selCar.position_rank,
      };
      this.driverPanel.update(panelData);
    }

    // Canvas
    this.trackRenderer.renderTrackOnly();

    // Wycofany bolid (DNF) znika z toru; w tabeli i klasyfikacji zostaje.
    const cars: CarRenderData[] = sorted.filter((car) => !car.retired).map((car) => {
      const driver = this.game.getDriver(car.driverId)!;
      const team   = this.game.getTeamByDriver(car.driverId)!;
      return {
        id:           car.driverId,
        number:       driver.number,
        abbrev:       driver.abbrev,
        color:        team.color,
        position:     car.position,
        prevPosition: car.prevPosition,
        heading:      car.heading,
        selected:     car.driverId === state.selectedDriverId,
      };
    });

    this.carRenderer.render(cars, alpha);
  }

  // ── Interakcja ────────────────────────────────────────────────────────────

  private onCanvasClick(e: MouseEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    const cssSx = e.clientX - rect.left;
    const cssSy = e.clientY - rect.top;

    const state = this.game.state;
    const cars: CarRenderData[] = Array.from(state.cars.values()).filter((car) => !car.retired).map((car) => {
      const driver = this.game.getDriver(car.driverId)!;
      const team   = this.game.getTeamByDriver(car.driverId)!;
      return {
        id:       car.driverId,
        number:   driver.number,
        abbrev:   driver.abbrev,
        color:    team?.color ?? '#fff',
        position: car.position,
        selected: car.driverId === state.selectedDriverId,
      };
    });

    const hit = this.carRenderer.hitTest(cars, cssSx, cssSy);
    this.game.selectDriver(hit);
  }
}

/** Kolor sektora w panelu: rekord wyścigu (fiolet), najlepszy osobisty (zieleń) lub brak. */
function sectorBest(car: CarState, records: RaceRecords, i: number): 'race' | 'personal' | null {
  const t = car.sectorTimes[i];
  if (!(t > 0)) return null;
  if (records.fastestSectors[i]?.time === t) return 'race';
  if (car.bestSectorTimes[i] === t) return 'personal';
  return null;
}

/** Status pit stopu dla panelu kierowcy (ETAP 5). */
function pitStatusText(car: CarState): string {
  switch (car.pitPhase) {
    case 'toBox':    return 'WJAZD DO PIT LANE';
    case 'stopping': return `BOKS ${car.pitStopTimer.toFixed(1)} s (${car.pitRepair === 'long' ? 'wymiana + długa naprawa' : 'wymiana + naprawa'})`;
    case 'exiting':  return 'WYJAZD Z PIT LANE';
    case 'done':     return `ZROBIONY (${car.pitStops})`;
    default:
      return car.pitStops > 0
        ? `ZROBIONY (${car.pitStops})`
        : `plan: po ok. ${car.pitStopAfterLap}`;
  }
}
