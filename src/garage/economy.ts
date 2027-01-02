/**
 * Ekonomia zespołów i poziomy bolidów — wspólne dla klienta (podgląd kosztów) i serwera (zapis).
 *
 * Pieniądze trzymamy w tysiącach euro (`K`, 1 K = 1 000 €), żeby nie mieszać ułamków.
 * Wszystkie stałe są tu, żeby balans gry można było zmienić w jednym miejscu.
 */

import type { CarSpecification } from '../teams/CarSpecification';
import { LEVEL_COUNT, STAT_FIELDS, type LevelKey, type StatField } from './statFields';

export type { LevelKey } from './statFields';

/** Poziomy trzech statystyk bolidu (każdy 1–10). */
export type Levels = Record<LevelKey, number>;

export const LEVEL_KEYS: LevelKey[] = STAT_FIELDS.map((f) => f.key);

/** Czy dwa zestawy poziomów są identyczne. */
export function sameLevels(a: Levels, b: Levels): boolean {
  return LEVEL_KEYS.every((k) => a[k] === b[k]);
}

// ── Stałe balansu ────────────────────────────────────────────────────

/** Budżet startowy każdego zespołu (po zainicjalizowaniu bazy). */
export const START_BUDGET_K = 100_000;
/** Sponsor: wpływ za każdy rozegrany wyścig sezonu (ten sam dla wszystkich zespołów). */
export const SPONSOR_PER_RACE_K = 10_000;
/** Koszty wyścigu: za każdy bolid zespołu. */
export const RUNNING_COST_PER_CAR_K = 6_000;
/** Nagrody za miejsca 1–10 (indeks 0 = zwycięzca). Reszta nic nie dostaje. */
export const PRIZE_K = [30_000, 24_000, 20_000, 16_000, 13_000, 10_000, 8_000, 6_000, 4_000, 2_000];
/** Jaką część kosztu poziomu odzyskujemy przy obniżeniu poziomu. */
export const REFUND_RATIO = 0.5;

// ── Poziomy ──────────────────────────────────────────────────────────

/** Wartość SI dla poziomu (1 → `min`, `LEVEL_COUNT` → `max`, liniowo). */
export function levelValue(field: StatField, level: number): number {
  return field.min + ((level - 1) / (LEVEL_COUNT - 1)) * (field.max - field.min);
}

/** Zamienia poziomy na wartości SI trzech statystyk bolidu. */
export function levelsToSpec(levels: Levels): Partial<CarSpecification> {
  const out: Partial<Record<LevelKey, number>> = {};
  for (const f of STAT_FIELDS) out[f.key] = levelValue(f, levels[f.key]);
  return out as Partial<CarSpecification>;
}

/** Koszt przejścia z poziomu `a` na `a+1` (im wyższy poziom, tym drożej). */
export function stepCostK(fromLevel: number): number {
  return (2 + fromLevel) * 1000;
}

/**
 * Koszt netto zmiany poziomów: dodatni = płacimy, ujemny = odzyskujemy.
 * Wzrost płaci pełne stopnie, obniżenie zwraca `REFUND_RATIO` wartości stopni.
 */
export function transitionCostK(from: Levels, to: Levels): number {
  let net = 0;
  for (const key of LEVEL_KEYS) {
    const a = from[key];
    const b = to[key];
    if (b > a) {
      for (let l = a; l < b; l++) net += stepCostK(l);
    } else if (b < a) {
      for (let l = b; l < a; l++) net -= Math.floor(stepCostK(l) * REFUND_RATIO);
    }
  }
  return net;
}

/** Nagroda za pozycję (0 = zwycięzca); poza punktami — 0. */
export function prizeForPosition(position: number): number {
  return PRIZE_K[position] ?? 0;
}

// ── Formatowanie ─────────────────────────────────────────────────────

export function formatMoneyK(k: number): string {
  return `${(k / 1000).toFixed(1).replace('.', ',')} mln €`;
}

export function formatSignedMoneyK(k: number): string {
  return `${k > 0 ? '+' : k < 0 ? '−' : ''}${formatMoneyK(Math.abs(k))}`;
}

// ── Finanse (widok dla klientów) ─────────────────────────────────────

export type LedgerKind = 'start' | 'prize' | 'sponsor' | 'running' | 'upgrade';

export interface LedgerEntry {
  kind: LedgerKind;
  /** Dodatnie = wpływ, ujemne = wydatek. */
  amountK: number;
  description: string;
  /** Czas zapisu (ms od epoki). */
  at: number;
}

export interface TeamFinanceView {
  balanceK: number;
  /** Suma kwot wg rodzaju (cała historia zespołu). */
  byKind: Partial<Record<LedgerKind, number>>;
  /** Ostatnie wpisy, najnowszy pierwszy. */
  ledger: LedgerEntry[];
}
