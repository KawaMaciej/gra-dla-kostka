# RAPORT ETAP 11 — ujednolicenie skal pit lane (słabość #2 z ANALYSIS_2 §5)

## Problem

W kodzie istnieją dwie skale dystansów wokół pit lane:

- **skala pit lane** — metry wzdłuż linii pit lane (0 na wjazde, `exitPitDistance` na wyjściu):
  `CarState.pitS`, `CarState.pitBoxS`, `layout.boxS`, `layout.pitLength`, `layout.fastStopS`,
  `boxPitDistance`;
- **skala toru głównego** — oś toru: `CarState.trackDistance`, `layout.entryS/exitS`, `mainLength`.

Analiza w ANALYSIS.md/ANALYSIS_2 (§2 i #2) wskazywała trzy pozostałości:

1. `WORK_ZONE_HALF_M = 80` było zaszytą wartością w `PitLanes.ts`, która musiała milcząco zgadzać
   się z `BOX_SLOTS × BOX_SLOT_M / 2` (20 × 8 / 2 = 80) zdefiniowanymi w `PitStops.ts`. Pilnowała
   tego tylko asercja w teście — zmiana jednego bez drugiego psuła geometrię pasa roboczego.
2. `queueCap` (limit prędkości w kolejce pit lane) liczył lukę po `trackDistance` (**skala toru
   głównego**), a limit podawał jako prędkość w skali pit lane — mix jednostek. Na torach
   testowych błąd był mały (skala 0,98–0,99, kierunek zachowawczy), ale przy wyjściu pit lane
   przecinającym s = 0 toru głównego odejmowanie `trackDistance` gubiło kolejność (gap wychodził
   ujemny i bolid ignorował stojący przed sobą bolid).
3. Semantyka skal nie była udokumentowana: pola `PitLaneLayout` (`boxS` w skali pit lane obok
   `entryS/exitS` w skali toru) i stałe kolejki nie mówiły, której skali dotyczą.

Uwaga do pierwotnego opisu w ANALYSIS.md („Game.ts:366 raw compare pitS vs pitBoxS"): po
refactorach z etapów 7–9 porównanie to jest spójne — obie wartości są w skali pit lane.
Realne pozostałości to punkty 1–3 powyżej.

## Zmiany

### `src/race/PitLanes.ts`
- `BOX_SLOTS` (20) i `BOX_SLOT_M` (8) przeniesione z `PitStops.ts` — jedno źródło prawdy dla
  geometrii boksu.
- `WORK_ZONE_HALF_M` **wyprowadzone**: `(BOX_SLOTS * BOX_SLOT_M) / 2` — rozsynchronizowanie ich
  jest teraz niemożliwe.

### `src/race/PitStops.ts`
- Re-eksport `BOX_SLOT_M` / `BOX_SLOTS` z `PitLanes` — dotychczasowe ścieżki importu
  (testy) bez zmian.
- `queueCap` przepisany w całości na skalę pit lane: luka `other.pitS - car.pitS`, punkt
  zatrzymania `max(other.pitS, other.pitBoxS)`. Jednostki się zgadzają (prędkość i hamowanie
  dotyczą ruchu po linii pit lane) i kolejność działa przy wyjściu przecinającym s = 0.
- Dokumentacja skal: nagłówek `PitLaneLayout` wymienia pola każdej skali; `PIT_QUEUE_GAP_M`,
  `RETURN_CLEARANCE_M`, `WORK_RAMP_M`, `fastStopS`, `boxS`, `pitLength` dostają adnotację skali;
  `mapToMain` opisany jako mapowanie liniowe (przybliżenie, skala 0,98–0,99 na torach testowych).

### `src/core/GameState.ts`
- `pitBoxS`: dopisek „skala PIT LANE — jak pitS".

### Testy (`scripts/`)
- `pit-lanes.test.ts`: asercja `WORK_ZONE_HALF_M === BOX_SLOTS × BOX_SLOT_M / 2` zostaje jako
  strażnik (teraz trywialna — chroni przed ponownym zaszywaniem); nowy test
  „queueCap mierzy lukę po linii pit lane, nie po skali toru głównego" — sprzeczne
  `trackDistance` nie mogą już psuć kolejki.
- `pit-tyres.test.ts`: dwa testy kolejki podpięte pod `pitS` zamiast `trackDistance`
  (nowa semantyka `queueCap`).

## Weryfikacja

- Pełny zestaw: **117/117 testów** (116 + 1 nowy), split na 4 równoległe grupy.
- `npm run typecheck` — czysto; `npm run build` — OK.
- Zachowanie wyścigów: testy f1-tracks (Monza/Spa, DNF-aware) i race bez zmian asercji —
  różnica w `queueCap` to ≤2% luki na tych torach, w tym samym (bezpiecznym) kierunku.

## Znane ograniczenia

- `mapToMain` pozostaje mapowaniem liniowym (celowo — klasyfikacja i sektory nie potrzebują
  precyzji metra na pit lane). Prawdziwa proporcja pit:oś różni się między zakrzywieniami.
- `PIT_QUEUE_GAP_M` i `RETURN_CLEARANCE_M` są teraz jednoznacznie w skali pit lane; wartości
  liczbowe bez zmian (różnica skal ≤2% na istniejących torach).