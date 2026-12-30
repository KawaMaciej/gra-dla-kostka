# F1 MANAGER 2D — PLIK WIEDZI PROJEKTU (steering dla agenta)

> Ten plik jest kontynuacją `projekt.md` (specyfikacja pełna jest w `projekt.md`).
> `projekt.md` = specyfikacja docelowa. Ten plik = stan realizacji + graf projektu +
> lista napraw i plan dalszych prac. Agent kontynuujący czyta OBIE pliki.

---

## 1. CZYM JEST PROJEKT

Grywalne demo gry menedżerskiej F1 w przeglądarce:
- symulacja wyścigu 2D (20 bolidów = kolorowe kropki z numerem),
- tor z SVG → `TrackGeometry` (próbki, styczne, krzywizna, sektory, granice),
- Canvas 2D, ciemny motyw motorsportowy,
- docelowo: fizyka (bicycle model) w Web Workerze, IndexedDB, AI kierowców.

Stack: **TypeScript + Vite + Canvas 2D + SVG** (bez Three.js/Unity/WebGL).
Playwright jest w `devDependencies` (testy E2E: `scripts/e2e-test.ts`).

---

## 2. STRUKTURA PROJEKTU (stan faktyczny)

```
projekt.md            # specyfikacja (14 rozdziałów)
PROJECT_STATE.md      # ten plik
index.html            # <div id="app"> + main.ts
vite.config.ts        # port 5173, host true
package.json          # dev/build/preview/typecheck
scripts/
  *.test.ts           # testy node:test (npm test)
  e2e-test.ts         # playwright: canvas/leaderboard/HUD/screenshot
src/
  main.ts             # new App()
  App.ts              # ORKIESTRATOR: layout, canvas 1200x700, pętla rAF,
  styles.css            #   HUD/leaderboard/driverPanel/controls, loadTrack (circuit-01)
  core/               # Game, GameLoop, GameState, EventBus, SimulationClock
  tracks/
    Track.ts            # interface Track (id, length, laps, geometry)
    TrackSources.ts     # import ?raw obu SVG
    TrackData.ts        # buildTrack(source) → { track, validation }
    TrackLoader.ts      # parseSvg, parsePathData, flattenPath  ⚠ TU BYŁ BŁĄD A
    TrackBuilder.ts     # buildTrackGeometry: flatten → styczne/krzywizna →
                        #   sektory, timing, startLine, limits, bounds
    TrackGeometry.ts    # typy: TrackPoint, Sector, TimingPoint, Limits, Geometry
    TrackValidator.ts   # validateTrackGeometry (errors/warnings)
    svg/
      circuit-01.svg    # "Aurora Ring" (power) — 12 komend, 6×A
      circuit-02.svg    # "Meridian Loop" (technical) — 22 komend, 16×A
  drivers/
    Driver.ts           # interface Driver
    DriverAttributes.ts # 9 atrybutów + normalizeAttributes
  teams/
    Team.ts             # interface Team
    CarSpecification.ts # DEFAULT_CAR_SPEC + sanitizeCarSpec
  data/
    drivers.ts          # 20 kierowców (10 zespołów × 2)
    teams.ts            # 10 zespołów z kolorami i spec bolidu
  rendering/
    TrackRenderer.ts    # render toru + kropek; scale/offset WCIĄŻ = 1, 0, 0 ⚠
  ui/
    AppLayout.ts        # grid: top/left/center/right/bottom
    RaceHUD.ts          # sesja, tor, pogoda, lap, zegar
    Leaderboard.ts      # ⚠ BUG: team.textContent = entry.team.constructor
    DriverPanel.ts      # prędkość, opony, paliwo, tech
    ControlsPanel.ts    # pauza/wznów/1x2x4x8x/restart
  physics/              # ✅ ETAP 2 — model rowerowy, opony, aero, sterowanie, linia
  race/                 # ✅ ETAP 3 — Timing (okrążenia, sektory, rekordy), Classification (z dystansu)
  utils/
    Vector2.ts          # lekka klasa fluent
    MathUtils.ts        # clamp/lerp/seededRandom/formatClock...
    Units.ts            # konwersje m/s ↔ km/h
```

### Graf zależności (strzałki = importuje)

```
main.ts → App.ts
App.ts → tracks/TrackData.ts → tracks/TrackBuilder.ts → tracks/TrackLoader.ts
App.ts → tracks/TrackSources.ts → tracks/svg/*.svg (?raw)
App.ts → rendering/TrackRenderer.ts → tracks/TrackGeometry.ts
App.ts → ui/{AppLayout,RaceHUD,Leaderboard,DriverPanel,ControlsPanel}
App.ts → data/{drivers,teams}.ts → drivers/Driver.ts, teams/Team.ts
TrackBuilder.ts → TrackLoader.ts (parseSvg, parsePathData, flattenPath)
TrackData.ts → TrackValidator.ts
```

---

## 3. CO JEST ZROBIONE (fakty, nie deklaracje)

### ETAP 1 — stan wyjściowy
- [x] Konfiguracja Vite + TS, struktura katalogów, ciemny motyw CSS.
- [x] Parser SVG (`parseSvg`) + `parsePathData` + `flattenPath` (M/L/H/V/C/Q/Z).
- [x] `buildTrackGeometry` — próbki, styczne, krzywizna, sektory, startLine,
      limits, bounds; walidator; 2 tory SVG (power + technical).
- [x] UI: HUD, leaderboard, driver panel, controls; canvas 1200×700.
- [x] Struktury danych: 20 kierowców, 10 zespołów, `CarSpecification`.
- [x] Testy E2E playwright (`scripts/e2e-test.ts`) — istnieją, wymagają
      uruchomienia `vite` + `npx tsx scripts/e2e-test.ts`.

### NAPRAWA PARSER A (zrealizowana w sesji 1) ✅
**Plik:** `src/tracks/TrackLoader.ts`

Grupowanie `A/a` na 7-paki + regex liczb w `parsePathData`.

### NAPRAWA FLATTENPATH A (zrealizowana w sesji 2) ✅
**Plik:** `src/tracks/TrackLoader.ts`

Implementacja `case 'A'/'a'` w `flattenPath`:
- endpoint → center-parametrization (SVG spec F.6.5),
- korekta rx/ry gdy za małe (F.6.6.3),
- obsługa `largeArc`/`sweep`,
- warianty relative (`a`),
- `rx=0` lub `ry=0` → linia prosta,
- 24 segmenty na łuk,
- `rx`/`ry` mnożone przez `unitsPerPixel` (jak x, y), flagi logiczne odczytane z `cmd.args` (bez skalowania).
- pomocnicza funkcja modułowa `vectorAngle`.

### AUTO-SCALE RENDERERA (sesja 2) ✅
**Plik:** `src/App.ts`

`computeAutoTransform(bounds, canvasW, canvasH)` — wylicza `scale = min(availW/bounds.width, availH/bounds.height)` z marginesem 40 px i centruje tor w canvasie.

### POZYCJE STARTOWE BOLIDÓW (sesja 2) ✅
**Plik:** `src/App.ts`

`buildCars()` ustawia 20 bolidów na siatce startowej: 2 kolumny, 10 m odstęp wzdłuż toru, ±4 m boczny offset za linią startu (cofnięcie o `-(row+1) × 10 m`).

---

## 4. CO ZOSTAŁO DO ZROBIENIA (kolejność w ETAPIE 1)

### 🔴 Priorytet krytyczny
Wszystkie pozycje krytyczne ETAPU 1 zostały zrealizowane.

### 🟡 Priorytet ważny
3. ~~Pozycje startowe bolidów~~ ✅ zrobione w sesji 2.
4. **Moduły `core/`** — `Game.ts`, `GameLoop.ts`, `GameState.ts`,
   `EventBus.ts`, `SimulationClock.ts` (pętla rAF jest dziś w `App.ts`).
5. **`CarRenderer.ts` + `Camera.ts`** — wydzielenie renderu kropek z
   `TrackRenderer` oraz transformacji world↔screen.
6. **Testy E2E** — uruchomić `scripts/e2e-test.ts` (playwright), zatwierdzić.

### 🐞 Bugi znane (do naprawy po drodze)
- `ui/Leaderboard.ts`: `team.textContent = entry.team.constructor` —
  `constructor` to funkcja globalna JS! Powinno być `entry.team.constructor`
  jako pole `Team.constructor`… **UWAGA**: `Team` ma pole `constructor: string`
  (np. `AUR`), ale `entry.team.constructor` w JS to domyślny `Object.constructor`
  unless pole jest wprost na obiekcie — w praktyce `TEAMS` ma je, więc
  `entry.team.constructor` zwraca string `AUR` ✅ (działa), ALE mylić się
  może z `constructor` jako nazwą pola — zostawić lub zweryfikować.
- `TrackBuilder.computeSectors` — sektory dzielą tor na 3 równe części
  dystansu (OK dla demo, ale etapy F1 mają równe czasowo-sektorowe; zostawić).
- `flattenPath` case `M/m`: relative `m` dodaje `a[0]` do `cx` — poprawnie,
  ale po `M` bez pary argumentów (rzadkie) może push-ować duble.

---

## 5. MAPA DRÓG (pliki → odpowiedzialność → status)

| Plik | Odpowiedzialność | Status |
|---|---|---|
| `src/tracks/TrackLoader.ts` | parseSvg, parsePathData, **flattenPath** | ✅ |
| `src/tracks/TrackBuilder.ts` | geometry budowy | ✅ |
| `src/tracks/TrackData.ts` | buildTrack | ✅ |
| `src/tracks/TrackValidator.ts` | walidacja | ✅ |
| `src/rendering/TrackRenderer.ts` | render toru | ✅ renderTrackOnly() |
| `src/rendering/Camera.ts` | world↔screen, fitBounds | ✅ sesja 3 |
| `src/rendering/CarRenderer.ts` | kropki + interpolacja + hit-test | ✅ sesja 3 |
| `src/App.ts` | orkiestrator UI | ✅ sesja 3 |
| `src/core/EventBus.ts` | typowany bus zdarzeń | ✅ sesja 3 |
| `src/core/SimulationClock.ts` | fixed-step 120 Hz | ✅ sesja 3 |
| `src/core/GameState.ts` | RaceState, CarState | ✅ sesja 3 |
| `src/core/GameLoop.ts` | rAF pętla | ✅ sesja 3 |
| `src/core/Game.ts` | kinematyka + timing + klasyfikacja | ✅ ETAP 1 |
| `src/ui/*.ts` | 5 paneli | ✅ |
| `src/data/*.ts` | 20 drv, 10 team | ✅ |
| `src/drivers/`, `src/teams/` | typy + spec | ✅ |
| `src/utils/*.ts` | Vector2, MathUtils, Units | ✅ |
| `src/physics/` | fizyka: VehicleDynamics, TireModel, Aerodynamics, SpeedProfile, DriverController, TrackFrame, PhysicsEngine | ✅ ETAP 2 |
| `src/race/` | Timing.ts (linia, sektory, rekordy), Classification.ts (pozycje) | ✅ ETAP 3 |

---

## 6. PLAN DALSZNYCH ETAPÓW (wg projekt.md)

- **ETAP 1**: ✅ naprawa A, auto-scale, pozycje startowe, core/,
  CarRenderer/Camera, testy E2E.
- **ETAP 2** (✅ zrobione, sesja 6): `physics/` — model rowerowy, opony,
  aerodynamika, profil prędkości i hamowanie, jazda po szerokości toru.
  Brak: CollisionSystem (ETAP 4), pełna skrzynia biegów.
- **ETAP 3** (✅ zrobione, sesja 7): `race/` — klasyfikacja z dystansu, okrążenia,
  sektory, najlepsze czasy osobiste i rekordy wyścigu. Brak: wyświetlania sektorów w UI.
- **ETAP 4** (✅ zrobione, sesja 8): `physics/DriverAI.ts`, `physics/CollisionSystem.ts` —
  wybór linii, regulator odstępu, wyprzedzanie/obrona, kolizje, banda toru.
- **ETAP 5**: opony (SOFT/MED/HARD), temperatura, paliwo, uszkodzenia, pit stop.
- **ETAP 6**: drugi tor w UI, wybór toru, testy, optymalizacja.

---

## 7. JAK URUCHOMIĆ / WERYFIKOWAĆ

```powershell
npm install            # raz
npm run dev            # http://127.0.0.1:5173
npm run typecheck      # tsc --noEmit
npm run build          # tsc + vite build
npx tsx scripts/e2e-test.ts   # E2E (vite musi działać!)
node scripts/check-svg.mjs    # debug tokenów d=""
node scripts/check-svg2.mjs   # debug svg-path-parser
```

**Testy po naprawie A (do wykonania):**
1. `node scripts/check-svg2.mjs` — pary 7-argumentowe `A` (rx,ry,rot,large,sweep,x,y).
2. Zbudować geometrię obu torów i sprawdzić:
   - `geometry.length` — Aurora Ring: długość powiększy się o łuki
     (poprzednio łuki pomijane, tor „schodzony" po prostych),
   - `closed` pętla (pierwszy ≈ ostatni punkt),
   - walidator bez `errors`.
3. E2E: canvas + 20 wierszy leaderboard + screenshot.

---

## 8. ZASADY PRACY (z projekt.md §15 + ustalenia sesji)

- Nie deklarować funkcji gotowych bez testu.
- Fizyka w SI (metry, sekundy, kg, N, m/s); piksele tylko w renderze.
- Pozycje/kolejność z realnego dystansu, nie ze sztucznego numeru.
- Bez fetchowania z internetu — **wszystko lokalnie** (paczka `svg-path-parser`
  jest w node_modules i może posłużyć jako referencja algorytmu łuku).
- Po każdym etapie: uruchomić, sprawdzić błędy, testy, poprawić.
- Raport po etapie: zaimplementowane / ograniczenia / testy.

---

## 9. HISTORIA ZMIAN (session log)

| Sesja | Zmiana | Plik |
|---|---|---|
| 1 | Grupowanie `A/a` na 7-paki + regex liczb | `src/tracks/TrackLoader.ts` |
| 2 | `flattenPath` case `A`/`a` — center-parameterization SVG F.6.5, 24 segmenty | `src/tracks/TrackLoader.ts` |
| 2 | `computeAutoTransform` — auto scale+offset z `geometry.bounds`, margin 40px | `src/App.ts` |
| 2 | `buildCars` — pozycje startowe na siatce (2 kolumny, 10 m odstęp, offset boczny 4 m) | `src/App.ts` |
| 2 | Import `TrackPoint` + helper `sampleAtDistance` | `src/App.ts` |
| 3 | `EventBus<Events>` — typowany bus zdarzeń + `GameEvents` | `src/core/EventBus.ts` |
| 3 | `SimulationClock` — fixed-step 120 Hz, speed, pause, interpolationAlpha | `src/core/SimulationClock.ts` |
| 3 | `GameState` — `RaceState`, `CarState`, `makeCarState`, `makeRaceState` | `src/core/GameState.ts` |
| 3 | `GameLoop` — rAF + SimulationClock, onTick/onFrame | `src/core/GameLoop.ts` |
| 3 | `Game` — orkiestrator ETAP 1: kinematyka, timing, klasyfikacja, EventBus | `src/core/Game.ts` |
| 3 | `Camera` — world↔screen, fitBounds | `src/rendering/Camera.ts` |
| 3 | `CarRenderer` — interpolacja, glow, hit-test | `src/rendering/CarRenderer.ts` |
| 3 | `TrackRenderer.renderTrackOnly()` | `src/rendering/TrackRenderer.ts` |
| 3 | Refaktor `App.ts` — podpięty pod Game, Camera, CarRenderer, klik bolidu | `src/App.ts` |
| 4 | Pełny redesign CSS — grid layout, DPR canvas, czytelne panele | `src/styles.css` |
| 4 | `App.ts` — ResizeObserver, dynamiczny canvas, DPR ctx.setTransform | `src/App.ts` |
| 4 | `TrackRenderer` — min grubości linii, save/restore przy clearRect, label S/F | `src/rendering/TrackRenderer.ts` |
| 4 | `CarRenderer` — shadowBlur glow, stały rozmiar px niezależny od skali | `src/rendering/CarRenderer.ts` |
| 4 | `DriverPanel` — pełny redesign: paski, kolory temp/wear/fuel/tech | `src/ui/DriverPanel.ts` |
| 4 | `Leaderboard` — patch DOM (bez rebuild), dot koloru, selected highlight | `src/ui/Leaderboard.ts` |
| 4 | `RaceHUD` — separatory, poprawny track.name | `src/ui/RaceHUD.ts` |
| 4 | `ControlsPanel` — przełącznik pauzy, aktywne tempo (klasa .active) | `src/ui/ControlsPanel.ts` |

---

## 10. CHECKLISTA AGENTA KONTINUJĄCEGO

```
[x] 1. flattenPath: case 'A'/'a' — center-parameterization + aplanowanie łuku ✅
[x] 2. Weryfikacja rx/ry × unitsPerPixel vs x,y × unitsPerPixel ✅
[x] 3. TrackRenderer: auto scale+offset z geometry.bounds ✅ (computeAutoTransform w App.ts)
[x] 4. App.buildCars: pozycje startowe (grid za startLine) ✅
[x] 5. core/: Game, GameLoop, GameState, EventBus, SimulationClock ✅
[x] 6. CarRenderer.ts + Camera.ts ✅
[x] 7. E2E playwright: uruchomienie + zatwierdzenie ✅
[x] 8. Raport ETAPU 1 ✅ (RAPORT_ETAP1.md)
```

## 11. SESJA 5 (24.12.2026) — ETAP 1 ZAMKNIĘTY

Szczegóły i ograniczenia: `RAPORT_ETAP1.md`. Testy: `npm test`, `npm run test:e2e`.
Sekcje 2–6 powyżej opisują miejscami stan historyczny. Następny krok: ETAP 3 (race/).

---

## 12. SESJA 6 (25.12.2026) — ETAP 2 (fizyka) ZAMKNIĘTY

Szczegóły i ograniczenia: `RAPORT_ETAP2.md`. Testy: `npm test` (27 testów),
`npm run test:e2e`.

Zrobione:
- `src/physics/`: stałe SI, aerodynamika (opór, docisk, napęd z mocy i momentu),
  opony (przyczepność zależna od temperatury i zużycia, nasycenie siły bocznej,
  koło tarcia), model rowerowy `VehicleDynamics`, profil prędkości z przebiegami
  wstecznym i w przód, `TrackFrame` (rzut na tor, s/d), sterowanie kierowcy
  (feedforward + Stanley + hamowanie wyprzedzające), `PhysicsEngine`.
- `Game.tickCar` używa fizyki; `CarState` ma stan dynamiki (`vehicle`, `offTrack`,
  `throttle`, `brake`). Kinematyka ETAP 1 usunięta.
- Jazda po szerokości toru: linia wyścigowa na zewnątrz zakrętów, indywidualne
  przesunięcie kierowcy (`laneBias`); w UI wskaźnik kierunku na bolidzie i panel
  z pozycją boczną i przyspieszeniem bocznym.
- Naprawa geometrii torów: oba SVG miały kąty 90° na połączeniach prostych z łukami
  (fizyka ich nie przejedzie). Tory wygenerowane ze stycznością ciągłą; test
  `styczność` pilnuje tego.
- Naprawa błędu w starym `tickCar`: nie ma już przesuwania po torze; `lateralOffset`
  to wynik sił (rzut na oś toru).

Znane ograniczenia (do ETAP 4/5): brak kolizji między bolidami (nakładają się),
brak wyprzedzania, jedna przekładnia o stałym przełożeniu, opony jako jedna para osi,
kierowca wykorzystuje 60–70 % przyczepności w zakręcie (zapas na uproszczony model opony).

---
## 13. SESJA 7 (25.12.2026) — ETAP 3 (wyścig) ZAMKNIĘTY

Szczegóły: `RAPORT_ETAP3.md`. Testy: `npm test` (41 testów), `npm run test:e2e`.

Zrobione:
- `src/race/Timing.ts`: przecięcie linii start/meta (pierwsze przecięcie z pola
  startowego rozpoczyna okrążenie 1 i nie jest okrążeniem), wejście w sektor,
  czasy osobiste i rekordy wyścigu (`RaceRecords`: najszybsze okrążenie i sektory).
- `src/race/Classification.ts`: meta (liczba okrążeń, czas mety) > jazda (dystans) >
  wycofani. Pozycje wyłącznie z dystansu.
- `Game` jest orkiestratorem: publikuje zdarzenia z `Timing`, nie liczy już timingu sam.
- Naprawione błędy timingu ETAP 1/2: czas okrążenia 1 zawierał dojazd z pola
  startowego; granice sektorów liczone z czasu ticku zamiast z momentu przecięcia;
  `currentLapTime` biegł przed startem.
- `CarState.bestSectorTimes`, `RaceState.records`; zdarzenia `lapCompleted` i
  `sectorCompleted` mają pola `personalBest` i `raceBest`.

Panel kierowcy: blok SEKTORY (fiolet = rekord wyścigu, zieleń = najlepszy osobisty).
Znane ograniczenia:
brak luk czasowych między bolidami; brak kolizji i wyprzedzania (ETAP 4).

---
## 14. SESJA 8 — ETAP 4 (AI, kolizje) — ZROBIONE, POPRAWKI STABILNOŚCI

Szczegóły: `RAPORT_ETAP4.md`. Testy: `npm test` (49 testów), `npm run test:e2e`.

Zrobione:
- Naprawione: krzyżujące się linie na starcie (`laneBiasFor` zależny od strony),
  regulator odstępu (`FOLLOW_*`), wybór wolnej strony przy wyprzedzaniu (`roomOnSide`
  z uwzględnieniem bolidów obok), odwrócony znak tarcia w `CollisionSystem`,
  ograniczenie impulsu (`COLLISION_MAX_DV`), kontakty liczone na początku (nie co tik).
- Banda toru (`PhysicsEngine.applyBarrier`): bolid nie wyjeżdża poza asfalt. Świadome
  uproszczenie; wypadnięcie z toru nie jest już możliwe.
- Pełny wyścig na obu torach kończy się bez NaN, 20/20 na mecie, 0 bolidów poza torem.

Znane ograniczenia: kolizje przybliżone (dyski, bez uszkodzeń), banda zamiast wypadnięcia.

---
## 15. SESJA 9 — ETAP 5 (opony, paliwo, uszkodzenia, pit stopy na fizycznej linii pit lane) — ZROBIONE

Szczegóły: `RAPORT_ETAP5.md`. Testy: `npm test` (74 testy), `npm run test:e2e`.

Zrobione:
- `physics/Tyres.ts`: mieszanki SOFT / MEDIUM / HARD (przyczepność, optimum i okno temperatur,
  zużycie, klif). `gripCoefficient` przyjmuje mieszankę.
- Pit lane jako osobna linia w SVG (`data-role="pit"`, `data-entry`, `data-exit`), generowana
  przez `scripts/gen-pit-lane.ts`; `TrackBuilder.buildPitLane` buduje geometrię i punkty wjazdu/wyjścia.
- Bolid fizycznie zjeżdża na linię pit lane (`PhysicsEngine.enterPit/exitPit`, ramka i profil per bolid),
  hamuje do własnego boksu, stoi, wraca na tor. Kolejka w pit lane (bez wyprzedzania).
- Serwis: zmiana opon, tankowanie; naprawa standard 2,5 s +5 % stanu technicznego,
  długi postój 7,5 s (3×) +40 %; długi wybierany automatycznie, gdy stan < 0,9 (do potwierdzenia).
- Uszkodzenia po mocnych kontaktach (`Game.applyDamage`, stan techniczny ≥ 0,6), wpływ na moc
  i przyczepność (`PhysicsEngine.specFor`).
- Poprawka ETAP 4: limit `speedCap` z decyzji AI działa teraz na gaz i hamulec (wcześniej tylko
  na raportowaną wartość). Kontakty na torze na circuit-01 spadły z ok. 3450 do 7.
- Panel kierowcy: MIESZANKA i PIT STOP. Zdarzenie `pitStopCompleted`.
- Renderer rysuje linię pit lane.

Ograniczenia: długi postój nie występuje w zwykłym wyścigu; brak wyboru naprawy przez zespół;
kilka kontaktów przy wjeździe/wyjściu z pit lane; jeden pit stop na bolid.

---
## 16. SESJA 10 — ETAP 6 (drugi tor, wybór toru, testy, wydajność) — ZROBIONE CZĘŚCIOWO

Plan: `PLAN_ETAP6.md`. Szczegóły: `RAPORT_ETAP6.md`. Testy: `npm test` (83 testy), `npm run test:e2e`, `npm run perf`.

Zrobione:
- Wybór toru w pasku sterowania (`App.switchTrack`, `Game.dispose`, `ControlsPanel.resetTransport`).
- `scripts/tracks.test.ts`: walidacja obu torów, styczne, długość, granice, sektory, pit lane, wyścig na torze 2.
- E2E: przełączanie torów i kontrola pętli po przełączeniach.
- `scripts/perf.ts`: tik fizyki 20 bolidów ~0,14 ms (budżet 8,3 ms) — Web Worker niepotrzebny.

Ograniczenia: brak legendy i pełnego dopracowania UI (zadanie F), brak niezależnej recenzji (G),
przełączenie toru resetuje wyścig, wybór toru nie jest zapamiętywany.
Decyzje otwarte: wybór naprawy przez zespół (obecnie próg 0,9), dwa pasy pit lane.

Otwarte decyzje (D1–D7) z rekomendacjami: `DECYZJE.md`.

---
## 17. ETAP 7-a — dwa pasy pit lane (D2) i sezon — ZROBIONE

Szczegóły: `RAPORT_ETAP7A.md`. Testy: `npm test` (103), `npm run test:e2e`.

- Pit lane: pas szybki i pas roboczy (boksy), zmiana pasa w strefie narastania, wyprzedzanie
  zatrzymanego bolidu pasem szybkim. Kolejka tylko na wspólnej linii.
- Sezon: 4 rundy (`src/season/Season.ts`), punktacja 25–1, tabela; zakładki WYŚCIG / SEZON w leaderboardzie.
- Tory zablokowane w trakcie sezonu; RESTART po zapisaniu rundy zablokowany.

Ograniczenia: nie sprawdzono w przeglądarce pełnego sezonu (4 wyścigi); kolory pasów na mapie są
podobne; brak zapisu sezonu między sesjami; liczba rund i kalendarz na sztywno.
Otwarte decyzje: D1, D3–D7 w `DECYZJE.md`.

---
## 18. ETAP 7-b — powrót na pas szybki, poprawka wjazdu, Monza i Spa — ZROBIONE

Szczegóły: `RAPORT_ETAP7B.md`. Testy: `npm test` (112), `npm run test:e2e`.

- Bolid jedzie pasem szybkim, aż znajdzie miejsce na pasie roboczym; po serwisie wraca na szybki.
- Naprawiono hamowanie przed wjazdem do pit lane (wjazd z 31–34 m/s do ok. 23 m/s na torze 1 i 2).
- Dodano prawdziwe układy: Monza (circuit-03), Spa-Francorchamps (circuit-04), dane MIT.
- Kalendarz sezonu: patrz sekcja 19 (od teraz obejmuje wszystkie tory).

---
## 19. Sezon obejmuje wszystkie tory — ZROBIONE

- `SEASON_CALENDAR` zastąpiony funkcją `buildCalendar(trackCount)`: każdy tor raz, w kolejności listy.
  Liczba rund = liczba torów w `TRACK_SVG_SOURCES` (teraz 4: Aurora Ring, Meridian Loop, Monza, Spa).
- Napis przed startem: „Sezon: N rund, każdy tor raz.”. Status w trakcie: „Runda X/N”.
- Testy: `npm test` 113/113 (kalendarz dla 1, 4 i 6 torów; sezon kończy się po ostatnim torze). E2E OK, build OK.
- Otwarte: kolejność torów w kalendarzu jest stała (wg listy); brak losowania.

---
## 20. ETAP 9 — ziarno wyścigów, powrót z pit lane bez kontaktów, porządki — ZROBIONE

Szczegóły: `RAPORT_ETAP9.md`; audyty w `ANALYSIS.md` / `ANALYSIS_2.md` (dziennik naprawy §7).
Testy: `npm test` 113/113, typecheck czysty, build OK.

- Porządki: usunięto `TrackProjection.ts`, 8 skryptów debug, deps `dompurify` + `svg-path-parser`
  — projekt bez zależności runtime; `MathUtils` przycięty do 3 eksportów (`seededRandom` wrócił z etap9).
- Etap 9 (patch `d0e9ebf`): deterministyczne ziarno (`GameOptions.seed`, `rollRace`, forma kierowcy
  ±1,5 % przyczepności w zakręcie); wcześniejszy powrót na pas szybki po opuszczeniu własnego boksu;
  `PIT_ENTRY_DECEL` 30→12; `queueCap` po aktualnej prędkości; hint projekcji w pit lane.
- Naprawa kontaktów w pit lane (sesja naprawcza): `RETURN_ENTRY_CLEARANCE_M = 80` (wracający czeka,
  gdy bolid planujący postój jest < 80 m od wjazdu) + `RETURN_MERGE_BEHIND_M = 70` (tylne okno 70 m
  na obu pasach — zmiana pasa w trakcie zsunięcia) — kontakty circuit-02 6→0, Monza 1→0.
- Testy: wszystkie wyścigi z `TEST_SEED = 1`; asercje importują stałe z `PitStops` zamiast literałów.

Otwarte: seed niewidoczny w UI / niezapisywany na rundę sezonu (plan naprawy krok 7); DNF/timeout
(słabość #1); mieszane scale `pitS`/`pitBoxS` (#2); lista słabości: `ANALYSIS_2.md` §5.

## 21. ETAP 10 — DNF / timeout (słabość #1) — ZROBIONE

Szczegóły: `RAPORT_ETAP10.md`. Testy: `npm test` 116/116, typecheck czysty, build OK.

- Triggery rewelacji w `Game`: kataklizmatyczny cios (`CRASH_RETIRE_MS = 40` m/s zbliżenia),
  skumulowane uszkodzenia (`RETIRE_TECH_CONDITION = 0.65` — backstop) i timeout utknięcia
  (`STUCK_SPEED_MS = 1` m/s przez `STUCK_TIMEOUT_S = 20` s; pit lane i meta wyłączone).
  `retire()` emituje `carRetired { driverId, reason: 'damage' | 'stuck' }`.
- `Game.raceResult()` → `{ order, dnf }`; `raceFinished` niesie obie listy; `Season.recordRace(order, dnf)`
  waliduje pełne pokrycie (order ∪ dnf = wszyscy kierowcy dokładnie raz) i zapisuje `RaceResult.dnf`.
- UI: tytuł rundy z sufiksem ` · DNF: <skróty>`.
- Strojenie: próg 35 m/s zabijał 12/20 bolidów na Monzi (6 kontaktów ≥ progu × obie bolidy pary);
  pomiar strat tech (max −0.054/wyścig) → próg podniesiony do 40.
- Testy: `f1-tracks` DNF-aware (order+dnf pokrywają wszystkich, pit stop tylko dla finisherów);
  `season` — 3 nowe testy (walidacja wyniku, rewelacja z ciosu, rewelacja z utknięcia).

Otwarte: wycofany bolid to „duch” (inni jeżdżą przez zamierły wrak — świadomy kompromis);
lista słabości: `ANALYSIS_2.md` §5.

## 22. ETAP 11 — skale pit lane ujednolicone (słabość #2) — ZROBIONE

Szczegóły: `RAPORT_ETAP11.md`. Testy: `npm test` 117/117, typecheck czysty, build OK.

- `WORK_ZONE_HALF_M` wyprowadzone z `BOX_SLOTS × BOX_SLOT_M / 2` w `PitLanes.ts` (stałe boksu
  przeniesione tam z `PitStops`, re-eksportowane dla zgodności importów) — rozsynchronizowanie
  stałych stało się niemożliwe.
- `queueCap` przepisany w całości na skalę pit lane (luka z `pitS`, nie z `trackDistance`) —
  koniec mieszania jednostek i gubienia kolejności przy wyjściu pit lane przecinającym s = 0.
- Dokumentacja skal: `PitLaneLayout`, `CarState.pitS`/`pitBoxS`, `mapToMain` (liniowe
  przybliżenie, skala 0,98–0,99) i stałe kolejki (`PIT_QUEUE_GAP_M`, `RETURN_CLEARANCE_M`).
- Testy: nowy test kolejki w skali pit lane; testy `pit-tyres` podpięte pod `pitS`.

Otwarte: `mapToMain` dalej liniowe (świadomy kompromis); seed niewidoczny w UI (plan krok 7);
lista słabości: `ANALYSIS_2.md` §5.

## 23. ETAP 12 — plik konfiguracyjny (słabość #5, częściowo) — ZROBIONE

- Nowy `src/config/settings.ts` — centralny plik ustawień rozgrywki, sekcje: forma dnia
  (`RACE_FORM_SPREAD`), uszkodzenia/DNF (`DAMAGE_*`, `CRASH_RETIRE_MS`, `RETIRE_TECH_CONDITION`,
  `STUCK_*`), pit stop (`PIT_STOP_S`, `PIT_REPAIR_*`, próg naprawy) i paliwo
  (`FUEL_CAPACITY_KG`, `FUEL_PER_LAP_KG`, `FUEL_RESERVE_KG`). Nagłówek mapuje, gdzie zostają
  stałe fizyczne (physics/constants.ts, DriverController, PitLanes/PitStops).
- `Game.ts` i `PitStops.ts` importują stałe z configu; `PitStops` re-eksportuje je dla zgodności
  importów w testach. `GameState` (domyślny bak) i `DriverPanel` (pasek paliwa) korzystają z
  `FUEL_CAPACITY_KG` zamiast zaszytego 110.
- Weryfikacja: `npm test` 117/117, typecheck czysty, build OK.
- Otwarte: cel tankowania nadal płaskie 2,6 kg/okr. vs zużycie 0,0006 kg/m w fizyce (~2,3–3,5
  kg/okr. zależnie od toru) — poprawka zmieniłaby masy bolidów, osobny krok; ustawienia
  aplikacji (persystencja sezonu, widoczne ziarno) jeszcze nie istnieją.

## 24. ETAP 13 — wyprzedzanie: budżet boczny od krawędzi + zdecydowany manewr — ZROBIONE

- Budżet boczny liczony od KRAWĘDZI asfaltu (`width/2 − BARRIER_MARGIN_M` — ten sam limit,
  który egzekwuje PhysicsEngine), nie od linii jazdy (±4,5 m): w zakręcie z wewnętrzną
  linią (−3 m) zostawało ~0 m na odjazd i bolidy tworzyły kolejki. Klampce: `DriverAI.decide`
  (sekcja 4) i cel jazdy w `DriverController`.
- Dwufazowy commit wyprzedzania z histerezą (`DriverAI`): start przy miejscu ≥ 4,4 m,
  skillu > 0,35 i „wyjściu z zakrętu" (`cornerExitReady`); manewr podtrzymywany do wygranej
  pozycji / porzucenia (cel > 80 m) / timeoutu 8 s / zamknięcia strony; kontakt przerywa
  manewr. Odjazd boczny zdecydowany (do 4,7 m), ale regulator odstępu zostaje względem
  najbliższego bolidu przed — wersja bez regulacji (speedCap=∞) podnosiła kontakty
  9× (142 epizody, 2 DNF na circuit-01 vs 16/0 w bazie); po przywróceniu 19/0.
- `PitStops.isPlannedSoon`: okno o okrążenie wcześniejsze — punkt wjazdu do pit lane leży
  ~30 m ZA linią startu/meta, a profil odświeżamy przy przecięciu linii, więc bolid
  hamował z pełnej prędkości w ~30 m i wjeżdżał z 43,6 m/s (Monza-podobieźny). Teraz
  maks. 33,7 / 29,6 m/s na torach F1 (próg testu 36).
- Testy: `ai.test.ts` — 3 nowe (budżet w zakręcie, histereza + przerwanie kontaktem,
  porzucenie przy 100 m) + przepisany test invariantu na krawędź asfaltu; testy commitowe
  na prawdziwej prostej (s=100; s=500 ma k0=0,0042 — nie przechodzi `cornerExitReady`).
- Weryfikacja: `npm test` 120/120, typecheck czysty, build OK.
- Otwarte: DRS (`TrackGeometry.drsZones` gotowe, nikt nie konsumuje), slipstream, rozrzut
  prędkości bolidów (opcje A/C/D/E z przeglądu wyścigu).

## 25. Stawka F1 2026 + tuning pod 22 bolidy (patch 11) — ZROBIONE

- Dane: oficjalna stawka F1 2026 (`src/data/teams.ts`, `src/data/drivers.ts`) — 11 drużyn,
  22 bolidy, zamiast 20 fikcyjnych. Testy z zaszytą liczbą 20 (`game`, `race`, `pit-tyres`)
  przechodzą na `DRIVERS.length`.
- `PIT_ENTRY_DECEL` 12→8 (`PitStops.ts`): przy nowej stawce wjazd na circuit-03 wychodził
  43,8 m/s (próg testu 36) — kontakt tuż przed wjazdem podnosił prędkość bolidowi śledzącemu
  krzywą hamowania, a niższy limit zdążył zdjąć prędkość do 30,7 / 23,1 m/s (circuit-03/04).
- Liczba boksów = składka gridu: `buildPitLayout(geometry, slots)` + `workZoneHalf(slots)`
  (`PitLanes.ts`); `boxFor`/`sharesLine`/`canSwitchToWork`/`freeBoxAhead` liczą ze strefą
  layoutu, nie ze stałą 20. `Game` przekazuje `drivers.length`. Powód: przy 22 bolidach
  `slot % 20` zdublowane boksy startowe ( poz. 21≡1, 22≡2 ) — bolidy pełzły w cudzym boksie
  i łapały kontakty w pit lane (circuit-01, circuit-03). Dla domyślnych 20 slotów geometria
  pasa roboczego z danych toru jest używana bez zmian; inny grid przelicza ją z pasa szybkiego.
- Weryfikacja: testy 120/120 (pit-lanes 13, f1-tracks 6, game+season+pit-tyres 47,
  race+physics+ai 45, tracks 9), typecheck czysty, `npm run build` OK.
