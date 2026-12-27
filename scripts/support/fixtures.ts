/** Wspólne dane testowe: geometria torów i tor do Game. */
import fs from 'node:fs';
import './svgStub';
import type { TrackGeometry } from '../../src/tracks/TrackGeometry';
import type { Track } from '../../src/tracks/Track';

const { buildTrackGeometry } = await import('../../src/tracks/TrackBuilder');

export const TRACK_IDS = ['circuit-01', 'circuit-02', 'circuit-03', 'circuit-04'] as const;

export function loadGeometry(id: string): TrackGeometry {
  return buildTrackGeometry(fs.readFileSync(`src/tracks/svg/${id}.svg`, 'utf8'), {
    id, name: id, country: 'XX', sectorCount: 3, defaultWidth: 12, direction: 1,
  });
}

export function makeTrack(id: string, laps: number): Track {
  const geometry = loadGeometry(id);
  return {
    id, name: id, country: 'XX', length: geometry.length, laps,
    character: 'power', geometry, sourcePath: '',
  };
}
