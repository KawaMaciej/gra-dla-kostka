/**
 * Tory po stronie serwera. `TrackSources.ts` ładuje SVG przez Vite (`?raw`), więc w Node
 * czytamy te same pliki z katalogu. Id toru = nazwa pliku bez `.svg` (jak w TrackSources.ts).
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TrackSvgSource } from '../src/tracks/TrackBuild';

const SVG_DIR = join(import.meta.dirname, '..', 'src', 'tracks', 'svg');

export function loadTrackSources(): TrackSvgSource[] {
  return readdirSync(SVG_DIR)
    .filter((f) => f.endsWith('.svg'))
    .sort()
    .map((f) => {
      const id = f.slice(0, -'.svg'.length);
      return { id, name: id, country: '', svg: readFileSync(join(SVG_DIR, f), 'utf8') };
    });
}
