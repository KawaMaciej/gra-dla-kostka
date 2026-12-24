/**
 * TrackLoader — wczytuje surowe pliki SVG torów (fetch + ?import).
 *
 * Vite importuje `?raw` jako string.
 */

export interface TrackSvgSource {
  id: string;
  name: string;
  country: string;
  svg: string;
}

import circuit01 from './svg/circuit-01.svg?raw';
import circuit02 from './svg/circuit-02.svg?raw';

export const TRACK_SVG_SOURCES: TrackSvgSource[] = [
  {
    id: 'circuit-01',
    name: 'Aurora Ring',
    country: 'DE',
    svg: circuit01,
  },
  {
    id: 'circuit-02',
    name: 'Meridian Loop',
    country: 'FR',
    svg: circuit02,
  },
];