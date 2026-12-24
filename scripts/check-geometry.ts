/**
 * Diagnostyka geometrii toru po pełnym przetworzeniu (flattenPath z łukami).
 * Uruchom: npx tsx scripts/check-geometry.ts
 */
import { JSDOM } from 'jsdom';
import { readFileSync } from 'fs';

// Ustaw globalny DOMParser (wymaga jsdom)
const dom = new JSDOM('');
(global as any).DOMParser = dom.window.DOMParser;

import { parseSvg, parsePathData, flattenPath } from '../src/tracks/TrackLoader';

const svg = readFileSync('./src/tracks/svg/circuit-01.svg', 'utf8');
const parsed = parseSvg(svg);
console.log('unitsPerPixel:', parsed.unitsPerPixel);
console.log('paths:', parsed.paths.length);

const center = parsed.paths.find(p => p.role === 'center') ?? parsed.paths[0];
const cmds = parsePathData(center.d);
console.log('commands:', cmds.length);

const pts = flattenPath(cmds, parsed.unitsPerPixel);
console.log('flattened points:', pts.length);

const xs = pts.map(p => p.x);
const ys = pts.map(p => p.y);
const minX = Math.min(...xs), maxX = Math.max(...xs);
const minY = Math.min(...ys), maxY = Math.max(...ys);
console.log('bounds: minX', minX.toFixed(2), 'maxX', maxX.toFixed(2), 'w', (maxX-minX).toFixed(2));
console.log('bounds: minY', minY.toFixed(2), 'maxY', maxY.toFixed(2), 'h', (maxY-minY).toFixed(2));

// Pierwsze i ostatnie punkty
console.log('\nPierwsze 3:', pts.slice(0,3).map(p=>`(${p.x.toFixed(1)},${p.y.toFixed(1)})`));
console.log('Ostatnie 3:', pts.slice(-3).map(p=>`(${p.x.toFixed(1)},${p.y.toFixed(1)})`));
