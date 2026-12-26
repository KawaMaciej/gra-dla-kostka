# Raport ETAPU 5 — opony, temperatura, paliwo, uszkodzenia, pit stopy

Zakres wg `projekt.md` §5.5 (opony), §5.1 (parametry bolidu), §14 (ETAP 5).

## Co zostało zrobione

### Opony (`src/physics/Tyres.ts`, `TireModel.ts`)
- Trzy mieszanki z różnymi parametrami: SOFT (przyczepność ×1,04, optimum 94 °C, zużycie ×1,8),
  MEDIUM (referencja: ×1,00, 90 °C, ×1,0), HARD (×0,96, 100 °C, ×0,6).
- `gripCoefficient(baseGrip, temp, wear, compound)`: okno temperatur zależne od mieszanki
  (poza nim do −30 %), zużycie do −25 %, a powyżej „klifu” mieszanki dodatkowo do −15 %.
- Zużycie na metr = `TIRE_WEAR_PER_METER × wearMul` mieszanki.
- Nagrzewanie i stygnięcie (`updateTyreTemperature`) pozostają z ETAPU 2.

### Paliwo
- Spalanie z ETAPU 2. W pit stopie tankowanie do potrzebnej ilości na pozostałe okrążenia
  (2,6 kg/okr. + 2 kg rezerwy), nie więcej niż 110 kg.

### Uszkodzenia (`Game.applyDamage`)
- Po nowym kontakcie pary, gdy prędkość zbliżania przekracza 6 m/s, stan techniczny spada
  o 0,0008 na każdy m/s ponad progiem (minimum 0,6).
- Wpływ na jazdę (`PhysicsEngine.specFor`): moc ×(0,85 + 0,15·stan), przyczepność bazowa
  ×(0,95 + 0,05·stan).

### Pit stopy (`src/race/PitStops.ts`)
- Plan deterministyczny: każdy bolid zjeżdża raz, po okrążeniu 4–8 (zależnie od pozycji
  w gridzie), zakładając na przemian SOFT i HARD.
- Punkt boksu wybierany na najprostszym odcinku toru (20–80 % długości, najmniejsza średnia
  krzywizna na ±150 m).
- Przebieg: strefa zjazdu (200 m) z limitem 80 km/h → hamowanie do zera → postój 2,5 s
  (fizyka wstrzymana, czas biegnie) → wymiana mieszanki, zużycie 0, temperatura startowa,
  tankowanie → limit 80 km/h w strefie wyjazdu (150 m).
- Limit pit lane łączy się z decyzją AI przez `min(speedCap)`.
- Nowe zdarzenie `pitStopCompleted` i panel kierowcy (MIESZANKA, PIT STOP).

## Poprawki w trakcie

- **Uszkodzenia za mocne.** Pierwsza wersja (próg 3 m/s, 0,01 na m/s) obniżała stan techniczny
  wszystkich bolidów do dolnego progu 0,6 na obu torach. Po dostrojeniu (próg 6 m/s, 0,0008)
  stan techniczny rozkłada się od 0,6 do 0,94.

## Wyniki (pełny wyścig, 12 okrążeń)

| Tor | Czas wyścigu | Pit stopy | Czas postoju | Mieszanki | Bolidy na mecie | NaN |
|---|---|---|---|---|---|---|
| circuit-01 | ~667 s | 20 (po jednym na bolid) | 2,5 s | 10× SOFT, 10× HARD (na zjazd) | 20/20 | nie |
| circuit-02 | ~771 s | 20 (po jednym na bolid) | 2,5 s | 10× SOFT, 10× HARD (na zjazd) | 20/20 | nie |

## Testy

- `scripts/pit-tyres.test.ts` (nowy, 14 testów): parametry mieszanek, okno temperatur, klif
  zużycia, nagrzewanie i stygnięcie, pit stop jednostkowo (zjazd, postój, nowa mieszanka,
  zużycie, paliwo, czas postoju), brak zjazdu przed planem, deterministyczny plan, punkt boksu
  na prostej, pełny wyścig (jeden pit stop na bolid, czas postoju, 12 okrążeń, bez NaN,
  uszkodzenia w granicach, zużycie i paliwo w zakresie).
- `npm test`: **63/63**. `tsc --noEmit` OK. `vite build` OK. `npm run test:e2e`: **E2E OK**.

## Ograniczenia

- Pit lane nie jest osobną trasą w SVG: zjazd i boks są opisane przez limity prędkości
  na torze głównym. Brak osobnej linii pit lane z pliku SVG.
- Strategia jest jedna na bolid (jeden pit stop, z góry zaplanowany). Brak reakcji na
  zużycie i pogodę (`WeatherSystem` nie istnieje).
- Uszkodzenia działają tylko przez moc i przyczepność. Brak awarii, kar i wycofań.
- Stan techniczny nie wymaga naprawy w boksie; pit stop nie naprawia uszkodzeń.
