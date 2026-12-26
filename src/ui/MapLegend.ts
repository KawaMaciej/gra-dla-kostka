/**
 * MapLegend — legenda mapy toru (ETAP 6, D3): tor, linia pit lane, sektory, linia start/meta.
 * Kolory sektorów pochodzą z geometrii toru; kolory pozostałych elementów zgodne z TrackRenderer.
 */
import type { TrackSector } from '../tracks/TrackGeometry';

const TRACK_COLOR = '#243352';
const PIT_COLOR = '#2b3b5c';
const WORK_COLOR = '#34466e';
const START_COLOR = '#ffffff';

export class MapLegend {
  private el: HTMLElement;

  constructor(container: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'map-legend';
    this.el.setAttribute('aria-label', 'Legenda mapy');
    container.append(this.el);
  }

  /** Buduje legendę dla toru o podanych sektorach. */
  setTrack(sectors: TrackSector[], hasPitLane: boolean): void {
    this.el.textContent = '';
    this.addItem('Tor', TRACK_COLOR);
    if (hasPitLane) {
      this.addItem('Pit lane (szybki)', PIT_COLOR);
      this.addItem('Pit lane (roboczy)', WORK_COLOR);
    }
    for (const sector of sectors) this.addItem(sector.label, sector.color);
    this.addItem('Start / meta', START_COLOR);
  }

  private addItem(label: string, color: string): void {
    const row = document.createElement('div');
    row.className = 'map-legend-item';
    const swatch = document.createElement('span');
    swatch.className = 'map-legend-swatch';
    swatch.style.background = color;
    const text = document.createElement('span');
    text.textContent = label;
    row.append(swatch, text);
    this.el.append(row);
  }
}
