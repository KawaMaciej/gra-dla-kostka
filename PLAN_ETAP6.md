# Plan ETAPU 6 — drugi tor, wybór toru, UI, testy, optymalizacja

Źródło: `projekt.md` §14 (ETAP 6), §11 (wydajność), §12 (testy), §13 (kryteria demo).
Stan wyjściowy: `origin/main` = patch 5 (ETAP 5). Oba tory SVG już istnieją
(`circuit-01` Aurora Ring, `circuit-02` Meridian Loop) i mają linię pit lane,
ale aplikacja zawsze ładuje `TRACK_SVG_SOURCES[0]`.

## Zasady dla każdego agenta
- Pracuj na świeżym `origin/main`. Nie commituj i nie pushuj bez polecenia.
- Każda zmiana: `npx tsc --noEmit`, `npm test`, `npx vite build`, `npm run test:e2e`.
- Nie używaj animacji zamiast fizyki, nie teleportuj bolidów, nie zmieniaj klasyfikacji sztucznie.
- Uproszczenia opisz w raporcie, nie ukrywaj ich.
- Wynik: patch względem SHA bazowego + krótki raport (zrobione / ograniczenia / testy).

## Zadania i właściciele

### A — Wybór toru (UI + wiring)
Pliki: `src/App.ts`, `src/ui/ControlsPanel.ts`, `src/core/Game.ts`.
1. `Game.dispose()`: zatrzymuje `GameLoop` i zegar, odpina zdarzenia. (Dziś tylko `restart()` zatrzymuje pętlę.)
2. Przełącznik torów w pasku sterowania (przycisk na tor, aktywny wyróżniony).
3. `App.switchTrack(id)`: `dispose()` starej gry, `buildTrack`, nowy `TrackRenderer`,
   `fitBounds`, nowa `Game`, podpięcie `onFrame`, `start()`. Nazwa toru w pasku górnym.
4. Brak wycieków: po 10 przełączeniach liczba pętli rAF = 1 (sprawdzone testem).
Kryterium: §13 pkt 2 (wybór jednego z dwóch torów).

### B — Testy torów (§12)
Plik: `scripts/tracks.test.ts` (nowy).
- oba SVG: parser zwraca ścieżkę centralną, wykrywa zamkniętą pętlę,
- styczne znormalizowane (|t| = 1 ± 1e-6), długość zgodna z sumą segmentów (±0,5 %),
- granice toru (`bounds`) obejmują wszystkie próbki,
- sektory: 3 sektory, rosnące granice, sumują się do długości,
- linia pit lane: wjazd < wyjście, box w zakresie linii, odległość od toru 8–20 m.

### C — Testy wyścigu na obu torach (§12)
Plik: `scripts/race.test.ts` lub `scripts/tracks.test.ts` (rozszerzenie).
- 20 bolidów startuje, każdy się porusza,
- klasyfikacja zmienia się z dystansem (min. jedna zmiana pozycji w pierwszych okrążeniach),
- okrążenia naliczane poprawnie, wyścig kończy się po 12 okrążeniach (oba tory).
Uwaga: pełny wyścig to kilka–kilkanaście sekund CPU; trzymaj jeden run na tor (cache).

### D — E2E (przeglądarka)
Plik: `scripts/e2e-test.ts`.
- start na torze 1, przełączenie na tor 2, 20 bolidów na mapie, nazwa toru w pasku,
- brak błędów w konsoli,
- po przełączeniu symulacja płynie (licznik czasu rośnie).

### E — Optymalizacja i pomiar (§11)
Plik: `scripts/perf.ts` (nowy, poza `npm test`, uruchamiany `npm run perf`).
- średni i p95 czas jednego tiku fizyki dla 20 bolidów na każdym torze (Node),
- czas budowy geometrii toru (jednorazowo) — poza pętlą,
- sprawdzenie, że render nie przelicza geometrii SVG (tylko `geometry` z pamięci).
- Decyzja o Web Workerze: dopiero jeśli p95 > 4 ms (budżet przy 120 Hz). Na razie raport, bez workera.

### F — Dopracowanie interfejsu (§9, §13)
Pliki: `src/ui/*`, `src/styles.css`.
- czytelna mapa: legenda (tor główny, linia pit lane, sektory),
- panel kierowcy bez obcięć przy długich nazwach,
- wyświetlanie stanu symulacji (pauza / prędkość) w pasku górnym.
Kryterium: §13 pkt 14 (mapa czytelna).

### G — Recenzja (agent niezależny)
Nie zna wniosków autorów. Dostaje: diff paczki + listę kryteriów §13.
Zwraca tylko zweryfikowane problemy (plik, linia, scenariusz). Autorzy poprawiają.

## Kolejność i zależności
1. A (wiring toru) — pierwsze, bo D i F zależą od przełącznika.
2. B i C — równolegle z A (niezależne od UI).
3. D po A.
4. E równolegle z F.
5. G na końcu, na gotowym diffie.

## Kryteria ukończenia ETAPU 6
- §13 pkt 1, 2, 3, 14, 16 spełnione na obu torach (ręczny zrzut ekranu + E2E),
- `npm test`, `npm run test:e2e`, `npm run perf` bez błędów,
- raport `RAPORT_ETAP6.md` z listą ograniczeń (w tym decyzja o Workerze),
- patch względem `origin/main`, zweryfikowany na czystym klonie.

## Poza zakresem ETAPU 6 (świadomie odłożone)
- wybór naprawy przez zespół, dwa pasy pit lane (czekają na decyzję autora),
- Web Worker (tylko jeśli pomiar wskaże potrzebę),
- zapis wyniku wyścigu, wybór kierowcy do sterowania.
