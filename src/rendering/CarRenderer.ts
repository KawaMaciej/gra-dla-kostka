/**
 * CarRenderer — rysuje bolidy (kropki) na Canvas 2D.
 *
 * Wydzielony z TrackRenderer (ETAP 1, punkt 6 checklisty).
 *
 * Każdy bolid to:
 *  - wypełniona kropka w kolorze zespołu (Ø 12–16 px),
 *  - biały numer kierowcy wyśrodkowany,
 *  - obrys (czarny lub biały dla wybranego),
 *  - delikatna poświata (glow) dla wybranego bolidu.
 *
 * Pozycja bolidu jest podawana w metrach (układ świata).
 * Camera przelicza ją na piksele.
 */

import type { Camera } from './Camera';
import type { Vector2 } from '../utils/Vector2';

export interface CarRenderData {
  id: string;
  number: number;
  abbrev: string;
  color: string;
  position: Vector2;
  /** Poprzednia pozycja — do interpolacji (alpha ∈ 0..1). */
  prevPosition?: Vector2;
  /** Kierunek jazdy bolidu (rad) — rysowany jako krótka kreska. */
  heading?: number;
  selected?: boolean;
}

export class CarRenderer {
  private ctx: CanvasRenderingContext2D;
  private camera: Camera;

  /** Radius bolidu w pikselach (bez skalowania toru). */
  static readonly BASE_RADIUS_PX = 7;

  constructor(ctx: CanvasRenderingContext2D, camera: Camera) {
    this.ctx = ctx;
    this.camera = camera;
  }

  /**
   * Rysuje wszystkie bolidy.
   * `alpha` — frakcja interpolacji między `prevPosition` a `position` (0..1).
   */
  render(cars: CarRenderData[], alpha = 1): void {
    // Dwa przebiegi: najpierw glow wybranego, potem wszystkie kropki na wierch.
    for (const car of cars) {
      if (car.selected) this.renderGlow(car, alpha);
    }
    for (const car of cars) {
      this.renderCar(car, alpha);
    }
  }

  private interpolatedPos(car: CarRenderData, alpha: number): { x: number; y: number } {
    if (!car.prevPosition || alpha >= 1) {
      return this.camera.worldToScreen(car.position.x, car.position.y);
    }
    const ix = car.prevPosition.x + (car.position.x - car.prevPosition.x) * alpha;
    const iy = car.prevPosition.y + (car.position.y - car.prevPosition.y) * alpha;
    return this.camera.worldToScreen(ix, iy);
  }

  private renderGlow(car: CarRenderData, alpha: number): void {
    const ctx = this.ctx;
    const { x, y } = this.interpolatedPos(car, alpha);
    const r = CarRenderer.BASE_RADIUS_PX;

    ctx.save();
    ctx.shadowColor = car.color;
    ctx.shadowBlur  = 12;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.6, 0, 2 * Math.PI);
    ctx.fillStyle = car.color + '33';
    ctx.fill();
    ctx.restore();
  }

  private renderCar(car: CarRenderData, alpha: number): void {
    const ctx = this.ctx;
    const { x, y } = this.interpolatedPos(car, alpha);
    const r = CarRenderer.BASE_RADIUS_PX;

    // Wypełnienie
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle = car.color;
    ctx.fill();

    // Obrys
    ctx.lineWidth   = car.selected ? 2.5 : 1;
    ctx.strokeStyle = car.selected ? '#ffffff' : 'rgba(0,0,0,0.6)';
    ctx.stroke();

    // Kierunek jazdy — pokazuje, jak bolid stoi względem toru (przesunięcie boczne).
    if (car.heading !== undefined) {
      const len = r + 5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(car.heading) * len, y + Math.sin(car.heading) * len);
      ctx.lineWidth   = 2;
      ctx.strokeStyle = car.selected ? '#ffffff' : 'rgba(255,255,255,0.75)';
      ctx.stroke();
    }

    // Numer kierowcy
    ctx.fillStyle    = '#ffffff';
    ctx.font         = `bold 8px monospace`;
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.number), x, y);
  }

  /**
   * Wykrywa, który bolid (jeśli jakiś) znajduje się pod punktem ekranu (sx, sy).
   * Zwraca id bolidu lub null.
   */
  hitTest(cars: CarRenderData[], sx: number, sy: number, alpha = 1): string | null {
    const hitR = CarRenderer.BASE_RADIUS_PX + 4; // nieco większy obszar kliknięcia
    for (const car of [...cars].reverse()) {
      const { x, y } = this.interpolatedPos(car, alpha);
      const dx = sx - x;
      const dy = sy - y;
      if (dx * dx + dy * dy <= hitR * hitR) return car.id;
    }
    return null;
  }
}
