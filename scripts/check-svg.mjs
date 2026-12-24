import fs from 'fs';

const svg = fs.readFileSync('src/tracks/svg/circuit-01.svg', 'utf8');
const m = svg.match(/d="([\s\S]*?)"/);
const d = m[1];
const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz][^MmLlHhVvCcSsQqTtAaZz]*/g) ?? [];
console.log('tokens:', tokens.length);
for (const t of tokens) console.log(JSON.stringify(t.trim().slice(0, 80)));