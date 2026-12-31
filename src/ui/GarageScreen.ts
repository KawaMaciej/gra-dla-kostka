/**
 * Garaż: wybór zespołu, dla każdego kierowcy edycja statystyk jego bolidu.
 * Zapis trafia do `garage` (localStorage) i obowiązuje od następnego wyścigu.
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
  private notice = '';

  constructor(
    private readonly root: HTMLElement,
    private readonly teams: Team[],
    private readonly drivers: Driver[],
    private readonly cb: GarageCallbacks,
  ) {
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
    for (const team of this.teams) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'team-tab' + (team.id === this.selectedTeamId ? ' active' : '');
      b.style.borderLeftColor = team.color;
      b.textContent = team.name;
      b.addEventListener('click', () => {
        this.selectedTeamId = team.id;
        this.notice = '';
        this.render();
      });
      list.append(b);
    }
    return list;
  }

  private carCards(): HTMLElement {
    const wrap = el('div', 'garage-cars');
    const team = this.teams.find((t) => t.id === this.selectedTeamId);
    if (!team) return wrap;
    for (const driverId of team.driverIds) {
      const driver = this.drivers.find((d) => d.id === driverId);
      if (driver) wrap.append(this.carCard(team, driver));
    }
    if (this.notice) {
      const n = el('p', 'garage-notice');
      n.textContent = this.notice;
      wrap.append(n);
    }
    return wrap;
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

    const aeroRow = el('label', 'stat-row');
    const aeroLabel = el('span', '');
    aeroLabel.textContent = 'Konfiguracja aero';
    const aero = document.createElement('select');
    for (const opt of ['low', 'neutral', 'high'] as const) {
      const o = document.createElement('option');
      o.value = opt;
      o.textContent = opt === 'low' ? 'mały docisk' : opt === 'high' ? 'duży docisk' : 'neutralna';
      o.selected = spec.aeroConfig === opt;
      aero.append(o);
    }
    aeroRow.append(aeroLabel, aero);
    grid.append(aeroRow);

    const actions = el('div', 'car-actions');
    actions.append(
      makeButton('Zapisz', 'primary', () => {
        const next: CarSpecification = { ...spec, aeroConfig: aero.value as CarSpecification['aeroConfig'] };
        for (const f of STAT_FIELDS) {
          const input = inputs.get(f.key)!;
          const raw = parseFloat(input.value);
          if (Number.isFinite(raw)) (next as unknown as Record<string, number>)[f.key] = raw / (f.scale ?? 1);
        }
        garage.save(driver.id, next);
        this.notice = `Zapisano: ${driver.abbrev}. Zmiany wejdą w następnym wyścigu.`;
        this.render();
      }),
      makeButton('Przywróć domyślne', 'secondary', () => {
        garage.reset(driver.id);
        this.notice = `Przywrócono domyślne: ${driver.abbrev}.`;
        this.render();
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
