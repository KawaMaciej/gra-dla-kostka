import { readFileSync } from 'fs';

const svg = readFileSync('./src/tracks/svg/circuit-01.svg', 'utf8');
const dMatch = svg.match(/d="([^"]+)"/s);
const d = dMatch[1].trim();

function vectorAngle(ux,uy,vx,vy) {
  const dot = ux*vx + uy*vy;
  const len = Math.sqrt((ux*ux+uy*uy)*(vx*vx+vy*vy));
  if(len < 1e-10) return 0;
  const cosA = Math.max(-1, Math.min(1, dot/len));
  const angle = Math.acos(cosA);
  return ux*vy - uy*vx < 0 ? -angle : angle;
}

// Przetestuj każdy łuk osobno
const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz][^MmLlHhVvCcSsQqTtAaZz]*/g) ?? [];
let cx=0, cy=0;
let arcIdx=0;

for (const token of tokens) {
  const cmd = token[0];
  const nums = (token.slice(1).match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi)??[]).map(Number);

  if (cmd === 'M') { cx=nums[0]; cy=nums[1]; continue; }
  if (cmd === 'L') { cx=nums[0]; cy=nums[1]; continue; }
  if (cmd === 'Z') { continue; }

  if (cmd !== 'A') continue;

  arcIdx++;
  const raw = nums;
  let rx=Math.abs(raw[0]), ry=Math.abs(raw[1]);
  const phi=raw[2]*(Math.PI/180);
  const largeArc=raw[3]!==0, sweep=raw[4]!==0;
  const ex=raw[5], ey=raw[6];

  console.log(`\nArc #${arcIdx}: from(${cx},${cy}) to(${ex},${ey}) rx=${rx} ry=${ry} largeArc=${largeArc} sweep=${sweep}`);

  const cosPhi=Math.cos(phi),sinPhi=Math.sin(phi);
  const dx2=(cx-ex)/2, dy2=(cy-ey)/2;
  const x1p=cosPhi*dx2+sinPhi*dy2, y1p=-sinPhi*dx2+cosPhi*dy2;

  let rx2=rx*rx, ry2=ry*ry;
  const lam=x1p*x1p/rx2+y1p*y1p/ry2;
  console.log(`  lambda=${lam.toFixed(4)} (>1 = radii skalowane)`);

  if(lam>1){const sq=Math.sqrt(lam);rx*=sq;ry*=sq;rx2=rx*rx;ry2=ry*ry;}

  const num=Math.max(0,rx2*ry2-rx2*y1p*y1p-ry2*x1p*x1p);
  const den=rx2*y1p*y1p+ry2*x1p*x1p;
  const sqrtF=den<1e-10?0:Math.sqrt(num/den);
  const sign=(largeArc!==sweep)?1:-1;
  const cxp=sign*sqrtF*(rx*y1p/ry), cyp=sign*sqrtF*(-ry*x1p/rx);
  const mx=(cx+ex)/2, my=(cy+ey)/2;
  const cx0=cosPhi*cxp-sinPhi*cyp+mx, cy0=sinPhi*cxp+cosPhi*cyp+my;

  console.log(`  centrum elipsy: (${cx0.toFixed(2)}, ${cy0.toFixed(2)})`);

  const ux=(x1p-cxp)/rx, uy=(y1p-cyp)/ry;
  const vx=(-x1p-cxp)/rx, vy=(-y1p-cyp)/ry;
  const angleStart=vectorAngle(1,0,ux,uy);
  let angleDelta=vectorAngle(ux,uy,vx,vy);
  if(!sweep&&angleDelta>0)angleDelta-=2*Math.PI;
  if(sweep&&angleDelta<0)angleDelta+=2*Math.PI;
  console.log(`  angleStart=${(angleStart*180/Math.PI).toFixed(1)}° delta=${(angleDelta*180/Math.PI).toFixed(1)}°`);

  // 24 punkty łuku
  const arcPts = [];
  for(let i=1;i<=24;i++){
    const t=i/24, theta=angleStart+t*angleDelta;
    const cosT=Math.cos(theta),sinT=Math.sin(theta);
    arcPts.push([cosPhi*rx*cosT-sinPhi*ry*sinT+cx0, sinPhi*rx*cosT+cosPhi*ry*sinT+cy0]);
  }
  const xs=arcPts.map(p=>p[0]), ys=arcPts.map(p=>p[1]);
  console.log(`  x: [${Math.min(...xs).toFixed(1)}, ${Math.max(...xs).toFixed(1)}]  y: [${Math.min(...ys).toFixed(1)}, ${Math.max(...ys).toFixed(1)}]`);
  console.log(`  Punkt końcowy łuku: (${arcPts[arcPts.length-1][0].toFixed(2)}, ${arcPts[arcPts.length-1][1].toFixed(2)}) oczekiwany: (${ex}, ${ey})`);

  cx=ex; cy=ey;
}
