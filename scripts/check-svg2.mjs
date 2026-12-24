import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const parse = require('svg-path-parser');

const svg = fs.readFileSync('src/tracks/svg/circuit-01.svg', 'utf8');
const d = svg.match(/d="([\s\S]*?)"/)[1];
const cmds = parse(d);
console.log('cmds:', cmds.length);
for (const c of cmds) {
  console.log(c.code, c.command, JSON.stringify({
    x: c.x, y: c.y, rx: c.rx, ry: c.ry,
    x1: c.x1, y1: c.y1, x2: c.x2, y2: c.y2,
    relative: c.relative,
  }));
}