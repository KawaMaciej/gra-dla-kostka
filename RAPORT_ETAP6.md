# Raport ETAP 6 — drugi tor, wybór toru, testy, optymalizacja

Plan i podział na zadania: `PLAN_ETAP6.md`. Źródło wymagań: `projekt.md` §11, §12, §13, §14.

## Zrobione

### Wybór toru (zadanie A)
- Przełącznik torów w dolnym pasku (Aurora Ring / Meridian Loop), aktywny tor wyróżniony.
- `App.switchTrack` → `Game.dispose()` (zatrzymuje pętlę i zegar, odłącza render) → `loadTrack`
  (nowa geometria, nowy `TrackRenderer`, dopasowanie kamery, nowa `Game`). Nazwa toru aktualizuje się w pasku górnym.
- `ControlsPanel.resetTransport()`: po zmianie toru przyciski wracają do 1×, bez pauzy.
- Brak wycieków pętli: E2E przełącza tor 4 razy w obie strony i sprawdza, że zegar płynie w tempie czasu rzeczywistego w 1×.

### Testy torów i wyścigu (zadania B, C) — `scripts/tracks.test.ts` (9 testów)
- lista torów w `TrackSources.ts` (dwa różne identyfikatory),
- walidacja geometrii obu torów (`validateTrackGeometry`, brak błędów),
- pętla zamknięta, kierunek jazdy określony,
- styczne jednostkowe (|t| = 1 ± 1e-6),
- długość zgodna z sumą odcinków próbek (±0,5 %),
- granice (`bounds`) obejmują wszystkie próbki,
- 3 sektory, granice rosnące, pokrywają całą długość,
- linia pit lane odchodzi od toru o 8–20 m w części roboczej,
- wyścig na torze 2: 20 bolidów rusza, klasyfikacja zmienia się w czasie (150 s symulacji).
Wyścigi 12-okrążeniowe na obu torach są pokryte w `scripts/pit-tyres.test.ts` (ETAP 5).

### E2E (zadanie D) — `scripts/e2e-test.ts`
- start, pauza, restart, 8×, jak wcześniej,
- przełączanie torów: nazwa toru, 20 bolidów na liście, powrót na pierwszy tor,
- zegar po przełączeniach płynie w tempie czasu rzeczywistego (wykrycie zdublowanych pętli),
- brak błędów w konsoli (`pageerror`, `console.error`).

### Wydajność (zadanie E) — `scripts/perf.ts`, `npm run perf`
Pomiar 120 s czasu symulacji (14 400 tików), 20 bolidów, Node:

| Tor | Geometria (jednorazowo) | Tik: średnio | Tik: p95 | Tik: max |
|---|---|---|---|---|
| circuit-01 | 5,5 ms | 0,138 ms | 0,186 ms | 3,0 ms |
| circuit-02 | 1,8 ms | 0,126 ms | 0,147 ms | 0,8 ms |

Budżet przy 120 Hz to 8,3 ms na tik (w planie: 4 ms na p95). Jest zapas ponad 20×,
więc **Web Worker nie jest potrzebny w tym etapie**. Geometria toru liczona raz przy wczytaniu;
render korzysta z gotowych próbek (`TrackGeometry`), bez przeliczeń SVG w każdej klatce.
Pomiar jest w Node, bez renderu Canvas; w przeglądarce koszt renderu będzie dominował (nie mierzone).

### Wyniki testów
- `npx tsc --noEmit`: bez błędów.
- `npm test`: **83/83** (game 9, physics 18, race 14, ai 8, pit-tyres 25, tracks 9).
- `npx vite build`: OK.
- `npm run test:e2e`: OK.
- `npm run perf`: jw.

## Ograniczenia
- **Interfejs dopracowany tylko częściowo** (§9, §13 pkt 14): przełącznik torów, nazwa toru w pasku,
  linia pit lane widoczna na mapie. Brak legendy mapy (tor główny / pit lane / sektory) i pełnego
  przeglądu responsywności. To zadanie F z planu, odłożone.
- **Brak niezależnej recenzji** (zadanie G z planu) — nie uruchamiano agenta recenzenta.
- Przełączenie toru **resetuje wyścig** (nowa symulacja od startu). Zapis stanu między torami nie istnieje.
- Stan wyboru toru nie jest zapisywany między sesjami (brak `localStorage`).
- Wydajność mierzona tylko logika tików; nie mierzono kosztu renderu ani pracy w przeglądarce.
- Decyzje odłożone przez autora: wybór naprawy przez zespół (obecnie automatyczny próg 0,9),
  dwa pasy pit lane (obecnie jedna linia z kolejką).
