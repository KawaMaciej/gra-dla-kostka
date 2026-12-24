# F1 MANAGER 2D — SPECYFIKACJA TECHNICZNA DEMO

## 1. CEL PROJEKTU

Zbuduj grywalne demo gry menedżerskiej o wyścigach jednomiejscowych, inspirowanej Football Manager i F1 Manager.

Gra ma działać w przeglądarce internetowej.

Najważniejszym elementem jest symulacja wyścigu w 2D, przedstawiona jako mapa toru z kolorowymi kropkami reprezentującymi bolidy.

Nie twórz grafiki 3D. Nie używaj modeli 3D. Nie twórz widoku samochodów z perspektywy kamery.

Wszystkie bolidy muszą być reprezentowane przez:
- kolorową kropkę,
- numer kierowcy wewnątrz kropki,
- nazwisko lub skrót kierowcy,
- kolor zespołu.

Gra powinna mieć profesjonalny, techniczny interfejs przypominający nowoczesne oprogramowanie motorsportowe.

Główny priorytet: stabilna symulacja wyścigu, wiarygodne zachowanie bolidów i czytelna prezentacja informacji.

---

## 2. TECHNOLOGIE

Zastosuj:

- TypeScript — główny język programowania.
- Vite — środowisko developerskie.
- HTML5 — struktura aplikacji.
- CSS — interfejs użytkownika.
- Canvas 2D — renderowanie toru i bolidów.
- SVG — geometria torów.
- Web Workers — docelowo symulacja fizyki niezależna od renderowania.
- IndexedDB — zapis stanu gry.

Nie używaj:
- Unity.
- Unreal Engine.
- Three.js.
- WebGL jako podstawowego renderera.
- Gotowych silników 3D.

Wybieraj rozwiązania proste, wydajne i modularne.

---

## 3. STRUKTURA PROJEKTU

Utwórz następującą strukturę:

src/
  main.ts

  core/
    Game.ts
    GameLoop.ts
    GameState.ts
    EventBus.ts
    SimulationClock.ts

  physics/
    PhysicsEngine.ts
    VehiclePhysics.ts
    TireModel.ts
    Aerodynamics.ts
    BrakingModel.ts
    CollisionSystem.ts
    TrackLimits.ts

  race/
    RaceEngine.ts
    RaceSession.ts
    RacePosition.ts
    RaceTiming.ts
    PitStopSystem.ts
    WeatherSystem.ts

  tracks/
    Track.ts
    TrackLoader.ts
    TrackGeometry.ts
    TrackProjection.ts
    TrackValidator.ts
    svg/

  drivers/
    Driver.ts
    DriverAI.ts
    DriverAttributes.ts

  teams/
    Team.ts
    CarSpecification.ts

  rendering/
    Renderer.ts
    TrackRenderer.ts
    CarRenderer.ts
    Camera.ts
    EffectsRenderer.ts

  ui/
    AppLayout.ts
    RaceHUD.ts
    Leaderboard.ts
    DriverPanel.ts
    StrategyPanel.ts
    ControlsPanel.ts

  data/
    drivers.ts
    teams.ts
    tracks.ts

  utils/
    MathUtils.ts
    Vector2.ts
    Units.ts

assets/
  tracks/
  logos/
  icons/

public/

Każdy moduł powinien mieć jasno określoną odpowiedzialność.

Nie umieszczaj całej logiki gry w jednym pliku.

---

## 4. SYSTEM TORÓW — SVG

Każdy tor musi być niezależnym plikiem SVG.

Zaprojektuj własny format danych toru.

SVG powinno zawierać:
- linię środka toru,
- krawędź wewnętrzną,
- krawędź zewnętrzną,
- linię start/meta,
- sektory,
- punkty pomiaru czasu,
- strefy DRS,
- wjazd do pit lane,
- wyjazd z pit lane,
- linię pit lane.

Przygotuj parser SVG, który odczyta geometrię toru i przekształci ją w dane używane przez silnik fizyczny.

Wymagania:
1. Tor musi być zamkniętą pętlą.
2. Kierunek jazdy musi być określony.
3. Silnik musi znać długość toru.
4. Musi istnieć możliwość obliczenia odległości do kolejnego zakrętu.
5. Każdy punkt toru powinien umożliwiać obliczenie stycznej.
6. Geometria musi umożliwiać wyznaczanie lokalnej krzywizny.
7. Tor musi mieć określoną szerokość.
8. Musi istnieć możliwość sprawdzenia, czy bolid znajduje się poza granicami toru.

Przygotuj dwa tory demonstracyjne o różnych charakterystykach:
- tor z długimi prostymi i mocnymi hamowaniami,
- tor techniczny z dużą liczbą zakrętów.

Nie kopiuj bezpośrednio chronionych grafik komercyjnych. Możesz stworzyć fikcyjne tory inspirowane charakterystykami prawdziwych obiektów.

---

## 5. SYSTEM FIZYKI

To najważniejsza część projektu.

Każdy bolid musi mieć niezależny model ruchu.

Nie przesuwaj bolidów po ustalonej ścieżce i nie stosuj prostego przesuwania kropek po interpolowanej krzywej.

Bolid musi posiadać rzeczywisty stan fizyczny.

### 5.1. Parametry bolidu

Każdy pojazd powinien mieć:

- pozycję X i Y,
- prędkość w osi X,
- prędkość w osi Y,
- przyspieszenie,
- kąt ustawienia pojazdu,
- prędkość kątową,
- masę,
- moc silnika,
- moment obrotowy,
- docisk aerodynamiczny,
- opór aerodynamiczny,
- współczynnik przyczepności,
- rozstaw osi,
- parametry hamulców,
- temperaturę opon,
- zużycie opon,
- ilość paliwa,
- stan techniczny.

Wszystkie obliczenia fizyczne wykonuj w układzie SI:
- metry,
- sekundy,
- kilogramy,
- niutony,
- metry na sekundę.

Nie używaj pikseli jako jednostek fizycznych.

### 5.2. Model ruchu

Zastosuj uproszczony model dynamiki pojazdu oparty na modelu rowerowym (bicycle model).

Uwzględnij:
- siłę napędową,
- opór aerodynamiczny,
- opór toczenia,
- siłę hamowania,
- siły boczne opon,
- moment skręcający,
- przyspieszenie wzdłużne,
- przyspieszenie boczne.

Prędkość maksymalna nie może być stałą wartością niezależną od warunków.

Musi wynikać z mocy silnika, oporu aerodynamicznego, docisku i przełożeń.

### 5.3. Przyczepność

Opony mają ograniczoną zdolność generowania siły.

Wprowadź limit przyczepności zależny od:
- mieszanki,
- temperatury,
- zużycia,
- warunków pogodowych,
- obciążenia aerodynamicznego.

Przekroczenie limitu przyczepności powinno powodować poślizg.

### 5.4. Hamowanie

Kierowca musi odpowiednio wcześnie rozpocząć hamowanie.

Prędkość docelowa w zakręcie powinna wynikać z:
- krzywizny toru,
- dostępnej przyczepności,
- docisku aerodynamicznego,
- masy bolidu.

Nie stosuj teleportowania pojazdu do punktu hamowania.

### 5.5. Opony

Zaimplementuj trzy demonstracyjne mieszanki:
- SOFT,
- MEDIUM,
- HARD.

Każda mieszanka musi mieć inne parametry przyczepności i degradacji.

Opony powinny:
- nagrzewać się,
- stygnąć,
- zużywać,
- tracić przyczepność po przekroczeniu optymalnej temperatury.

Zużycie musi wpływać na zachowanie pojazdu.

### 5.6. Aerodynamika

Uwzględnij:
- docisk,
- opór powietrza,
- wpływ prędkości na docisk,
- wpływ konfiguracji aerodynamicznej.

Docisk powinien rosnąć wraz z kwadratem prędkości.

### 5.7. Kolizje

Zaimplementuj wykrywanie kolizji między bolidami.

Kolizje powinny uwzględniać:
- odległość pojazdów,
- kierunek ruchu,
- prędkość względną,
- kierunek kontaktu.

Kontakt może powodować utratę prędkości, zmianę trajektorii i uszkodzenia.

Nie dopuszczaj do przenikania pojazdów przez siebie.

---

## 6. AI KIEROWCÓW

Każdy kierowca ma własne parametry:

- pace,
- consistency,
- braking,
- cornering,
- overtaking,
- defending,
- reaction,
- riskTolerance,
- wetWeatherSkill.

AI musi analizować sytuację na torze.

Kierowca powinien:
1. Wybierać linię przejazdu.
2. Dobierać prędkość do zakrętu.
3. Rozpoczynać hamowanie.
4. Przyspieszać po wyjściu z zakrętu.
5. Rozpoznawać pojazdy przed sobą.
6. Podejmować próby wyprzedzania.
7. Bronić pozycji.
8. Unikać kolizji.
9. Popełniać błędy zależnie od swoich umiejętności.
10. Zarządzać tempem wyścigowym.

Umiejętności kierowcy powinny wpływać na jego zachowanie, a nie tylko na sztuczne dodawanie bonusu do prędkości.

---

## 7. SYSTEM WYŚCIGU

Przygotuj pełny wyścig demonstracyjny.

Parametry:
- 20 kierowców,
- 10 zespołów,
- 12 okrążeń,
- 2 tory do wyboru.

Każdy bolid musi mieć:
- aktualną pozycję,
- liczbę ukończonych okrążeń,
- czas okrążenia,
- czas sektora,
- prędkość,
- stan opon,
- stan paliwa,
- stan techniczny.

Pozycje muszą wynikać z rzeczywistego dystansu pokonanego przez pojazdy.

Nie ustalaj pozycji na podstawie stałego numeru kierowcy.

System timingowy musi rozpoznawać:
- przekroczenie linii start/meta,
- rozpoczęcie kolejnego okrążenia,
- ukończenie sektora,
- najlepszy czas okrążenia,
- najlepszy czas sektora.

---

## 8. RENDEROWANIE 2D

Użyj Canvas 2D.

Mapa toru musi być widoczna w całości na ekranie.

Nie twórz kamery 3D.

Tor powinien być prezentowany jako:
- ciemne tło,
- wyraźna nawierzchnia,
- krawędzie toru,
- oznaczenia sektorów,
- linia start/meta,
- pit lane.

### Bolidy

Każdy bolid jest kropką.

Wygląd:
- średnica około 12–16 pikseli,
- kolor zespołu,
- biały numer kierowcy,
- obrys poprawiający widoczność,
- delikatna poświata dla wybranego bolidu.

Nie renderuj modeli samochodów.

### Interakcja

Kliknięcie bolidu:
- zaznacza go,
- wyróżnia jego obrys,
- otwiera panel kierowcy,
- aktualizuje informacje o wybranym pojeździe.

Renderowanie powinno działać niezależnie od fizyki.

Zastosuj interpolation między stanami symulacji, aby uzyskać płynny obraz.

---

## 9. INTERFEJS GRY

Zaprojektuj profesjonalny interfejs w ciemnym stylu.

Układ głównego ekranu wyścigu:

GÓRNY PASEK:
- nazwa sesji,
- tor,
- pogoda,
- aktualne okrążenie,
- zegar wyścigu.

CENTRUM:
- mapa całego toru,
- bolidy,
- oznaczenia sektorów,
- linia start/meta.

LEWY PANEL:
- klasyfikacja kierowców,
- pozycja,
- numer,
- skrót nazwiska,
- różnica czasu.

PRAWY PANEL:
- wybrany kierowca,
- prędkość,
- opony,
- temperatura,
- zużycie,
- paliwo,
- stan techniczny.

DOLNY PASEK:
- pauza,
- wznowienie,
- prędkość symulacji 1x, 2x, 4x, 8x,
- restart wyścigu.

UI musi być czytelne i responsywne.

---

## 10. DANE DEMONSTRACYJNE

Utwórz 10 fikcyjnych zespołów.

Każdy zespół ma:
- nazwę,
- kolor,
- dwóch kierowców,
- specyfikację bolidu.

Utwórz 20 kierowców.

Każdy kierowca musi mieć:
- imię,
- nazwisko,
- numer,
- skrót,
- zespół,
- umiejętności.

Nie musisz używać rzeczywistych nazwisk zawodników F1.

Ważne: dane kierowców i zespołów powinny znajdować się w oddzielnych plikach JSON lub TypeScript.

---

## 11. WYDAJNOŚĆ

Symulacja fizyki powinna działać z ustalonym krokiem czasowym.

Zalecane:
- physics tick: 120 Hz,
- renderowanie: requestAnimationFrame,
- render interpolation,
- niezależna kontrola szybkości symulacji.

Docelowo przenieś obliczenia fizyki do Web Workera.

Nie wykonuj kosztownych obliczeń geometrii SVG w każdej klatce renderowania.

Wstępnie oblicz:
- próbki linii toru,
- styczne,
- krzywiznę,
- długość toru,
- granice toru,
- punkty sektorów.

Zadbaj o wydajność przy 20 jednocześnie symulowanych pojazdach.

---

## 12. TESTY I WALIDACJA

Agent musi przygotować testy automatyczne.

Testy fizyki:
- pojazd przyspiesza po dodaniu gazu,
- pojazd zwalnia podczas hamowania,
- prędkość nie przyjmuje wartości ujemnych,
- pojazd reaguje na skręt,
- pojazd nie przekracza fizycznych limitów przyczepności bez poślizgu,
- zużycie opon zmniejsza przyczepność,
- większa masa wpływa na dynamikę,
- większy docisk wpływa na siłę boczną.

Testy toru:
- poprawne wczytywanie SVG,
- wykrywanie zamkniętej pętli,
- prawidłowe wyznaczanie stycznych,
- poprawne obliczanie długości,
- poprawne wykrywanie granic toru.

Testy wyścigu:
- 20 pojazdów rozpoczyna wyścig,
- każdy pojazd wykonuje ruch,
- klasyfikacja zmienia się zależnie od dystansu,
- okrążenia są prawidłowo naliczane,
- wyścig kończy się po 12 okrążeniach.

---

## 13. KRYTERIA AKCEPTACJI DEMO

Demo uznaj za ukończone, jeśli:

1. Aplikacja uruchamia się bez błędów.
2. Można wybrać jeden z dwóch torów.
3. Na mapie znajduje się 20 bolidów.
4. Bolidy poruszają się niezależnie.
5. Każdy bolid ma numer i kolor zespołu.
6. Pojazdy przyspieszają i hamują.
7. Zakręty wpływają na prędkość.
8. Zużycie opon wpływa na zachowanie pojazdu.
9. Bolidy mogą walczyć o pozycję.
10. Klasyfikacja aktualizuje się w czasie rzeczywistym.
11. Kliknięcie pojazdu pokazuje jego dane.
12. Można zatrzymać i wznowić symulację.
13. Można zmienić szybkość symulacji.
14. Mapa toru pozostaje czytelna.
15. Nie występują teleportacje bolidów ani przypadkowe skoki pozycji.
16. Wyścig można ukończyć.

---

## 14. KOLEJNOŚĆ REALIZACJI

Realizuj projekt etapami.

ETAP 1:
- konfiguracja Vite i TypeScript,
- podstawowy interfejs,
- Canvas,
- parser SVG,
- wczytanie jednego toru.

ETAP 2:
- model fizyczny jednego bolidu,
- ruch po torze,
- hamowanie i przyspieszanie,
- przyczepność.

ETAP 3:
- 20 bolidów,
- zespoły i kierowcy,
- klasyfikacja,
- pomiar okrążeń.

ETAP 4:
- AI kierowców,
- wyprzedzanie,
- kolizje,
- obrona pozycji.

ETAP 5:
- opony,
- temperatura,
- paliwo,
- uszkodzenia,
- pit stopy.

ETAP 6:
- drugi tor SVG,
- wybór toru,
- dopracowanie interfejsu,
- testy,
- optymalizacja.

Po każdym etapie:
- uruchom projekt,
- sprawdź błędy,
- wykonaj testy,
- popraw problemy,
- nie przechodź dalej z niedziałającą podstawą.

---

## 15. ZASADY PRACY AGENTA

Nie ograniczaj się do tworzenia plików i makiet.

Masz zbudować faktycznie działającą aplikację.

Nie pozostawiaj atrap funkcjonalności opisanych jako gotowe.

Nie zastępuj fizyki animacją.

Nie generuj losowych pozycji kierowców.

Nie teleportuj bolidów na linię wyścigową.

Nie stosuj sztucznego przestawiania klasyfikacji.

Jeżeli jakiś model fizyczny jest uproszczony, opisz to jawnie i oddziel parametry demonstracyjne od parametrów docelowych.

Każdy istotny system powinien mieć możliwość późniejszego rozszerzenia.

Na koniec przygotuj:
- kompletny kod źródłowy,
- instrukcję uruchomienia,
- listę zaimplementowanych funkcji,
- listę ograniczeń,
- wyniki testów,
- krótki raport z wykonania.

GŁÓWNY CEL:

Stwórz grywalne demo 2D, w którym 20 niezależnie symulowanych bolidów ściga się po torze SVG, a gracz może obserwować wyścig, analizować kierowców i kontrolować tempo symulacji.