/**
 * Leaderboard — lewy panel z klasyfikacją kierowców.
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

export class Leaderboard {
  private container: HTMLElement;
  private list!: HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;
    this.build();
  }

  private build(): void {
    this.container.innerHTML = '';
    this.container.classList.add('leaderboard');

    const header = el('div', 'leaderboard-header');
    header.textContent = 'KLASYFIKACJA';

    this.list = el('div', 'leaderboard-list');
    this.container.append(header, this.list);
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

  private createRow(): HTMLElement {
    const row   = el('div', 'leaderboard-row');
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

    row.classList.toggle('selected', !!entry.selected);
  }
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}
