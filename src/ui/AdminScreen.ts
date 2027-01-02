/**
 * Administracja: przypisanie zespołów graczom. Dostępne tylko dla admina (serwer tego pilnuje).
 */

import { fetchAssignments, randomizeAssignments, setAssignment } from '../net/api';
import { makeButton } from './HomeScreen';

export interface AdminCallbacks {
  onBack: () => void;
}

function el(tag: string, className = '', text?: string): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class AdminScreen {
  constructor(
    private readonly root: HTMLElement,
    private readonly cb: AdminCallbacks,
  ) {
    root.classList.add('admin-screen');
  }

  async show(): Promise<void> {
    await this.render('');
  }

  private async render(notice: string, isError = false): Promise<void> {
    const header = el('div', 'garage-header');
    const title = el('h2', '', 'Administracja');
    header.append(title, makeButton('← Wróć', 'secondary', () => this.cb.onBack()));

    const body = el('div', 'admin-body');
    body.append(
      el('h3', '', 'Zespoły graczy'),
      el('p', 'car-hint', 'Każdy zespół ma najwyżej jednego gracza. Przypisanie zespołu zajętego przez innego gracza przenosi go do nowego gracza.'),
      makeButton('Losuj zespoły', 'primary', () => void this.randomize()),
    );

    const res = await fetchAssignments();
    if (!res.ok) {
      body.append(el('p', 'garage-notice garage-error', res.message));
    } else {
      const { users, teams } = res.value;
      const table = el('div', 'admin-table');
      for (const u of users) {
        const row = el('div', 'admin-row');
        const select = document.createElement('select');
        select.append(new Option('— brak —', ''), ...teams.map((t) => new Option(t.name, t.id)));
        select.value = u.teamId ?? '';
        select.addEventListener('change', () => void this.assign(u.login, select.value || null));
        row.append(el('span', 'admin-login', u.login), select);
        table.append(row);
      }
      body.append(table);
    }

    if (notice) body.append(el('p', isError ? 'garage-notice garage-error' : 'garage-notice', notice));
    this.root.replaceChildren(header, body);
  }

  private async randomize(): Promise<void> {
    if (!window.confirm('Wylosować zespoły dla wszystkich graczy? Obecne przydziały zostaną nadpisane.')) return;
    const res = await randomizeAssignments();
    await this.render(res.ok ? 'Wylosowano zespoły.' : res.message, !res.ok);
  }

  private async assign(login: string, teamId: string | null): Promise<void> {
    const res = await setAssignment(login, teamId);
    await this.render(res.ok ? `Zapisano: ${login}.` : res.message, !res.ok);
  }
}
