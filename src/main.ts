import { App } from './App';
import { DRIVERS } from './data/drivers';
import { TEAMS } from './data/teams';
import { garage } from './garage/GarageStore';
import { buildHomeScreen } from './ui/HomeScreen';
import { GarageScreen } from './ui/GarageScreen';

/**
 * Punkt wejścia: trzy ekrany w `#app` — strona główna, gra (`App`) i garaż.
 * Pokazany jest zawsze jeden; gra tworzona jest przy pierwszym „Graj”.
 */
type ScreenName = 'home' | 'game' | 'garage';

function main(): void {
  const root = document.getElementById('app')!;
  const homeEl = document.createElement('div');
  const gameEl = document.createElement('div');
  const garageEl = document.createElement('div');
  homeEl.className = 'screen';
  gameEl.className = 'screen';
  garageEl.className = 'screen';
  root.append(homeEl, gameEl, garageEl);

  let app: App | null = null;
  let garageReturn: ScreenName = 'home';

  const show = (name: ScreenName): void => {
    homeEl.classList.toggle('hidden', name !== 'home');
    gameEl.classList.toggle('hidden', name !== 'game');
    garageEl.classList.toggle('hidden', name !== 'garage');
  };

  const openGame = (): void => {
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
    show('home');
  };

  const openGarage = (from: ScreenName): void => {
    garageReturn = from;
    app?.suspend();
    show('garage');
  };

  buildHomeScreen(homeEl, {
    onPlay: () => openGame(),
    onGarage: () => openGarage('home'),
  });

  new GarageScreen(garageEl, TEAMS, DRIVERS, {
    onBack: () => (garageReturn === 'game' ? openGame() : openHome()),
  });

  show('home');
}

main();
