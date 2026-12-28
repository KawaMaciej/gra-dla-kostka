/**
 * DriverPanel — prawy panel z wybranym kierowcą.
 */

import type { Driver } from '../drivers/Driver';
import type { Team } from '../teams/Team';
import { FUEL_CAPACITY_KG } from '../config/settings';

/** Czas sektora do wyświetlenia: `best` koloruje fioletem (rekord wyścigu) lub zielenią (najlepszy osobisty). */
export interface SectorPanelData {
  time: number | null;
  best: 'race' | 'personal' | null;
}

export interface DriverPanelData {
  driver: Driver;
  team: Team;
  speed: number;    // km/h
  lateralOffset: number; // m od osi toru; dodatnie = w lewo
  lateralG: number;      // przyspieszenie boczne (g)
  tireTemp: number; // °C
  tireWear: number; // 0–100 %
  fuel: number;     // kg
  tech: number;     // 0–100 %
  lap: number;
  lapTime: number;  // s
  bestLap: number | null; // s
  /** Mieszanka opon (ETAP 5) — etykieta i kolor. */
  tyreLabel: string;
  tyreColor: string;
  /** Status pit stopu (tekst). */
  pitText: string;
  /** Czasy sektorów ostatnio ukończonego okrążenia (ETAP 3). */
  sectors: SectorPanelData[];
  rank: number;
}

export class DriverPanel {
  private container: HTMLElement;

  // Pola nagłówka
  private elNum!:    HTMLElement;
  private elName!:   HTMLElement;
  private elTeam!:   HTMLElement;
  private elCountry!: HTMLElement;

  // Pola statystyk
  private elRank!:     HTMLElement;
  private elLateral!:  HTMLElement;
  private elLateralG!: HTMLElement;
  private elLap!:      HTMLElement;
  private elSpeed!:    HTMLElement;
  private elLapTime!:  HTMLElement;
  private elBestLap!:  HTMLElement;
  private elSectors!:  HTMLElement;
  private elTyre!:     HTMLElement;
  private elPit!:      HTMLElement;

  // Pola z paskami
  private elTireTempVal!: HTMLElement;
  private elTireWearVal!: HTMLElement;
  private elTireWearBar!: HTMLElement;
  private elFuelVal!:     HTMLElement;
  private elFuelBar!:     HTMLElement;
  private elTechVal!:     HTMLElement;
  private elTechBar!:     HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;
    this.build();
  }

  private build(): void {
    this.container.innerHTML = '';
    this.container.classList.add('driver-panel');

    // ── Nagłówek ──────────────────────────────────────────
    const header = el('div', 'driver-panel-header');
    const title  = el('div', 'driver-panel-title');
    title.textContent = 'WYBRANY KIEROWCA';

    const nameRow = el('div', 'dp-name-row');
    this.elNum  = el('div', 'driver-num');
    this.elName = el('div', 'driver-name');
    nameRow.append(this.elNum, this.elName);

    this.elTeam    = el('div', 'driver-team');
    this.elCountry = el('div', 'driver-country');

    header.append(title, nameRow, this.elTeam, this.elCountry);

    // ── Statystyki ─────────────────────────────────────────
    const stats = el('div', 'driver-stats');

    // Pozycja / okrążenie
    const row1 = el('div', 'dp-row2');
    const posBlock  = this.makeStatBlock('POZYCJA');
    const lapBlock  = this.makeStatBlock('OKRĄŻENIE');
    this.elRank = posBlock.val;
    this.elLap  = lapBlock.val;
    row1.append(posBlock.wrap, lapBlock.wrap);

    // Prędkość
    const speedBlock = this.makeStatBlock('PRĘDKOŚĆ');
    this.elSpeed = speedBlock.val;

    const lateralBlock = this.makeStatBlock('POZYCJA BOCZNA');
    this.elLateral = lateralBlock.val;
    const latGBlock = this.makeStatBlock('PRZYSP. BOCZNE');
    this.elLateralG = latGBlock.val;

    const ltBlock   = this.makeStatBlock('CZAS OKRĄŻENIA');
    const bestBlock = this.makeStatBlock('BEST LAP');
    this.elLapTime = ltBlock.val;
    this.elBestLap = bestBlock.val;

    const sectorBlock = this.makeStatBlock('SEKTORY');
    this.elSectors = sectorBlock.val;

    const tyreBlockUi = this.makeStatBlock('MIESZANKA');
    this.elTyre = tyreBlockUi.val;
    const pitBlock = this.makeStatBlock('PIT STOP');
    this.elPit = pitBlock.val;

    const tireBlock = this.makeStatBlock('TEMP. OPON');
    this.elTireTempVal = tireBlock.val;

    // Zużycie opon (z paskiem)
    const wearBlock = this.makeBarBlock('ZUŻYCIE OPON');
    this.elTireWearVal = wearBlock.val;
    this.elTireWearBar = wearBlock.bar;

    // Paliwo (z paskiem)
    const fuelBlock = this.makeBarBlock('PALIWO');
    this.elFuelVal = fuelBlock.val;
    this.elFuelBar = fuelBlock.bar;

    // Stan techniczny (z paskiem)
    const techBlock = this.makeBarBlock('STAN TECH.');
    this.elTechVal = techBlock.val;
    this.elTechBar = techBlock.bar;

    stats.append(
      row1,
      speedBlock.wrap,
      lateralBlock.wrap,
      latGBlock.wrap,
      ltBlock.wrap,
      bestBlock.wrap,
      sectorBlock.wrap,
      tyreBlockUi.wrap,
      pitBlock.wrap,
      tireBlock.wrap,
      wearBlock.wrap,
      fuelBlock.wrap,
      techBlock.wrap,
    );

    this.container.append(header, stats);
  }

  private makeStatBlock(label: string): { wrap: HTMLElement; val: HTMLElement } {
    const wrap    = el('div', 'stat-block');
    const lbl     = el('div', 'stat-label');
    lbl.textContent = label;
    const val     = el('span', 'stat-value');
    wrap.append(lbl, val);
    return { wrap, val };
  }

  private makeBarBlock(label: string): { wrap: HTMLElement; val: HTMLElement; bar: HTMLElement } {
    const wrap    = el('div', 'stat-block');
    const lbl     = el('div', 'stat-label');
    lbl.textContent = label;
    const valRow  = el('div', 'dp-bar-row');
    const val     = el('span', 'stat-value');
    const barWrap = el('div', 'stat-bar-wrap');
    const bar     = el('div', 'stat-bar');
    barWrap.append(bar);
    valRow.append(val, barWrap);
    wrap.append(lbl, valRow);
    return { wrap, val, bar };
  }

  update(data: DriverPanelData): void {
    // Nagłówek
    this.elNum.textContent     = `#${data.driver.number}`;
    this.elNum.style.color     = data.team.color;
    this.elName.textContent    = `${data.driver.firstName} ${data.driver.lastName}`;
    this.elTeam.textContent    = data.team.name;
    this.elTeam.style.color    = data.team.color;
    this.elCountry.textContent = data.driver.country;

    // Klasyfikacja
    this.elRank.textContent = `P${data.rank}`;
    this.elLap.textContent  = `${data.lap}`;

    // Prędkość
    this.elSpeed.innerHTML =
      `${data.speed.toFixed(0)}<span class="stat-unit">km/h</span>`;

    // Pozycja boczna: dodatnie odchylenie = w lewo od kierunku jazdy.
    const offset = data.lateralOffset;
    const side = Math.abs(offset) < 0.05 ? 'środek' : offset > 0 ? 'lewo' : 'prawo';
    this.elLateral.innerHTML =
      `${Math.abs(offset).toFixed(1)}<span class="stat-unit">m ${side}</span>`;
    this.elLateralG.innerHTML =
      `${data.lateralG.toFixed(2)}<span class="stat-unit">g</span>`;

    // Czas okrążenia
    this.elLapTime.textContent = formatTime(data.lapTime);
    this.elBestLap.textContent = data.bestLap !== null ? formatTime(data.bestLap) : '—';

    // Mieszanka i pit stop (ETAP 5)
    this.elTyre.innerHTML = `<span style="color:${data.tyreColor}">${data.tyreLabel}</span>`;
    this.elPit.textContent = data.pitText;

    // Sektory: fiolet = rekord wyścigu, zieleń = najlepszy czas osobisty
    this.elSectors.innerHTML = data.sectors
      .map((s, i) => {
        const color = s.best === 'race' ? '#b15cff' : s.best === 'personal' ? '#00e676' : '#e0e0e0';
        const text = s.time !== null && s.time > 0 ? s.time.toFixed(3) : '—';
        return `<span style="color:${color}">S${i + 1} ${text}</span>`;
      })
      .join(' &nbsp; ');

    // Temperatura opon
    const tempColor = data.tireTemp < 70 ? '#8ecae6' : data.tireTemp > 100 ? '#ff6b35' : '#00e676';
    this.elTireTempVal.innerHTML =
      `${data.tireTemp.toFixed(0)}<span class="stat-unit">°C</span>`;
    this.elTireTempVal.style.color = tempColor;

    // Zużycie opon (0=nowe → 100%=zużyte)
    const wearPct = Math.min(data.tireWear, 100);
    this.elTireWearVal.innerHTML = `${wearPct.toFixed(0)}<span class="stat-unit">%</span>`;
    this.elTireWearBar.style.width = `${wearPct}%`;
    this.elTireWearBar.className   = `stat-bar ${wearPct > 70 ? 'red' : wearPct > 40 ? 'yellow' : 'green'}`;

    // Paliwo (maks. z config: FUEL_CAPACITY_KG)
    const fuelPct = Math.min((data.fuel / FUEL_CAPACITY_KG) * 100, 100);
    this.elFuelVal.innerHTML = `${data.fuel.toFixed(1)}<span class="stat-unit">kg</span>`;
    this.elFuelBar.style.width = `${fuelPct}%`;
    this.elFuelBar.className   = `stat-bar ${fuelPct < 20 ? 'red' : fuelPct < 40 ? 'yellow' : 'blue'}`;

    // Stan techniczny
    const techPct = Math.min(data.tech, 100);
    this.elTechVal.innerHTML   = `${techPct.toFixed(0)}<span class="stat-unit">%</span>`;
    this.elTechBar.style.width = `${techPct}%`;
    this.elTechBar.className   = `stat-bar ${techPct < 60 ? 'red' : techPct < 80 ? 'yellow' : 'green'}`;
  }
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}

function formatTime(s: number): string {
  if (!Number.isFinite(s) || s <= 0) return '—';
  const m  = Math.floor(s / 60);
  const ss = (s % 60).toFixed(3).padStart(6, '0');
  return `${m}:${ss}`;
}
