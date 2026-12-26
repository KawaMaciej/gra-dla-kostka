/**
 * ControlsPanel — dolny pasek z kontrolkami symulacji.
 */

export interface ControlsPanelOptions {
  onPause:   () => void;
  onResume:  () => void;
  onSpeed:   (speed: number) => void;
  onRestart: () => void;
  /** Lista torów do wyboru (ETAP 6). */
  tracks?:   { id: string; name: string }[];
  /** Wybrano tor o indeksie `index` w `tracks`. */
  onTrack?:  (index: number) => void;
}

export class ControlsPanel {
  private container: HTMLElement;
  private options: ControlsPanelOptions;
  private pauseBtn!:  HTMLButtonElement;
  private speedBtns:  Map<number, HTMLButtonElement> = new Map();
  private paused = false;
  private trackBtns: HTMLButtonElement[] = [];

  constructor(container: HTMLElement, options: ControlsPanelOptions) {
    this.container = container;
    this.options   = options;
    this.build();
  }

  private build(): void {
    this.container.innerHTML = '';
    this.container.classList.add('controls-panel');

    const row = el('div', 'controls-row');

    // Wybór toru (ETAP 6)
    const tracks = this.options.tracks ?? [];
    tracks.forEach((track, index) => {
      const b = btn(track.name, 'ctrl-btn ctrl-track');
      b.addEventListener('click', () => {
        this.highlightTrack(index);
        this.options.onTrack?.(index);
      });
      this.trackBtns.push(b);
      row.append(b);
    });
    if (tracks.length > 0) {
      this.highlightTrack(0);
      row.append(sep());
    }

    // Pauza / wznów (jeden przycisk przełączający)
    this.pauseBtn = btn('⏸ PAUZA', 'ctrl-btn');
    this.pauseBtn.addEventListener('click', () => {
      if (this.paused) {
        this.paused = false;
        this.pauseBtn.textContent = '⏸ PAUZA';
        this.pauseBtn.classList.remove('active');
        this.options.onResume();
      } else {
        this.paused = true;
        this.pauseBtn.textContent = '▶ WZNÓW';
        this.pauseBtn.classList.add('active');
        this.options.onPause();
      }
    });
    row.append(this.pauseBtn);

    // Separator
    row.append(sep());

    // Prędkości
    for (const speed of [1, 2, 4, 8]) {
      const b = btn(`${speed}×`, 'ctrl-btn ctrl-speed');
      b.addEventListener('click', () => this.setSpeed(speed));
      this.speedBtns.set(speed, b);
      row.append(b);
    }
    this.highlightSpeed(1); // domyślnie 1×; bez callbacku — Game jeszcze nie istnieje

    // Separator
    row.append(sep());

    // Restart
    const restartBtn = btn('↺ RESTART', 'ctrl-btn ctrl-restart');
    restartBtn.addEventListener('click', () => {
      this.paused = false;
      this.pauseBtn.textContent = '⏸ PAUZA';
      this.pauseBtn.classList.remove('active');
      this.options.onRestart();
    });
    row.append(restartBtn);

    this.container.append(row);
  }

  /** Blokuje lub odblokowuje wybór toru (w sezonie tor wyznacza kalendarz, ETAP 7-a). */
  setTracksEnabled(enabled: boolean): void {
    this.trackBtns.forEach((b) => {
      b.disabled = !enabled;
      b.title = enabled ? '' : 'Tor wyznacza kalendarz sezonu';
    });
  }

  private highlightTrack(index: number): void {
    this.trackBtns.forEach((b, i) => b.classList.toggle('active', i === index));
  }

  /** Po zmianie toru nowa symulacja startuje w trybie 1×, bez pauzy — przywraca przyciski. */
  resetTransport(): void {
    this.paused = false;
    this.pauseBtn.textContent = '⏸ PAUZA';
    this.pauseBtn.classList.remove('active');
    this.highlightSpeed(1);
  }

  private highlightSpeed(speed: number): void {
    this.speedBtns.forEach((b, s) => {
      b.classList.toggle('active', s === speed);
    });
  }

  private setSpeed(speed: number): void {
    this.highlightSpeed(speed);
    this.options.onSpeed(speed);
  }
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}

function btn(text: string, className: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.className   = className;
  b.textContent = text;
  return b;
}

function sep(): HTMLElement {
  return el('span', 'ctrl-sep');
}
