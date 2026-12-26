# Raport ETAP 7-a — dwa pasy pit lane (D2) i sezon

Baza: origin/main `555069a` (patch 6). Zakres ustalony z autorem: D2 (układ dwupasowy) oraz
możliwość rozegrania sezonu: wyścigi w kolejności, punkty po każdym wyścigu, tabela na leaderboardzie.
Bez nowych torów.

## 1. Pit lane: pas szybki i pas roboczy (D2 — wariant b)

- Pas szybki: dotychczasowa linia pit lane z SVG. Jadą nią bolidy przejeżdżające oraz te, które
  wyprzedzają zatrzymany bolid.
- Pas roboczy: ta sama linia przesunięta o 6 m w stronę boksów (20 m od toru). Stoją tu bolidy
  w boksach i tu wykonywany jest serwis.
- Przesunięcie narasta i opada płynnie (25 m) poza strefą boksów (±80 m). Na wjeździe i wyjściu oba
  pasy się pokrywają, więc zmiana pasa nie powoduje skoku bolidu.
- Reguły (`src/race/PitStops.ts`, `src/race/PitLanes.ts`):
  - przejście na pas roboczy dozwolone w strefie narastania i przed własnym boksem,
  - przejście tylko, gdy pas roboczy jest wolny między bolidem a jego boksem,
  - gdy pas jest zajęty, bolid wyprzedza zatrzymany bolid pasem szybkim i wraca na pas roboczy za nim,
  - kolejka (odstęp 14 m) obowiązuje tylko bolidy na tym samym pasie; od końca strefy boksów pasy się łączą
    i wszystkie bolidy jadą jedną linią (brak kolizji przy wyjeździe).
- Fizyka: `PhysicsEngine.setPitLane` przełącza ramkę (bez teleportu); profil prędkości pozostaje
  indeksowo zgodny, bo oba pasy mają tę samą liczbę punktów.
- Wynik diagnostyczny (oba tory, 20 bolidów): wszyscy wjeżdżają na pas roboczy, 20/20 postojów,
  wszyscy kończą, 0 kontaktów w pit lane, brak NaN.

Ograniczenie: jeśli bolid nie zdąży przejść na pas roboczy przed własnym boksem, zatrzyma się na pasie
szybkim. Taki przypadek nie wystąpił w testowych wyścigach; test go nie wymusza.

## 2. Sezon

- `src/season/Season.ts` (czysty moduł):
  - kalendarz: 4 rundy, tory naprzemiennie (`SEASON_CALENDAR = [0, 1, 0, 1]`),
  - punktacja F1 top 10: 25, 18, 15, 12, 10, 8, 6, 4, 2, 1; bolid wycofany nie dostaje punktów,
  - tabela: punkty, potem zwycięstwa, potem najlepsze miejsce, potem identyfikator.
- `Game` emituje `raceFinished` z kolejnością na mecie (`finishOrder()`), raz na wyścig.
- `App`: start sezonu, zapis wyniku po mecie, „NASTĘPNA RUNDA”, „NOWY SEZON”. Tory są zablokowane
  w trakcie sezonu (kalendarz wyznacza tor). RESTART po zapisaniu rundy jest zablokowany,
  żeby nie zapisać jej dwa razy.
- Leaderboard ma dwie zakładki: WYŚCIG (klasyfikacja wyścigu) i SEZON (status, przycisk, wynik ostatniej
  rundy, tabela punktowa). Zakładka SEZON to interpretacja słowa „przegródka” z prośby.

Decyzja do potwierdzenia: liczba rund (4) i kolejność torów są przyjęte na sztywno w `SEASON_CALENDAR`.

## 3. Testy

- `npm test`: 103 testy (game 9, physics 18, race 14, ai 8, pit-tyres 25, tracks 9, pit-lanes 11, season 9).
- Zmieniona granica w `pit-tyres` (odsunięcie boczne w pit lane z 20 do 22 m): pas roboczy leży na 20 m,
  a bolid może lekko przekroczyć oś pasa (zmierzone 20,7 m).
- `npm run test:e2e`: dodano sprawdzenie zakładki SEZON (status „Brak sezonu” → „Runda 1/4 … w toku”,
  tory zablokowane) i legendy z pasem roboczym.
- Nie sprawdzono w przeglądarce pełnego sezonu (4 wyścigi po ok. 700–800 s symulacji każdy). Przejścia
  „następna runda” i „nowy sezon” działają na poziomie logiki (testy `Season`), a w przeglądarce
  sprawdzony jest start sezonu i stan w trakcie rundy.

## 4. Pliki

- nowe: `src/race/PitLanes.ts`, `src/season/Season.ts`, `scripts/pit-lanes.test.ts`, `scripts/season.test.ts`
- zmienione: `src/race/PitStops.ts`, `src/physics/PhysicsEngine.ts`, `src/core/Game.ts`, `src/core/GameState.ts`,
  `src/core/EventBus.ts`, `src/tracks/TrackBuilder.ts`, `src/tracks/TrackGeometry.ts`,
  `src/rendering/TrackRenderer.ts`, `src/ui/Leaderboard.ts`, `src/ui/ControlsPanel.ts`, `src/ui/MapLegend.ts`,
  `src/App.ts`, `src/styles.css`, `scripts/pit-tyres.test.ts`, `scripts/e2e-test.ts`, `package.json`,
  `DECYZJE.md`, `PROJECT_STATE.md`.
