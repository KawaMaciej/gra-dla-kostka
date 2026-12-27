/**
 * Generator linii pit lane (ETAP 5, projekt.md §4).
 *
 * Dla każdego toru wyprowadza z osi toru osobną ścieżkę `data-role="pit"`:
 *  - wjazd z osi toru na odcinku [entry, exit] (rampa 60 m do odsunięcia),
 *  - równoległa linia pit lane w odsunięciu PIT_OFFSET_M w lewo,
 *  - powrót na oś toru przy `exit`,
 *  - zamknięcie pętli daleko od linii (60 m), żeby rzut punktu nie trafił w odcinek zamykający.
 *  Współrzędne wjazdu i wyjścia zapisywane są w atrybutach data-entry / data-exit.
 *
 * Uruchomienie: npx tsx scripts/gen-pit-lane.ts
 * Zapisuje ścieżkę do src/tracks/svg/<id>.svg (zastępuje istniejącą `data-role="pit"`).
 */
import fs from 'node:fs';
import './support/svgStub';
import { buildTrackGeometry } from '../src/tracks/TrackBuilder';

const PIT_OFFSET_M = 14;
const RAMP_M = 60;
const FAR_OFFSET_M = 60;
const STEP_M = 4;

/** Odcinki wjazdu/wyjazdu wybrane na prostych (patrz diagnostyka prostych w RAPORT_ETAP5.md). */
const TRACKS: Record<string, { entry: number; exit: number }> = {
  'circuit-01': { entry: 60, exit: 440 },
  'circuit-02': { entry: 280, exit: 500 },
  // ETAP 7-b: proste z importu prawdziwych torów (scripts/import-f1-tracks.ts).
  'circuit-03': { entry: 60, exit: 500 },
  'circuit-04': { entry: 1560, exit: 2000 },
};

function smoothstep(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

for (const [id, { entry, exit }] of Object.entries(TRACKS)) {
  const file = `src/tracks/svg/${id}.svg`;
  const svg = fs.readFileSync(file, 'utf8');
  const geometry = buildTrackGeometry(svg, { id, name: id, country: 'XX', sectorCount: 3, defaultWidth: 12, direction: 1 });
  const pts = geometry.points;
  const at = (s: number) => {
    let lo = 0;
    let hi = pts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pts[mid].distance < s) lo = mid + 1; else hi = mid;
    }
    return pts[lo];
  };

  const coords: string[] = [];
  const push = (x: number, y: number) => coords.push(`${x.toFixed(2)} ${y.toFixed(2)}`);
  const offsetPoint = (s: number, off: number) => {
    const p = at(s);
    return { x: p.position.x + p.normal.x * off, y: p.position.y + p.normal.y * off };
  };
  const offAt = (s: number) => PIT_OFFSET_M * smoothstep(Math.min((s - entry) / RAMP_M, (exit - s) / RAMP_M));

  for (let s = entry; s <= exit + 1e-6; s += STEP_M) {
    const q = offsetPoint(s, offAt(s));
    push(q.x, q.y);
  }
  const last = offsetPoint(exit, 0);
  push(last.x, last.y);
  // Zamknięcie daleko od linii: wyjście → 60 m w lewo → 60 m w lewo nad wjazdem → wjazd.
  const farExit = offsetPoint(exit, FAR_OFFSET_M);
  const farEntry = offsetPoint(entry, FAR_OFFSET_M);
  push(farExit.x, farExit.y);
  push(farEntry.x, farEntry.y);

  const d = `M ${coords[0]} ` + coords.slice(1).map((c) => `L ${c}`).join(' ') + ' Z';
  const e0 = offsetPoint(entry, 0);
  const pathEl = `  <path\n    data-role="pit"\n    data-entry="${e0.x.toFixed(2)} ${e0.y.toFixed(2)}"\n    data-exit="${last.x.toFixed(2)} ${last.y.toFixed(2)}"\n    d="${d}"\n  />\n`;
  const cleaned = svg.replace(/  <path\s+data-role="pit"[\s\S]*?\/>\n/, '');
  const out = cleaned.replace(/<\/svg>\s*$/, `${pathEl}</svg>\n`);
  fs.writeFileSync(file, out);
  console.log(`${id}: pit ${coords.length} punktów, wjazd ${entry} m, wyjazd ${exit} m`);
}
