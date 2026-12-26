/**
 * CollisionSystem — kolizje i kontakt bolidów (ETAP 4).
 *
 * Bolidy traktujemy jak dyski o promieniu CAR_RADIUS (uproszczenie — pełne
 * AABB/box-box byłoby drogie i w 2D niepotrzebne). Detekcja: para-para po
 * dystansie w świecie (20 bolidów = 190 par, tanie).
 *
 * Reakcja na kontakt:
 *  - impuls odpychający wzdłuż linii środków (z współczynnikiem restytucji),
 *  - tarcie: różnica prędkości stycznej zmniejsza prędkość obu bolidów,
 *  - rozdzielenie pozycji (pozycyjny korekty), żeby bolidy się nie zlepiały.
 *
 * Fizyka bolidów i tak całkuje siły opon — impuls jest świadomym „skrótem”
 * zderzenia: wystarcza, by kontakt był odczuwalny i sprawiedliwy.
 */
import type { CarState } from '../core/GameState';
import { CAR_RADIUS, COLLISION_RESTITUTION, COLLISION_FRICTION, COLLISION_PUSH, COLLISION_MAX_DV } from './constants';

/** Wynik pojedynczego kontaktu (do zdarzeń / statystyk). */
export interface ContactResult {
  aId: string;
  bId: string;
  /** Prędkość zbliżenia przed impulsem (m/s), ≥ 0. */
  closingSpeed: number;
}

/**
 * Rozwiązań kontaktów między parami bolidów. Mutuje stany `cars`
 * (prędkości i pozycje w układzie świata) i zwraca listę kontaktów.
 */
export function resolveCollisions(cars: CarState[]): ContactResult[] {
  const contacts: ContactResult[] = [];
  const minDist = CAR_RADIUS * 2;
  const minDist2 = minDist * minDist;

  for (let i = 0; i < cars.length; i++) {
    const a = cars[i];
    if (a.retired || a.finishTime !== null) continue;
    for (let j = i + 1; j < cars.length; j++) {
      const b = cars[j];
      if (b.retired || b.finishTime !== null) continue;

      const dx = b.position.x - a.position.x;
      const dy = b.position.y - a.position.y;
      const dist2 = dx * dx + dy * dy;
      if (dist2 >= minDist2 || dist2 === 0) continue;

      const dist = Math.sqrt(dist2);
      // Normalna kontaktu: od a do b.
      const nx = dx / dist;
      const ny = dy / dist;

      // Prędkości względne wzdłuż normalnej (dodatnie = zbliżanie).
      const relNormal =
        (b.vehicle.vx * Math.cos(b.vehicle.psi) - b.vehicle.vy * Math.sin(b.vehicle.psi)
          - (a.vehicle.vx * Math.cos(a.vehicle.psi) - a.vehicle.vy * Math.sin(a.vehicle.psi))) * nx +
        (b.vehicle.vx * Math.sin(b.vehicle.psi) + b.vehicle.vy * Math.cos(b.vehicle.psi)
          - (a.vehicle.vx * Math.sin(a.vehicle.psi) + a.vehicle.vy * Math.cos(a.vehicle.psi))) * ny;

      const closingSpeed = Math.max(0, -relNormal);

      // Impuls odpychający (masy są porównywalne, więc liczymy per-kg).
      if (relNormal < 0) {
        // Zmiana prędkości na bolid ograniczona: kontakt ma być odczuwalny, nie katapultować bolidu poza tor.
        const impulse = Math.min(
          -(1 + COLLISION_RESTITUTION) * relNormal * 0.5,
          COLLISION_MAX_DV,
        );
        applyWorldImpulse(a, -impulse * nx, -impulse * ny);
        applyWorldImpulse(b, impulse * nx, impulse * ny);
      }

      // Tarcie: różnica bocznych prędkości (w układach bolidów) jest tłumiona — obie
      // strony zbliżają się do siebie. Znak musi zmniejszać różnicę; odwrócony znak
      // powodował wykładniczy wzrost vy i wypychanie bolidów poza tor (ETAP 4).
      const tangentDelta = (b.vehicle.vy - a.vehicle.vy) * COLLISION_FRICTION * 0.5;
      a.vehicle.vy += tangentDelta;
      b.vehicle.vy -= tangentDelta;

      // Rozdzielenie pozycyjne: wyciągamy bolidy do minimalnego dystansu.
      const overlap = minDist - dist;
      const push = Math.min(overlap, COLLISION_PUSH) * 0.5;
      a.position.x -= nx * push;
      a.position.y -= ny * push;
      a.vehicle.x -= nx * push;
      a.vehicle.y -= ny * push;
      b.position.x += nx * push;
      b.position.y += ny * push;
      b.vehicle.x += nx * push;
      b.vehicle.y += ny * push;

      contacts.push({ aId: a.driverId, bId: b.driverId, closingSpeed });
    }
  }
  return contacts;
}

/** Zamienia impuls (N·s/kg = m/s) z układu świata na składowe bolidu. */
function applyWorldImpulse(car: CarState, ix: number, iy: number): void {
  const v = car.vehicle;
  const cos = Math.cos(v.psi);
  const sin = Math.sin(v.psi);
  // Obrót wektora świata do układu bolidu.
  const localX = ix * cos + iy * sin;
  const localY = -ix * sin + iy * cos;
  v.vx = Math.max(0, v.vx + localX);
  v.vy += localY;
}
