# Raport ETAPU 2 — fizyka bolidu i jazda po szerokości toru

Stan wyjściowy: `origin/main` = `dbb45e1` (ETAP 1 już w repozytorium).
Testy: `npm test` — 27/27. E2E: `npm run test:e2e` — OK. Build: `npm run build` — OK.

## 1. Co zostało zrobione

### Fizyka (`src/physics/`)
| Plik | Rola |
|---|---|
| `constants.ts` | stałe SI i parametry modelu (z opisem każdego uproszczenia) |
| `Aerodynamics.ts` | opór ½ρ·Cd·A·v², docisk ½ρ·Cl·A·v², siła napędowa `min(M·G/r, η·P/v)` |
| `TireModel.ts` | przyczepność μ(temperatura, zużycie), siła boczna nasycona tangensem, koło tarcia, temperatura opon |
| `VehicleDynamics.ts` | model rowerowy: napęd, hamowanie, opory, siły boczne z kątami poślizgu, moment odchylający, aktuator kierownicy |
| `SpeedProfile.ts` | profil prędkości: ograniczenie w łuku z docisku, przebieg wsteczny (hamowanie), przebieg w przód (przyspieszanie) |
| `TrackFrame.ts` | tor jako układ (s, d): rzut pozycji na oś toru, krzywizna wygładzona, linia wyścigowa |
| `DriverController.ts` | sterowanie: feedforward krzywizny linii + regulator Stanley (błąd kierunku i boczny) + hamowanie wyprzedzające |
| `PhysicsEngine.ts` | spina to dla wszystkich bolidów; 4 podkroki dynamiki na tik; zużycie paliwa i opon |

Wszystkie obliczenia w SI. Prędkość maksymalna nie jest stałą: wynika z mocy, oporu i przełożenia (przy mocy 520 kW i CdA 0,75 m² ok. 355 km/h teoretycznie; w symulacji bolidy osiągają ok. 264 km/h, bo proste są krótkie).

### Gra (`src/core/Game.ts`, `GameState.ts`)
- `tickCar` korzysta z `PhysicsEngine`. Kinematyka ETAP 1 (`targetSpeed` z krzywizny, przesuwanie po torze) została usunięta.
- Położenie na torze (`trackDistance`) jest wynikiem rzutu pozycji wyliczonej przez fizykę, nie jej źródłem.
- `CarState` ma nowe pola: `vehicle` (prędkości, kąt ustawienia, prędkość kątowa, skręt, przyspieszenia), `throttle`, `brake`, `offTrack`, `targetSpeed`.
- Każdy bolid dostaje indywidualną linię (`laneBias`, z pozycji w gridzie) i mnożniki kierowcy z atrybutów `braking` i `cornering`.

### Jazda po szerokości toru
- Linia wyścigowa: bolid jedzie na zewnątrz nadchodzącego zakrętu (do 4,5 m od osi, przy szerokości toru 12 m), co zwiększa promień i prędkość w łuku. Linia jest wygładzona (±60 m), więc nie przeskakuje przez szykany.
- Każdy bolid ma własną linię (przesunięcie ±1,5 m), więc bolidy nie jadą jeden za drugim po tej samej ścieżce.
- Odchylenie boczne (`lateralOffset`) jest wynikiem sił opon, a nie interpolacji po torze.
- Bolid poza asfaltem (|d| > 6 m) dostaje przyczepność × 0,7.

### UI
- Na kropce bolidu rysowany jest wskaźnik kierunku jazdy, więc widać, jak bolid stoi względem toru.
- Panel kierowcy: nowe pola „Pozycja boczna” (np. „1,5 m prawo”) i „Przysp. boczne” (g).

### Tory (`src/tracks/svg/`)
Oba tory miały kąty 90° na połączeniach prostych z łukami. Fizyka nie może takiego skoku kierunku przejechać, więc tory zostały wygenerowane ze stycznością ciągłą (generator z zamknięciem pętli). Nowy test `styczność` pilnuje, żeby kąt między kolejnymi próbkami nie przekraczał 0,06 rad.

Test `R=120` z ETAPU 1 zmieniono na `R=100`, bo nowy tor ma łuki R=100, 60 i 80.

## 2. Wyniki

Symulacja 12 okrążeń, 20 bolidów, stały krok 1/120 s:

| Tor | Długość | Czas wyścigu (wirtualny) | Okrążenia kierowcy 1 (s) | Ticki poza asfaltem (wszystkie bolidy) | Odchylenie boczne (przykładowe bolidy) |
|---|---|---|---|---|---|
| circuit-01 | 1954 m | 638–641 s | 55,3 / 53,6 / 52,5 | 0 | od −5,8 do +3,0 m |
| circuit-02 | 1703 m | 749–751 s | 64,5 / 61,8 / 62,0 | 0 | od −5,9 do +5,2 m |

- Maksymalne przyspieszenie boczne: ok. 9,7 m/s² (≈1 g) na circuit-01, 3,7 m/s² na circuit-02 — bolidy jadą poniżej granicy przyczepności (patrz ograniczenia).
- Zakres ruchu bocznego w wyścigu: ok. 7 m (circuit-01) i ok. 10 m (circuit-02) na 12‑metrowym torze — zamiast zera w ETAPIE 1.
- Brak NaN, wszystkie bolidy kończą wyścig.

## 3. Ważne decyzje i co zmieniłem po drodze

1. **Regulator wyprzedzający hamowanie.** Najpierw kierowca hamował za późno i wpadał w poślizg. Dodałem hamowanie wyprzedzające: sterownik liczy wymagane opóźnienie dla punktów w ciągu 200 m. Hamowanie zaczyna się dopiero, gdy wymagane opóźnienie przekracza 12 m/s² (≈1,2 g), dzięki czemu bolid nie hamuje bez potrzeby na prostej.

2. **Linia wyścigowa na zewnątrz.** Pierwsza wersja szła do środka zakrętu, co zwiększało krzywiznę i obniżało prędkość. Poprawiona linia idzie na zewnątrz, czyli promień rośnie.

3. **Margines przyczepności w zakręcie.** Kierowca wykorzystuje 60–70 % przyczepności (`CORNER_MARGIN_BASE = 0,6` + `0,1·cornering`). Przy wykorzystaniu 84–90 % bolidy wpadały w poślizg, bo model opony jest nieliniowy (nasycenie tangensem) i przy granicy brakuje zapasu na korekty. To jest uproszczenie, nie wynik realnych danych. Zapis w `Game.ts` opisuje to samo.

4. **Sztywność opon** `CORNER_STIFFNESS_PER_LOAD = 25` 1/rad (wcześniej 14). Przy 14 szczyt przyczepności wypadał przy poślizgu ok. 5,5°, co przy sterowaniu oznaczało zbyt małą rezerwę. Przy 25 szczyt jest przy ok. 3°.

5. **Geometria torów** — patrz wyżej. Przy okazji znalazłem błąd we własnym generatorze (łuki w lewo liczone z `h − θ` zamiast `h + θ`). Pętla zamykała się tylko w symulacji generatora, a SVG rysował inne łuki. Naprawione, a test stycznością wyłapałby to ponownie.

## 4. Ograniczenia (świadome uproszczenia)

- **Brak kolizji** między bolidami — nakładają się na siebie (ETAP 4, `CollisionSystem`). Na torze widać „pakiet” bolidów na prostej.
- **Brak wyprzedzania** i wyboru linii innej niż „na zewnątrz w zakręcie” (ETAP 4).
- **Jedna przekładnia** o stałym przełożeniu (12) zamiast skrzyni biegów. Moment obrotowy ograniczony przez `torque·GEAR_RATIO/wheelRadius`.
- **Opony jako jedna para osi** (przód/tył), temperatura i zużycie wspólne dla bolidu, nie per koło. Brak pełnej dynamiki przeniesienia obciążenia.
- **Czas okrążenia** liczony względem osi toru, nie długości rzeczywistej linii (linia zewnętrzna jest nieco dłuższa; w modelu pomijane).
- **Bolidy nie korzystają z pełnej przyczepności:** max ≈1 g (circuit-01) zamiast ok. 2 g. To świadomy margines (patrz decyzja 3); po ETAPIE 4 (AI z lepszym sterowaniem) można go zmniejszyć.
- **Pogoda, ETAP 5 (SOFT/MED/HARD, pit stop, uszkodzenia)** — nie ruszane.
- Efekt `RAPORT_ETAP1.md` (ograniczenia ETAPU 1) jest w większości nieaktualny; kinematyka ETAP 1 została zastąpiona.

## 5. Pliki

- nowe: `src/physics/*.ts` (8 plików), `scripts/physics.test.ts`, `scripts/support/svgStub.ts`, `scripts/support/fixtures.ts`, `RAPORT_ETAP2.md`
- zmienione: `src/core/Game.ts`, `src/core/GameState.ts`, `src/teams/CarSpecification.ts` (opisy jednostek), `src/App.ts`, `src/ui/DriverPanel.ts`, `src/rendering/CarRenderer.ts`, `src/tracks/svg/circuit-01.svg`, `src/tracks/svg/circuit-02.svg`, `scripts/game.test.ts`, `package.json` (skrypt `test` obejmuje `physics.test.ts`), `PROJECT_STATE.md`
- w repozytorium nadal leży `etap1.patch` w katalogu głównym (wgrany razem z ETAPEM 1). Można go usunąć — nie jest potrzebny.
