/**
 * Połączenie WebSocket z serwerem wyścigu. Ponawia połączenie z rosnącą przerwą.
 * Gdy sesja wygasła (sprawdzane przez /api/me po zerwaniu), zgłasza `unauthorized` i kończy pracę.
 */

import type { ServerMessage } from '../../server/protocol';
import { fetchMe } from './api';

export type LiveEvent =
  | { kind: 'message'; msg: ServerMessage }
  | { kind: 'status'; status: 'connecting' | 'open' | 'closed' }
  | { kind: 'unauthorized' };

const MAX_RETRY_MS = 10_000;

export class LiveClient {
  private ws: WebSocket | null = null;
  private retry = 0;
  private timer: number | null = null;
  private stopped = true;

  constructor(private readonly onEvent: (e: LiveEvent) => void) {}

  connect(): void {
    this.stopped = false;
    this.open();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.ws?.close();
    this.ws = null;
  }

  /** Wysyła wiadomość klienta (na razie tylko hello/ping). */
  send(msg: { type: 'hello' } | { type: 'ping' }): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private open(): void {
    this.onEvent({ kind: 'status', status: 'connecting' });
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws = ws;

    ws.onopen = () => {
      this.retry = 0;
      this.onEvent({ kind: 'status', status: 'open' });
      ws.send(JSON.stringify({ type: 'hello' }));
    };

    ws.onmessage = (ev) => {
      try {
        this.onEvent({ kind: 'message', msg: JSON.parse(String(ev.data)) as ServerMessage });
      } catch {
        // Zła ramka — pomijamy, kolejny snapshot naprawi stan.
      }
    };

    ws.onclose = () => {
      this.ws = null;
      if (this.stopped) return;
      this.onEvent({ kind: 'status', status: 'closed' });
      void this.checkSessionThenRetry();
    };
  }

  private async checkSessionThenRetry(): Promise<void> {
    const me = await fetchMe();
    if (this.stopped) return;
    if (!me) {
      this.stopped = true;
      this.onEvent({ kind: 'unauthorized' });
      return;
    }
    const delay = Math.min(MAX_RETRY_MS, 500 * 2 ** this.retry);
    this.retry++;
    this.timer = window.setTimeout(() => {
      this.timer = null;
      if (!this.stopped) this.open();
    }, delay);
  }
}
