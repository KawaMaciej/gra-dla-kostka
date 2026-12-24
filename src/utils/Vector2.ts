/**
 * Wektor 2D w przestrzeni toru (metry w układzie SVG po transformacji do świata).
 *
 * Klasa celowo jest lekka i mutowalna w internalnych pętlach fizyki,
 * ale wszystkie operacje zwracają `this`, co pozwala na fluent chaining.
 */
export class Vector2 {
  constructor(public x: number = 0, public y: number = 0) {}

  set(x: number, y: number): this {
    this.x = x;
    this.y = y;
    return this;
  }

  copy(v: Vector2): this {
    this.x = v.x;
    this.y = v.y;
    return this;
  }

  clone(): Vector2 {
    return new Vector2(this.x, this.y);
  }

  add(v: Vector2): this {
    this.x += v.x;
    this.y += v.y;
    return this;
  }

  sub(v: Vector2): this {
    this.x -= v.x;
    this.y -= v.y;
    return this;
  }

  scale(s: number): this {
    this.x *= s;
    this.y *= s;
    return this;
  }

  addScaled(other: Vector2, s: number): this {
    this.x += other.x * s;
    this.y += other.y * s;
    return this;
  }

  get length(): number {
    return Math.sqrt(this.x * this.x + this.y * this.y);
  }

  get lengthSquared(): number {
    return this.x * this.x + this.y * this.y;
  }

  get normalized(): Vector2 {
    const len = this.length;
    return len === 0 ? new Vector2(0, 0) : new Vector2(this.x / len, this.y / len);
  }

  normalize(): this {
    const len = this.length;
    if (len === 0) {
      this.x = 0;
      this.y = 0;
      return this;
    }
    this.x /= len;
    this.y /= len;
    return this;
  }

  dot(v: Vector2): number {
    return this.x * v.x + this.y * v.y;
  }

  /** Iloczyn wektorowy (z-składowa) — w 2D zwraca skalara. */
  cross(v: Vector2): number {
    return this.x * v.y - this.y * v.x;
  }

  /** Kąt w radianach liczony od osi X. */
  get angle(): number {
    return Math.atan2(this.y, this.x);
  }

  static fromAngle(angle: number, length = 1): Vector2 {
    return new Vector2(Math.cos(angle) * length, Math.sin(angle) * length);
  }

  static of(x: number, y: number): Vector2 {
    return new Vector2(x, y);
  }

  static zero(): Vector2 {
    return new Vector2(0, 0);
  }

  equals(v: Vector2, epsilon = 1e-9): boolean {
    return Math.abs(this.x - v.x) < epsilon && Math.abs(this.y - v.y) < epsilon;
  }
}

export interface Vec2Like {
  x: number;
  y: number;
}