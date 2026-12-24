/**
 * Diagnostyka geometrii toru — reimplementuje flattenPath z łukami,
 * żeby sprawdzić rzeczywiste bounds bez przeglądarki.
 * node scripts/check-geometry.mjs
 */
import { readFileSync } from 'fs';

const svg = readFileSync('./src/tracks/svg/circuit-01.svg', 'utf8');
const dMatch = svg.match(/d="([^"]+)"/s);
const d = dMatch[1].trim();
const upp = 1; // data-units-per-pixel

// ── parsePathData ──────────────────────────────────────────────────────────
function parsePathData(d) {
  const commands = [];
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz][^MmLlHhVvCcSsQqTtAaZz]*/g) ?? [];
  for (const token of tokens) {
    const cmd = token[0];
    const argStr = token.slice(1).trim();
    if (cmd === 'Z' || cmd === 'z') { commands.push({ command: cmd, args: [] }); continue; }
    const isA = cmd === 'A' || cmd === 'a';
    const args = [];
    const re = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
    let m;
    while ((m = re.exec(argStr)) !== null) args.push(Number(m[0]));
    if (isA) {
      for (let i = 0; i + 7 <= args.length; i += 7)
        commands.push({ command: cmd, args: args.slice(i, i+7) });
    } else {
      const arity = 'MLTt'.includes(cmd) ? 2 : 'HhVv'.includes(cmd) ? 1 : 'CcSs'.includes(cmd) ? (cmd==='C'||cmd==='c'?6:4) : 'Qq'.includes(cmd)?4:2;
      for (let i = 0; i + arity <= args.length; i += arity)
        commands.push({ command: cmd, args: args.slice(i, i+arity) });
    }
  }
  return commands;
}

// ── vectorAngle ────────────────────────────────────────────────────────────
function vectorAngle(ux,uy,vx,vy) {
  const dot = ux*vx + uy*vy;
  const len = Math.sqrt((ux*ux+uy*uy)*(vx*vx+vy*vy));
  const cosA = Math.max(-1, Math.min(1, dot/len));
  const angle = Math.acos(cosA);
  return ux*vy - uy*vx < 0 ? -angle : angle;
}

// ── flattenPath (kopia z TrackLoader.ts) ──────────────────────────────────
function flattenPath(commands, upp) {
  const points = [];
  let cx=0,cy=0,startX=0,startY=0;
  for (const cmd of commands) {
    const a = cmd.args.map(v => v*upp);
    switch(cmd.command) {
      case 'M': cx=a[0]; cy=a[1]; startX=cx; startY=cy; points.push([cx,cy]); break;
      case 'm': cx+=a[0]; cy+=a[1]; startX=cx; startY=cy; points.push([cx,cy]); break;
      case 'L': cx=a[0]; cy=a[1]; points.push([cx,cy]); break;
      case 'l': cx+=a[0]; cy+=a[1]; points.push([cx,cy]); break;
      case 'H': cx=a[0]; points.push([cx,cy]); break;
      case 'h': cx+=a[0]; points.push([cx,cy]); break;
      case 'V': cy=a[0]; points.push([cx,cy]); break;
      case 'v': cy+=a[0]; points.push([cx,cy]); break;
      case 'C': case 'c': {
        const x0=cx,y0=cy;
        const rel = cmd.command==='c';
        const x1=rel?cx+a[0]:a[0], y1=rel?cy+a[1]:a[1];
        const x2=rel?cx+a[2]:a[2], y2=rel?cy+a[3]:a[3];
        const x3=rel?cx+a[4]:a[4], y3=rel?cy+a[5]:a[5];
        for(let i=1;i<=16;i++){const t=i/16,mt=1-t;points.push([mt**3*x0+3*mt**2*t*x1+3*mt*t**2*x2+t**3*x3,mt**3*y0+3*mt**2*t*y1+3*mt*t**2*y2+t**3*y3]);}
        cx=x3; cy=y3; break;
      }
      case 'A': case 'a': {
        const raw = cmd.args;
        const isRel = cmd.command==='a';
        let rx=Math.abs(a[0]), ry=Math.abs(a[1]);
        const phi=raw[2]*(Math.PI/180);
        const largeArc=raw[3]!==0, sweep=raw[4]!==0;
        const ex=isRel?cx+a[5]:a[5], ey=isRel?cy+a[6]:a[6];
        if(rx<1e-6||ry<1e-6){points.push([ex,ey]);cx=ex;cy=ey;break;}
        if(Math.abs(cx-ex)<1e-6&&Math.abs(cy-ey)<1e-6)break;
        const cosPhi=Math.cos(phi),sinPhi=Math.sin(phi);
        const dx2=(cx-ex)/2, dy2=(cy-ey)/2;
        const x1p=cosPhi*dx2+sinPhi*dy2, y1p=-sinPhi*dx2+cosPhi*dy2;
        let rx2=rx*rx, ry2=ry*ry;
        const lam=x1p*x1p/rx2+y1p*y1p/ry2;
        if(lam>1){const sq=Math.sqrt(lam);rx*=sq;ry*=sq;rx2=rx*rx;ry2=ry*ry;}
        const num=Math.max(0,rx2*ry2-rx2*y1p*y1p-ry2*x1p*x1p);
        const den=rx2*y1p*y1p+ry2*x1p*x1p;
        const sqrtF=den<1e-10?0:Math.sqrt(num/den);
        const sign=(largeArc!==sweep)?1:-1;
        const cxp=sign*sqrtF*(rx*y1p/ry), cyp=sign*sqrtF*(-ry*x1p/rx);
        const mx=(cx+ex)/2, my=(cy+ey)/2;
        const cx0=cosPhi*cxp-sinPhi*cyp+mx, cy0=sinPhi*cxp+cosPhi*cyp+my;
        const ux=(x1p-cxp)/rx, uy=(y1p-cyp)/ry;
        const vx=(-x1p-cxp)/rx, vy=(-y1p-cyp)/ry;
        const angleStart=vectorAngle(1,0,ux,uy);
        let angleDelta=vectorAngle(ux,uy,vx,vy);
        if(!sweep&&angleDelta>0)angleDelta-=2*Math.PI;
        if(sweep&&angleDelta<0)angleDelta+=2*Math.PI;
        for(let i=1;i<=24;i++){
          const t=i/24, theta=angleStart+t*angleDelta;
          const cosT=Math.cos(theta),sinT=Math.sin(theta);
          points.push([cosPhi*rx*cosT-sinPhi*ry*sinT+cx0, sinPhi*rx*cosT+cosPhi*ry*sinT+cy0]);
        }
        cx=ex; cy=ey; break;
      }
      case 'Z': case 'z': points.push([startX,startY]); cx=startX; cy=startY; break;
    }
  }
  return points;
}

const cmds = parsePathData(d);
console.log('commands:', cmds.length);
const pts = flattenPath(cmds, upp);
console.log('total points:', pts.length);

const xs = pts.map(p=>p[0]), ys = pts.map(p=>p[1]);
const minX=Math.min(...xs), maxX=Math.max(...xs);
const minY=Math.min(...ys), maxY=Math.max(...ys);
const w=maxX-minX, h=maxY-minY;

console.log(`\nbounds: x[${minX.toFixed(2)}, ${maxX.toFixed(2)}] w=${w.toFixed(2)}`);
console.log(`bounds: y[${minY.toFixed(2)}, ${maxY.toFixed(2)}] h=${h.toFixed(2)}`);

const canW=900, canH=700, margin=32;
const scale=Math.min((canW-margin*2)/(w||1),(canH-margin*2)/(h||1));
const offX=margin+((canW-margin*2)-w*scale)/2 - minX*scale;
const offY=margin+((canH-margin*2)-h*scale)/2 - minY*scale;

console.log(`\nscale=${scale.toFixed(4)}, offsetX=${offX.toFixed(1)}, offsetY=${offY.toFixed(1)}`);

// Sprawdź czy punkty leżą w canvas
let outside=0;
for(const [x,y] of pts){
  const sx=x*scale+offX, sy=y*scale+offY;
  if(sx<0||sx>canW||sy<0||sy>canH) outside++;
}
console.log(`Punkty poza canvas (${canW}x${canH}): ${outside}/${pts.length}`);

console.log('\nPierwsze 3 punkty → screen:');
pts.slice(0,3).forEach(([x,y])=>{
  console.log(`  world(${x.toFixed(2)}, ${y.toFixed(2)}) → screen(${(x*scale+offX).toFixed(1)}, ${(y*scale+offY).toFixed(1)})`);
});
