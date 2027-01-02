/**
 * Leaderboard — lewy panel. Dwie zakładki (ETAP 7-a):
 *  - WYŚCIG: klasyfikacja bieżącego wyścigu (jak dotąd),
 *  - SEZON: status sezonu, przycisk akcji, wynik ostatniej rundy i tabela punktowa.
 *
 * Wszystkie dane są tekstem (textContent); panel nie zna logiki sezonu — dostaje gotowy widok.
 */

import type { Driver } from '../drivers/Driver';
import type { Team } from '../teams/Team';

export interface LeaderboardEntry {
  driver: Driver;
  team: Team;
  position: number;
  distance: number;
  lapTime?: number;
  selected?: boolean;
}

export type LeaderboardTab = 'race' | 'season';
export type SeasonAction = 'start' | 'next' | 'new';

export interface SeasonStandingEntry {
  driver: Driver;
  team: Team;
  position: number;
  points: number;
  wins: number;
}

export interface TeamStandingEntry {
  team: Team;
  position: number;
  points: number;
  wins: number;
}

export interface SeasonView {
  /** Jedna linia statusu, np. „Runda 2/4 · Meridian Loop”. */
  status: string;
  /** Tabela zespołów (suma punktów kierowców). */
  teamStandings?: TeamStandingEntry[];
  /** Przycisk akcji; null — brak akcji w tym stanie. */
  action: { label: string; kind: SeasonAction } | null;
  /** Ostatnia rozegrana runda: tytuł i punkty (top 10). */
  lastRace: { title: string; rows: { position: number; driver: Driver; team: Team; points: number }[] } | null;
  standings: SeasonStandingEntry[];
}

export interface LeaderboardOptions {
  onSeasonAction?: (kind: SeasonAction) => void;
  /** Kliknięcie wiersza kierowcy w klasyfikacji wyścigu. */
  onSelectDriver?: (driverId: string) => void;
}

export class Leaderboard {
  private container: HTMLElement;
  private list!: HTMLElement;
  private seasonView!: HTMLElement;
  private tabBtns = new Map<LeaderboardTab, HTMLButtonElement>();
  private tab: LeaderboardTab = 'race';
  private options: LeaderboardOptions;

  constructor(container: HTMLElement, options: LeaderboardOptions = {}) {
    this.container = container;
    this.options = options;
    this.build();
  }

  private build(): void {
    this.container.innerHTML = '';
    this.container.classList.add('leaderboard');

    const header = el('div', 'leaderboard-header');
    const raceTab = tabButton('WYŚCIG', 'race');
    const seasonTab = tabButton('SEZON', 'season');
    raceTab.addEventListener('click', () => this.setTab('race'));
    seasonTab.addEventListener('click', () => this.setTab('season'));
    this.tabBtns.set('race', raceTab);
    this.tabBtns.set('season', seasonTab);
    header.append(raceTab, seasonTab);

    this.list = el('div', 'leaderboard-list');
    this.seasonView = el('div', 'season-view');
    this.seasonView.hidden = true;

    this.container.append(header, this.list, this.seasonView);
    this.setTab('race');
  }

  /** Przełącza zakładkę (WYŚCIG / SEZON). */
  setTab(tab: LeaderboardTab): void {
    this.tab = tab;
    this.tabBtns.forEach((b, t) => b.classList.toggle('active', t === tab));
    this.list.hidden = tab !== 'race';
    this.seasonView.hidden = tab !== 'season';
  }

  get activeTab(): LeaderboardTab {
    return this.tab;
  }

  update(entries: LeaderboardEntry[]): void {
    // Aktualizuj istniejące wiersze zamiast czyścić i odtwarzać — zmniejsza migotanie
    const existing = Array.from(this.list.children) as HTMLElement[];

    entries.forEach((entry, i) => {
      let row = existing[i] as HTMLElement | undefined;

      if (!row) {
        row = this.createRow();
        this.list.append(row);
      }

      this.updateRow(row, entry);
    });

    // Usuń nadmiarowe wiersze
    while (this.list.children.length > entries.length) {
      this.list.lastChild?.remove();
    }
  }

  /** Renderuje widok sezonu (status, przycisk, ostatnia runda, tabela). */
  updateSeason(view: SeasonView): void {
    this.seasonView.textContent = '';

    const status = el('div', 'season-status');
    status.textContent = view.status;
    this.seasonView.append(status);

    if (view.action) {
      const b = document.createElement('button');
      b.className = 'ctrl-btn season-action';
      b.textContent = view.action.label;
      const kind = view.action.kind;
      b.addEventListener('click', () => this.options.onSeasonAction?.(kind));
      this.seasonView.append(b);
    }

    if (view.lastRace) {
      this.seasonView.append(sectionTitle(view.lastRace.title));
      for (const r of view.lastRace.rows) {
        const row = simpleRow(String(r.position), r.driver.abbrev, `+${r.points}`, r.driver.number);
        setDotColor(row, r.team.color);
        this.seasonView.append(row);
      }
    }

    this.seasonView.append(sectionTitle('Tabela sezonu'));
    view.standings.forEach((s, i) => {
      const row = simpleRow(String(i + 1), s.driver.abbrev, String(s.points), s.driver.number);
      row.title = `Zwycięstwa: ${s.wins}`;
      setDotColor(row, s.team.color);
      this.seasonView.append(row);
    });

    if (view.teamStandings?.length) this.seasonView.append(sectionTitle('Tabela zespołów'));
    for (const t of view.teamStandings ?? []) {
      const row = el('div', 'leaderboard-row season-row');
      const p = el('span', 'lb-pos');
      p.textContent = String(t.position);
      const dot = el('span', 'lb-team-dot');
      dot.style.background = t.team.color;
      const name = el('span', 'lb-abbrev');
      name.textContent = t.team.name;
      const val = el('span', 'lb-team-badge');
      val.textContent = String(t.points);
      val.title = `Zwycięstwa: ${t.wins}`;
      row.append(p, dot, name, val);
      this.seasonView.append(row);
    }
  }

  private createRow(): HTMLElement {
    const row   = el('div', 'leaderboard-row');
    row.addEventListener('click', () => {
      const id = row.dataset.driverId;
      if (id) this.options.onSelectDriver?.(id);
    });
    const pos   = el('span', 'lb-pos');
    const dot   = el('span', 'lb-team-dot');
    const num   = el('span', 'lb-num');
    const abbr  = el('span', 'lb-abbrev');
    const badge = el('span', 'lb-team-badge');
    row.append(pos, dot, num, abbr, badge);
    return row;
  }

  private updateRow(row: HTMLElement, entry: LeaderboardEntry): void {
    const [pos, dot, num, abbr, badge] = Array.from(row.children) as HTMLElement[];

    pos.textContent   = String(entry.position);
    dot.style.background = entry.team.color;
    num.textContent   = String(entry.driver.number);
    abbr.textContent  = entry.driver.abbrev;
    badge.textContent = entry.team.constructor;
    badge.style.color = entry.team.color;

    row.dataset.driverId = entry.driver.id;
    row.classList.toggle('selected', !!entry.selected);
  }
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}

function tabButton(text: string, tab: LeaderboardTab): HTMLButtonElement {
  const b = document.createElement('button');
  b.className = 'lb-tab';
  b.textContent = text;
  b.dataset.tab = tab;
  return b;
}

function sectionTitle(text: string): HTMLElement {
  const h = el('div', 'season-section');
  h.textContent = text;
  return h;
}

/** Wiersz tabeli: pozycja, kolor zespołu (ustawiany przez `setDotColor`), numer, skrót, wartość. */
function simpleRow(pos: string, abbrev: string, value: string, number: number): HTMLElement {
  const row = el('div', 'leaderboard-row season-row');
  const p = el('span', 'lb-pos');
  p.textContent = pos;
  const dot = el('span', 'lb-team-dot');
  const num = el('span', 'lb-num');
  num.textContent = String(number);
  const ab = el('span', 'lb-abbrev');
  ab.textContent = abbrev;
  const val = el('span', 'lb-team-badge');
  val.textContent = value;
  row.append(p, dot, num, ab, val);
  return row;
}

function setDotColor(row: HTMLElement, color: string): void {
  const dot = row.querySelector<HTMLElement>('.lb-team-dot');
  if (dot) dot.style.background = color;
}
