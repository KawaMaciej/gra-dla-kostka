# Raport — ETAP 1 (24.12.2026)

## Zaimplementowane
- Vite + TypeScript, interfejs (HUD, klasyfikacja, panel kierowcy, sterowanie), Canvas 2D.
- Parser SVG (M/L/H/V/C/Q/A/Z), wczytany tor Aurora Ring.
- Ponad zakres etapu: `core/` (krok 120 Hz), 20 bolidów o uproszczonej kinematyce,
  okrążenia, sektory, meta po 12 okrążeniach.

## Naprawione błędy
1. Aplikacja nie startowała (`ControlsPanel` wołał `setSpeed` przed utworzeniem `Game`).
2. Bolidy przeskakiwały po prostych — próbki toru są teraz co najwyżej 2 m.
3. Długość toru nie obejmowała odcinka domykającego.
4. Krzywizna była dwukrotnie zawyżona.
5. Dojazd z pola startowego liczył się jako okrążenie.
6. Meta: czas przekroczenia linii liczony wewnątrz kroku, kolejność wg czasu, stan `finished`.
7. Ostatni sektor nie był rejestrowany.
8. Skok bolidu w pierwszym kroku po starcie (offset z pola startowego zanika płynnie).
9. Restart podczas pauzy zostawiał symulację zatrzymaną.
10. Siatka klasyfikacji miała 4 kolumny na 5 elementów; brak favicony (404).

## Weryfikacja
- `npm run build` (tsc + Vite): OK.
- `npm test`: 7/7 (w tym pełny wyścig bez przeglądarki).
- `npm run test:e2e` (Chrome, 1280×720): OK — 20 wierszy, pauza, restart, 8×, brak błędów.

## Ograniczenia (kolejne etapy)
- Brak fizyki: hamowanie zaczyna się dopiero w zakręcie (ETAP 2).
- Brak kolizji i AI — kropki nakładają się na siebie (ETAP 4).
- Wszystkie zakręty obecnych torów dają prędkość minimalną (72 km/h).
- Po mecie bolidy stoją na linii.
- Brak wyboru toru w UI (ETAP 6).
- `circuit-02.svg` ma ostry załamany narożnik przy starcie (100,120).
- Kolor Obsidian Works (#264653) jest słabo widoczny na ciemnym tle.
- `node_modules/` jest w repozytorium (wersja z Windows). Warto dodać `.gitignore`;
  na innym systemie trzeba uruchomić `npm ci`.
