/**
 * TrackData — zestaw wszystkich torów z przeglądarki (SVG przez Vite).
 * Sama budowa toru jest w TrackBuild.ts (używa jej też serwer).
 */

import { buildTrack, type TrackBuildResult } from './TrackBuild';
import { TRACK_SVG_SOURCES } from './TrackSources';

export { buildTrack };
export type { TrackBuildResult };

export function buildAllTracks(): TrackBuildResult[] {
  return TRACK_SVG_SOURCES.map(buildTrack);
}
