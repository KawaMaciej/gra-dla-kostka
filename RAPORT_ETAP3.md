# Raport ETAPU 3 — system wyścigu

Zakres wg `projekt.md` §7 (system wyścigu), §12 (testy wyścigu) i §14 (ETAP 3).

## Co zostało zrobione

### Moduły (`src/race/`)

- **`Timing.ts`** — rozpoznaje przekroczenie linii start/meta, wejście w sektor
  oraz najlepsze czasy. Nie zna magistrali zdarzeń: zwraca listę `TimingEvent`,
  którą publikuje `Game`.
  - Pierwsze przecięcie linii z pola startowego rozpoczyna okrążenie 1 i **nie jest
    okrążeniem** (nie generuje zdarzenia `lapCompleted`).
  - Okrążenie = suma czasów sektorów 0, 1, 2 (test sprawdza to z dokładnością 1e-9 na danych
    syntetycznych i 1e-6 w pełnym wyścigu).
  - Każdy zamknięty sektor i każde okrążenie ma flagi `personalBest` (najlepszy czas kierowcy)
    i `raceBest` (rekord wyścigu, fioletowy).
- **`Classification.ts`** — czysta funkcja `classify` / `assignPositions`.
  Kolejność: bolidy na mecie (więcej okrążeń, wcześniejszy czas mety) → bolidy w jeździe
  (większy `totalDistance`) → wycofane. Pozycje wynikają wyłącznie z dystansu, nigdy z numeru kierowcy.

### Zmiany w stanie (`src/core/GameState.ts`)

- `CarState.bestSectorTimes: number[]` — najlepsze czasy kierowcy w każdym sektorze.
- `RaceState.records: RaceRecords` — `fastestLap` i `fastestSectors` z identyfikatorem kierowcy.
- `makeCarState` i `makeRaceState` przyjmują liczbę sektorów z geometrii toru.

### Zmiany w orkiestratorze (`src/core/Game.ts`)

- `Game` nie liczy już timingu sam: przecięcie linii i granice sektorów przekazuje do `Timing`,
  a po zaliczeniu okrążenia decyduje o mecie lub o przeliczeniu profilu prędkości.
- Moment przecięcia linii i granicy sektora jest interpolowany z dystansu za linią
  (`simTime − dystans / prędkość`), a nie brany z czasu ticku (błąd do ~8 ms).
- Klasyfikacja przeniesiona do `assignPositions`.
- `EventBus`: `lapCompleted` i `sectorCompleted` mają pola `personalBest` i `raceBest`.

### Naprawione błędy timingu (z ETAP 1/2)

1. **Pierwsze okrążenie zawierało dojazd z pola startowego** — przy pierwszym przecięciu linii
   nie ustawiano `lapStartTime` ani `sectorStartTime`. Po poprawce okrążenie 1 na circuit-01
   trwa 51,2–53,6 s; wcześniej zawierało też czas dojazdu z pola startowego.
2. **`currentLapTime` biegł przed startem** — przed pierwszym przecięciem linii pokazywał czas
   od startu wyścigu. Teraz wynosi 0.
3. **Brak najlepszych czasów sektorów i rekordów** — wcześniej były tylko zapisywane czasy
   ostatniego okrążenia.

### Testy (`scripts/race.test.ts`, dodany do `npm test`)

Część jednostkowa (syntetyczne dane):
- pierwsze przecięcie linii nie liczy okrążenia,
- czas okrążenia = suma sektorów,
- najlepszy czas osobisty i rekord wyścigu są rozróżniane,
- rekordy sektorów wskazują właściwego kierowcę,
- granice sektorów nie działają przed pierwszym przecięciem linii,
- klasyfikacja: meta > jazda > wycofani,
- klasyfikacja w trakcie wyścigu zmienia się wraz z dystansem.

Część integracyjna (pełny wyścig 20 bolidów, 12 okrążeń, circuit-01, jeden przebieg
współdzielony przez testy):
- 20 bolidów startuje i każdy przejeżdża > 1 km,
- pozycje są permutacją 1..20 zgodną z dystansem,
- klasyfikacja zmienia się w trakcie wyścigu (ponad 10 różnych ułożeń próbkowanych co 1 s),
- liczba zdarzeń `lapCompleted` każdego kierowcy = jego `lapsCompleted`; zwycięzca kończy 12 okrążeń,
- okrążenie 1 mierzone od linii (40–80 s),
- sektory po kolei 0, 1, 2; suma sektorów = czas okrążenia,
- rekordy wyścigu = minima czasów kierowców.

Wynik: `npm test` — **41/41**. `tsc --noEmit` bez błędów. `vite build` OK. `npm run test:e2e` — **E2E OK**.

## Wyniki pełnego wyścigu (12 okrążeń, bez ingerencji)

| Tor | Okrążenie 1 (min–max) | Najszybsze okrążenie | Czas zwycięzcy |
|---|---|---|---|
| circuit-01 | 51,17–53,60 s | 51,17 s (drv-cri-02) | 637,10 s |
| circuit-02 | nie mierzono osobno (najlepsze okrążenia top 3: 61,24 / 61,59 / 61,63 s) | 61,24 s | 746,81 s |

Rekordy sektorów circuit-01: S1 13,685 s, S2 18,440 s, S3 18,950 s.

## Ograniczenia

- **Panel kierowcy pokazuje sektory ostatnio ukończonego okrążenia** (blok SEKTORY: fiolet = rekord
  wyścigu, zieleń = najlepszy osobisty). Tabela klasyfikacji nie pokazuje sektorów.
- **Brak luk czasowych** między bolidami na tabeli (klasyfikacja jest, odstępów czasowych nie liczymy).
- **Brak kolizji i wyprzedzania** — pojawią się w ETAPIE 4. Bolidy mogą nakładać się na prostych.
- Czas mety liczony z interpolacji dystansu za linią; przy 120 Hz błąd jest rzędu milisekund.
- Opony, paliwo i stan techniczny nadal zmieniają się zgodnie z ETAPEM 2 (pełne zużycie
  i pit stopy — ETAP 5).

## Pliki

- Nowe: `src/race/Timing.ts`, `src/race/Classification.ts`, `scripts/race.test.ts`, `RAPORT_ETAP3.md`.
- Zmienione: `src/core/Game.ts`, `src/core/GameState.ts`, `src/core/EventBus.ts`,
  `package.json` (dodany `scripts/race.test.ts` do `npm test`), `PROJECT_STATE.md` (sekcja 13).
