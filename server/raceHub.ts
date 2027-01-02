/**
 * Hub wyścigu: jeden wyścig naraz, wątek wyścigu działa niezależnie od klientów,
 * a stan rozsyłany jest do wszystkich podłączonych sockietów.
 */

import { Worker } from 'node:worker_threads';
import type { WebSocket } from 'ws';
import type { CarSpecification } from '../src/teams/CarSpecification';
import type {
  RaceResult,
  RaceSnapshot,
  RaceStatus,
  SeasonRef,
  ServerMessage,
  WorkerCommand,
  WorkerMessage,
} from './protocol';

/** Bufor wysyłki na jednego klienta; powyżej tego ramki są pomijane (liczy się najnowszy stan). */
const MAX_BUFFERED_BYTES = 512 * 1024;

export interface StartOptions {
  by: string;
  trackId: string;
  seed: number;
  /** Tempo startowe (0 = pauza). */
  speed: number;
  overrides: Record<string, Partial<CarSpecification>>;
  /** Runda sezonu albo null dla wyścigu poza sezonem. */
  season: SeasonRef | null;
}

/** Wywoływane po mecie wyścigu w sezonie (zapis wyniku do bazy). */
export type FinishHandler = (season: SeasonRef & { trackId: string }, result: RaceResult) => void;

export class RaceHub {
  private worker: Worker | null = null;
  private clients = new Set<WebSocket>();
  private seasonCtx: (SeasonRef & { trackId: string }) | null = null;

  status: RaceStatus = 'idle';
  raceId: string | null = null;
  trackId: string | null = null;
  startedBy: string | null = null;
  speed = 1;
  last: RaceSnapshot | null = null;
  result: RaceResult | null = null;
  season: SeasonRef | null = null;

  constructor(
    private readonly workerFile: string,
    private readonly execArgv: string[],
    private readonly onFinished: FinishHandler,
  ) {}

  start(opts: StartOptions): string {
    if (this.status === 'running') throw new Error('Wyścig już trwa.');

    const raceId = `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
    this.status = 'running';
    this.raceId = raceId;
    this.trackId = opts.trackId;
    this.startedBy = opts.by;
    this.speed = opts.speed;
    this.last = null;
    this.result = null;
    this.season = opts.season;
    this.seasonCtx = opts.season ? { ...opts.season, trackId: opts.trackId } : null;

    const worker = new Worker(this.workerFile, {
      workerData: { seed: opts.seed, trackId: opts.trackId, speed: opts.speed, overrides: opts.overrides },
      execArgv: this.execArgv,
    });
    this.worker = worker;

    worker.on('message', (msg: WorkerMessage) => {
      if (worker !== this.worker) return;
      this.last = msg.snap;
      if (msg.type === 'snapshot') {
        this.broadcast({ type: 'snapshot', raceId, snap: msg.snap });
        return;
      }
      this.result = msg.result;
      this.status = 'finished';
      this.broadcast({ type: 'finished', raceId, snap: msg.snap, result: msg.result });
      const ctx = this.seasonCtx;
      this.seasonCtx = null;
      if (ctx) {
        try {
          this.onFinished(ctx, msg.result);
          this.broadcast({ type: 'seasonUpdated' });
        } catch (err) {
          console.error('[race] zapis wyniku sezonu nie powiódł się:', err);
        }
      }
    });

    worker.on('error', (err) => {
      if (worker !== this.worker) return;
      console.error('[race] błąd workera:', err);
      this.status = 'idle';
      this.seasonCtx = null;
      this.broadcast({ type: 'raceError', raceId, message: 'Błąd symulacji wyścigu.' });
    });

    worker.on('exit', () => {
      if (worker === this.worker) this.worker = null;
    });

    this.broadcast({ type: 'raceStarted', raceId, trackId: opts.trackId, startedBy: opts.by, speed: opts.speed });
    return raceId;
  }

  /** Zmienia tempo trwającego wyścigu (0 = pauza). */
  setSpeed(speed: number): void {
    if (this.status !== 'running' || !this.worker || !this.raceId) throw new Error('Nie ma wyścigu w toku.');
    const cmd: WorkerCommand = { type: 'speed', speed };
    this.worker.postMessage(cmd);
    this.speed = speed;
    this.broadcast({ type: 'speed', raceId: this.raceId, speed });
  }

  /** Ręczny wjazd (true) / zjazd (false) samochodu bezpieczeństwa. */
  setSafetyCar(deploy: boolean): void {
    if (this.status !== 'running' || !this.worker) throw new Error('Nie ma wyścigu w toku.');
    const cmd: WorkerCommand = { type: 'safetyCar', deploy };
    this.worker.postMessage(cmd);
  }

  /** Czy wyścig trwa (worker jeszcze pracuje). */
  get running(): boolean {
    return this.status === 'running';
  }

  addClient(ws: WebSocket): void {
    this.clients.add(ws);
    ws.on('close', () => this.clients.delete(ws));
  }

  /** Pełny stan dla jednego klienta (po połączeniu albo na żądanie `hello`). */
  sendState(ws: WebSocket): void {
    this.send(ws, {
      type: 'state',
      status: this.status,
      raceId: this.raceId,
      trackId: this.trackId,
      startedBy: this.startedBy,
      speed: this.speed,
      snap: this.last,
      result: this.result,
    });
  }

  /** Rozsyła do wszystkich, np. po zmianie sezonu. */
  notify(msg: ServerMessage): void {
    this.broadcast(msg);
  }

  clientCount(): number {
    return this.clients.size;
  }

  private broadcast(msg: ServerMessage): void {
    const payload = JSON.stringify(msg);
    for (const ws of this.clients) {
      if (ws.readyState === ws.OPEN && ws.bufferedAmount <= MAX_BUFFERED_BYTES) ws.send(payload);
    }
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  }
}
