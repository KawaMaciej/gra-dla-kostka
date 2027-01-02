/**
 * Baza SQLite (node:sqlite, wbudowana w Node 22). Jeden plik, synchroniczne zapytania.
 *
 * Tabele:
 * - users          — konta graczy (login + hash hasła scrypt)
 * - sessions       — sesje; w bazie tylko SHA-256 tokena, nie sam token
 * - car_overrides  — edycje bolidów z garażu (wspólne dla serwera: bolid należy do zespołu)
 */

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type Db = DatabaseSync;

export interface CarOverride {
  power: number;
  downforceCoefficient: number;
  brakeForceMax: number;
}

export function openDb(file: string): Db {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      login TEXT PRIMARY KEY,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      login TEXT NOT NULL REFERENCES users(login) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS seasons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      calendar_json TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      created_by TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS season_rounds (
      season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
      round INTEGER NOT NULL,
      track_id TEXT NOT NULL,
      order_json TEXT NOT NULL,
      dnf_json TEXT NOT NULL,
      finished_at INTEGER NOT NULL,
      PRIMARY KEY (season_id, round)
    );
    CREATE TABLE IF NOT EXISTS team_assignments (
      login TEXT PRIMARY KEY REFERENCES users(login) ON DELETE CASCADE,
      team_id TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS car_overrides (
      driver_id TEXT PRIMARY KEY,
      values_json TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
  return db;
}

// ---------- konta ----------

export function countUsers(db: Db): number {
  const row = db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
  return Number(row.n);
}

export function insertUser(db: Db, login: string, passwordHash: string): void {
  db.prepare('INSERT INTO users (login, password_hash, created_at) VALUES (?, ?, ?)').run(
    login,
    passwordHash,
    Date.now(),
  );
}

export function getPasswordHash(db: Db, login: string): string | undefined {
  const row = db.prepare('SELECT password_hash FROM users WHERE login = ?').get(login) as
    | { password_hash: string }
    | undefined;
  return row?.password_hash;
}

// ---------- sesje ----------

export function insertSession(db: Db, tokenHash: string, login: string, expiresAt: number): void {
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  db.prepare('INSERT INTO sessions (token_hash, login, expires_at) VALUES (?, ?, ?)').run(
    tokenHash,
    login,
    expiresAt,
  );
}

/** Zwraca login, jeśli sesja istnieje i nie wygasła. */
export function findSession(db: Db, tokenHash: string): string | undefined {
  const row = db
    .prepare('SELECT login, expires_at FROM sessions WHERE token_hash = ?')
    .get(tokenHash) as { login: string; expires_at: number } | undefined;
  if (!row) return undefined;
  if (Number(row.expires_at) < Date.now()) {
    deleteSession(db, tokenHash);
    return undefined;
  }
  return row.login;
}

export function deleteSession(db: Db, tokenHash: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

// ---------- garaż ----------

export function listOverrides(db: Db): Record<string, CarOverride> {
  const rows = db.prepare('SELECT driver_id, values_json FROM car_overrides').all() as {
    driver_id: string;
    values_json: string;
  }[];
  const out: Record<string, CarOverride> = {};
  for (const r of rows) out[r.driver_id] = JSON.parse(r.values_json) as CarOverride;
  return out;
}

export function upsertOverride(db: Db, driverId: string, value: CarOverride, login: string): void {
  db.prepare(
    `INSERT INTO car_overrides (driver_id, values_json, updated_by, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(driver_id) DO UPDATE SET
       values_json = excluded.values_json,
       updated_by = excluded.updated_by,
       updated_at = excluded.updated_at`,
  ).run(driverId, JSON.stringify(value), login, Date.now());
}

export function deleteOverride(db: Db, driverId: string): void {
  db.prepare('DELETE FROM car_overrides WHERE driver_id = ?').run(driverId);
}

// ---------- sezony ----------

export interface SeasonRow {
  id: number;
  name: string;
  calendar: string[];
  status: 'active' | 'finished';
}

export interface RoundRow {
  round: number;
  trackId: string;
  order: string[];
  dnf: string[];
}

/** Najnowszy sezon (aktywny albo zakończony). */
export function latestSeason(db: Db): SeasonRow | undefined {
  const row = db
    .prepare('SELECT id, name, calendar_json, status FROM seasons ORDER BY id DESC LIMIT 1')
    .get() as { id: number; name: string; calendar_json: string; status: string } | undefined;
  if (!row) return undefined;
  return {
    id: Number(row.id),
    name: row.name,
    calendar: JSON.parse(row.calendar_json) as string[],
    status: row.status === 'finished' ? 'finished' : 'active',
  };
}

export function createSeason(db: Db, name: string, calendar: string[], login: string): number {
  const res = db
    .prepare('INSERT INTO seasons (name, calendar_json, status, created_at, created_by) VALUES (?, ?, ?, ?, ?)')
    .run(name, JSON.stringify(calendar), 'active', Date.now(), login);
  return Number(res.lastInsertRowid);
}

export function setSeasonStatus(db: Db, id: number, status: 'active' | 'finished'): void {
  db.prepare('UPDATE seasons SET status = ? WHERE id = ?').run(status, id);
}

export function insertRound(db: Db, seasonId: number, round: number, trackId: string, order: string[], dnf: string[]): void {
  db.prepare(
    'INSERT INTO season_rounds (season_id, round, track_id, order_json, dnf_json, finished_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(seasonId, round, trackId, JSON.stringify(order), JSON.stringify(dnf), Date.now());
}

export function listRounds(db: Db, seasonId: number): RoundRow[] {
  const rows = db
    .prepare('SELECT round, track_id, order_json, dnf_json FROM season_rounds WHERE season_id = ? ORDER BY round')
    .all(seasonId) as { round: number; track_id: string; order_json: string; dnf_json: string }[];
  return rows.map((r) => ({
    round: Number(r.round),
    trackId: r.track_id,
    order: JSON.parse(r.order_json) as string[],
    dnf: JSON.parse(r.dnf_json) as string[],
  }));
}

// ---------- przypisanie zespołów ----------

export function listUsers(db: Db): string[] {
  const rows = db.prepare('SELECT login FROM users ORDER BY login').all() as { login: string }[];
  return rows.map((r) => r.login);
}

export function getAssignment(db: Db, login: string): string | undefined {
  const row = db.prepare('SELECT team_id FROM team_assignments WHERE login = ?').get(login) as
    | { team_id: string }
    | undefined;
  return row?.team_id;
}

/** Przypisuje zespół graczowi (null = zdejmuje). Zespół trafia tylko do jednego gracza — poprzedni traci go. */
export function setAssignment(db: Db, login: string, teamId: string | null): void {
  if (teamId === null) {
    db.prepare('DELETE FROM team_assignments WHERE login = ?').run(login);
    return;
  }
  db.prepare('DELETE FROM team_assignments WHERE team_id = ? AND login <> ?').run(teamId, login);
  db.prepare(
    `INSERT INTO team_assignments (login, team_id) VALUES (?, ?)
     ON CONFLICT(login) DO UPDATE SET team_id = excluded.team_id`,
  ).run(login, teamId);
}

/** Losowy przydział: każdy gracz dostaje unikalny zespół (gdy zespołów mniej niż graczy — część bez zespołu). */
export function replaceAssignments(db: Db, logins: string[], teamIds: string[]): void {
  db.prepare('DELETE FROM team_assignments').run();
  const count = Math.min(logins.length, teamIds.length);
  for (let i = 0; i < count; i++) {
    db.prepare('INSERT INTO team_assignments (login, team_id) VALUES (?, ?)').run(logins[i]!, teamIds[i]!);
  }
}
