# RAPORT ETAP 13 — wyprzedzanie: budżet boczny od krawędzi + zdecydowany manewr

Zgłoszenie: „tor działa na dwóch torach, przez co wyścigówki nie są w stanie się wyprzedzać
za dobrze oraz przy niektórych zakrętach robi się nawet kolejka". Wybrana opcja B:
(1) naprawa ściskania linii, (2) dwufazowy manewr z histerezą.

## Problem

Trzy splecione przyczyny:

1. **Budżet boczny liczony od linii jazdy, nie od asfaltu.** `DriverAI` przycinał korektę
   do `RACING_LINE_MAX_OFFSET − |lateralOffset|`. W zakręcie z wewnętrzną linią
   (pomiar: `racingLine` sięga ≈ ∓3,0–3,6 m) zostawało ~0–1,5 m na odjazd — przy szerokości
   asfaltu 12 m (pół 6 m, bariera 5,7 m). Bolid w zakręcie nie miał gdzie uciec.
2. **Mikro-nudge zamiast manewru.** Stara korekta boczna ≤ 2,5 m, a korytarz do
   wynieścia się z toru jazdy rywala to 2·CAR_RADIUS + zapas ≈ 4,2 m — manewr nigdy nie
   „kończył się" wyniesieniem i przeliczał co tik (brak histerezy: cel znikał z
   widzenia i wracał).
3. **Skutek:** kolejki za wolniejszym bolidem, brak realnych wyprzedzeń, a przy nich
   taranowanie w zakrętach.

## Zmiany

### `src/physics/constants.ts`
Nowa sekcja `OVERTAKE_*` (ETAP 13): `COMMIT_MIN_M` 4,4 (próg startu manewru),
`COMMIT_SHIFT_M` 4,7 (docelowe wyniesienie), `COMMIT_ROOM_M` 2 (miejsce do podtrzymania),
`COMMIT_TIMEOUT_S` 8, `GIVE_UP_M` 80 (cel uciekł — porzuć), `AHEAD_M` 100 (zasięg
skanowania krzywizny), `EXIT_DROP` 0,004 / `STRAIGHT_KAPPA` 0,002 ( kryteria „wyjścia
z zakrętu / prostej").

### `src/physics/DriverAI.ts`
- **Budżet od krawędzi asfaltu** (sekcja 4): klampa `laneAdjust` liczona z
  `width/2 − BARRIER_MARGIN_M` — dokładnie ten sam limit, który egzekwuje `PhysicsEngine`.
  W zakręcie z linią na −3 m zostaje ~7 m na odjazd zamiast ~1,5 m.
- **Dwufazowy commit z histerezą**: przy okazji wyprzedzania AI zapisuje commit
  (cel, strona, wyniesienie, czas startu). Warunki startu: miejsce ≥ 4,4 m, skill
  wyprzedzania > 0,35, `cornerExitReady` (spadek krzywizny ≥ 0,004 w ciągu 100 m albo
  prosta w zasięgu) i brak świeżej pamięci po kontakcie. Manewr podtrzymywany, dopóki
  cel jest przed (0 < gap ≤ 80 m), minął timeout 8 s i strona ma ≥ 2 m. Kontakt
  (`noteContact`) kasuje commit — manewr udaremniony.
- **Regulator odstępu zostaje w trakcie manewru** — względem najbliższego bolidu przed
  (nie tylko celu). To poprawka wykryta pomiarem: pierwsza wersja commitu jechała z
  `speedCap = Infinity` i bez regulacji odstępów, co podniosło kontakty 9× na
  circuit-01 (142 epizody, 2 DNF vs baza 16/0). Z regulatorem: 19 epizodów, 0 DNF —
  na poziomie bazy, przy zdecydowanym odjeździe bocznym.

### `src/physics/DriverController.ts`
- Cel jazdy (`aim`) klampowany do `width/2 − BARRIER_MARGIN_M` zamiast ±4,5 m — decyzje
  AI są wykonywalne do samej krawędzi asfaltu (bariera i tak pilnuje tego samego limitu).

### `src/race/PitStops.ts`
- `isPlannedSoon`: okno przesunięte o okrążenie wcześniej (`lapsCompleted + 2 >=
  pitStopAfterLap`). Powód: punkt wjazdu do pit lane leży ~30 m ZA linią startu/meta,
  a profil prędkości z limitem odświeżamy przy przecięciu linii. Wcześniej ukrywało to
  kolejki (bolidy jechały wolno pod koniec okrążenia); po etapie 13 bolid dojeżdżał do
  linii z pełną prędkością i nie miał drogi hamowania — wjazd do boksu z 43,6 m/s
  (Monza-podobieźny, próg testu 36). Z tego powodu profil hamowania zaczyna się na okrążeniu
  przygotowania; sam wjazd nadal wymaga `isPlanned`, więc „okrążenie przygotowania"
  tylko zwalnia przed wjazdem. Wynik: maks. 33,7 m/s i 29,6 m/s na torach F1.

## Testy

`scripts/ai.test.ts`:
- przepisany test „cel jazdy nie wypycha poza ograniczenie" — invariant teraz względem
  krawędzi asfaltu (`width/2 − BARRIER_MARGIN_M`), nie ±4,5 m;
- nowy: budżet w zakręcie (circuit-01, najsilniejszy zakręt via `cornerSpot`): odjazd
  ≥ 4 m i limit nie hamujący ataku;
- nowy: histereza commitu (drugi tik bez zmian) + przerwanie kontaktem (`noteContact`
  → pamięć unikania, manewr nie startuje od nowa);
- nowy: porzucenie — cel 100 m przed → powrót do trybu normalnego;
- testy commitowe na `s = 100` — prawdziwa prosta (pomiar: `s = 500` ma k0 = 0,0042 i
  nie przechodzi `cornerExitReady`, choć fixture nazywa go „środkiem prostej").

## Weryfikacja

- `npm test`: **120/120** (117 bazowych + 3 nowe), typecheck czysty, `npm run build` OK.
- Pomiar pełnych wyścigów (skrypt tymczasowy, usunięty po pomiarach), seed 1:
  - circuit-01: baza 16 epizodów kontaktu / 0 DNF → po etapie 13: 19 / 0;
  - circuit-03 (Monza-podobieźny): baza 137 / 10 DNF → po etapie 13: 222 / 0 — więcej
    lekkich kontaktów przy boku w prawo (więcej jazdy obok siebie to efekt postaci),
    ale zero wycofań;
  - prędkość wjazdu do pit lane: 43,6 → 33,7 m/s (circuit-03), 29,6 m/s (circuit-04).

## Otwarte

- DRS: dane gotowe (`TrackGeometry.drsZones`, `inDRS`), nikt nie konsumuje — opcja A.
- Slipstream w finałach prostych — opcja C; rozrzut prędkości bolidów — D/E.
## Dopełnienie — patch 11 (stawka F1 2026, tuning pod 22 bolidy)

Pomiar 33,7 / 29,6 m/s dotyczył fikcyjnej stawki 20 bolidów. Po wprowadzeniu oficjalnej
stawki F1 2026 (22 bolidy) i obniżeniu `PIT_ENTRY_DECEL` z 12 do 8 (zapas na kontakty tuż
przed wjazdem) maks. prędkość wjazdu wynosi 30,7 m/s (circuit-03) i 23,1 m/s (circuit-04).
Dodatkowo liczba boksów w strefie serwisowej wynika teraz ze składki gridu (`buildPitLayout`,
`workZoneHalf`) — przy modulacji po 20 slotach bolidy #21/#22 dublowały boksy #1/#2.
Szczegóły: PROJECT_STATE.md §25. Testy 120/120.
