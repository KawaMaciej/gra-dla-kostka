/**
 * Wywołania HTTP do serwera gry. Sesja to cookie HttpOnly — klient jej nie widzi ani nie przechowuje.
 */

export interface Me {
  login: string;
  admin: boolean;
  /** Zespół przypisany przez admina (null = brak). */
  teamId: string | null;
}

export type Result<T = void> = { ok: true; value: T } | { ok: false; message: string };

async function readError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string };
    return body.error ?? `Błąd ${res.status}`;
  } catch {
    return `Błąd ${res.status}`;
  }
}

/** Zalogowany gracz albo null (brak sesji lub brak połączenia z serwerem). */
export async function fetchMe(): Promise<Me | null> {
  try {
    const res = await fetch('/api/me', { credentials: 'same-origin' });
    if (!res.ok) return null;
    return (await res.json()) as Me;
  } catch {
    return null;
  }
}

export async function login(loginName: string, password: string): Promise<Result<Me>> {
  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: loginName, password }),
    });
    if (!res.ok) return { ok: false, message: await readError(res) };
    const body = (await res.json()) as { login: string };
    const me = await fetchMe();
    return { ok: true, value: me ?? { login: body.login, admin: false, teamId: null } };
  } catch {
    return { ok: false, message: 'Brak połączenia z serwerem.' };
  }
}

export async function logout(): Promise<void> {
  try {
    await fetch('/api/logout', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } });
  } catch {
    // Brak sieci — sesja i tak wygaśnie po czasie.
  }
}

/** Admin: start wyścigu na wybranym torze. */
export async function startRace(trackId: string): Promise<Result<string>> {
  try {
    const res = await fetch('/api/admin/race/start', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackId }),
    });
    if (!res.ok) return { ok: false, message: await readError(res) };
    const body = (await res.json()) as { raceId: string };
    return { ok: true, value: body.raceId };
  } catch {
    return { ok: false, message: 'Brak połączenia z serwerem.' };
  }
}

/** Widok sezonu z serwera (typy współdzielone z serwerem). */
export type { SeasonView } from '../../server/protocol';
import type { SeasonView } from '../../server/protocol';

export async function fetchSeason(): Promise<SeasonView | null> {
  try {
    const res = await fetch('/api/season', { credentials: 'same-origin' });
    if (!res.ok) return null;
    return (await res.json()) as SeasonView;
  } catch {
    return null;
  }
}

async function postAdmin(path: string, body?: unknown): Promise<Result<unknown>> {
  try {
    const res = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
    if (!res.ok) return { ok: false, message: await readError(res) };
    return { ok: true, value: await res.json() };
  } catch {
    return { ok: false, message: 'Brak połączenia z serwerem.' };
  }
}

/** Admin: nowy sezon (kalendarz = wszystkie tory). */
export function startSeason(name?: string): Promise<Result<unknown>> {
  return postAdmin('/api/admin/season', name ? { name } : {});
}

/** Admin: start kolejnej rundy aktywnego sezonu. */
export function startSeasonRound(): Promise<Result<unknown>> {
  return postAdmin('/api/admin/season/round');
}

/** Admin: tempo trwającego wyścigu (0 = pauza). */
export function setRaceSpeed(speed: number): Promise<Result<unknown>> {
  return postAdmin('/api/admin/race/speed', { speed });
}

/** Admin: gracze i ich zespoły oraz lista zespołów. */
export interface AdminAssignments {
  users: { login: string; teamId: string | null }[];
  teams: { id: string; name: string; color: string }[];
}

export async function fetchAssignments(): Promise<Result<AdminAssignments>> {
  try {
    const res = await fetch('/api/admin/assignments', { credentials: 'same-origin' });
    if (!res.ok) return { ok: false, message: await readError(res) };
    return { ok: true, value: (await res.json()) as AdminAssignments };
  } catch {
    return { ok: false, message: 'Brak połączenia z serwerem.' };
  }
}

/** Admin: przypisuje zespół graczowi (null = zdejmuje). */
export async function setAssignment(login: string, teamId: string | null): Promise<Result<unknown>> {
  try {
    const res = await fetch(`/api/admin/assignments/${encodeURIComponent(login)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamId }),
    });
    if (!res.ok) return { ok: false, message: await readError(res) };
    return { ok: true, value: await res.json() };
  } catch {
    return { ok: false, message: 'Brak połączenia z serwerem.' };
  }
}

/** Admin: losowy przydział zespołów wszystkim graczom (nadpisuje obecny). */
export function randomizeAssignments(): Promise<Result<unknown>> {
  return postAdmin('/api/admin/assignments/random');
}

/** Admin: wezwanie (true) albo zjazd (false) Safety Cara w trwającym wyścigu. */
export function setSafetyCar(deploy: boolean): Promise<Result<unknown>> {
  return postAdmin('/api/admin/race/safety-car', { deploy });
}
