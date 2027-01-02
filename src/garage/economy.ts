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

// ── Stałe balansu (w `src/config/economy.ts`) ───────────────────────

export {
  START_BUDGET_K,
  SPONSOR_PER_RACE_K,
  RUNNING_COST_PER_CAR_K,
  PRIZE_K,
  REFUND_RATIO,
} from '../config/economy';
import { PRIZE_K, REFUND_RATIO, UPGRADE_BASE_K, UPGRADE_PER_LEVEL_K } from '../config/economy';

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
  return UPGRADE_BASE_K + fromLevel * UPGRADE_PER_LEVEL_K;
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
