/**
 * ControlsPanel — dolny pasek z kontrolkami symulacji.
 */

export interface ControlsPanelOptions {
  onPause:   () => void;
  onResume:  () => void;
  onSpeed:   (speed: number) => void;
  onRestart: () => void;
}

export class ControlsPanel {
  private container: HTMLElement;
  private options: ControlsPanelOptions;
  private pauseBtn!:  HTMLButtonElement;
  private speedBtns:  Map<number, HTMLButtonElement> = new Map();
  private paused = false;

  constructor(container: HTMLElement, options: ControlsPanelOptions) {
    this.container = container;
    this.options   = options;
    this.build();
  }

  private build(): void {
    this.container.innerHTML = '';
    this.container.classList.add('controls-panel');

    const row = el('div', 'controls-row');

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
