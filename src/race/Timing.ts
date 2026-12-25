/**
 * Timing wyścigu (ETAP 3, projekt.md §7).
 *
 * Rozpoznaje:
 *   - przekroczenie linii start/meta  → koniec okrążenia (lub pierwszy dojazd z pola startowego),
 *   - wejście w kolejny sektor        → koniec poprzedniego sektora,
 *   - najlepszy czas okrążenia i sektora (osobisty oraz rekord wyścigu).
 *
 * Moduł nie zna magistrali zdarzeń ani fizyki: przyjmuje moment przecięcia granicy
 * i zwraca listę zdarzeń, które wywołujący (Game) publikuje. Dzięki temu da się go
 * testować deterministycznie.
 */

import type { CarState, RaceRecords } from '../core/GameState';

export type TimingEvent =
  | {
      type: 'sectorCompleted';
      driverId: string;
      sector: number;
      sectorTime: number;
      /** Najlepszy czas tego kierowcy w sektorze. */
      personalBest: boolean;
      /** Najszybszy czas w wyścigu w tym sektorze (fioletowy). */
      raceBest: boolean;
    }
  | {
      type: 'lapCompleted';
      driverId: string;
      /** Numer ukończonego okrążenia (1..N). */
      lap: number;
      lapTime: number;
      personalBest: boolean;
      raceBest: boolean;
    };

export class Timing {
  constructor(
    private readonly records: RaceRecords,
    readonly sectorCount: number,
  ) {}

  /**
   * Przekroczenie linii start/meta w chwili `time` (s symulacji).
   * Pierwsze przecięcie z pola startowego rozpoczyna okrążenie 1 i nie jest okrążeniem.
   * Zwraca zdarzenia; pusta lista oznacza brak zaliczonego okrążenia.
   */
  crossLine(car: CarState, time: number): TimingEvent[] {
    if (car.lapsCompleted < 0) {
      car.lapsCompleted = 0;
      car.currentSector = 0;
      car.lapStartTime = time;
      car.sectorStartTime = time;
      return [];
    }

    const events: TimingEvent[] = [this.closeCurrentSector(car, time)];

    const lapTime = time - car.lapStartTime;
    car.lapsCompleted++;
    car.lapStartTime = time;
    car.currentSector = 0;
    car.sectorStartTime = time;

    const personalBest = lapTime < car.bestLapTime;
    if (personalBest) car.bestLapTime = lapTime;
    const raceBest = this.records.fastestLap === null || lapTime < this.records.fastestLap.time;
    if (raceBest) this.records.fastestLap = { driverId: car.driverId, time: lapTime };

    events.push({
      type: 'lapCompleted',
      driverId: car.driverId,
      lap: car.lapsCompleted,
      lapTime,
      personalBest,
      raceBest,
    });
    return events;
  }

  /**
   * Wejście w sektor `sector` (> 0) w chwili `time`. Zamyka poprzedni sektor.
   * Sektor 0 zaczyna się na linii start/meta i jest obsługiwany przez `crossLine`.
   */
  enterSector(car: CarState, sector: number, time: number): TimingEvent[] {
    if (car.lapsCompleted < 0 || sector <= 0 || sector >= this.sectorCount) return [];
    const event = this.closeCurrentSector(car, time);
    car.currentSector = sector;
    car.sectorStartTime = time;
    return [event];
  }

  private closeCurrentSector(car: CarState, time: number): TimingEvent {
    const sector = car.currentSector;
    const sectorTime = time - car.sectorStartTime;
    car.sectorTimes[sector] = sectorTime;

    const personalBest = sectorTime < car.bestSectorTimes[sector];
    if (personalBest) car.bestSectorTimes[sector] = sectorTime;
    const current = this.records.fastestSectors[sector];
    const raceBest = current === null || sectorTime < current.time;
    if (raceBest) this.records.fastestSectors[sector] = { driverId: car.driverId, time: sectorTime };

    return {
      type: 'sectorCompleted',
      driverId: car.driverId,
      sector,
      sectorTime,
      personalBest,
      raceBest,
    };
  }
}
