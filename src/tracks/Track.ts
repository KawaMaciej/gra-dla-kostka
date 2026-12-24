import type { TrackGeometry } from './TrackGeometry';

/**
 * Tor — kontener na geometrię + metadane wyścigu.
 *
 * `TrackGeometry` jest obliczany raz (w `TrackLoader`) i cache'owany.
 * Render i fizyka korzystają z gotowych próbek, nie z surowego SVG.
 */
export interface Track {
  /** Identyfikator (`circuit-01`). */
  id: string;
  /** Nazwa wyświetlana. */
  name: string;
  /** Kraj / miasto. */
  country: string;
  /** Długość (metry). */
  length: number;
  /** Liczba okrążeń wyścigu. */
  laps: number;
  /** Charakterystyka (demo). */
  character: 'power' | 'technical' | 'mixed';
  /** Geometria. */
  geometry: TrackGeometry;
  /** Ścieżka źródłowa SVG (do debug). */
  sourcePath: string;
}

export function trackDisplayName(track: Track): string {
  return track.name;
}