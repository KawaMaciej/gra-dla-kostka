/**
 * Strona główna: logowanie (PLACEHOLDER — lista z config/users.json) oraz przyciski Graj i Garaż.
 * Przyciski pojawiają się dopiero po zalogowaniu.
 */
import usersConfig from '../config/users.json';

export interface HomeCallbacks {
  onPlay: () => void;
  onGarage: () => void;
  onLogin?: (login: string) => void;
}

type AutoFill = HTMLInputElement['autocomplete'];

interface UserRecord { login: string; password: string }

/** Sprawdza login i hasło z listy placeholderowej. Zwraca login lub null. */
export function checkLogin(login: string, password: string): string | null {
  const users = (usersConfig as { users: UserRecord[] }).users;
  const hit = users.find((u) => u.login === login.trim() && u.password === password);
  return hit ? hit.login : null;
}

export function buildHomeScreen(root: HTMLElement, cb: HomeCallbacks): void {
  root.classList.add('home-screen');
  const card = document.createElement('div');
  card.className = 'home-card';

  const title = document.createElement('h1');
  title.textContent = 'F1 Manager 2D';
  const subtitle = document.createElement('p');
  subtitle.textContent = 'Wyścigi, pit stopy i sezon na torach 2D';

  const loginForm = document.createElement('form');
  loginForm.className = 'login-form';
  const loginInput = input('text', 'Login', 'username');
  const passInput = input('password', 'Hasło', 'current-password');
  const error = document.createElement('p');
  error.className = 'login-error';
  error.setAttribute('role', 'alert');
  const loginBtn = makeButton('Zaloguj', 'primary', () => undefined);
  loginBtn.type = 'submit';
  loginForm.append(loginInput, passInput, loginBtn, error);

  const actions = document.createElement('div');
  actions.className = 'home-actions hidden';
  actions.append(
    makeButton('Graj', 'primary', cb.onPlay),
    makeButton('Garaż', 'secondary', cb.onGarage),
  );

  loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const user = checkLogin(loginInput.value, passInput.value);
    if (!user) {
      error.textContent = 'Nieprawidłowy login lub hasło.';
      return;
    }
    error.textContent = '';
    passInput.value = '';
    loginForm.classList.add('hidden');
    actions.classList.remove('hidden');
    cb.onLogin?.(user);
  });

  card.append(title, subtitle, loginForm, actions);
  root.append(card);
}

function input(type: string, placeholder: string, autocomplete: string): HTMLInputElement {
  const i = document.createElement('input');
  i.type = type;
  i.placeholder = placeholder;
  i.autocomplete = autocomplete as AutoFill;
  i.required = true;
  return i;
}

export function makeButton(label: string, variant: 'primary' | 'secondary', onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `btn btn-${variant}`;
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}
