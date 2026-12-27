# Raport ETAP 7-b — poprawka pit lane (powrót na pas szybki) i dwa prawdziwe tory F1

Baza: origin/main `50eb1e6` (patch 7 = ETAP 7-a).

## 1. Pit lane: zachowanie bolidów

Bolid jedzie pasem szybkim, dopóki nie znajdzie wolnego miejsca na pasie roboczym. Wtedy przechodzi
na pas roboczy, staje w boksie i po serwisie wraca na pas szybki (przed końcem pit lane).

Zmiany:
- Pas szybki: bolid nie zatrzymuje się przed boksem, tylko jedzie do końca strefy zmiany (`fastStopS`).
  Profil do boksu włącza się dopiero po przejściu na pas roboczy (`PhysicsEngine.setPitLane`).
- Powrót: po serwisie bolid przechodzi na pas szybki za strefą zmiany, gdy pas jest wolny
  (`PitStopController.canSwitchToFast`).
- Bolid, który minął swój box albo box jest zajęty, zajmuje najbliższy wolny box przed sobą
  (`freeBoxAhead`, `boxTaken`). Rezerwacja obowiązuje dla bolidów w pit lane; boksy są też dodatkowe
  pozycje w rampie (+84, +92, +100 m), gdzie przesunięcie pasa maleje.

## 2. Błędy znalezione przy okazji

- Hamowanie przed wjazdem nie działało: limit wjazdu (`speedCap`) działał tylko na człon proporcjonalny,
  a hamowanie wyprzedzające widziało tylko profil toru. Bolidy wjeżdżały z 31–34 m/s (limit 22 m/s),
  na Monzie z 63–68 m/s, co kończyło się kontaktem w pit lane.
  Naprawa: krzywa limitu przed wjazdem wchodzi do profilu prędkości planującego zjazd, liczona
  od okrążenia poprzedzającego (`PitStopController.approachCapProfile`, `isPlannedSoon`).
- Każdy bolid miał od startu zarezerwowany jeden z 20 boksów. Bolid, który minął swój box, nie miał
  wolnego miejsca i zatrzymywał się na pasie szybkim przed końcem strefy. Naprawa: dynamiczne
  przydzielanie wolnego boksu (opisane wyżej).

## 3. Wyniki diagnostyczne (pełny wyścig, 20 bolidów)

| Tor | Zmiana na pas roboczy | Powrót na szybki | Zatrzymania na pasie szybkim | Kontakty w pit lane | Prędkość wjazdu (m/s) |
|---|---|---|---|---|---|
| circuit-01 Aurora Ring | 20/20 | 20/20 | 0 | 0 | 23,2–23,5 |
| circuit-02 Meridian Loop | 20/20 | 20/20 | 0 | 0 | 23,2 |
| circuit-03 Monza | 20/20 | 20/20 | 0 | 0 | 25,6–30,0 |
| circuit-04 Spa-Francorchamps | 20/20 | 20/20 | 0 | 0 | 26,9–35,4 |

Limit w pit lane to 22,2 m/s (80 km/h). Na Monzie i w Spa wjazd bywa szybszy niż limit (do 30 i 35 m/s):
hamowanie przed wjazdem jest wystarczające, by uniknąć kolizji, ale nie dociąga do limitu. To ograniczenie
do dalszego strojenia.

## 4. Dwa nowe tory: Monza i Spa-Francorchamps

- Źródło geometrii: `bacinger/f1-circuits` (MIT), wyciąg dwóch obiektów w
  `src/tracks/source/f1-monza-spa.geojson`, licencja w `src/tracks/source/F1-CIRCUITS-LICENSE.md`.
- Konwersja (`scripts/import-f1-tracks.ts`): lon/lat → metry (północ u góry), centripetal Catmull-Rom,
  próbkowanie co 4 m, zapis do `src/tracks/svg/circuit-03.svg` i `circuit-04.svg`.
- Długości: Monza 5788 m (dane źródłowe 5786 m), Spa 6983 m (dane źródłowe 6978 m).
- Pit lane: generowany tak samo jak wcześniej (`scripts/gen-pit-lane.ts`) na prostej: Monza 60–500 m,
  Spa 1560–2000 m. Pozycje boksów nie są rzeczywistym układem pit lane z obu torów; to wygenerowana linia.
- Czas wyścigu (12 okrążeń, symulacja): Monza ok. 1730 s, Spa ok. 2500 s. Przy 8× to odpowiednio
  ok. 3,6 min i 5,2 min rzeczywistego czasu na wyścig.

## 5. Interfejs

- Selektor torów ma cztery pozycje. W trakcie sezonu wybór jest zablokowany (jak wcześniej).
- Kalendarz sezonu (`SEASON_CALENDAR`) nadal używa dwóch starych torów (indeksy 0 i 1). Nowe tory nie są
  jeszcze w kalendarzu — patrz pytanie w odpowiedzi.

## 6. Testy

- `npm test`: 112 testów (dochodzą `scripts/f1-tracks.test.ts`: 6; `pit-lanes.test.ts`: +2).
- Zmieniono oczekiwania: liczba torów w `tracks.test.ts` (4), lista `TRACK_IDS` w `scripts/support/fixtures.ts`,
  E2E sprawdza wszystkie przyciski torów, a nie dwa.
- Testy na nowych torach: walidacja geometrii, długość względem danych źródłowych (±1,5 %),
  pit lane z pasem roboczym, pełny wyścig (wszyscy kończą, jeden postój, bez kontaktów w pit lane,
  prędkość wjazdu ≤ 36 m/s).
