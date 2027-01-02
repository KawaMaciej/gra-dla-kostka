/**
 * Garaż: wybór zespołu, dla każdego kierowcy edycja statystyk jego bolidu.
 * Zapis trafia na serwer (`garage`) i obowiązuje od następnego wyścigu.
 * Błąd zapisu pokazywany jest graczowi pod kartami.
 */

import type { Team } from '../teams/Team';
import type { Driver } from '../drivers/Driver';
import { driverFullName } from '../drivers/Driver';
import type { CarSpecification } from '../teams/CarSpecification';
import { garage, STAT_FIELDS } from '../garage/GarageStore';
import { makeButton } from './HomeScreen';

export interface GarageCallbacks {
  onBack: () => void;
}

export class GarageScreen {
  private selectedTeamId: string;
  /** Zespoły widoczne dla zalogowanego gracza (admin widzi wszystkie). */
  private allowedTeams: Team[];
  private notice = '';
  private noticeIsError = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly teams: Team[],
    private readonly drivers: Driver[],
    private readonly cb: GarageCallbacks,
  ) {
    this.allowedTeams = teams;
    this.selectedTeamId = teams[0]?.id ?? '';
    root.classList.add('garage-screen');
    this.render();
  }

  private render(): void {
    this.root.replaceChildren();

    const header = el('div', 'garage-header');
    const title = el('h2', '');
    title.textContent = 'Garaż';
    header.append(title, makeButton('← Wróć', 'secondary', () => this.cb.onBack()));

    const body = el('div', 'garage-body');
    body.append(this.teamList(), this.carCards());

    this.root.append(header, body);
  }

  private teamList(): HTMLElement {
    const list = el('div', 'garage-teams');
    for (const team of this.allowedTeams) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'team-tab' + (team.id === this.selectedTeamId ? ' active' : '');
      b.style.borderLeftColor = team.color;
      b.textContent = team.name;
      b.addEventListener('click', () => {
        this.selectedTeamId = team.id;
        this.notice = '';
        this.noticeIsError = false;
        this.render();
      });
      list.append(b);
    }
    return list;
  }

  private carCards(): HTMLElement {
    const wrap = el('div', 'garage-cars');
    if (this.allowedTeams.length === 0) {
      const n = el('p', 'garage-notice');
      n.textContent = 'Nie masz przypisanego zespołu — poproś administratora o przydział.';
      wrap.append(n);
      return wrap;
    }
    const team = this.allowedTeams.find((t) => t.id === this.selectedTeamId);
    if (!team) return wrap;
    for (const driverId of team.driverIds) {
      const driver = this.drivers.find((d) => d.id === driverId);
      if (driver) wrap.append(this.carCard(team, driver));
    }
    if (this.notice) {
      const n = el('p', this.noticeIsError ? 'garage-notice garage-error' : 'garage-notice');
      n.textContent = this.notice;
      wrap.append(n);
    }
    return wrap;
  }

  /** Ustawia dostęp po zalogowaniu: gracz widzi tylko swój zespół, admin wszystkie. */
  setAccess(teamId: string | null, admin: boolean): void {
    this.allowedTeams = admin ? this.teams : this.teams.filter((t) => t.id === teamId);
    this.selectedTeamId = this.allowedTeams[0]?.id ?? '';
    this.notice = '';
    this.noticeIsError = false;
    this.render();
  }

  private setNotice(text: string, isError: boolean): void {
    this.notice = text;
    this.noticeIsError = isError;
    this.render();
  }

  private carCard(team: Team, driver: Driver): HTMLElement {
    const spec = garage.specFor(team, driver.id);
    const card = el('section', 'car-card');

    const head = el('div', 'car-card-head');
    const name = el('h3', '');
    name.textContent = `${driverFullName(driver)} (${driver.abbrev})`;
    const status = el('span', 'car-status');
    status.textContent = garage.hasOverride(driver.id) ? 'zmodyfikowany' : 'domyślny';
    head.append(name, status);

    const grid = el('div', 'stat-grid');
    const hint = el('p', 'car-hint');
    hint.textContent = 'Zmień trzy wartości i zapisz. Zmiany wejdą w następnym wyścigu.';
    grid.append(hint);
    const inputs = new Map<keyof CarSpecification, HTMLInputElement>();
    for (const f of STAT_FIELDS) {
      const row = el('label', 'stat-row');
      const label = el('span', '');
      label.textContent = f.unit ? `${f.label} (${f.unit})` : f.label;
      const input = document.createElement('input');
      input.type = 'number';
      const s = f.scale ?? 1;
      input.min = String(round(f.min * s));
      input.max = String(round(f.max * s));
      input.step = String(round(f.step * s));
      input.value = ((spec[f.key] as number) * s).toFixed(decimalsFor(f.step * s));
      inputs.set(f.key, input);
      row.append(label, input);
      grid.append(row);
    }

    const actions = el('div', 'car-actions');
    actions.append(
      makeButton('Zapisz', 'primary', async () => {
        const next: CarSpecification = { ...spec };
        for (const f of STAT_FIELDS) {
          const input = inputs.get(f.key)!;
          const raw = parseFloat(input.value);
          if (Number.isFinite(raw)) (next as unknown as Record<string, number>)[f.key] = raw / (f.scale ?? 1);
        }
        const ok = await garage.save(driver.id, next);
        this.setNotice(
          ok ? `Zapisano: ${driver.abbrev}. Zmiany wejdą w następnym wyścigu.` : garage.lastError ?? 'Nie udało się zapisać.',
          !ok,
        );
      }),
      makeButton('Przywróć domyślne', 'secondary', async () => {
        const ok = await garage.reset(driver.id);
        this.setNotice(
          ok ? `Przywrócono domyślne: ${driver.abbrev}.` : garage.lastError ?? 'Nie udało się przywrócić domyślnych.',
          !ok,
        );
      }),
    );

    card.append(head, grid, actions);
    return card;
  }
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  return e;
}

/** Zaokrąglenie do 4 miejsc — usuwa szum zmiennoprzecinkowy przy mnożeniu przez skalę. */
function round(v: number): number {
  return Math.round(v * 10000) / 10000;
}

/** Liczba miejsc po przecinku potrzebna, by pokazać krok pola (np. 0,01 → 2, 1 → 0). */
function decimalsFor(step: number): number {
  return Math.min(6, Math.max(0, Math.ceil(-Math.log10(step) - 1e-9)));
}
