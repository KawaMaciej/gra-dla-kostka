/**
 * Ekran „Wyścig na żywo”: ten sam układ co ekran lokalnego wyścigu (`App`) — pasek górny z HUD-em,
 * klasyfikacja po lewej, mapa w środku, panel kierowcy po prawej, dół z kontrolkami admina.
 * Dane przychodzą jako snapshoty z serwera (nie z lokalnego `Game`).
 */

import {
  RACE_SPEEDS,
  type CarSnapshot,
  type RaceResult,
  type RaceSnapshot,
  type RaceStatus,
  type SeasonView as ServerSeasonView,
} from '../../server/protocol';
import { LiveClient, type LiveEvent } from '../net/LiveClient';
import {
  fetchMe,
  fetchSeason,
  setRaceSpeed,
  setSafetyCar,
  startRace,
  startSeason,
  startSeasonRound,
} from '../net/api';
import { SnapshotBuffer } from '../live/SnapshotBuffer';
import { buildTrack } from '../tracks/TrackData';
import { TRACK_SVG_SOURCES } from '../tracks/TrackSources';
import type { Track } from '../tracks/Track';
import { TrackRenderer } from '../rendering/TrackRenderer';
import { CarRenderer, type CarRenderData } from '../rendering/CarRenderer';
import { Camera } from '../rendering/Camera';
import { Vector2 } from '../utils/Vector2';
import { formatClock } from '../utils/MathUtils';
import { DRIVERS } from '../data/drivers';
import { TEAMS } from '../data/teams';
import type { Driver } from '../drivers/Driver';
import type { Team } from '../teams/Team';
import { TYRE_COMPOUNDS, type TyreCompound } from '../physics/Tyres';
import { AppLayout } from './AppLayout';
import { Leaderboard, type LeaderboardEntry, type SeasonAction, type SeasonView as LbSeasonView } from './Leaderboard';
import { pointsFor } from '../season/Season';
import { DriverPanel, type DriverPanelData } from './DriverPanel';
import { RaceHUD, type RaceHudData } from './RaceHUD';
import { MapLegend } from './MapLegend';
import { makeButton } from './HomeScreen';

export interface LiveCallbacks {
  onBack: () => void;
  /** Sesja wygasła — wracamy na stronę główną. */
  onLogout: () => void;
}

const PANEL_EVERY_MS = 250;
const WEATHER_LABEL: Record<RaceSnapshot['weather'], string> = { DRY: 'sucho', WET: 'deszcz', MIXED: 'przelotnie' };
const PHASE_LABEL: Record<RaceSnapshot['phase'], string> = {
  idle: 'brak wyścigu',
  formation: 'formowanie',
  racing: 'wyścig',
  safety_car: 'Safety Car',
  finished: 'koniec',
};
const CONN_LABEL: Record<'connecting' | 'open' | 'closed', string> = {
  connecting: 'łączenie…',
  open: 'połączono',
  closed: 'rozłączono, ponawiam…',
};

/** Ten sam tekst co w lokalnej grze (App.pitStatusText), z pól snapshotu. */
function pitText(c: CarSnapshot): string {
  switch (c.pit) {
    case 'toBox':
      return 'WJAZD DO PIT LANE';
    case 'stopping':
      return `BOKS ${c.pst.toFixed(1)} s (${c.pr === 'long' ? 'wymiana + długa naprawa' : 'wymiana + naprawa'})`;
    case 'exiting':
      return 'WYJAZD Z PIT LANE';
    case 'done':
      return `ZROBIONY (${c.ps})`;
    default:
      return c.ps > 0 ? `ZROBIONY (${c.ps})` : `plan: po ok. ${c.pa}`;
  }
}

/** Kolor sektora jak w grze lokalnej: najlepszy w wyścigu (fiolet) albo kierowcy (zielony). */
function sectorBest(c: CarSnapshot, snap: RaceSnapshot, i: number): 'race' | 'personal' | null {
  const t = c.st[i];
  if (!(t && t > 0)) return null;
  if (snap.fs[i] === t) return 'race';
  if (c.bst[i] === t) return 'personal';
  return null;
}

export class LiveRaceScreen {
  private readonly cb: LiveCallbacks;
  private readonly client: LiveClient;
  private readonly buffer = new SnapshotBuffer();
  private readonly camera = new Camera();
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly layout: AppLayout;
  private readonly hud: RaceHUD;
  private readonly leaderboard: Leaderboard;
  private readonly driverPanel: DriverPanel;
  private readonly legend: MapLegend;
  private readonly connEl = document.createElement('span');
  private readonly resultEl = document.createElement('div');
  private readonly adminBox = document.createElement('div');
  private readonly speedBox = document.createElement('div');
  private readonly trackSelect = document.createElement('select');
  private readonly startBtn: HTMLButtonElement;
  private readonly speedBtns: HTMLButtonElement[];
  private readonly scBtn: HTMLButtonElement;
  private speed = 1;
  private isAdmin = false;
  private readonly errorEl = document.createElement('span');
  private readonly driversById = new Map(DRIVERS.map((d) => [d.id, d]));
  private readonly teamsById = new Map(TEAMS.map((t) => [t.id, t]));
  private readonly tracks = new Map<string, Track>();

  private track: Track | null = null;
  private trackRenderer: TrackRenderer | null = null;
  private carRenderer: CarRenderer | null = null;
  private raceId: string | null = null;
  private status: RaceStatus = 'idle';
  private result: RaceResult | null = null;
  private selectedId: string | null = null;
  private dpr = 1;
  private visible = false;
  private raf = 0;
  private lastPanelAt = 0;
  private resizeObs: ResizeObserver;

  constructor(root: HTMLElement, cb: LiveCallbacks) {
    this.cb = cb;
    root.classList.add('app-root', 'live-screen');
    this.layout = new AppLayout({ root });
    const center = this.layout.getCenterPanel();

    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('LiveRaceScreen: brak kontekstu 2D.');
    this.ctx = ctx;
    this.canvas.classList.add('track-canvas');
    this.canvas.addEventListener('click', (e) => this.onCanvasClick(e));
    center.append(this.canvas);

    this.resultEl.className = 'live-result-overlay hidden';
    center.append(this.resultEl);
    this.legend = new MapLegend(center);

    // Pasek górny: HUD pogody i wyścigu (jak w grze lokalnej).
    this.hud = new RaceHUD(this.layout.getTopBar());

    this.leaderboard = new Leaderboard(this.layout.getLeftPanel(), {
      onSeasonAction: (kind) => void this.onSeasonAction(kind),
      onSelectDriver: (id) => {
        this.selectedId = id;
        this.updatePanels();
      },
    });
    this.driverPanel = new DriverPanel(this.layout.getRightPanel());

    // Góra: status połączenia, (dla admina) wybór toru i start, błędy oraz Menu.
    this.connEl.className = 'live-conn';
    for (const src of TRACK_SVG_SOURCES) {
      const opt = document.createElement('option');
      opt.value = src.id;
      opt.textContent = src.name;
      this.trackSelect.append(opt);
    }
    this.startBtn = makeButton('Start wyścigu', 'primary', () => void this.onStart());
    this.errorEl.className = 'live-error';
    this.adminBox.className = 'live-admin hidden';
    this.adminBox.append(this.trackSelect, this.startBtn);

    // Dół: tylko prędkość gry oraz wjazd/zjazd safety cara (admin).
    this.speedBox.className = 'live-speed hidden';
    this.speedBtns = RACE_SPEEDS.map((s) =>
      makeButton(s === 0 ? 'Pauza' : `${s}×`, 'secondary', () => void this.onSpeed(s)),
    );
    this.scBtn = makeButton('SC wjazd', 'secondary', () => void this.onSafetyCar());
    this.scBtn.classList.add('sc-btn');
    this.speedBox.append(this.scBtn, ...this.speedBtns);
    this.layout.getBottomBar().append(this.speedBox);

    const nav = document.createElement('div');
    nav.className = 'app-nav';
    nav.append(this.connEl, this.adminBox, this.errorEl, makeButton('Menu', 'secondary', () => this.cb.onBack()));
    this.layout.getTopBar().append(nav);

    this.resizeObs = new ResizeObserver(() => this.onResize());
    this.resizeObs.observe(center);

    this.client = new LiveClient((e) => this.onLive(e));
  }

  /** Pokazuje ekran: łączy się z serwerem i rusza pętla rysowania. */
  async show(): Promise<void> {
    if (this.visible) return;
    this.visible = true;
    const me = await fetchMe();
    if (!this.visible) return;
    this.isAdmin = !!me?.admin;
    this.adminBox.classList.toggle('hidden', !this.isAdmin);
    this.speedBox.classList.toggle('hidden', !this.isAdmin);
    void this.refreshSeason();
    this.client.connect();
    this.lastPanelAt = 0;
    this.onResize();
    this.raf = requestAnimationFrame(this.frame);
  }

  hide(): void {
    this.visible = false;
    this.client.stop();
    cancelAnimationFrame(this.raf);
  }

  // ── Zdarzenia z serwera ────────────────────────────────────────────────

  private onLive(e: LiveEvent): void {
    if (e.kind === 'unauthorized') {
      this.hide();
      this.cb.onLogout();
      return;
    }
    if (e.kind === 'status') {
      this.connEl.textContent = CONN_LABEL[e.status];
      return;
    }

    const msg = e.msg;
    switch (msg.type) {
      case 'state':
        this.speed = msg.speed;
        this.applyStatus(msg.status, msg.raceId, msg.trackId, msg.result);
        this.buffer.reset();
        if (msg.snap) this.buffer.push(msg.snap);
        break;
      case 'raceStarted':
        this.speed = msg.speed;
        this.applyStatus('running', msg.raceId, msg.trackId, null);
        this.buffer.reset();
        this.errorEl.textContent = '';
        break;
      case 'snapshot':
        if (msg.raceId === this.raceId) this.buffer.push(msg.snap);
        break;
      case 'finished':
        if (msg.raceId !== this.raceId) break;
        this.buffer.push(msg.snap);
        this.applyStatus('finished', msg.raceId, null, msg.result);
        break;
      case 'raceError':
      case 'error':
        this.errorEl.textContent = msg.message;
        break;
      case 'speed':
        if (msg.raceId === this.raceId) {
          this.speed = msg.speed;
          this.updateControls();
        }
        break;
      case 'seasonUpdated':
        void this.refreshSeason();
        break;
      case 'pong':
        break;
    }
  }

  private applyStatus(status: RaceStatus, raceId: string | null, trackId: string | null, result: RaceResult | null): void {
    this.status = status;
    this.raceId = raceId;
    this.result = result;
    this.setTrack(trackId ?? this.track?.id ?? TRACK_SVG_SOURCES[0]!.id);
    this.updateControls();
    void this.refreshSeason();
    this.renderResult();
  }

  private async onStart(): Promise<void> {
    this.errorEl.textContent = '';
    const res = await startRace(this.trackSelect.value);
    if (!res.ok) this.errorEl.textContent = res.message;
  }

  // ── Sterowanie i sezon ─────────────────────────────────────────────────

  private updateControls(): void {
    const running = this.status === 'running';
    this.startBtn.disabled = running;
    this.scBtn.disabled = !running;
    this.speedBtns.forEach((b, i) => {
      b.classList.toggle('active', RACE_SPEEDS[i] === this.speed);
      b.disabled = !running;
    });
  }

  private async onSpeed(speed: number): Promise<void> {
    this.errorEl.textContent = '';
    const res = await setRaceSpeed(speed);
    if (!res.ok) {
      this.errorEl.textContent = res.message;
      return;
    }
    this.speed = speed;
    this.updateControls();
  }

  private async onSeasonAction(kind: SeasonAction): Promise<void> {
    this.errorEl.textContent = '';
    const res = kind === 'next' ? await startSeasonRound() : await startSeason();
    if (!res.ok) {
      this.errorEl.textContent = res.message;
      return;
    }
    await this.refreshSeason();
  }

  private async onSafetyCar(): Promise<void> {
    this.errorEl.textContent = '';
    const deploy = !(this.buffer.latest()?.sc ?? false);
    const res = await setSafetyCar(deploy);
    if (!res.ok) this.errorEl.textContent = res.message;
  }

  private async refreshSeason(): Promise<void> {
    const view = await fetchSeason();
    if (!view) return;
    this.leaderboard.updateSeason(this.toLeaderboardSeason(view));
  }

  /** Mapuje widok sezonu z serwera na format zakładki SEZON (ta sama co w grze lokalnej). */
  private toLeaderboardSeason(view: ServerSeasonView): LbSeasonView {
    const trackName = (id: string): string => TRACK_SVG_SOURCES.find((t) => t.id === id)?.name ?? id;
    const season = view.season;

    let status = 'Brak sezonu — admin może zacząć nowy.';
    if (season) {
      const next = view.rounds.find((r) => r.status === 'next');
      status =
        season.status === 'finished'
          ? `${season.name} · zakończony (${season.done}/${season.total})`
          : `${season.name} · runda ${season.done + 1}/${season.total}${next ? ` · ${trackName(next.trackId)}` : ''}`;
    }

    let action: LbSeasonView['action'] = null;
    if (this.isAdmin) {
      if (!season || season.status === 'finished') action = { label: 'Nowy sezon', kind: 'new' };
      else if (view.canStartRound) action = { label: `Start rundy ${season.done + 1}`, kind: 'next' };
    }

    const lastDone = [...view.rounds].reverse().find((r) => r.status === 'done');
    const lastRace = lastDone
      ? {
          title: `Runda ${lastDone.round}: ${trackName(lastDone.trackId)}`,
          rows: lastDone.order.slice(0, 10).flatMap((id, i) => {
            const driver = this.driversById.get(id);
            const team = driver ? this.teamsById.get(driver.teamId) : undefined;
            return driver && team ? [{ position: i + 1, driver, team, points: pointsFor(i + 1) }] : [];
          }),
        }
      : null;

    const standings = view.standings.flatMap((s, i) => {
      const driver = this.driversById.get(s.driverId);
      const team = driver ? this.teamsById.get(driver.teamId) : undefined;
      return driver && team ? [{ driver, team, position: i + 1, points: s.points, wins: s.wins }] : [];
    });

    const teamStandings = view.teamStandings.flatMap((t, i) => {
      const team = this.teamsById.get(t.teamId);
      return team ? [{ team, position: i + 1, points: t.points, wins: t.wins }] : [];
    });

    return { status, action, lastRace, standings, teamStandings };
  }

  // ── Tor i rozmiar ──────────────────────────────────────────────────────

  private setTrack(trackId: string): void {
    if (this.track?.id === trackId) return;
    let track = this.tracks.get(trackId);
    if (!track) {
      const src = TRACK_SVG_SOURCES.find((s) => s.id === trackId);
      if (!src) return;
      track = buildTrack(src).track;
      this.tracks.set(trackId, track);
    }
    this.track = track;
    this.trackRenderer = new TrackRenderer({
      canvas: this.canvas,
      geometry: track.geometry,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
    });
    this.carRenderer = new CarRenderer(this.ctx, this.camera);
    this.legend.setTrack(track.geometry.sectors, track.geometry.pitLane.geometry !== null);
    this.onResize();
  }

  private onResize(): void {
    const center = this.layout.getCenterPanel();
    const w = center.clientWidth;
    const h = center.clientHeight;
    if (w === 0 || h === 0) return;

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (this.track) {
      this.camera.fitBounds(this.track.geometry.bounds, w, h, 32);
      this.trackRenderer?.setTransform(this.camera.scale, this.camera.offsetX, this.camera.offsetY);
    }
  }

  // ── Rysowanie ──────────────────────────────────────────────────────────

  private readonly frame = (): void => {
    if (!this.visible) return;
    this.raf = requestAnimationFrame(this.frame);
    this.draw();
  };

  private draw(): void {
    if (!this.trackRenderer || !this.carRenderer) return;
    const now = performance.now();

    this.trackRenderer.renderTrackOnly();
    // renderTrackOnly resetuje transform — przywracamy skalę DPR dla bolidów.
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const snap = this.buffer.sample(now);
    if (snap) this.carRenderer.render(this.toRenderCars(snap), 1);

    if (now - this.lastPanelAt >= PANEL_EVERY_MS) {
      this.lastPanelAt = now;
      this.updatePanels();
    }
  }

  private toRenderCars(snap: RaceSnapshot): CarRenderData[] {
    return snap.cars
      .filter((c) => !c.ret) // wycofany bolid znika z toru (jak w grze lokalnej)
      .map((c) => {
        const d = this.driversById.get(c.id);
        const team = d ? this.teamsById.get(d.teamId) : undefined;
        const pos = new Vector2(c.x, c.y);
        return {
          id: c.id,
          number: d?.number ?? 0,
          abbrev: d?.abbrev ?? c.id.slice(0, 3).toUpperCase(),
          color: team?.color ?? '#ffffff',
          position: pos,
          prevPosition: pos,
          heading: c.h,
          selected: c.id === this.selectedId,
        };
      });
  }

  private onCanvasClick(e: MouseEvent): void {
    const snap = this.buffer.latest();
    if (!snap || !this.carRenderer) return;
    const rect = this.canvas.getBoundingClientRect();
    const id = this.carRenderer.hitTest(
      this.toRenderCars(snap),
      e.clientX - rect.left,
      e.clientY - rect.top,
      1,
    );
    if (id) {
      this.selectedId = id;
      this.updatePanels();
    }
  }

  // ── Panele ─────────────────────────────────────────────────────────────

  private updatePanels(): void {
    const snap = this.buffer.latest();
    if (!snap || !this.track) {
      this.leaderboard.update([]);
      return;
    }

    this.scBtn.textContent = snap.sc ? 'SC zjazd' : 'SC wjazd';
    this.scBtn.classList.toggle('sc-live', snap.sc);
    const hudData: RaceHudData = {
      track: this.track,
      sessionName: `LIVE · ${PHASE_LABEL[snap.phase]}`,
      weather: `${WEATHER_LABEL[snap.weather]}${snap.sc ? ' · SC' : ''}`,
      lap: Math.min(snap.lap, snap.totalLaps),
      clock: formatClock(snap.t),
    };
    this.hud.update(hudData);

    const sorted = [...snap.cars].sort((a, b) => a.rank - b.rank);
    const entries: LeaderboardEntry[] = [];
    for (const c of sorted) {
      const driver = this.driversById.get(c.id);
      const team = driver ? this.teamsById.get(driver.teamId) : undefined;
      if (!driver || !team) continue;
      entries.push({
        driver,
        team,
        position: c.rank,
        distance: c.dist,
        lapTime: c.lt,
        selected: c.id === this.selectedId,
      });
    }
    this.leaderboard.update(entries);

    const leader = sorted[0];
    const selId = this.selectedId ?? leader?.id ?? null;
    const car = snap.cars.find((c) => c.id === selId);
    const driver = selId ? this.driversById.get(selId) : undefined;
    const team = driver ? this.teamsById.get(driver.teamId) : undefined;
    if (car && driver && team) this.driverPanel.update(this.panelData(car, driver, team, snap));
  }

  private panelData(
    c: CarSnapshot,
    driver: Driver,
    team: Team,
    snap: RaceSnapshot,
  ): DriverPanelData {
    const spec = TYRE_COMPOUNDS[c.tc as TyreCompound];
    return {
      driver,
      team,
      speed: c.v * 3.6,
      lateralOffset: c.lo,
      lateralG: c.g,
      tireTemp: c.tt,
      tireWear: c.tw * 100,
      fuel: c.fuel,
      tech: c.tech * 100,
      lap: Math.min(Math.max(c.lap + 1, 1), snap.totalLaps),
      lapTime: c.lt,
      bestLap: c.bl,
      tyreLabel: spec?.label ?? c.tc,
      tyreColor: spec?.color ?? '#ffffff',
      pitText: pitText(c),
      sectors: c.st.map((time, i) => ({ time: c.lap >= 0 && time > 0 ? time : null, best: sectorBest(c, snap, i) })),
      rank: c.rank,
    };
  }

  private renderResult(): void {
    if (this.status !== 'finished' || !this.result) {
      this.resultEl.classList.add('hidden');
      return;
    }
    const abbrev = (id: string): string => this.driversById.get(id)?.abbrev ?? id;
    const order = this.result.order.map((id, i) => `${i + 1}. ${abbrev(id)}`).join('  ');
    const dnf = this.result.dnf.length ? `\nDNF: ${this.result.dnf.map(abbrev).join(', ')}` : '';
    this.resultEl.textContent = `Klasyfikacja końcowa\n${order}${dnf}`;
    this.resultEl.classList.remove('hidden');
  }
}
