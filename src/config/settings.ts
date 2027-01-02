/**
 * Centralny plik konfiguracyjny — ustawienia gry i jej systemów rozgrywki (słabość #5 z ANALYSIS_2).
 *
 * Co tu należy i czego tu NIE ma:
 *  - TU: reguły rozgrywki strojone pod doświadczenie gry — uszkodzenia/DNF, czasy i serwis
 *    pit stopów, model paliwa, zmienność formy dnia. Zmiana wartości tutaj zmienia balans
 *    gry, nie fizykę.
 *  - POZOSTAŁE MODUŁY — stałe fizyczne / geometria systemów:
 *    - `src/physics/constants.ts` — masa, opony, kolizje, profile, asystenci (GRAVITY,
 *      FUEL_BURN_PER_METER, COLLISION_*, FOLLOW_*, ...),
 *    - `src/physics/DriverController.ts` — sterowanie bolidem AI (SPEED_GAIN, hamowanie),
 *    - `src/race/PitLanes.ts` / `src/race/PitStops.ts` — geometria i dynamika pit lane
 *      (prędkości, hamowania, odstępy kolejki, strefa boksów).
 *
 * Ustawienia APLIKACJI (persystencja sezonu, widoczne ziarno w UI, trudność) jeszcze nie
 * istnieją — to kolejne wpisy na listę słabości (ANALYSIS_2 §5 #11 i plan krok 7).
 */

// ---------------------------------------------------------------------------
// Wyścig — forma dnia kierowcy
// ---------------------------------------------------------------------------

/**
 * Zmienność dnia kierowcy w każdym wyścigu (±, mnożnik przyczepności w zakręcie). Losowana
 * z ziarna wyścigu, więc kolejność kierowców w tym samym torze różni się między wyścigami.
 */
export const RACE_FORM_SPREAD = 0.015;

// ---------------------------------------------------------------------------
// Uszkodzenia i rewelacje (DNF) — ETAP 5 i 10
// ---------------------------------------------------------------------------

/** Prędkość zbliżenia (m/s), powyżej której bolid zaczyna tracić stan techniczny. */
export const DAMAGE_THRESHOLD_MS = 6;
/** Utrata stanu technicznego na każdy m/s zbliżenia ponad próg. */
export const DAMAGE_PER_MS = 0.0008;
/** Minimalny stan techniczny — uszkodzenia nie niszczą bolidu poniżej tej wartości. */
export const MIN_TECH_CONDITION = 0.3;
/** Cios z prędkości zbliżenia ≥ tej wartości (m/s) od razu niszczy bolid (DNF). */
export const CRASH_RETIRE_MS = 40;
/** techCondition poniżej tej wartości (skumulowane uszkodzenia) — rewelacja (DNF). */
export const RETIRE_TECH_CONDITION = 0.65;
/** Prędkość (m/s) poniżej której bolid na torze głównym uważany jest za „utknięty”. */
export const STUCK_SPEED_MS = 1;
/** Czas (s symulacji) ciągłej jazdy poniżej STUCK_SPEED_MS — timeout utknięcia (DNF). */
export const STUCK_TIMEOUT_S = 20;

// ---------------------------------------------------------------------------
// Pit stop — czas postoju i serwis (geometria/dynamika pit lane: PitStops.ts)
// ---------------------------------------------------------------------------

/** Standardowy postój (s): zmiana opon i naprawa. */
export const PIT_STOP_S = 2.5;
/** Długi postój (s): 3× standardowy; daje większą naprawę. */
export const PIT_STOP_LONG_S = 3 * PIT_STOP_S;
/** Naprawa przy standardowym postoju (przyrost stanu technicznego). */
export const PIT_REPAIR_STANDARD = 0.05;
/** Naprawa przy długim postoju. */
export const PIT_REPAIR_LONG = 0.4;
/** Poniżej tego stanu technicznego serwis wybiera długi postój. */
export const PIT_REPAIR_THRESHOLD = 0.6;

// ---------------------------------------------------------------------------
// Paliwo — model tankowania w postoju (zużycie w trakcie jazdy: physics/constants.ts)
// ---------------------------------------------------------------------------

/**
 * Pojemność baku (kg) — JEDNO źródło prawdy: domyślny stan bolidu (GameState), tankowanie
 * (PitStops) i pasek UI (DriverPanel). Dawniej zaszyta w trzech miejscach.
 */
export const FUEL_CAPACITY_KG = 110;
/**
 * Zakładane zużycie na okrążenie (kg) — cel tankowania w postoju.
 * UWAGA (konflikt odnotowany w ANALYSIS_2 #5): realne zużycie w fizyce to
 * FUEL_BURN_PER_METER (0,0006 kg/m) × długość okrążenia, czyli ~2,3 kg na krótkich torach
 * i ~3,5 kg na długich — ta stała jest globalnym przybliżeniem. Wyliczanie celu tankowania
 * z rzeczywistego zużycia na torze to osobny krok (zmieniłby masy bolidów i strojenie wyścigów).
 */
export const FUEL_PER_LAP_KG = 2.6;
/** Rezerwa paliwa doliczana przy tankowaniu na ostatnie okrążenia (kg). */
export const FUEL_RESERVE_KG = 2;
// ── Faza 2 — PLACEHOLDERY (wartości do ustalenia przez autora) ───────────────
// Wszystkie liczby poniżej są tymczasowe; ekonomia i sezon zostaną zrealizowane w fazie 2.

/** Nagroda (w umownych jednostkach) za każdy punkt mistrzostw — placeholder. */
export const PRIZE_PER_POINT = 1_000_000;
/** Premia za najszybsze okrążenie wyścigu — placeholder. */
export const FASTEST_LAP_BONUS = 500_000;
/** Kwota startowa budżetu zespołu — placeholder. */
export const START_BUDGET = 50_000_000;
/** Koszt ulepszenia bolidu na poziom 1 — placeholder. */
export const UPGRADE_BASE_COST = 5_000_000;
/** Maksymalna liczba zmian bolidu w jednej rundzie — placeholder. */
export const MAX_CHANGES_PER_ROUND = 3;
/** Liczba graczy w sezonie (każdy steruje jednym zespołem) — placeholder. */
export const SEASON_PLAYERS = 11;

// ── Faza 2A — pogoda, samochód bezpieczeństwa, wypadki ──────────────────────
// Wartości to punkt startowy do strojenia (bez pomiarów na torze — patrz PLAN_FAZA_2.md).

/** Szansa, że wyścig startuje w mieszanych warunkach (MIXED). */
export const WEATHER_START_MIXED_CHANCE = 0.10;
/** Szansa, że wyścig startuje w deszczu (WET). */
export const WEATHER_START_WET_CHANCE = 0.04;
/** Szansa na zmianę warunków przy każdym nowym okrążeniu lidera. */
export const WEATHER_CHANGE_PER_LAP = 0.12;
/** Tempo przybywania wilgoci toru w deszczu (1/s, pełne zmoczenie = 1). */
export const TRACK_WET_RISE_PER_S = 0.02;
/** Tempo przybywania wilgoci w warunkach mieszanych (1/s). */
export const TRACK_WET_RISE_MIXED_PER_S = 0.005;
/** Tempo wysychania toru bez deszczu (1/s). Tor wysycha wolniej niż zalewa się. */
export const TRACK_DRY_PER_S = 0.003;
/** Próg wilgoci, od którego przy pit stopie zakładane są opony przejściowe (INTER). */
export const WET_TYRE_THRESHOLD = 0.35;
/** Próg wilgoci, od którego przy pit stopie zakładane są opony deszczowe (WET). */
export const FULL_WET_TYRE_THRESHOLD = 0.75;

/** Prędkość prowadzona przez samochód bezpieczeństwa (m/s). Pit lane ma 22,2 m/s. */
export const SC_SPEED_MS = 25;
/** Minimalna liczba okrążeń prowadzonych za samochodem bezpieczeństwa. */
export const SC_MIN_LAPS = 1;
/** Szansa na wyjazd SC w deszczu przy każdym okrążeniu lidera. */
export const SC_RAIN_CHANCE_PER_LAP = 0.03;
/** Zbliżanie (m/s) od którego kontakt może wywołać SC. */
export const SC_CONTACT_TRIGGER_MS = 50;
/** Szansa, że mocny kontakt wywoła SC. */
export const SC_CONTACT_CHANCE = 0.25;
/** Szansa, że bolid zatrzymany na torze (wypadek albo utknięcie) wywoła SC. */
export const SC_RETIRE_CHANCE = 0.4;
/** Ile okrążeń zielonej flagi musi minąć po zjeździe SC, zanim automatycznie wjedzie ponownie. */
export const SC_COOLDOWN_LAPS = 8;
/** Mnożnik czasu postoju w boksie pod SC (mniejsza strata czasu). */
export const SC_PIT_FACTOR = 0.6;

/** Zbliżanie (m/s) od którego kontakt jest wypadkiem (może wycofać bolid). */
export const ACCIDENT_MS = 20;
/** Szansa na wycofanie (DNF) każdego z bolidów w wypadku. */
export const ACCIDENT_DNF_CHANCE = 0.25;
