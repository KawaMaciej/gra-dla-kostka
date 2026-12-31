/** Strona główna: przyciski Graj i Garaż. */
export interface HomeCallbacks {
  onPlay: () => void;
  onGarage: () => void;
}

export function buildHomeScreen(root: HTMLElement, cb: HomeCallbacks): void {
  root.classList.add('home-screen');
  const card = document.createElement('div');
  card.className = 'home-card';

  const title = document.createElement('h1');
  title.textContent = 'F1 Manager 2D';
  const subtitle = document.createElement('p');
  subtitle.textContent = 'Wyścigi, pit stopy i sezon na torach 2D';

  const actions = document.createElement('div');
  actions.className = 'home-actions';
  actions.append(
    makeButton('Graj', 'primary', cb.onPlay),
    makeButton('Garaż', 'secondary', cb.onGarage),
  );

  card.append(title, subtitle, actions);
  root.append(card);
}

export function makeButton(label: string, variant: 'primary' | 'secondary', onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `btn btn-${variant}`;
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}
