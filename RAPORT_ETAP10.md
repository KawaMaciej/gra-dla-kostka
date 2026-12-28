# Raport ETAP 10 — DNF / timeout (słabość #1 z ANALYSIS_2.md §5)

Baza: `main` — `eeb9140` (patch 9b: naprawa kontaktów pit lane + TEST_SEED).
Zakres: wycofywanie bolidów z wyścigu, pełny wynik `order + dnf`, walidacja wyników w sezonie.

## 1. Problem (stan przed)

- `retired: boolean` na `CarState` było martwą armaturą: czytane w `Game`, `CollisionSystem`,
  `DriverAI`, `Classification`, `PitStops` — nigdy nikt nie ustawiał na `true`.
- `Game.finishOrder()` zwracał listę, która mogła milcząco pomijać kierowców (brak mety),
  a `Season.recordRace(order)` przyjmował dowolny — niekompletny — wynik.
- Brak timeoutu: bolid utknięty na torze blokował wyścig na zawsze (testy musiały mieć
  sztuczne limity tików `120*3000`).

## 2. Implementacja

### 2.1 Triggery rewelacji (`src/core/Game.ts`)

| Stała | Wartość | Znaczenie |
|---|---|---|
| `CRASH_RETIRE_MS` | 40 m/s | cios z prędkością zbliżenia ≥ progu = natychmiastowa rewelacja |
| `RETIRE_TECH_CONDITION` | 0.65 | skumulowane uszkodzenia (techCondition poniżej progu) = rewelacja |
| `STUCK_SPEED_MS` | 1 m/s | prędkość „utknięcia” na torze głównym (pit lane i meta wyłączone) |
| `STUCK_TIMEOUT_S` | 20 s | czas ciągłego utknięcia = rewelacja (`reason: 'stuck'`) |

- `retire(car, reason)` — guard (`retired` / już na mecie), emit `carRetired`; bolid przestaje
  być tickowany, kolizje i AI go pomijają, klasyfikacja lduje go na końcu.
- Detekcja utknięcia w `tick()` po bloku kolizji; liczniki `stuckTimers` kasowane przy restarcie.
- `raceResult()` — pełny wynik: `{ order, dnf }` (oba wg klasyfikacji); `raceFinished` emituje
  obie listy. `finishOrder()` zostaje (zgodność wsteczna).

### 2.2 Sezon (`src/season/Season.ts`)

- `RaceResult.dnf: string[]`.
- `recordRace(order, dnf = [])` — walidacja: nieznany/duplikat kierowca → błąd (jak wcześniej),
  PLUS pokrycie: `order ∪ dnf` musi zawierać dokładnie raz wszystkich kierowców, inaczej
  `Wynik niekompletny: brakuje N kierowców`. DNF = 0 punktów, `positions: null` (jak wcześniej).

### 2.3 UI (`src/App.ts`)

- `onRaceFinished(order, dnf)` → `recordRace(order, dnf)`; tytuł rundy dostaje sufiks
  ` · DNF: <skróty>` (tylko gdy jest co wycofać).

## 3. Strojenie progu kataklizmu — diagnostics na Monzie

Pierwszy próg (`CRASH_RETIRE_MS = 35`) wywalał 12/20 bolidów w teście Monzi (seed 1):
pomiar pokazał 6 kontaktów ≥ 35 m/s na wyścig, każdy zabijał OBIE bolidy pary (applyDamage
dla a i b) — 12 rewelacji. Skumulowane uszkodzenia prawie nie liczą: max straty techCondition
w wyścigu to −0.054 (próg 0.65 praktycznie nie strzela — to backstop, nie główny trigger).
Ustalono `CRASH_RETIRE_MS = 40` (zbliżenie 144 km/h = jednoznacznie wypadek sezonowy).
Limity tików w testach (`120*3000`) zostały, ale timeout utknięcia usuwa ryzyko „wiecznego”
wyścigu w rozgrywce.

## 4. Testy

- `f1-tracks.test.ts` (Monza/Spa): asercje DNF-aware — `order + dnf` pokrywają wszystkich
  dokładnie raz, `dnf` = liczba `retired`, jeden pit stop tylko dla finisherów; kontakty
  pit lane = 0 i prędkość wjazdu ≤ 36 m/s bez zmian.
- `season.test.ts`: 4 częściowe `recordRace` uzupełnione o `dnf`; 3 nowe testy — walidacja
  niekompletnego/sprzecznego wyniku, rewelacja z kataklizmatycznego ciosu (pełny wyścig do
  mety + `recordRace(order, dnf)` przechodzi), rewelacja z utknięcia (tik ofiary pomijany,
  40 s symulacji, `reason: 'stuck'`, wyścig nadal w grze).
- Wynik: **116/116** (było 113), typecheck czysty, build OK.

## 5. Znane ograniczenia

- Wycofany bolid zamiera w miejscu i robi się „duchem” — kolizje i AI go pomijają, więc
  inni jeżdżą przez wrak. Świadomy kompromis (pełna fizyka wraków = osobny etap).
- Próg skumulowanych uszkodzeń (0.65) prawie nigdy nie strzela przy obecnej gęstości kontaktów
  w symulacji; realnym triggerem jest kataklizm i utknięcie.
- Licznik utknięcia rusza dopiero w fazie `racing` — wolny start nie generuje fałszywych DNF.