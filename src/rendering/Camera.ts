/**
 * Camera — transformacja world↔screen dla Canvas 2D.
 *
 * Przechowuje skalę i offset, udostępnia metody:
 *   worldToScreen(wx, wy) → { x, y }  (metry → piksele)
 *   screenToWorld(sx, sy) → { x, y }  (piksele → metry)
 *
 * Skala i offset są obliczane przez `fitBounds`, która centruje
 * podany prostokąt w canvasie z marginesem.
 *
 * ETAP 1: statyczna kamera (brak zoomu / przesuwania).
 * ETAP 2+: można dodać zoom pinch i pan przez przeciąganie.
 */
export class Camera {
  private _scale = 1;
  private _offsetX = 0;
  private _offsetY = 0;

  constructor(scale = 1, offsetX = 0, offsetY = 0) {
    this._scale = scale;
    this._offsetX = offsetX;
    this._offsetY = offsetY;
  }

  get scale(): number { return this._scale; }
  get offsetX(): number { return this._offsetX; }
  get offsetY(): number { return this._offsetY; }

  /**
   * Przelicza punkt świata (metry) na piksel ekranu.
   */
  worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return {
      x: wx * this._scale + this._offsetX,
      y: wy * this._scale + this._offsetY,
    };
  }

  /**
   * Przelicza punkt ekranu (piksele) na świat (metry).
   */
  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: (sx - this._offsetX) / this._scale,
      y: (sy - this._offsetY) / this._scale,
    };
  }

  /**
   * Przelicza długość w metrach na piksele ekranu.
   */
  metersToPixels(meters: number): number {
    return meters * this._scale;
  }

  /**
   * Dopasowuje kamerę tak, by podany prostokąt bounds zmieścił się
   * w canvasie (canvasW × canvasH) z marginesem (px).
   */
  fitBounds(
    bounds: { minX: number; minY: number; width: number; height: number },
    canvasW: number,
    canvasH: number,
    margin = 40,
  ): void {
    const availW = canvasW - margin * 2;
    const availH = canvasH - margin * 2;

    this._scale = Math.min(
      availW / (bounds.width || 1),
      availH / (bounds.height || 1),
    );

    this._offsetX =
      margin + (availW - bounds.width * this._scale) / 2 - bounds.minX * this._scale;
    this._offsetY =
      margin + (availH - bounds.height * this._scale) / 2 - bounds.minY * this._scale;
  }

  setTransform(scale: number, offsetX: number, offsetY: number): void {
    this._scale = scale;
    this._offsetX = offsetX;
    this._offsetY = offsetY;
  }
}
