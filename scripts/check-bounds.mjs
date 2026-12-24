/**
 * Diagnostyka bounds toru i obliczonej skali/offsetu.
 * Uruchom: node scripts/check-bounds.mjs
 */
import { readFileSync } from 'fs';

const svg = readFileSync('./src/tracks/svg/circuit-01.svg', 'utf8');

const vbMatch = svg.match(/viewBox="([^"]+)"/);
console.log('viewBox:', vbMatch?.[1]);

const uppMatch = svg.match(/data-units-per-pixel="([^"]+)"/);
const upp = Number(uppMatch?.[1] ?? '1');
console.log('unitsPerPixel:', upp);

const dMatch = svg.match(/d="([^"]+)"/s);
const d = dMatch?.[1].trim() ?? '';

const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz][^MmLlHhVvCcSsQqTtAaZz]*/g) ?? [];
console.log('\nKomendy:', tokens.length);
tokens.forEach(t => console.log(' ', t.trim()));

// Zbierz punkty końcowe × upp
let cx = 0, cy = 0;
const pts = [];

for (const token of tokens) {
  const cmd = token[0];
  const nums = (token.slice(1).match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number);

  if (cmd === 'M') { cx = nums[0]*upp; cy = nums[1]*upp; pts.push([cx, cy]); }
  else if (cmd === 'L') { cx = nums[0]*upp; cy = nums[1]*upp; pts.push([cx, cy]); }
  else if (cmd === 'A') { cx = nums[5]*upp; cy = nums[6]*upp; pts.push([cx, cy]); }
  else if (cmd === 'Z') { pts.push([pts[0][0], pts[0][1]]); }
}

const xs = pts.map(p => p[0]);
const ys = pts.map(p => p[1]);
const minX = Math.min(...xs), maxX = Math.max(...xs);
const minY = Math.min(...ys), maxY = Math.max(...ys);
const w = maxX - minX, h = maxY - minY;

console.log('\nBounds (punkty końcowe × upp):');
console.log(' minX:', minX, 'maxX:', maxX, 'w:', w);
console.log(' minY:', minY, 'maxY:', maxY, 'h:', h);

const canvasW = 900, canvasH = 700, margin = 32;
const scale = Math.min((canvasW - margin*2) / (w||1), (canvasH - margin*2) / (h||1));
const offsetX = margin + ((canvasW - margin*2) - w * scale) / 2 - minX * scale;
const offsetY = margin + ((canvasH - margin*2) - h * scale) / 2 - minY * scale;

console.log(`\nDla canvas ${canvasW}x${canvasH} (margin ${margin}):`);
console.log(' scale:', scale.toFixed(4));
console.log(' offsetX:', offsetX.toFixed(1), 'offsetY:', offsetY.toFixed(1));

pts.forEach((p, i) => {
  console.log(` [${i}] world(${p[0]}, ${p[1]}) → screen(${(p[0]*scale+offsetX).toFixed(1)}, ${(p[1]*scale+offsetY).toFixed(1)})`);
});
