/**
 * TrackData — buduje `Track` z surowego SVG + metadanych.
 */

import type { Track } from './Track';
import { buildTrackGeometry, type BuildOptions } from './TrackBuilder';
import { validateTrackGeometry, type ValidationResult } from './TrackValidator';
import { TRACK_SVG_SOURCES, type TrackSvgSource } from './TrackSources';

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

export function buildAllTracks(): TrackBuildResult[] {
  return TRACK_SVG_SOURCES.map(buildTrack);
}