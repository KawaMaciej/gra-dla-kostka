/**
 * Import torów F1 z GeoJSON (ETAP 7-b).
 *
 * Źródło: src/tracks/source/f1-monza-spa.geojson (wyciąg z bacinger/f1-circuits, MIT — patrz
 * src/tracks/source/F1-CIRCUITS-LICENSE.md). Dla każdego toru:
 *   1. rzut lon/lat → metry (projekcja równokątna wokół środka toru, północ u góry),
 *   2. wygładzenie centripetal Catmull-Rom (bez przestrzeliwań przy długich prostych),
 *   3. próbkowanie co STEP_M metrów i zapis zamkniętej ścieżki `data-role="center"` do SVG.
 *
 * Uruchomienie: npx tsx scripts/import-f1-tracks.ts
 * Pit lane generuje osobno `scripts/gen-pit-lane.ts` (po dopisaniu torów do TRACKS).
 */
import fs from 'node:fs';

const SOURCE = 'src/tracks/source/f1-monza-spa.geojson';
const STEP_M = 4;
const EARTH_R = 6371000;
const MARGIN_M = 60;

interface Pt { x: number; y: number }

const TRACKS: Record<string, { name: string; country: string; note: string }> = {
  'Autodromo Nazionale Monza': { name: 'Monza', country: 'IT', note: 'Autodromo Nazionale Monza' },
  'Circuit de Spa-Francorchamps': { name: 'Spa-Francorchamps', country: 'BE', note: 'Circuit de Spa-Francorchamps' },
};

/** Centripetal Catmull-Rom (alpha 0.5): odcinek p1→p2, sterowany p0 i p3. */
function crSegment(p0: Pt, p1: Pt, p2: Pt, p3: Pt, samples: number): Pt[] {
  const t = (a: Pt, b: Pt, ti: number) => ti + Math.pow(Math.hypot(b.x - a.x, b.y - a.y), 0.5);
  const t0 = 0;
  const t1 = t(p0, p1, t0);
  const t2 = t(p1, p2, t1);
  const t3 = t(p2, p3, t2);
  const out: Pt[] = [];
  for (let k = 0; k < samples; k++) {
    const u = t1 + (t2 - t1) * (k / samples);
    const lerp = (a: Pt, b: Pt, ta: number, tb: number): Pt => {
      const w = (u - ta) / (tb - ta);
      return { x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w };
    };
    const a1 = lerp(p0, p1, t0, t1);
    const a2 = lerp(p1, p2, t1, t2);
    const a3 = lerp(p2, p3, t2, t3);
    const b1 = lerp(a1, a2, t0, t2);
    const b2 = lerp(a2, a3, t1, t3);
    out.push(lerp(b1, b2, t1, t2));
  }
  return out;
}

/** Ponowne próbkowanie zamkniętej polilinii co `step` metrów (po długości łuku). */
function resample(pts: Pt[], step: number): Pt[] {
  const out: Pt[] = [];
  let carry = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    let d = step - carry;
    while (d <= len) {
      const w = d / len;
      out.push({ x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w });
      d += step;
    }
    carry = len - (d - step);
  }
  return out;
}

function toMetres(coords: number[][], lon0: number, lat0: number): Pt[] {
  const kx = EARTH_R * Math.cos((lat0 * Math.PI) / 180) * (Math.PI / 180);
  const ky = EARTH_R * (Math.PI / 180);
  return coords.map(([lon, lat]) => ({ x: (lon - lon0) * kx, y: -(lat - lat0) * ky }));
}

function buildSvg(id: string, name: string, country: string, note: string, pts: Pt[]): string {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs) - MARGIN_M;
  const minY = Math.min(...ys) - MARGIN_M;
  const w = Math.max(...xs) - minX + MARGIN_M;
  const h = Math.max(...ys) - minY + MARGIN_M;
  const f = (n: number) => n.toFixed(2);
  const d = 'M ' + pts.map((p) => `${f(p.x)} ${f(p.y)}`).join(' L ') + ' Z';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(minX)} ${f(minY)} ${f(w)} ${f(h)}" data-units-per-pixel="1">
  <!--
    ${id} "${name}" (${country}) — prawdziwy układ toru F1 z danych GeoJSON (ETAP 7-b).
    Źródło geometrii: bacinger/f1-circuits (MIT), ${note}. Wygładzone i przeliczone na metry
    przez scripts/import-f1-tracks.ts. Zamknięta pętla, unitsPerPixel = 1 → 1 jednostka = 1 m.
  -->
  <path
    data-role="center"
    d="${d}"
  />
</svg>
`;
}

const fc = JSON.parse(fs.readFileSync(SOURCE, 'utf8')) as {
  features: { properties: { Name: string }; geometry: { coordinates: number[][] } }[];
};

const ids: Record<string, string> = { 'Autodromo Nazionale Monza': 'circuit-03', 'Circuit de Spa-Francorchamps': 'circuit-04' };
for (const feature of fc.features) {
  const name = feature.properties.Name;
  const meta = TRACKS[name];
  if (!meta) continue;
  let coords = feature.geometry.coordinates;
  if (coords.length > 1 && coords[0][0] === coords[coords.length - 1][0] && coords[0][1] === coords[coords.length - 1][1]) {
    coords = coords.slice(0, -1);
  }
  const lon0 = coords.reduce((s, c) => s + c[0], 0) / coords.length;
  const lat0 = coords.reduce((s, c) => s + c[1], 0) / coords.length;
  const raw = toMetres(coords, lon0, lat0);
  const smooth: Pt[] = [];
  for (let i = 0; i < raw.length; i++) {
    const p0 = raw[(i - 1 + raw.length) % raw.length];
    const p1 = raw[i];
    const p2 = raw[(i + 1) % raw.length];
    const p3 = raw[(i + 2) % raw.length];
    smooth.push(...crSegment(p0, p1, p2, p3, 16));
  }
  const pts = resample(smooth, STEP_M);
  const id = ids[name];
  const file = `src/tracks/svg/${id}.svg`;
  fs.writeFileSync(file, buildSvg(id, meta.name, meta.country, meta.note, pts));
  console.log(`${id} ${meta.name}: ${pts.length} punktów, ~${(pts.length * STEP_M / 1000).toFixed(2)} km`);
}
