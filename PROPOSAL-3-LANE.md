# Propozycja: trzeci pas ruchu — stan, pomiary, dalszy plan

> Data: 2027-01-01 · stan: HEAD `5683a35` ("pre patch") · autor: Claude (na zlecenie Marka)
> Pomiar: `scripts/debug-lanes.ts`, 15 okrążeń, seed 1, tory 01/03/04.

## 1. Streszczenie

Pomysł Marka ("dodanie 3 pasa ruchu dla bolidów pomoże w niekolejkowaniu się podczas
wyścigu") jest **w dużej mierze już zaimplementowany** — patch 12/13 wprowadziły do
`DriverAI` trzy pasy: −4 m / 0 / +4 m względem osi toru (`TRACK_LANE_M = 4`).

Nowe pomiary (poniżej, §3) pokazują, że **system działa**: prawdziwe kolejki (ten sam
pas, <3 m luki) spadły na wszystkich torach względem epoki patch 11. Stara metryka
("korytarz 4,2 m") sugeruje odwrotnie (37–39%), ale liczy do kolejek też **jazdę obok
siebie w sąsiednich pasach** — a to jest dokładnie to, co ma dać trzeci pas.

Zostają trzy rzeczy do dopracowania: (A) lider kolumny nigdy nie zmienia pasa,
(B) gorące punkty na circuit-04 (b23, b2, b65), (C) profil prędkości jest budowany dla
linii wyścigowej, a nie dla pasa, po którym jedzie bolid — szczegóły w §4.

## 2. Jak to działa dziś (stan faktyczny, patch 12/13)

### Pasy i decyzje (`src/physics/DriverAI.ts`)

- **Trzy pasy**: `laneNearest(offset)` zaokrągla bieżące odchylenie od osi do −4/0/+4 m
  (`TRACK_LANE_M = 4`, DriverAI.ts:311-314). Cel pasa to `AIDecision.laneTarget` —
  **zastępuje** linię wyścigową (`DriverController.ts:106`:
  `aim = clamp(laneTarget ?? frame.lineOffsetAt(index) + laneBias, …)`).
- **Wyprzedzanie z commitmentem (ETAP 13)**: przy zbliżaniu do bolidu w tym samym
  korytarzu (`|Δd| ≤ 3,6 m`, `findCarAhead`) i luce ≤ `LANE_SEEK_GAP_M + closing·3 s`
  (max `OVERTAKE_LOOKAHEAD_M = 60`) atakujący (`overtaking/100 + 0,2·(risk−0,5) > 0,35`)
  wybiera pas: `freeLane` (największa luka, próg zysku `LANE_GAIN_M = 8 m`) lub
  `roomierLane` (fallback — dowolny wolny pas inny niż obecny). Commit trzymany, dopóki cel jest nie więcej niż 8 m z tyłu (`ALONGSIDE_M = 8`),
  najdłużej `OVERTAKE_COMMIT_TIMEOUT_S = 8 s`; porzucany, gdy cel odjeżdzi na +80 m
  (`OVERTAKE_GIVE_UP_M`); **kontakt przerywa commit** (`noteContact`).
- **Obrona**: obrońca (defending > 40) zjeżdża na stronę atakującego z tyłu
  (`laneNearest ± 4`, cooldown `DEFEND_COOLDOWN_S = 4 s`, tylko gdy pas wolny).
- **Dyscyplina pasa** (krok 4): przy bolidzie obok (`|Δs| ≤ 8 m`, `|Δd|` ∈ [1,6; 5))
  każdy trzyma swój pas — dzięki temu da się jechać po dwóch i trzech obok siebie.
- **Regulator odstępu**: cap prędkości względem najbliższego bolidu **w swoim korytarzu**
  (`FOLLOW_GAP_M = 12`, `FOLLOW_GAIN = 0,5`); atakujący w manewrze nie hamuje do
  tempa lidera, dopóki luka > `ATTACK_SAFE_GAP_M = 3,2 m`. Zmiana pasa uwalnia cap —
  to główny mechanizm rozluźniania kolejek.
- **Grid**: `laneBiasFor` (Game.ts:648) — rozstaw ±1,6–2,5 m naprzemiennie, bez manewrów
  do startu (`lapsCompleted < 0`).

### Geometria (sondaż `scripts/tmp-width.ts`)

- Wszystkie 4 tory: **szerokość 12,0 m** (min = śr = max — stała).
- Bolid na pasie ±4: krawędź na 5,6 m od osi; limit asfaltu 5,7 m (pół 6,0 −
  `BARRIER_MARGIN_M = 0,3`). Trzy obok siebie się mieszczą, ale zapas to ~0,1 m —
  falowanie linii (`LINE_WOBBLE_MAX_M = 0,5` × konsystencja) jest przycinane do limitu.
- Wniosek: pasy ±4 m są wykonalne na każdym torze, ale bez zapasu na błąd — przy
  zwiększaniu rozstawu pasów potrzebna będzie szerokość >12 m lub mniejszy `BARRIER_MARGIN_M`.

### Profil prędkości

- `buildSpeedProfile` liczy profil po **linii wyścigowej** (`SpeedProfile.ts:49`:
  `offset = frame.lineOffsetAt(i)`). Bolid na pasie ±4 m jedzie ten sam limit prędkości
  co na linii — w zakręcie jego faktyczna krzywizma jest inna (feedforward sterowania
  bierze κ dla odchylenia, ale limit prędkości nie).

## 3. Pomiary kolejek (HEAD, 15 okr., seed 1)

Metryka "ten sam pas" = <3 m luki do bolidu przed i `|Δd| ≤ 2 m` (prawdziwa kolejka).
"Stara metryka" = <3 m w korytarzu 4,2 m (liczy też jazdę obok siebie — zawyżona).
"Obok" = 2–4,2 m bocznego, luka <8 m (gęstość walki bok w bok; % = bolid-tiki na tik wyścigu,
może przekraczać 100%).

| Tor | stara metryka | **kolejka (ten sam pas)** | obok w sąsiednim | epoka patch 11 (stara metryka) |
|---|---|---|---|---|
| circuit-01 | 37,0% | **1,2%** | 134,0% | 3,6% |
| circuit-03 | 10,4% | **4,6%** | 25,8% | 12,3% |
| circuit-04 | 38,9% | **14,0%** | 73,8% | 20,5% |

Interpretacja:

- Trzy pasy **działają**: na circuit-01 kolejki w tym samym pasie praktycznie zniknęły
  (1,2%), a bolidy jeżdżą po trzy obok siebie (134% gęstości "obok").
- Porównanie patch 11 → HEAD tylko kierunkowo (inna metryka, inne patche AI), ale na
  każdym torze prawdziwa kolejka jest niższa niż kiedykolwiek notowane.
- **circuit-04 to dalszy cel**: 14,0% kolejek w tym samym pasie + gorące punkty
  b23 (21k), b2 (17k), b65 (13k) — bolid-tiki w koszykach 100 m (stara metryka; dla
  pełnego obrazu trzeba przeliczyć gorące punkty metryką "ten sam pas").
- circuit-03: 4,6% + b6 (12k), b18 (4k) — już akceptowalne.

## 4. Co dalej — propozycje

### A. "Train breaker" — lider też zmienia pas (główna propozycja)

Dziś w kolumnie działa tylko tył: każdy bolid za kimś szuka pasa. **Lider kolumny nigdy
nie rusza** — jeśli jest wolniejszy (jazda "ochronna", niższa przyczepność,
ruch aut okrążających), kolejka za nim trzyma się jednego pasa.

Propozycja: w `DriverAI.decide` nowy krok (po 3b, przed 4): jeśli w tym samym pasie
**≥3 bolidów za mną** (w promieniu ~60 m, `|Δd| ≤ 2`) i **sąsiedni pas jest wolny**
przez ~2 s (`laneOccupied` + histereza), to lider też commituje zmianę pasa (mechanika
`OvertakeCommit` bez celu — commit "lane change", nie "overtake"). Warunki:
`lapsCompleted ≥ 0`, brak memActive (po kontakcie), nie w zakręcie o dużej κ (opcjonalnie).

- Pliki: `src/physics/DriverAI.ts` (+30–50 linii), `src/physics/constants.ts`
  (`TRAIN_BREAK_MIN_BEHIND = 3`, `TRAIN_BREAK_FREE_S = 2`).
- Testy: 3–4 przypadki w `scripts/ai.test.ts` (kolumna 3+ z tyłu, wolny pas → lider zmienia;
  pas zajęty → zostaje; cooldown; kontakt przerywa).
- Weryfikacja: `debug-lanes.ts` "ten sam pas" na circuit-04 przed/po (cel: 14,0% → <10%).

### B. Gorące punkty circuit-04 (b23, b2, b65)

Diagnostyka przed tuning: co to za odcinki (zakręcie? mety? zbieg pasów?), czy kolejki
to efekt wąskiego odcinka, czy tempa liderów. Wyniki wpisać do §3 i ustalić, czy
wystarczy A, czy trzeba rozłożyć pasy adaptacyjnie (patrz C).

### C. Profil prędkości per pas (opcjonalnie, wyższe ryzyko)

Dziś limit prędkości w zakręcie jest ten sam na osi i na pasach ±4 m, choć krzywizna
linii bolidu jest inna. Opcje: (1) modyfikator profilu wg `|laneTarget − lineOffset|`
(prościej, deterministyczne), (2) osobny profil na pas (drożej). Zanim to zrobić —
pomiar: czy bolidy na pasach ±4 w zakrętach tracą czas / przekraczają przyczepność.

### D. KPI i metryka

Adoptować "kolejka (ten sam pas, <3 m, |Δd| ≤ 2)" jako KPI kolejek w `debug-lanes.ts`
(split już zaimplementowany) i przeliczyć gorące punkty tą metryką. Stara metryka
zostaje jako "aktywność wyścigowa" (obok siebie).

### E. Wymagania wstępne — czerwone testy na HEAD (zanim A–C)

Na HEAD padają 4 testy `ai.test.ts` (ETAP 13: regulator odstępu, budżet boczny,
histereza commitu, dystans porzucenia) + `pit-lanes` (kolejka) + `pit-tyres` (próg
naprawy 0,9→0,6 w patch 15 bez aktualizacji testu) + `f1-tracks` circuit-03 (kontakty
w pit lane — zdiagnozowane: linia pit biegnie 0–5 m od toru głównego na wjeździe/
wyjeździe, kolizje world-space bez bariery; impulsy od aut z toru wybijają bolidy w
picie). AI jest w środku refaktoryzacji — budowanie A na czerwonych testach jest
ryzykowne. **Kolejność: E → A → (B, C).**

## 5. Ryzyka

- Więcej zmian pasa = więcej potencjalnych kontaktów (promień kolizji 3,2 m;
  `noteContact` przerywa commit — mechanizm już jest, ale trzeba przetestować w
  gęstym ruchu na 04).
- Interakcja obrońca–atakujący: lider z commitmentem może stać się "atakowanym" i ciągnąć
  obrońców za sobą (defensywa blokuje pas atakującego — dziś działa, monitorować).
- Determinizm: wszystkie decyzje z seed/`phaseOf` — OK, o ile train-breaker też będzie
  deterministyczny (histereza na czasie symulacji, nie na losowości).

## 6. Pytania otwarte (decyzja Marka)

1. Train-breaker (A): robimy? Czy ma działać też, gdy za liderem jedzie bliski rywal
   (walka o pozycję zamiast czystej kolejki)?
2. Profil per pas (C): realizm (różne tempa linii) czy tylko przepływ ruchu?
3. Czy najpierw ogarniamy czerwone testy z HEAD (E) jako osobny krok?