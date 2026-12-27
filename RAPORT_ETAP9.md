# Raport ETAP 9 — ziarno wyścigów, powrót z pit lane bez kontaktów, porządki w repo

Baza: `main` — cleanup + kod etap9 w `d0e9ebf` (patch 9); naprawa testów i raporty w tym commicie.
Analiza: `ANALYSIS.md` (audyt przed), `ANALYSIS_2.md` (re-review + dziennik naprawy §7).

## 1. Porządki w repo (sesja analityczna)

- Usunięto martwy kod: `TrackProjection.ts` (105 linii, nieużywany), `MathUtils.ts` przycięty
  z 13 do 3 eksportów (później ponownie dodano `seededRandom` — Etap 9 go wymaga).
- Usunięto 8 skryptów debug (`check-svg*.mjs`, `debug_offtrack1-6.mjs`).
- Usunięto deps `dompurify`, `svg-path-parser` (+ typy) — **projekt nie ma już zależności runtime**,
  tylko narzędzia deweloperskie (typescript, vite, tsx, playwright).

## 2. Zmiany Etapu 9 (patch `d0e9ebf`, inna sesja)

1. **Deterministyczne ziarno wyścigów** — `GameOptions.seed`, `Game.rollRace()`: każdy wyścig losuje
   per-kierowca "formę" (±1,5 % przyczepności w zakręcie) z ziarna; `game.seed` eksponuje ziarno.
2. **Wcześniejszy powrót na pas szybki** — bolid po serwisie wraca na pas szybki zaraz za własnym
   boksem (`pitBoxS + BOX_TOLERANCE_M + 2`) zamiast czekać do końca strefy zmiany; okno blokad
   `RETURN_CLEARANCE_M = 40` przed / `PIT_QUEUE_GAP_M` za.
3. **`PIT_ENTRY_DECEL` 30 → 12 m/s²** — łagodniejsze hamowanie przed wjazdem.
4. **`queueCap` po aktualnej prędkości** czołowego bolidu (dwa zatrzymane bolidy nie blokują się wzajemnie).
5. **Hint projekcji w pit lane** (`frame.project(x, y, rt.index)`) — prawdziwy bug fix: globalna
   projekcja przy wjeździe przycinała bolid do dalekiego fragmentu pętli.

Konflikt z cleanupem: patch pisano pod pre-cleanup `MathUtils.ts` → TS2305 (`seededRandom`).
Naprawione: eksport przywrócony. Wniosek procesowy: patche są gitignored (`*.patch`), więc zmiany
równoległych sesji są niewidoczne w `git status` — trzeba spisywać stan w `PROJECT_STATE.md`.

## 3. Przesłanki awarii i naprawa (ta sesja)

Po patchu 9: 5 testów przepadło (szczegóły `ANALYSIS_2.md` §3). Naprawy:

1. **Niezaarnowane testy** (physics, pit-lanes, tracks) — losowa forma → niestabilne asercje.
   Naprawa: `const TEST_SEED = 1` w każdym pliku testowym.
2. **Dwie przestarzałe asercje** — test hamowania używał literału `30` zamiast importowanego
   `PIT_ENTRY_DECEL`; test "powrót" kodował starą regurę (czekaj do `fastStopS`). Obie przepisane.
3. **Kontakty w pit lane (circuit-01/02: 4–6, Monza: 1)** — prawdziwy bug nowej reguły powrotu.
   `CAR_RADIUS = 1,6 m` (min. rozstaw 3,2 m) < 6 m przesunięcia pasa, więc kolizje dzieją się tylko
   w miejscu zbiegania pasów — czyli podczas bocznego zsunięcia wracającego bolidu z pasa roboczego
   na szybki (~15–20 m jazdy przy 22 m/s). Etap 9 pozwalał to zsunięcie zacząć tuż za własnym boksem,
   ale okna blokad nadal zakładały, że bolid stoi na linii roboczej. Dwa mechanizmy:
   - **Niewidoczny wjeżdżający**: bolid planujący postój 1–2 s przed wjazdem jest jeszcze na torze
     głównym (`inPit: false`) i nie blokuje powrotu; wjeżdża z ≤ 22 m/s i tyra się w zsunięcie.
     → `RETURN_ENTRY_CLEARANCE_M = 80`: wracający czeka, jeśli ktokolwiek planujący postój jest
     bliżej niż 80 m (skala toru głównego) od wjazdu.
   - **Zmiana pasa w trakcie zsunięcia (Monza)**: bolid na pasie szybkim dalej niż 14 m za wracającym
     mógł zmienić pas na roboczy w trakcie zsunięcia i dogonić go.
     → `RETURN_MERGE_BEHIND_M = 70` (≈ 22 m/s × ~3 s): tylne okno 70 m na **obu** pasach.

   Dowody: circuit-02 kontakty 6 → 2 (sama pierwsza łata) → 0 (obie); Monza 1 → 0; circuit-04 bez zmian.
   Kompromis: bolid po serwisie może poczekać za kolejką do 70 m zamiast wjeżdżać od razu — wszystkie
   wyścigi kończą się w limitach ticków testów.

## 4. Weryfikacja

- `npm test`: **113/113** (pit-lanes 12, f1-tracks 6, pit-tyres 25, race 14, tracks 9, physics 20,
  game/ai/season 27).
- `npm run typecheck`: czysto. `npm run build`: OK (dist odświeżony).

## 5. Otwarte (kolejność w planie naprawy, `ANALYSIS_2.md` §4)

- Krok 7 (opcjonalny): seed w UI (wyświetlanie, "replay tego wyścigu"), zapis ziarna na rundę sezonu.
- Lista słabości `ANALYSIS_2.md` §5: DNF/timeout (#1), mieszane scale `pitS`/`pitBoxS` (#2),
  god object `Game.ts` (#3) — dalej do roboty.