# Raport ETAP 5 — opony, paliwo, uszkodzenia, pit stopy

Zakres (projekt.md §5.5, §4, §14): mieszanki opon, temperatura i zużycie, paliwo, uszkodzenia
po mocnych kontaktach, **pit stop na fizycznej linii pit lane**.

## Co zrobiono

### Opony i paliwo
- `src/physics/Tyres.ts`: mieszanki SOFT / MEDIUM / HARD — mnożnik przyczepności (`gripMul`),
  optimum i okno temperatur, mnożnik zużycia (`wearMul`), klif zużycia (`cliffWear`).
  Start: MEDIUM.
- `TireModel.gripCoefficient(baseGrip, temp, wear, compound)` uwzględnia mieszankę.
- Paliwo i zużycie opon liczone z przejechanej drogi (jak w ETAP 2), mnożnik zużycia z mieszanki.

### Uszkodzenia
- `Game.applyDamage`: zbliżanie powyżej 6 m/s zmniejsza stan techniczny
  (`0,0008` na m/s powyżej progu), nie niżej niż 0,6.
- `PhysicsEngine.specFor`: przy stanie technicznym < 1 spada moc (do −15 %) i przyczepność (do −5 %).

### Pit lane — fizyczna linia (nowy model)
Bolid zjeżdża na **osobną linię** (ścieżka `data-role="pit"` w SVG, generowana przez
`scripts/gen-pit-lane.ts`), która odchodzi od toru przy wjeździe i wraca na tor przy wyjściu.
Odległość od toru głównego w pit lane: ok. 14–18 m (zmierzone 15,6–18,5 m).

- `data-entry` / `data-exit` w SVG wyznaczają punkty wjazdu i wyjścia (metry na torze głównym
  wyliczone przez `TrackBuilder.buildPitLane`). Circuit-01: wjazd 60 m, wyjście 440 m.
  Circuit-02: wjazd 280,8 m, wyjście 500,8 m.
- Fazy bolidu (`CarState.pitPhase`): `none` → `toBox` → `stopping` → `exiting` → `done`.
- **Wjazd**: na torze głównym bolid hamuje od `PIT_APPROACH_M` (300 m) przed wjazdem do
  `PIT_LANE_SPEED` (80 km/h). Po przekroczeniu punktu wjazdu przechodzi na linię pit lane
  w miejscu, w którym jest — bez teleportu (`PhysicsEngine.enterPit`).
- **Jazda do boksu**: profil prędkości na linii pit lane hamuje do zera w boksie
  danego bolidu (`buildPitProfile`, hamowanie 12 m/s²). Za boksem prędkość docelowa to 0,
  więc bolid, który go minął, hamuje, a nie przyspiesza.
- **Boks**: każdy bolid ma własny boks (20 slotów co 8 m wokół środka strefy boksów).
  Zatrzymanie to prędkość < 0,6 m/s w tolerancji ±2 m wokół boksu.
- **Wyjazd**: po postoju profil prędkości to stałe 80 km/h; po dojechaniu do końca linii
  bolid wraca na tor główny w punkcie wyjścia (`PhysicsEngine.exitPit`).
- **Kolejka**: bolid nie wyprzedza bolidu przed sobą na linii pit lane. Bolid jadący do boksu
  jest traktowany jako zatrzymujący się w swoim boksie (predykcja), stojący lub wyjeżdżający —
  po bieżącej prędkości. Odstęp 14 m, hamowanie kolejki 5 m/s².
- Na linii pit lane nie ma bandy toru ani flagi „poza torem”; AI (`DriverAI`) pomija bolidy
  w pit lane jako sąsiadów.
- Dystans na torze głównym w pit lane jest mapowany liniowo między wjazdem a wyjściem
  (`PitStopController.mapToMain`). Dzięki temu klasyfikacja, sektory i liczba okrążeń
  działają bez zmian (linia pit lane nie przecina linii start/meta).

### Zasady serwisu (naprawa)
Każdy pit stop: **zmiana opon** na zaplanowaną mieszankę, zużycie opon 0, temperatura opon
do okna mieszanki, tankowanie do potrzebnego paliwa.

| Postój | Czas | Naprawa stanu technicznego |
|---|---|---|
| standardowy | 2,5 s | +5 % (do max 100 %) |
| długi (3×) | 7,5 s | +40 % (do max 100 %) |

Wybór: długi postój, gdy stan techniczny < 0,9 (`PIT_REPAIR_THRESHOLD`), inaczej standardowy.
**Ten próg jest decyzją domyślną** — patrz „Otwarte pytania".

### Plan zjazdu
`planPitStop(gridIndex, totalLaps)`: po okrążeniu `min(totalLaps−2, 4 + i%5)`,
mieszanka HARD (parzyste) lub SOFT (nieparzyste). Jeden pit stop na bolid.

### Pozostałe zmiany
- `PitStops.ts` (nowy model): `PitStopController` (`approachCap`, `reachesEntry`, `mapToMain`,
  `boxFor`, `queueCap`, `reachedBox`, `reachedExit`, `startStop`, `tickStop`).
- `Game.tickCar` dzieli się na `tickOnTrack` / `tickInPit` / postój.
- Panel kierowcy: „WJAZD DO PIT LANE”, „BOKS x s (wymiana + naprawa)”, „WYJAZD Z PIT LANE”,
  „ZROBIONY (n)”.
- Renderer rysuje linię pit lane jako osobny pas obok toru.
- **Poprawka ETAP 4:** `PhysicsEngine.step` wpisywał `decision.speedCap` do raportowanego
  `targetSpeed` **po** wyliczeniu gazu i hamulca, więc limit odstępu (following) z `DriverAI`
  nie działał na fizykę. Teraz limit wchodzi do `computeControl`. Efekt: kontakty na torze
  na circuit-01 spadły z ok. 3450 do 7 w pełnym wyścigu.

## Testy i weryfikacja
- `npm test`: **74/74** (`scripts/pit-tyres.test.ts`: 25 testów — opony, temperatura, zużycie,
  geometria pit lane, wjazd, limit hamowania, mapowanie, boksy, kolejka, naprawa, plan,
  pełne wyścigi na obu torach).
- Testy integracyjne sprawdzają m.in.: każdy bolid wykonuje jeden pit stop; bolid jedzie po
  linii pit lane (odsunięcie 8–20 m od toru); czas postoju odpowiada wybranej naprawie;
  wszyscy kończą 12 okrążeń; brak NaN.
- `npx tsc --noEmit`: bez błędów.
- `npx vite build`: OK.
- `npm run test:e2e`: OK.
- Pełna diagnostyka wyścigów (20 bolidów):
  - circuit-01: 20/20 zjazdów, 2,5 s postoju, wszyscy kończą, kontakty 10, bez NaN;
  - circuit-02: 20/20 zjazdów, 2,5 s postoju, wszyscy kończą, kontakty 37, bez NaN;
  - żaden bolid nie opuścił asfaltu na torze głównym.
- Zrzut ekranu: linia pit lane odchodzi od prostej startowej przy S/F i wraca na tor.

## Znane ograniczenia
- W zwykłym wyścigu długi postój **nie wystąpi**: stan techniczny nie spada poniżej 0,9
  (zużycie z kontaktów jest małe). Ścieżka długiego postoju jest pokryta testem jednostkowym.
- Kontakty w pit lane z bolidami na torze głównym przy wjeździe/wyjściu (kilka na wyścig);
  bolidy w pit lane nie kolidują między sobą (kolejka ich rozdziela).
- Wybór naprawy jest automatyczny (próg 0,9). Brak wyboru kierowcy/zespołu.
- Brak sprawdzenia, czy linia pit lane nie przecina się z torem w pobliżu końca pętli
  zamykającej (cięciwa w geometrii ma ~884 m na circuit-01; bolid tam nie dojeżdża).
- Uszkodzenia nie są naprawiane poza pit stopem.

## Otwarte pytania do autora
1. Naprawa: czy wybór „5 % w 2,5 s” / „40 % w 7,5 s” ma należeć do zespołu (decyzja strategii),
   a nie być automatyczny według progu 0,9?
2. Czy pit lane ma mieć dwa pasy (szybki i roboczy), zamiast kolejki?
