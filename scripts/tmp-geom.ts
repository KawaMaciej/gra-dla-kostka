/** Sondaż geometrii: minimalny dystans linii pit lane (pas szybki/roboczy) do toru głównego. */
import './support/svgStub';
import { loadGeometry } from './support/fixtures';
import { TrackFrame } from '../src/physics/TrackFrame';

for (const id of ['circuit-01', 'circuit-02', 'circuit-03', 'circuit-04']) {
  const g: any = loadGeometry(id);
  const p = g.pitLane;
  if (!p?.geometry) { console.log(`${id}: brak pit lane`); continue; }
  const main: { x: number; y: number }[] = g.points.map((q: any) => ({ x: q.position.x, y: q.position.y }));
  const fast = new TrackFrame(p.geometry);
  const work = p.workGeometry ? new TrackFrame(p.workGeometry) : null;
  const probe = (frame: TrackFrame, label: string) => {
    let worst = Infinity; let worstS = -1; const close: [number, number][] = [];
    for (let i = 0; i < frame.count; i++) {
      const pt = frame.pointAt(i);
      let min = Infinity;
      for (const m of main) {
        const d = Math.hypot(m.x - pt.x, m.y - pt.y);
        if (d < min) min = d;
      }
      const s = (i / frame.count) * frame.length;
      if (min < worst) { worst = min; worstS = s; }
      if (min < 6) close.push([s, min]);
    }
    console.log(`${id} ${label}: min dystans do toru głównego = ${worst.toFixed(2)} m przy pitS≈${worstS.toFixed(0)} (L=${frame.length.toFixed(0)})`);
    // pogrupuj bliskie punkty co 10 m
    const buckets = new Map<number, number>();
    for (const [s, d] of close) {
      const b = Math.floor(s / 10) * 10;
      buckets.set(b, Math.min(buckets.get(b) ?? Infinity, d));
    }
    const sorted = [...buckets.entries()].sort((a, b) => a[0] - b[0]);
    console.log(`  <6 m w segmentach: ${sorted.map(([b, d]) => `${b}-${b + 10}m:${d.toFixed(1)}`).join(', ') || '(brak)'}`);
  };
  probe(fast, 'fast');
  if (work) probe(work, 'work');
}