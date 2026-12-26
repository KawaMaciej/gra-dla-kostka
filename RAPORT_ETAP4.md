# Raport ETAPU 4 — AI kierowców, wyprzedzanie, kolizje, obrona pozycji

Zakres wg `projekt.md` §5.7 (kolizje), §6 (AI) i §14 (ETAP 4).

## Stan wyjściowy (commit 0d26c77)

Ktoś już dodał `DriverAI.ts`, `CollisionSystem.ts` i integrację w `Game`/`PhysicsEngine`,
ale wynik był niestabilny: w pełnym wyścigu (2 okrążenia, circuit-01) było ~41 tys.
ticków poza asfaltem, a dwa testy z `physics.test.ts` padały.

## Znalezione błędy i poprawki

1. **Krzyżujące się linie na starcie** (`laneBiasFor`). Bolidy z tego samego rzędu
   dostawały `laneBias` z ułamka złotego podziału, więc ich cele boczne się przecinały.
   Pierwszy kontakt był w t = 1,7 s. Teraz `laneBias` zależy od strony rzędu
   (lewa −1,6…−2,5 m, prawa +1,6…+2,5 m), a prawa strona rzędu jest cofnięta o 4 m.
2. **Regulator odstępu w `DriverAI`.** `speedCap = prędkość celu` nie zwiększał odstępu:
   bolid za liderem jechał z jego prędkością i ocierał się o niego w kółko.
   Teraz `speedCap = v_cel + clamp(0,5·(odstęp − 12 m), ±25 m/s)`.
3. **Wybór strony przy wyprzedzaniu** (`roomOnSide`). Liczono wolne miejsce względem celu,
   nie względem bolidów stojących obok, więc dwa bolidy obok siebie wybierały przeciwne strony
   i zderzały się bokiem. Teraz strona zajęta przez bolid w zasięgu ±8 m jest wykluczona.
4. **Znak tarcia w `CollisionSystem`** — odwrócony. `vy` rosło wykładniczo (×1,2 na tick)
   przy każdym kontakcie i wyrzucało bolidy poza tor. Poprawiony tak, aby różnica prędkości
   bocznych malała (test regresyjny w `ai.test.ts`).
5. **Zbyt silne impulsy kontaktu.** Zmiana prędkości na bolid w jednym kontakcie jest
   ograniczona do `COLLISION_MAX_DV = 3 m/s`.
6. **Kontakt emitowany co tik.** `carContact` i pamięć unikania są teraz liczone na początku
   kontaktu pary (w pełnym wyścigu: ~4 tys. zamiast ~213 tys. zdarzeń).

## Ograniczenie świadomie przyjęte: banda toru

Nawet po poprawkach pakiet bolidów przy krawędzi trwale wciskał bolidy poza asfalt
(bolidy stały na −6,0 m i nie wracały). Dodano **bandę**: bolid nie przekracza połowy
szerokości toru minus 0,3 m (`BARRIER_MARGIN_M`), a składowa prędkości na zewnątrz się zeruje.

Konsekwencja: wypadnięcie z asfaltu (żwir, trawa) nie jest już możliwe. Mechanika
wypadnięcia z toru z ograniczoną przyczepnością (`OFF_TRACK_GRIP_FACTOR`) zostaje w kodzie,
ale w praktyce nie zadziała. Do rozważenia w ETAPIE 5 (uszkodzenia, kary).

## Wyniki (pełny wyścig, 12 okrążeń, 20 bolidów)

| Tor | Czas wyścigu | Zwycięzca | Mediana okrążenia | Kontakty (początki) | Zmiany kolejności (próbki co 1 s) | Bolidy poza torem na końcu |
|---|---|---|---|---|---|---|
| circuit-01 | 662,5 s | 12 okr., 20/20 na mecie | 53,7 s | 4 299 | ~233 | 0 |
| circuit-02 | 759,8 s | 12 okr., 20/20 na mecie | 62,4 s | 1 523 | ~301 | 0 |

Brak NaN. Wszyscy bolidy kończą wyścig.

## Testy

- `scripts/ai.test.ts` (nowy, 8 testów): kolizje bez przenikania, odbicie, regresja znaku tarcia,
  brak kontaktu z dala, banda w pełnym wyścigu, regulator odstępu, wybór wolnej strony,
  limit linii.
- `npm test`: **49/49**. `tsc --noEmit` bez błędów. `vite build` OK. `npm run test:e2e`: **E2E OK**.

## Ograniczenia (do ETAPU 5)

- Kolizje są przybliżone: dyski o promieniu 1,6 m, impuls „w skrócie”, bez uszkodzeń.
- Tarcie stycznej liczone w układach bolidów (przybliżenie).
- Banda zastępuje wypadnięcie z toru.
- Obrona/wyprzedzanie są proste (decyzja na torze, bez prognozy trajektorii).
