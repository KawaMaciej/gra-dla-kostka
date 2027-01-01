/**
 * EventBus — typowany, synchroniczny bus zdarzeń.
 *
 * Użycie:
 *   bus.on('raceStarted', (e) => console.log(e.lap));
 *   bus.emit('raceStarted', { lap: 1 });
 *   bus.off('raceStarted', handler);
 *
 * Parametr generyczny `Events` to mapa `{ eventName: payloadType }`.
 * Dzięki temu TypeScript sprawdza typy payloadu przy `on` i `emit`.
 */

export type EventMap = Record<string, unknown>;

type Handler<T> = (payload: T) => void;

export class EventBus<Events extends EventMap = EventMap> {
  private handlers = new Map<keyof Events, Set<Handler<unknown>>>();

  on<K extends keyof Events>(event: K, handler: Handler<Events[K]>): void {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set());
    }
    this.handlers.get(event)!.add(handler as Handler<unknown>);
  }

  off<K extends keyof Events>(event: K, handler: Handler<Events[K]>): void {
    this.handlers.get(event)?.delete(handler as Handler<unknown>);
  }

  once<K extends keyof Events>(event: K, handler: Handler<Events[K]>): void {
    const wrapper: Handler<Events[K]> = (payload) => {
      handler(payload);
      this.off(event, wrapper);
    };
    this.on(event, wrapper);
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const set = this.handlers.get(event);
    if (!set) return;
    for (const h of set) {
      h(payload);
    }
  }

  /** Usuwa wszystkie nasłuchy. */
  clear(): void {
    this.handlers.clear();
  }
}

/**
 * Zdarzenia używane przez Game / GameLoop / UI.
 * Rozszerzaj ten typ wraz z rozwojem projektu.
 */
export interface GameEvents extends EventMap {
  /** Wystrzelone na początku każdego tiku fizyki. */
  tick: { dt: number; simTime: number };
  /** Wystrzelone po każdej klatce renderowania. */
  frame: { timestamp: number };
  /** Wyścig wystartował. */
  raceStarted: { lap: number };
  /** Wyścig wstrzymany / wznowiony. */
  pauseChanged: { paused: boolean };
  /** Zmiana mnożnika prędkości. */
  speedChanged: { speed: number };
  /** Restart wyścigu. */
  raceRestarted: Record<string, never>;
  /** Kierowca przekroczył linię start/meta. */
  lapCompleted: { driverId: string; lap: number; lapTime: number; personalBest: boolean; raceBest: boolean };
  /** Kierowca przekroczył punkt sektora. */
  /** Bolid zakończył postój w boksie (ETAP 5). */
  pitStopCompleted: { driverId: string; lap: number; compound: import('../physics/Tyres').TyreCompound };
  weatherChanged: { condition: 'DRY' | 'MIXED' | 'WET'; wetness: number };
  safetyCarChanged: { deployed: boolean; lap: number };
  sectorCompleted: { driverId: string; sector: number; sectorTime: number; personalBest: boolean; raceBest: boolean };
    /** Wybrany kierowca zmienił się. */
  driverSelected: { driverId: string | null };
  /** Wyścig zakończony (ETAP 7-a; DNF od ETAP 10): ukończeni wg kolejności mety + wycofani. */
  raceFinished: { order: string[]; dnf: string[] };
  /** Dwa bolidy się skontaktowały (ETAP 4). */
  carContact: { aId: string; bId: string; closingSpeed: number };
  /** Bolid wycofany z wyścigu (DNF, ETAP 10): awaria techniczna ('damage') lub utknięcie ('stuck'). */
  carRetired: { driverId: string; reason: 'damage' | 'stuck' };
}
