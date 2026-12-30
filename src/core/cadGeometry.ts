/**
 * Hi CAD geometry kernel (M1, original HI-authored code).
 *
 * Plain 2D primitives used by the CAD document, the DXF codec and the plan
 * view. No third-party geometry or CAD engine is used.
 */

export interface Point2 {
  x: number;
  y: number;
}

export function distance(a: Point2, b: Point2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Vector from a to b. */
export function vector(a: Point2, b: Point2): Point2 {
  return { x: b.x - a.x, y: b.y - a.y };
}

export function cross(a: Point2, b: Point2): number {
  return a.x * b.y - a.y * b.x;
}

export function dot(a: Point2, b: Point2): number {
  return a.x * b.x + a.y * b.y;
}

/**
 * Intersection of two finite segments, or null when they do not cross
 * (parallel and collinear segments are reported as null).
 */
export function segmentIntersection(
  a1: Point2,
  a2: Point2,
  b1: Point2,
  b2: Point2,
): Point2 | null {
  const r = vector(a1, a2);
  const s = vector(b1, b2);
  const denominator = cross(r, s);
  if (Math.abs(denominator) < 1e-12) return null;
  const t = cross(vector(a1, b1), s) / denominator;
  const u = cross(vector(a1, b1), r) / denominator;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a1.x + r.x * t, y: a1.y + r.y * t };
}

/** Shortest distance from a point to a finite segment. */
export function pointToSegmentDistance(point: Point2, a: Point2, b: Point2): number {
  const ab = vector(a, b);
  const lengthSquared = dot(ab, ab);
  if (lengthSquared === 0) return distance(point, a);
  const t = Math.max(0, Math.min(1, dot(vector(a, point), ab) / lengthSquared));
  return distance(point, { x: a.x + ab.x * t, y: a.y + ab.y * t });
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function emptyBounds(): Bounds {
  return {
    minX: Number.POSITIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  };
}

export function extendBounds(bounds: Bounds, point: Point2): Bounds {
  return {
    minX: Math.min(bounds.minX, point.x),
    minY: Math.min(bounds.minY, point.y),
    maxX: Math.max(bounds.maxX, point.x),
    maxY: Math.max(bounds.maxY, point.y),
  };
}

export function boundsWidth(bounds: Bounds): number {
  return bounds.maxX - bounds.minX;
}

export function boundsHeight(bounds: Bounds): number {
  return bounds.maxY - bounds.minY;
}

/** Normalise an angle in degrees to [0, 360). */
export function normalizeAngle(degrees: number): number {
  const wrapped = degrees % 360;
  return wrapped < 0 ? wrapped + 360 : wrapped;
}

/** Is `angle` (degrees) inside the CCW sweep from `start` to `end`? */
export function angleWithinSweep(angle: number, start: number, end: number): boolean {
  const a = normalizeAngle(angle);
  const s = normalizeAngle(start);
  const e = normalizeAngle(end);
  if (s === e) return true;
  return s < e ? a >= s && a <= e : a >= s || a <= e;
}

/** Area and centroid of a simple polygon (shoelace formula). */
export function polygonArea(points: Point2[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    sum += current.x * next.y - next.x * current.y;
  }
  return sum / 2;
}
