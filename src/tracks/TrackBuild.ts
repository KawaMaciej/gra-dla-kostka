/**
 * TrackBuild — buduje `Track` z surowego SVG + metadanych.
 *
 * Bez importu listy torów (TrackSources), bo ten plik ładuje SVG przez Vite (`?raw`).
 * Dzięki temu działa też na serwerze (Node).
 */

import type { Track } from './Track';
import { buildTrackGeometry, type BuildOptions } from './TrackBuilder';
import { validateTrackGeometry, type ValidationResult } from './TrackValidator';

/** Źródło toru: id, nazwa, kraj i surowy SVG. */
export interface TrackSvgSource {
  id: string;
  name: string;
  country: string;
  svg: string;
}

export interface TrackBuildResult {
  track: Track;
  validation: ValidationResult;
}

export function buildTrack(source: TrackSvgSource): TrackBuildResult {
  const options: BuildOptions = {
    id: source.id,
    name: source.name,
    country: source.country,
    sectorCount: 3,
    defaultWidth: 12,
    direction: 1,
  };

  const geometry = buildTrackGeometry(source.svg, options);
  const validation = validateTrackGeometry(geometry);

  const track: Track = {
    id: source.id,
    name: source.name,
    country: source.country,
    length: geometry.length,
    laps: 12,
    character: source.id === 'circuit-01' || source.id === 'circuit-03' ? 'power' : 'technical',
    geometry,
    sourcePath: source.svg,
  };

  return { track, validation };
}
