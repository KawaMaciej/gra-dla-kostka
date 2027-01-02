/**
 * TrackLoader — wczytuje surowe pliki SVG torów (fetch + ?import).
 *
 * Vite importuje `?raw` jako string.
 */

export type { TrackSvgSource } from './TrackBuild';
import type { TrackSvgSource } from './TrackBuild';

import circuit01 from './svg/circuit-01.svg?raw';
import circuit02 from './svg/circuit-02.svg?raw';
import circuit03 from './svg/circuit-03.svg?raw';
import circuit04 from './svg/circuit-04.svg?raw';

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
  // ETAP 7-b: prawdziwe układy (dane MIT, patrz src/tracks/source/F1-CIRCUITS-LICENSE.md).
  {
    id: 'circuit-03',
    name: 'Monza',
    country: 'IT',
    svg: circuit03,
  },
  {
    id: 'circuit-04',
    name: 'Spa-Francorchamps',
    country: 'BE',
    svg: circuit04,
  },
];