/**
 * Garaż: wybór zespołu, dla każdego kierowcy trzy paski z 10 poziomami (moc, docisk, hamulce).
 * Klik w poziom tylko wybiera go na pasku; koszt i saldo są widoczne od razu, a zmiana
 * zapisuje się dopiero po „Zatwierdź”. Zapisane zmiany obowiązują od następnego wyścigu.
 * Pod kartami jest panel finansów zespołu: saldo, wpływy, wydatki i dziennik operacji.
 */

import type { Team } from '../teams/Team';
import type { Driver } from '../drivers/Driver';
import { driverFullName } from '../drivers/Driver';
import { garage } from '../garage/GarageStore';
import { LEVEL_COUNT, STAT_FIELDS, type StatField } from '../garage/statFields';
import {
  formatMoneyK,
  formatSignedMoneyK,
  levelValue,
  sameLevels,
  transitionCostK,
  type LedgerEntry,
  type Levels,
} from '../garage/economy';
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
  /** Poziomy wybrane na paskach, jeszcze niezatwierdzone (klucz: id kierowcy). */
  private pending = new Map<string, Levels>();
  private saving = false;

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

  /** Przerysowuje ekran (np. po pobraniu świeżych finansów z serwera). */
  refresh(): void {
    this.render();
  }

  private render(): void {
    this.root.replaceChildren();

    const header = el('div', 'garage-header');
    const title = el('h2', '');
    title.textContent = 'Garaż';
    header.append(title, makeButton('← Wróć', 'secondary', () => this.cb.onBack()));

    const body = el('div', 'garage-body');
    body.append(this.teamList(), this.teamPanel());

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

  /** Prawa strona: saldo, karty bolidów, komunikat i finanse wybranego zespołu. */
  private teamPanel(): HTMLElement {
    const wrap = el('div', 'garage-cars');
    if (this.allowedTeams.length === 0) {
      const n = el('p', 'garage-notice');
      n.textContent = 'Nie masz przypisanego zespołu — poproś administratora o przydział.';
      wrap.append(n);
      return wrap;
    }
    const team = this.allowedTeams.find((t) => t.id === this.selectedTeamId);
    if (!team) return wrap;

    const fin = garage.financeFor(team.id);
    const budget = el('p', 'garage-budget');
    budget.textContent = fin ? `Budżet zespołu: ${formatMoneyK(fin.balanceK)}` : 'Budżet zespołu: —';
    wrap.append(budget);

    for (const driverId of team.driverIds) {
      const driver = this.drivers.find((d) => d.id === driverId);
      if (driver) wrap.append(this.carCard(team, driver));
    }
    if (this.notice) {
      const n = el('p', this.noticeIsError ? 'garage-notice garage-error' : 'garage-notice');
      n.textContent = this.notice;
      wrap.append(n);
    }
    wrap.append(this.financePanel(team));
    return wrap;
  }

  /** Ustawia dostęp po zalogowaniu: gracz widzi tylko swój zespół, admin wszystkie. */
  setAccess(teamId: string | null, admin: boolean): void {
    this.allowedTeams = admin ? this.teams : this.teams.filter((t) => t.id === teamId);
    this.selectedTeamId = this.allowedTeams[0]?.id ?? '';
    this.notice = '';
    this.noticeIsError = false;
    this.pending.clear();
    this.render();
  }

  private setNotice(text: string, isError: boolean): void {
    this.notice = text;
    this.noticeIsError = isError;
    this.render();
  }

  private carCard(team: Team, driver: Driver): HTMLElement {
    const current = garage.levelsFor(team, driver.id);
    const next = this.pending.get(driver.id) ?? current;
    const card = el('section', 'car-card');

    const head = el('div', 'car-card-head');
    const name = el('h3', '');
    name.textContent = `${driverFullName(driver)} (${driver.abbrev})`;
    const status = el('span', 'car-status');
    status.textContent = garage.isModified(driver.id) ? 'zmieniony' : 'bazowy';
    head.append(name, status);
    card.append(head);

    for (const field of STAT_FIELDS) {
      card.append(this.levelRow(team, driver, field, current, next));
    }
    card.append(this.costLine(team, current, next));
    card.append(this.actions(team, driver, current, next));
    return card;
  }

  private levelRow(team: Team, driver: Driver, field: StatField, current: Levels, next: Levels): HTMLElement {
    const row = el('div', 'lvl-row');

    const head = el('div', 'lvl-head');
    const label = el('span', 'lvl-label');
    label.textContent = field.label;
    const value = el('span', 'lvl-value');
    const shown = (levelValue(field, next[field.key]) * field.scale).toFixed(field.decimals);
    value.textContent = `${next[field.key]}/${LEVEL_COUNT} · ${shown}${field.unit ? ' ' + field.unit : ''}`;
    head.append(label, value);

    const bar = el('div', 'lvl-bar');
    bar.setAttribute('role', 'radiogroup');
    bar.setAttribute('aria-label', field.label);
    for (let n = 1; n <= LEVEL_COUNT; n++) {
      const seg = document.createElement('button');
      seg.type = 'button';
      seg.className = 'lvl-seg ' + segmentState(n, current[field.key], next[field.key]);
      seg.textContent = String(n);
      seg.title = `Poziom ${n}: ${(levelValue(field, n) * field.scale).toFixed(field.decimals)}${field.unit ? ' ' + field.unit : ''}`;
      seg.setAttribute('role', 'radio');
      seg.setAttribute('aria-checked', String(n === next[field.key]));
      seg.addEventListener('click', () => this.pick(team, driver, field, n));
      bar.append(seg);
    }

    const hint = el('p', 'lvl-hint');
    hint.textContent = field.hint;
    row.append(head, bar, hint);
    return row;
  }

  /** Wybór poziomu na pasku — tylko zmienia podgląd, nic nie kosztuje przed zatwierdzeniem. */
  private pick(team: Team, driver: Driver, field: StatField, level: number): void {
    const current = garage.levelsFor(team, driver.id);
    const base = this.pending.get(driver.id) ?? current;
    const next: Levels = { ...base, [field.key]: level };
    if (sameLevels(next, current)) this.pending.delete(driver.id);
    else this.pending.set(driver.id, next);
    this.notice = '';
    this.render();
  }

  private costLine(team: Team, current: Levels, next: Levels): HTMLElement {
    const line = el('p', 'lvl-cost');
    if (sameLevels(current, next)) {
      line.textContent = 'Brak zmian do zatwierdzenia.';
      return line;
    }
    const costK = transitionCostK(current, next);
    const verb =
      costK > 0 ? `Koszt: ${formatMoneyK(costK)}` : costK < 0 ? `Zwrot: ${formatMoneyK(-costK)}` : 'Bez kosztu';
    const balanceK = garage.financeFor(team.id)?.balanceK;
    if (balanceK === undefined) {
      line.textContent = verb;
      return line;
    }
    const after = balanceK - costK;
    line.textContent = `${verb} · saldo po zmianie: ${formatMoneyK(after)}`;
    if (after < 0) {
      line.classList.add('bad');
      line.textContent += ' — za mało środków';
    }
    return line;
  }

  private actions(team: Team, driver: Driver, current: Levels, next: Levels): HTMLElement {
    const changed = !sameLevels(current, next);
    const balanceK = garage.financeFor(team.id)?.balanceK;
    const affordable = balanceK === undefined || balanceK - transitionCostK(current, next) >= 0;

    const actions = el('div', 'car-actions');
    const confirm = makeButton('Zatwierdź zmiany', 'primary', () => void this.commit(team, driver));
    confirm.disabled = !changed || !affordable || this.saving;

    const undo = makeButton('Cofnij', 'secondary', () => {
      this.pending.delete(driver.id);
      this.notice = '';
      this.render();
    });
    undo.disabled = !changed || this.saving;

    const base = makeButton('Poziomy bazowe', 'secondary', () => {
      if (sameLevels(team.garageLevels, current)) this.pending.delete(driver.id);
      else this.pending.set(driver.id, { ...team.garageLevels });
      this.notice = '';
      this.render();
    });
    base.disabled = this.saving || sameLevels(team.garageLevels, next);

    actions.append(confirm, undo, base);
    return actions;
  }

  private async commit(team: Team, driver: Driver): Promise<void> {
    const next = this.pending.get(driver.id);
    if (!next || this.saving) return;
    this.saving = true;
    this.render();
    const ok = await garage.save(driver.id, next);
    this.saving = false;
    if (ok) this.pending.delete(driver.id);
    const balanceK = garage.financeFor(team.id)?.balanceK;
    const balanceText = balanceK === undefined ? '' : ` Saldo zespołu: ${formatMoneyK(balanceK)}.`;
    this.setNotice(
      ok
        ? `Zapisano: ${driver.abbrev}.${balanceText} Zmiany wejdą w następnym wyścigu.`
        : garage.lastError ?? 'Nie udało się zapisać.',
      !ok,
    );
  }

  /** Panel finansów: saldo, wpływy i wydatki (cała historia) oraz ostatnie operacje. */
  private financePanel(team: Team): HTMLElement {
    const panel = el('section', 'fin-panel');
    const title = el('h3', '');
    title.textContent = `Finanse — ${team.name}`;
    panel.append(title);

    const fin = garage.financeFor(team.id);
    if (!fin) {
      const p = el('p', 'fin-empty');
      p.textContent = 'Brak danych finansowych.';
      panel.append(p);
      return panel;
    }

    const income = (fin.byKind.prize ?? 0) + (fin.byKind.sponsor ?? 0);
    const expenses = (fin.byKind.running ?? 0) + (fin.byKind.upgrade ?? 0);
    const summary = el('div', 'fin-summary');
    summary.append(
      finBox('Saldo', formatMoneyK(fin.balanceK), ''),
      finBox('Wpływy (łącznie)', formatSignedMoneyK(income), income >= 0 ? 'pos' : 'neg'),
      finBox('Wydatki (łącznie)', formatSignedMoneyK(expenses), expenses >= 0 ? 'pos' : 'neg'),
    );
    panel.append(summary);

    if (fin.ledger.length === 0) {
      const p = el('p', 'fin-empty');
      p.textContent = 'Brak operacji.';
      panel.append(p);
      return panel;
    }
    const list = el('ul', 'fin-list');
    for (const entry of fin.ledger) list.append(ledgerRow(entry));
    panel.append(list);
    return panel;
  }
}

/** Stan segmentu paska: zostaje (`on`), dochodzi (`up`), znika (`down`) albo pusty. */
function segmentState(n: number, current: number, next: number): string {
  const lo = Math.min(current, next);
  const hi = Math.max(current, next);
  if (n <= lo) return 'on';
  if (n <= hi) return next > current ? 'up' : 'down';
  return '';
}

function finBox(label: string, value: string, tone: string): HTMLElement {
  const box = el('div', 'fin-box');
  const l = el('span', 'fin-box-label');
  l.textContent = label;
  const v = el('span', 'fin-box-value' + (tone ? ' ' + tone : ''));
  v.textContent = value;
  box.append(l, v);
  return box;
}

function ledgerRow(entry: LedgerEntry): HTMLElement {
  const li = el('li', 'fin-row');
  const desc = el('span', 'fin-desc');
  desc.textContent = entry.description;
  const date = el('span', 'fin-date');
  date.textContent = new Date(entry.at).toLocaleString('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  const amount = el('span', 'fin-amount ' + (entry.amountK >= 0 ? 'pos' : 'neg'));
  amount.textContent = formatSignedMoneyK(entry.amountK);
  li.append(desc, date, amount);
  return li;
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  return e;
}
