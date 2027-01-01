/** Sondaż szerokości torów: czy pasy ±TRACK_LANE_M mieszczą się na asfalcie. */
import './support/svgStub';
import { loadGeometry } from './support/fixtures';
import { TrackFrame } from '../src/physics/TrackFrame';

const CAR_R = 1.6;
for (const id of ['circuit-01', 'circuit-02', 'circuit-03', 'circuit-04']) {
  const g: any = loadGeometry(id);
  const frame = new TrackFrame(g);
  let min = Infinity, max = -Infinity, sum = 0;
  let tooNarrow = 0; // half - 0.3 < 4 + CAR_R + 0.3 → pas ±4 nie ma miejsca
  for (let i = 0; i < frame.count; i++) {
    const w = frame.width[i];
    min = Math.min(min, w); max = Math.max(max, w); sum += w;
    if (w / 2 - 0.3 < 4 + CAR_R + 0.3) tooNarrow++;
  }
  console.log(`${id}: width min=${min.toFixed(1)} śr=${(sum / frame.count).toFixed(1)} max=${max.toFixed(1)} m; odcinki bez miejsca na pas ±4 m: ${(100 * tooNarrow / frame.count).toFixed(1)}%`);
}