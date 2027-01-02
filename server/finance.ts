/**
 * Ekonomia zespołów po stronie serwera: saldo, zmiany poziomów bolidów i rozliczenie wyścigów sezonu.
 *
 * Każda zmiana pieniędzy idzie przez transakcję (`inTransaction`), więc saldo i dziennik
 * zawsze się zgadzają. Ekonomia działa tylko dla rund sezonu (wyścigi poza sezonem są bez kosztów).
 */

import { DRIVERS } from '../src/data/drivers';
import { TEAMS } from '../src/data/teams';
import type { CarSpecification } from '../src/teams/CarSpecification';
import { STAT_FIELDS } from '../src/garage/statFields';
import {
  RUNNING_COST_PER_CAR_K,
  SPONSOR_PER_RACE_K,
  START_BUDGET_K,
  formatMoneyK,
  levelsToSpec,
  prizeForPosition,
  sameLevels,
  transitionCostK,
  type LedgerKind,
  type Levels,
  type TeamFinanceView,
} from '../src/garage/economy';
import {
  addBalanceK,
  getBalanceK,
  getLevels,
  inTransaction,
  insertLedger,
  insertRound,
  listLedger,
  listLevels,
  sumLedgerByKind,
  upsertLevels,
  deleteLevels,
  type Db,
  type LevelsRow,
} from './db';
import type { RaceResult, SeasonRef } from './protocol';

export class FinanceError extends Error {}

const driverById = new Map(DRIVERS.map((d) => [d.id, d]));

function toLevels(row: LevelsRow): Levels {
  return { power: row.power, downforceCoefficient: row.downforce, brakeForceMax: row.brakes };
}

function toRow(levels: Levels): LevelsRow {
  return { power: levels.power, downforce: levels.downforceCoefficient, brakes: levels.brakeForceMax };
}

function teamOf(driverId: string) {
  const driver = driverById.get(driverId);
  const team = TEAMS.find((t) => t.id === driver?.teamId);
  if (!driver || !team) throw new FinanceError('Nieznany kierowca.');
  return { driver, team };
}

/** Poziomy bazowe zespołu kierowcy (przed ulepszeniami). */
export function presetLevels(driverId: string): Levels {
  return { ...teamOf(driverId).team.garageLevels };
}

/** Poziomy obowiązujące teraz: zapisane odchylenie albo baza zespołu. */
export function currentLevels(db: Db, driverId: string): Levels {
  const row = getLevels(db, driverId);
  return row ? toLevels(row) : presetLevels(driverId);
}

/** Nadaje startowe budżety zespołom, które jeszcze ich nie mają (przy pierwszym uruchomieniu). */
export function ensureFinance(db: Db): void {
  inTransaction(db, () => {
    for (const team of TEAMS) {
      if (getBalanceK(db, team.id) !== undefined) continue;
      addBalanceK(db, team.id, 0, START_BUDGET_K);
      insertLedger(db, team.id, 'start', START_BUDGET_K, 'Budżet startowy');
    }
  });
}

/** Zapisane poziomy wszystkich kierowców (tylko odchylenia od bazy). */
export function storedLevelsView(db: Db): Record<string, Levels> {
  const out: Record<string, Levels> = {};
  for (const [driverId, row] of Object.entries(listLevels(db))) out[driverId] = toLevels(row);
  return out;
}

/** Poziomy wszystkich bolidów dla wyścigu (dla workera: wartości SI nadpisujące bazę zespołu). */
export function raceOverrides(db: Db): Record<string, Partial<CarSpecification>> {
  const out: Record<string, Partial<CarSpecification>> = {};
  for (const d of DRIVERS) out[d.id] = levelsToSpec(currentLevels(db, d.id));
  return out;
}

/** Widok finansów wszystkich zespołów dla klientów. */
export function financeView(db: Db): Record<string, TeamFinanceView> {
  const out: Record<string, TeamFinanceView> = {};
  for (const team of TEAMS) {
    out[team.id] = {
      balanceK: getBalanceK(db, team.id) ?? START_BUDGET_K,
      byKind: sumLedgerByKind(db, team.id) as TeamFinanceView['byKind'],
      ledger: listLedger(db, team.id, 30).map((r) => ({
        kind: r.kind as LedgerKind,
        amountK: Number(r.amount_k),
        description: r.description,
        at: Number(r.created_at),
      })),
    };
  }
  return out;
}

/** Opis zmiany do dziennika, np. „Bolid VER — Moc silnika 6→8, Hamulce 5→5”. */
function describeChange(abbrev: string, from: Levels, to: Levels): string {
  const parts = STAT_FIELDS.filter((f) => from[f.key] !== to[f.key]).map(
    (f) => `${f.label} ${from[f.key]}→${to[f.key]}`,
  );
  return `Bolid ${abbrev}: ${parts.join(', ')}`;
}

/**
 * Zmienia poziomy bolidu kierowcy i pobiera (lub zwraca) koszt z budżetu zespołu.
 * Zmiana, która wyprowadziłaby saldo poniżej zera, jest odrzucana w całości.
 */
export function changeLevels(
  db: Db,
  login: string,
  driverId: string,
  next: Levels,
): { balanceK: number; costK: number; levels: Levels } {
  const { driver, team } = teamOf(driverId);
  return inTransaction(db, () => {
    const from = currentLevels(db, driverId);
    const costK = transitionCostK(from, next);
    const balanceK = getBalanceK(db, team.id) ?? START_BUDGET_K;
    if (costK > balanceK) {
      throw new FinanceError(
        `Za mało środków: ta zmiana kosztuje ${formatMoneyK(costK)}, w budżecie zespołu jest ${formatMoneyK(balanceK)}.`,
      );
    }

    if (sameLevels(next, team.garageLevels)) deleteLevels(db, driverId);
    else upsertLevels(db, driverId, toRow(next), login);

    if (costK !== 0) {
      addBalanceK(db, team.id, -costK, START_BUDGET_K);
      insertLedger(db, team.id, 'upgrade', -costK, describeChange(driver.abbrev, from, next));
    }
    return { balanceK: balanceK - costK, costK, levels: next };
  });
}

/** Przywraca poziomy bazowe zespołu (odzyskuje część kosztów, jeśli coś było ulepszone). */
export function resetLevels(db: Db, login: string, driverId: string) {
  return changeLevels(db, login, driverId, presetLevels(driverId));
}

/**
 * Zapisuje wynik rundy sezonu i rozlicza finanse zespołów (nagrody, sponsor, koszty).
 * Zapis rundy i pieniądze idą w jednej transakcji.
 */
export function recordRound(db: Db, ctx: SeasonRef & { trackId: string }, result: RaceResult): void {
  inTransaction(db, () => {
    insertRound(db, ctx.seasonId, ctx.round, ctx.trackId, result.order, result.dnf);

    const label = `Runda ${ctx.round}`;
    const finishers = result.order.filter((id) => !result.dnf.includes(id));

    for (const team of TEAMS) {
      addBalanceK(db, team.id, SPONSOR_PER_RACE_K, START_BUDGET_K);
      insertLedger(db, team.id, 'sponsor', SPONSOR_PER_RACE_K, `${label}: sponsorzy`);

      const running = RUNNING_COST_PER_CAR_K * team.driverIds.length;
      addBalanceK(db, team.id, -running, START_BUDGET_K);
      insertLedger(db, team.id, 'running', -running, `${label}: koszty wyścigu (${team.driverIds.length} bolidy)`);

      for (const driverId of team.driverIds) {
        const position = finishers.indexOf(driverId);
        const prize = prizeForPosition(position);
        if (prize <= 0) continue;
        const abbrev = driverById.get(driverId)?.abbrev ?? driverId;
        addBalanceK(db, team.id, prize, START_BUDGET_K);
        insertLedger(db, team.id, 'prize', prize, `${label}: ${position + 1}. miejsce (${abbrev})`);
      }
    }
  });
}
