/**
 * Balans ekonomii zespołów — jedyne miejsce do strojenia pieniędzy w grze.
 *
 * Wszystkie kwoty w tysiącach euro (`K`, 1 K = 1 000 €).
 * Używane przez klienta (podgląd kosztów w garażu) i serwer (rozliczenie wyścigów i zapis zmian).
 */

/** Budżet startowy każdego zespołu (nadawany przy pierwszym uruchomieniu bazy). */
export const START_BUDGET_K = 100_000;

/** Sponsor: wpływ za każdy rozegrany wyścig sezonu (taki sam dla wszystkich zespołów). */
export const SPONSOR_PER_RACE_K = 10_000;

/** Koszt wyścigu: za każdy bolid zespołu. */
export const RUNNING_COST_PER_CAR_K = 6_000;

/** Nagrody za miejsca 1–10 (indeks 0 = zwycięzca). Poza punktami nic się nie należy. */
export const PRIZE_K = [30_000, 24_000, 20_000, 16_000, 13_000, 10_000, 8_000, 6_000, 4_000, 2_000];

/** Koszt ulepszenia o jeden poziom: `UPGRADE_BASE_K + poziom_startowy * UPGRADE_PER_LEVEL_K`. */
export const UPGRADE_BASE_K = 2_000;
export const UPGRADE_PER_LEVEL_K = 1_000;

/** Jaką część kosztu poziomu odzyskujemy przy obniżeniu poziomu (0–1). */
export const REFUND_RATIO = 0.5;
