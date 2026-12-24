/**
 * RaceHUD — górny pasek z informacjami o sesji.
 */

import type { Track } from '../tracks/Track';

export interface RaceHudData {
  track: Track;
  sessionName: string;
  weather: string;
  lap: number;
  clock: string;
}

export class RaceHUD {
  private container: HTMLElement;
  private elSession!: HTMLElement;
  private elTrack!:   HTMLElement;
  private elWeather!: HTMLElement;
  private elLap!:     HTMLElement;
  private elClock!:   HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;
    this.build();
  }

  private build(): void {
    this.container.innerHTML = '';
    this.container.classList.add('race-hud');

    const row = el('div', 'race-hud-row');

    this.elSession = el('span', 'hud-session');
    row.append(this.elSession);
    row.append(sep());

    this.elTrack = el('span', 'hud-track');
    row.append(this.elTrack);
    row.append(sep());

    this.elWeather = el('span', 'hud-weather');
    row.append(this.elWeather);
    row.append(sep());

    this.elLap = el('span', 'hud-lap');
    row.append(this.elLap);

    this.elClock = el('span', 'hud-clock');
    row.append(this.elClock);

    this.container.append(row);
  }

  update(data: RaceHudData): void {
    this.elSession.textContent = data.sessionName;
    this.elTrack.textContent   = data.track.name || data.track.id;
    this.elWeather.textContent = `☁ ${data.weather}`;
    this.elLap.textContent     = `LAP ${data.lap} / ${data.track.laps}`;
    this.elClock.textContent   = data.clock;
  }
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}

function sep(): HTMLElement {
  return el('span', 'hud-sep');
}
