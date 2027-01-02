import { App } from './App';
import { DRIVERS } from './data/drivers';
import { TEAMS } from './data/teams';
import { garage } from './garage/GarageStore';
import { fetchMe, type Me } from './net/api';
import { buildHomeScreen } from './ui/HomeScreen';
import { GarageScreen } from './ui/GarageScreen';
import { LiveRaceScreen } from './ui/LiveRaceScreen';
import { AdminScreen } from './ui/AdminScreen';

/**
 * Punkt wejścia: ekrany w `#app` — strona główna, gra lokalna (`App`), garaż, wyścig na żywo
 * z serwera i administracja. Pokazany jest zawsze jeden; gra tworzona jest przy pierwszym „Graj”.
 */
type ScreenName = 'home' | 'game' | 'garage' | 'live' | 'admin';

function main(): void {
  const root = document.getElementById('app')!;
  const homeEl = document.createElement('div');
  const gameEl = document.createElement('div');
  const garageEl = document.createElement('div');
  const liveEl = document.createElement('div');
  const adminEl = document.createElement('div');
  homeEl.className = 'screen';
  gameEl.className = 'screen';
  garageEl.className = 'screen';
  liveEl.className = 'screen';
  adminEl.className = 'screen';
  root.append(homeEl, gameEl, garageEl, liveEl, adminEl);

  let app: App | null = null;
  let garageReturn: ScreenName = 'home';
  let garageScreen: GarageScreen | null = null;

  const show = (name: ScreenName): void => {
    homeEl.classList.toggle('hidden', name !== 'home');
    gameEl.classList.toggle('hidden', name !== 'game');
    garageEl.classList.toggle('hidden', name !== 'garage');
    liveEl.classList.toggle('hidden', name !== 'live');
    adminEl.classList.toggle('hidden', name !== 'admin');
  };

  /** Dostęp do garażu zależy od przydziału zespołu (może się zmienić przez admina). */
  const applyGarageAccess = (me: Me | null): void => {
    garageScreen?.setAccess(me?.teamId ?? null, me?.admin ?? false);
  };

  const openGame = (): void => {
    live.hide();
    if (!app) {
      app = new App({
        root: gameEl,
        onMenu: () => openHome(),
        onGarage: () => openGarage('game'),
        carSpecs: () => garage.specMap(TEAMS, DRIVERS),
      });
    } else {
      app.resume();
    }
    show('game');
  };

  const openHome = (): void => {
    app?.suspend();
    live.hide();
    show('home');
  };

  const openGarage = (from: ScreenName): void => {
    garageReturn = from;
    app?.suspend();
    live.hide();
    show('garage');
    void fetchMe().then(applyGarageAccess);
    void garage.load().then(() => garageScreen?.refresh());
  };

  const openLive = (): void => {
    app?.suspend();
    show('live');
    void live.show();
  };

  const openAdmin = (): void => {
    app?.suspend();
    live.hide();
    show('admin');
    void admin.show();
  };

  const live = new LiveRaceScreen(liveEl, {
    onBack: () => openHome(),
    onLogout: () => {
      openHome();
      location.reload();
    },
  });

  const admin = new AdminScreen(adminEl, {
    onBack: () => openHome(),
  });

  buildHomeScreen(homeEl, {
    onPlay: () => openGame(),
    onGarage: () => openGarage('home'),
    onLive: () => openLive(),
    onAdmin: () => openAdmin(),
    onLogin: (me) => {
      void garage.load().then(() => garageScreen?.refresh());
      applyGarageAccess(me);
    },
  });

  garageScreen = new GarageScreen(garageEl, TEAMS, DRIVERS, {
    onBack: () => (garageReturn === 'game' ? openGame() : openHome()),
  });

  show('home');
}

main();
