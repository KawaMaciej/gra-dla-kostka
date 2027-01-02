/**
 * Strona główna: logowanie przez serwer (POST /api/login, sesja w cookie HttpOnly)
 * oraz przyciski Graj, Wyścig na żywo i Garaż. Przyciski pojawiają się po zalogowaniu.
 * Sesja przeżywa odświeżenie strony — przy starcie pytamy /api/me.
 */
import { fetchMe, login as apiLogin, logout, type Me } from '../net/api';

export interface HomeCallbacks {
  onPlay: () => void;
  onGarage: () => void;
  onLive: () => void;
  onLogin?: (me: Me) => void;
  onAdmin: () => void;
}

type AutoFill = HTMLInputElement['autocomplete'];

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

  const adminBtn = makeButton('Administracja', 'secondary', cb.onAdmin);
  adminBtn.classList.add('hidden');

  const actions = document.createElement('div');
  actions.className = 'home-actions hidden';
  actions.append(
    makeButton('Graj', 'primary', cb.onPlay),
    makeButton('Wyścig na żywo', 'primary', cb.onLive),
    makeButton('Garaż', 'secondary', cb.onGarage),
    adminBtn,
    makeButton('Wyloguj', 'secondary', () => {
      void logout().then(() => location.reload());
    }),
  );

  const showLogged = (me: Me): void => {
    error.textContent = '';
    passInput.value = '';
    loginForm.classList.add('hidden');
    actions.classList.remove('hidden');
    adminBtn.classList.toggle('hidden', !me.admin);
    cb.onLogin?.(me);
  };

  loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    loginBtn.disabled = true;
    void apiLogin(loginInput.value.trim(), passInput.value).then((res) => {
      loginBtn.disabled = false;
      if (!res.ok) {
        error.textContent = res.message;
        return;
      }
      showLogged(res.value);
    });
  });

  card.append(title, subtitle, loginForm, actions);
  root.append(card);

  // Sesja z poprzedniej wizyty — bez ponownego logowania.
  void fetchMe().then((me) => {
    if (me) showLogged(me);
  });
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
