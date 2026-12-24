/**
 * AppLayout — szkielet UI (góra, lewy panel, centrum, prawy panel, dół).
 */

export interface AppLayoutOptions {
  root: HTMLElement;
}

export class AppLayout {
  private root: HTMLElement;
  private topBar!: HTMLElement;
  private leftPanel!: HTMLElement;
  private centerPanel!: HTMLElement;
  private rightPanel!: HTMLElement;
  private bottomBar!: HTMLElement;

  constructor(options: AppLayoutOptions) {
    this.root = options.root;
    this.build();
  }

  private build(): void {
    this.root.innerHTML = '';
    this.root.classList.add('app-layout');

    this.topBar = el('div', 'app-top');
    this.leftPanel = el('div', 'app-left');
    this.centerPanel = el('div', 'app-center');
    this.rightPanel = el('div', 'app-right');
    this.bottomBar = el('div', 'app-bottom');

    this.root.append(this.topBar, this.leftPanel, this.centerPanel, this.rightPanel, this.bottomBar);
  }

  getTopBar(): HTMLElement { return this.topBar; }
  getLeftPanel(): HTMLElement { return this.leftPanel; }
  getCenterPanel(): HTMLElement { return this.centerPanel; }
  getRightPanel(): HTMLElement { return this.rightPanel; }
  getBottomBar(): HTMLElement { return this.bottomBar; }
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}