/**
 * Renderer — renderuje tor i bolidy na Canvas 2D.
 *
 * Odpowiada za:
 *  - rysowanie tła,
 *  - rysowanie toru (krawędzie, sektor, linia start/meta),
 *  - rysowanie bolidów (kropki z numerami),
 *  - obsługę kliknięcia (selekcja bolidu).
 */

import type { TrackGeometry } from '../tracks/TrackGeometry';
import type { Vector2 } from '../utils/Vector2';

export interface RenderOptions {
  canvas: HTMLCanvasElement;
  geometry: TrackGeometry;
  /** Skala (metry -> piksele). */
  scale: number;
  /** Offset (przesunięcie w pikselach). */
  offsetX: number;
  offsetY: number;
}

export interface CarRenderData {
  id: string;
  number: number;
  abbrev: string;
  color: string;
  position: Vector2;
  /** Czy wybrany. */
  selected?: boolean;
}

/**
 * Renderer toru i bolidów.
 */
export class TrackRenderer {
  private ctx: CanvasRenderingContext2D;
  private geometry: TrackGeometry;
  private scale: number;
  private offsetX: number;
  private offsetY: number;

  constructor(options: RenderOptions) {
    const ctx = options.canvas.getContext('2d');
    if (!ctx) throw new Error('TrackRenderer: brak kontekstu 2D.');
    this.ctx = ctx;
    this.geometry = options.geometry;
    this.scale = options.scale;
    this.offsetX = options.offsetX;
    this.offsetY = options.offsetY;
  }

  /**
   * Renderuje tylko tor (tło + nawierzchnia + sektory + linia startu).
   * Bolidy renderuje osobno `CarRenderer`.
   * Czyszczenie resetuje transform żeby pokryć canvas w pikselach fizycznych.
   */
  renderTrackOnly(): void {
    const ctx = this.ctx;
    const canvas = ctx.canvas;

    // Zapisz aktualny transform (DPR scale z App.onResize)
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0a0e1a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();

    this.renderTrack();
  }

  /**
   * Renderuje cały tor wraz z bolidami.
   */
  render(cars: CarRenderData[]): void {
    const ctx = this.ctx;
    const canvas = ctx.canvas;

    // Clear
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Tło
    ctx.fillStyle = '#0a0e1a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Tor
    this.renderTrack();

    // Bolidy
    this.renderCars(cars);
  }

  private renderTrack(): void {
    const ctx = this.ctx;
    const { points, sectors, startLine } = this.geometry;

    if (points.length < 2) return;

    const s = this.scale;
    const ox = this.offsetX;
    const oy = this.offsetY;

    const toX = (x: number) => x * s + ox;
    const toY = (y: number) => y * s + oy;

    // ── Nawierzchnia (szeroka warstwa bazowa) ──────────────────────────────
    ctx.beginPath();
    ctx.moveTo(toX(points[0].position.x), toY(points[0].position.y));
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(toX(points[i].position.x), toY(points[i].position.y));
    }
    ctx.closePath();
    ctx.strokeStyle = '#1e2d47';
    ctx.lineWidth   = Math.max(14 * s, 8);
    ctx.lineCap     = 'round';
    ctx.lineJoin    = 'round';
    ctx.stroke();

    // ── Środkowa linia asfaltu (jaśniejsza) ───────────────────────────────
    ctx.beginPath();
    ctx.moveTo(toX(points[0].position.x), toY(points[0].position.y));
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(toX(points[i].position.x), toY(points[i].position.y));
    }
    ctx.closePath();
    ctx.strokeStyle = '#243352';
    ctx.lineWidth   = Math.max(10 * s, 5);
    ctx.stroke();

    // ── Linia pit lane (ETAP 5): osobny pas obok toru, od wjazdu do wyjścia ──
    const pit = this.geometry.pitLane;
    if (pit?.geometry && pit.geometry.points.length > 1) {
      const pts = pit.geometry.points.filter((p) => p.distance <= pit.exitPitDistance + 1);
      ctx.beginPath();
      ctx.moveTo(toX(pts[0].position.x), toY(pts[0].position.y));
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(toX(pts[i].position.x), toY(pts[i].position.y));
      }
      ctx.strokeStyle = '#2b3b5c';
      ctx.lineWidth   = Math.max(7 * s, 4);
      ctx.lineCap     = 'butt';
      ctx.stroke();
    }

    // ── Pas roboczy pit lane (ETAP 7-a): boksy, przesunięty względem pasa szybkiego ──
    if (pit?.workGeometry && pit.workGeometry.points.length > 1) {
      const pts = pit.workGeometry.points.filter((p) => p.distance <= pit.exitPitDistance + 1);
      ctx.beginPath();
      ctx.moveTo(toX(pts[0].position.x), toY(pts[0].position.y));
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(toX(pts[i].position.x), toY(pts[i].position.y));
      }
      ctx.strokeStyle = '#34466e';
      ctx.lineWidth   = Math.max(4 * s, 2.5);
      ctx.lineCap     = 'butt';
      ctx.stroke();
    }

    // ── Sektory (kolorowe linie) ───────────────────────────────────────────
    for (const sector of sectors) {
      const startIdx = Math.floor((sector.startDistance / this.geometry.length) * points.length);
      const endIdx   = Math.floor((sector.endDistance   / this.geometry.length) * points.length);
      if (startIdx >= points.length) continue;

      ctx.beginPath();
      ctx.moveTo(toX(points[startIdx].position.x), toY(points[startIdx].position.y));
      for (let i = startIdx + 1; i <= endIdx && i < points.length; i++) {
        ctx.lineTo(toX(points[i].position.x), toY(points[i].position.y));
      }
      ctx.strokeStyle = sector.color + 'aa';
      ctx.lineWidth   = Math.max(2 * s, 1.5);
      ctx.lineCap     = 'butt';
      ctx.stroke();
    }

    // ── Linia start/meta ───────────────────────────────────────────────────
    const sl   = startLine;
    const slX  = toX(sl.position.x);
    const slY  = toY(sl.position.y);
    const dLen = Math.max(8 * s, 6);
    const dX   = sl.direction.x * dLen;
    const dY   = sl.direction.y * dLen;

    ctx.beginPath();
    ctx.moveTo(slX - dX, slY - dY);
    ctx.lineTo(slX + dX, slY + dY);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth   = Math.max(2.5 * s, 2);
    ctx.lineCap     = 'round';
    ctx.stroke();

    // Label S/F
    ctx.fillStyle  = '#ffffff';
    ctx.font       = `bold ${Math.max(10 * s, 9)}px monospace`;
    ctx.textAlign  = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('S/F', slX, slY - dLen - 2);
  }

  private renderCars(cars: CarRenderData[]): void {
    const ctx = this.ctx;

    for (const car of cars) {
      const x = car.position.x * this.scale + this.offsetX;
      const y = car.position.y * this.scale + this.offsetY;

      // Kropka
      ctx.beginPath();
      ctx.arc(x, y, 7 * this.scale, 0, 2 * Math.PI);
      ctx.fillStyle = car.color;
      ctx.fill();

      // Obrys
      ctx.strokeStyle = car.selected ? '#ffffff' : '#1a2332';
      ctx.lineWidth = car.selected ? 2 * this.scale : 1 * this.scale;
      ctx.stroke();

      // Numer
      ctx.fillStyle = '#ffffff';
      ctx.font = `${10 * this.scale}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(car.number), x, y);
    }
  }

  /**
   * Zmienia skalę i offset.
   */
  setTransform(scale: number, offsetX: number, offsetY: number): void {
    this.scale = scale;
    this.offsetX = offsetX;
    this.offsetY = offsetY;
  }

  /**
   * Ustawia nową geometrię toru.
   */
  setGeometry(geometry: TrackGeometry): void {
    this.geometry = geometry;
  }
}