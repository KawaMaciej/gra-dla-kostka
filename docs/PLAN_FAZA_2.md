F1 Manager 2D — Plan fazy 2 (serwer, sezon wieloosobowy, ekonomia, pogoda, safety car)

Stan wyjściowy: origin/main f241347 („commit 2.a”). Symulacja działa w przeglądarce (Canvas 2D, wątek główny), bez backendu. Garaż zapisuje się w localStorage jednej przeglądarki.

1. Cel fazy 2
11 graczy, każdy zarządza jednym zespołem (11 zespołów × 2 kierowców = 22 bolidy, zgodnie z obecnym gridem).
Wspólny sezon na serwerze: wszyscy widzą te same wyścigi, te same wyniki i tabele.
Pieniądze z wyścigów; ulepszanie bolidów za pieniądze.
Hosting na serwerze, dostęp przez Tailscale Funnel (gracze bez konta Tailscale).
Priorytety: płynność (bez kolejek, bez zacięć), wiarygodna symulacja wyścigu, realizm (wypadki, safety car, pogoda).
2. Decyzja architektoniczna — wariant A (snapshoty), 2.01.2027

Symulacja wyścigu działa na serwerze (autorytatywnie). Klient tylko renderuje i wysyła polecenia (zmiana ustawień bolidu, zakup ulepszenia).

Dlaczego: każdy z 11 graczy musi widzieć ten sam wyścig; wynik nie może zależeć od komputera gracza; ulepszenia i nagrody muszą być zapisane w jednym miejscu.

Transmisja: serwer wysyła stan bolidów ok. 10–20 razy na sekundę, klient interpoluje do 60 fps. Odporne na różnice w zmiennoprzecinkowości między przeglądarkami. Koszt: kilkadziesiąt KB/s na klienta.

Wariant B (replay z seeda i poleceń) odrzucony na razie: wymaga identycznych wyników obliczeń w Node i w każdej przeglądarce.

Serwer (2B) odłożony na później; najpierw 2A.

3. Wymagania wstępne
Rdzeń symulacji bez DOM: Game, fizyka, AI, pit stopy, pogoda i SC nie używają DOM. Jedyne zależności od przeglądarki to GameLoop (rAF) i SimulationClock (performance.now); serwer woła tick bezpośrednio.
Test determinizmu: dwa uruchomienia z tym samym seedem dają identyczną klasyfikację i identyczne czasy okrążeń.
Stabilizacja na torze: obecne metryki to setki kontaktów na wyścig na części torów i ok. 10–19 % bolidów w kolejce. Bez ograniczenia tych wartości realizm wypadków nie da się odróżnić od bugów.
4. Fazy
Faza 2A — Pogoda, safety car, wypadki (rdzeń, bez sieci) — zaimplementowane, niezmierzone
Pogoda zmienna: DRY / MIXED / WET, łańcuch Markowa na okrążeniach, wilgoć toru rośnie w deszczu i wysycha powoli.
Opony INTER i WET; po pit stopie przy wilgoci wybierane automatycznie.
Umiejętność jazdy na mokrym (wetWeatherSkill) wpływa na przyczepność na mokrym torze.
Samochód bezpieczeństwa: wyjazd po wycofaniu bolidu na torze, po mocnym kontakcie (z szansą) lub w deszczu; prowadzi stawkę przez co najmniej 3 okrążenia; brak wyprzedzania i obrony; pit stop pod SC trwa 60 % normalnego czasu.
Wypadki: kontakt powyżej 20 m/s z szansą 25 % na wycofanie każdego z bolidów.
Wycofany bolid znika z toru (w tabeli zostaje jako DNF).
Wszystkie wartości w src/config/settings.ts jako punkt startowy.
Otwarte: pomiary symulacją (po zgodzie), wskaźnik SC w HUD, realistyczna skala wypadków.
Faza 2B — Serwer i sieć (Tailscale Funnel) — odłożona
Serwer Node (TypeScript): HTTP (serwowanie zbudowanego klienta z dist/) i WebSocket (snapshoty i polecenia) na jednym porcie.
Symulacja w worker_threads, żeby wyścig nie blokował obsługi graczy.
Dostęp przez Tailscale Funnel. Funnel wystawia port w publicznym internecie, więc wymagane są: logowanie po stronie serwera, limit prób logowania, limit wiadomości WebSocket na gracza, walidacja każdego polecenia po stronie serwera.
Logowanie: 11 kont z users.json przeniesionych do bazy; hasła jako hash (scrypt lub bcrypt); sesja w cookie HttpOnly.
Płynność: snapshoty w stałej częstotliwości, kompresja delta, limit kolejki wiadomości na klienta; wyścig działa także bez podłączonych klientów.
Zapis: SQLite na serwerze (sezon, wyniki, bolidy, garaż, konta, historia transakcji). Zastępuje localStorage.
Faza 2C — Sezon wieloosobowy
Wyścigi startują na żądanie admina.
Wszyscy podłączeni gracze oglądają ten sam wyścig na żywo; po mecie wspólna klasyfikacja i punkty.
Przypisanie zespołów przez admina; gracz widzi i edytuje tylko bolidy swojego zespołu.
Widok zespołu: budżet, bolidy, kierowcy, wyniki zespołu.
Faza 2D — Ekonomia i ulepszenia
Przychody: nagrody za pozycję, premia za najszybsze okrążenie, dojazd do mety; kara za DNF mniejsza niż nagroda za start.
Wydatki: ulepszenia bolidu (aero, silnik, hamulce, podwozie, chłodzenie), koszt z rosnącą krzywą; montaż przed wyścigiem.
Efekty: mnożniki do CarSpecification z malejącymi zwrotami.
Garaż: edycja trzech statystyk dostępna dla każdego gracza — zrobiona. Otwarte: koszt zmiany (placeholder) i limit zmian na rundę.
Budżet zespołu nie może być ujemny.
Placeholdery ekonomii w src/config/settings.ts — zrobione.
Faza 2E — Stabilność, testy, wdrożenie
Testy obciążeniowe: 11 klientów, wyścig 20+ okrążeń, opóźnienie snapshotów < 200 ms w tailnet.
Testy E2E (Playwright): logowanie, Graj, Garaż, zakup ulepszenia, koniec wyścigu, tabela sezonu.
Kopia zapasowa SQLite codziennie.
Uruchamianie: systemd lub PM2 na serwerze.
5. Kamienie milowe
2.0 — Gotowość: rdzeń bez DOM, test determinizmu, pomiary bazowe kontaktów i kolejek.
2A — Pogoda i safety car: zaimplementowane; pomiary po zgodzie.
2B — Serwer i Tailscale Funnel: jeden wyścig na żywo dla dwóch klientów.
2C — Sezon 11 graczy: konta, zespoły, wspólna tabela.
2D — Ekonomia i ulepszenia.
2E — Testy obciążeniowe i wdrożenie.

Każdy krok daje działającą i testowalną całość; kolejny nie startuje bez zielonego poprzedniego.

6. Ryzyka
Zmienność symulacji: bez kontroli kontaktów realizm wypadków będzie wyglądał jak błąd.
Publiczny dostęp przez Funnel: logowanie i walidacja poleceń muszą być po stronie serwera przed uruchomieniem.
Balans ekonomii: wymaga danych z kilku sezonów testowych; stałe są w settings.ts.
Wycofane bolidy: zostają na torze jako nieruchome przeszkody dla fizyki (kolizje je pomijają). Wymaga decyzji: usuwanie z toru lub zjazd do boksu.
7. Decyzje
Wyścigi startują na żądanie admina.
Ekonomia: placeholdery w settings.ts — zrobione.
Garaż: edycja trzech statystyk dla każdego gracza — zrobione.
Logowanie: placeholder z users.json na stronie głównej — zrobione; docelowo na serwerze (2B).
Dostęp przez Tailscale Funnel: gracze nie potrzebują konta Tailscale.
Tailscale: konfiguracja odłożona na później.