# Otwarte decyzje projektu

Stan na: origin/main `555069a` (patch 6 = ETAP 5 + ETAP 6). Każda pozycja ma rekomendację,
ale decyzja należy do autora. Dopóki nie ma odpowiedzi, obowiązuje stan „obecnie”.

| # | Temat | Stan obecny | Opcje | Rekomendacja |
|---|---|---|---|---|
| D1 | Wybór naprawy w pit stopie | Automatyczny: długi postój (7,5 s, +40 %), gdy stan techniczny < 0,9, inaczej standard (2,5 s, +5 %) | (a) zostaje automatyczny próg; (b) wybór zespołu/AI (strategia), próg jako domyślny | (b) — zgodnie z opisem: „albo 5 %, albo 40 % za 3× czas” to wybór, nie reguła progowa |
| D2 | Układ pit lane | ZROBIONE w ETAP 7-a (b): pas szybki i roboczy; zmiana pasa, wyprzedzanie zatrzymanego bolidu pasem szybkim | (a) jedna linia; (b) dwa pasy | (b) — wybrane przez autora, patrz `RAPORT_ETAP7A.md` |
| D3 | Dopracowanie interfejsu (ETAP 6, zadanie F) | Przełącznik torów, nazwa toru, linia pit lane na mapie. Brak legendy mapy (tor / pit lane / sektory) i przeglądu layoutu | (a) zrobić przed demo; (b) odłożyć | (a) — §13 pkt 14 wymaga czytelnej mapy |
| D4 | Niezależna recenzja kodu (ETAP 6, zadanie G) | Nie wykonana | (a) agent recenzent na diffie ETAP 5+6; (b) pominąć | (a) — przed oddaniem demo; wyłapie błędy, których autorzy nie widzą |
| D5 | Zapamiętanie wyboru toru między sesjami | Brak (po odświeżeniu startuje tor 1) | (a) zostaje; (b) localStorage | (a) — to tylko wygoda; localStorage nie jest stanem wiarygodnym |
| D6 | Przełączenie toru w trakcie wyścigu | Resetuje wyścig od startu | (a) zostaje; (b) zachowywać wyścig na każdym torze osobno | (a) — specyfikacja nie wymaga zapisu stanu |
| D7 | Pomiar kosztu renderu w przeglądarce | Mierzony tylko tik logiki (0,14 ms, Node); render nie | (a) dodać pomiar FPS/czasu klatki do E2E lub perf; (b) pominąć | (a) — krótki pomiar; bez niego nie wiadomo, czy render jest wąskim gardłem |

## Jak odpowiedzieć
Wystarczy numer i decyzja, np. „D1 b, D2 a, D3 a, D4 a, D5 a, D6 a, D7 a”.
Po odpowiedzi zrobię kolejny patch (dla D3, D4, D7 — realizacja, dla D1 — zmiana logiki naprawy).
