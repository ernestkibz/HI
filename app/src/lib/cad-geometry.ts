/**
 * HI-owned 2D CAD geometry kernel.
 *
 * Coordinate entry (absolute/relative Cartesian and polar), object snapping
 * (endpoint, midpoint, center, intersection, nearest, grid), ortho/polar
 * tracking constraints and construction helpers used by the Architecture
 * Drawing drafting surface.
 */
import type { DrawingDocument, DrawingEntity } from './drawing.ts';

export interface Point {
  x: number;
  y: number;
}

export type SnapKind = 'endpoint' | 'midpoint' | 'center' | 'intersection' | 'nearest' | 'grid';

export interface SnapCandidate {
  point: Point;
  kind: SnapKind;
}

export interface SnapResult {
  point: Point;
  kind: SnapKind;
  distance: number;
}

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const toDegrees = (radians: number) => (radians * 180) / Math.PI;

/** Parses CAD coordinate entry: `x,y` (absolute), `@dx,dy` (relative),
 * `dist<angle` (absolute polar) and `@dist<angle` (relative polar). */
export function parsePointInput(text: string, base: Point = { x: 0, y: 0 }): Point | null {
  const value = text.trim();
  if (!value) return null;
  const relative = value.startsWith('@');
  const body = relative ? value.slice(1).trim() : value;
  const origin = relative ? base : { x: 0, y: 0 };
  if (body.includes('<')) {
    const [distanceText, angleText] = body.split('<');
    const distance = Number(distanceText);
    const angle = Number(angleText);
    if (!Number.isFinite(distance) || !Number.isFinite(angle)) return null;
    const radians = toRadians(angle);
    return {
      x: origin.x + distance * Math.cos(radians),
      y: origin.y + distance * Math.sin(radians),
    };
  }
  const parts = body.split(',').map((part) => Number(part.trim()));
  if (parts.length !== 2 || parts.some((part) => !Number.isFinite(part))) return null;
  return { x: origin.x + parts[0], y: origin.y + parts[1] };
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** True if a segment from `start` to `point` is horizontal or vertical. */
export function orthoConstrain(start: Point, point: Point): Point {
  const dx = Math.abs(point.x - start.x);
  const dy = Math.abs(point.y - start.y);
  return dx >= dy ? { x: point.x, y: start.y } : { x: start.x, y: point.y };
}

/** Snaps the direction from `start` to `point` to the nearest increment (deg). */
export function polarConstrain(start: Point, point: Point, incrementDeg = 15): Point {
  const dx = point.x - start.x;
  const dy = point.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-9 || incrementDeg <= 0) return point;
  const angle = toDegrees(Math.atan2(dy, dx));
  const snapped = Math.round(angle / incrementDeg) * incrementDeg;
  return {
    x: start.x + length * Math.cos(toRadians(snapped)),
    y: start.y + length * Math.sin(toRadians(snapped)),
  };
}

export function lineLineIntersection(a1: Point, a2: Point, b1: Point, b2: Point): Point | null {
  const denominator = (a1.x - a2.x) * (b1.y - b2.y) - (a1.y - a2.y) * (b1.x - b2.x);
  if (Math.abs(denominator) < 1e-12) return null;
  const t =
    ((a1.x - b1.x) * (b1.y - b2.y) - (a1.y - b1.y) * (b1.x - b2.x)) / denominator;
  const x = a1.x + t * (a2.x - a1.x);
  const y = a1.y + t * (a2.y - a1.y);
  return { x, y };
}

function nearestOnSegment(point: Point, start: Point, end: Point): Point {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared < 1e-12) return start;
  let t = ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared;
  t = Math.max(0, Math.min(1, t));
  return { x: start.x + t * dx, y: start.y + t * dy };
}

function entitySegments(entity: DrawingEntity): [Point, Point][] {
  if (entity.points.length < 2) return [];
  const segments: [Point, Point][] = [];
  for (let index = 0; index < entity.points.length - 1; index += 1) {
    segments.push([
      { x: entity.points[index][0], y: entity.points[index][1] },
      { x: entity.points[index + 1][0], y: entity.points[index + 1][1] },
    ]);
  }
  if (entity.closed && entity.points.length > 2) {
    const first = entity.points[0];
    const last = entity.points[entity.points.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      segments.push([
        { x: last[0], y: last[1] },
        { x: first[0], y: first[1] },
      ]);
    }
  }
  return segments;
}

/** Collects endpoint, midpoint, center and intersection snap candidates. */
export function collectSnapCandidates(drawing: DrawingDocument): SnapCandidate[] {
  const candidates: SnapCandidate[] = [];
  const segments: [Point, Point][] = [];
  for (const entity of drawing.entities) {
    if (entity.type === 'circle' && entity.points.length) {
      candidates.push({
        point: { x: entity.points[0][0], y: entity.points[0][1] },
        kind: 'center',
      });
    }
    if (entity.type === 'text' || entity.type === 'dimension' || entity.type === 'insert') {
      for (const point of entity.points) candidates.push({ point: { x: point[0], y: point[1] }, kind: 'endpoint' });
      if (entity.type !== 'text') segments.push(...entitySegments(entity));
      continue;
    }
    const ownSegments = entitySegments(entity);
    for (const [start, end] of ownSegments) {
      candidates.push({ point: start, kind: 'endpoint' });
      candidates.push({ point: end, kind: 'endpoint' });
      candidates.push({
        point: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
        kind: 'midpoint',
      });
      segments.push([start, end]);
    }
  }
  const limit = 60;
  for (let i = 0; i < Math.min(segments.length, limit); i += 1) {
    for (let j = i + 1; j < Math.min(segments.length, limit); j += 1) {
      const crossing = lineLineIntersection(segments[i][0], segments[i][1], segments[j][0], segments[j][1]);
      if (!crossing) continue;
      candidates.push({ point: crossing, kind: 'intersection' });
    }
  }
  return candidates;
}

/** Returns the nearest snap candidate within tolerance, or a grid snap. */
export function snapPoint(
  point: Point,
  candidates: SnapCandidate[],
  options: { tolerance?: number; kinds?: SnapKind[]; grid?: number } = {},
): SnapResult | null {
  const tolerance = options.tolerance ?? 1.5;
  const kinds = options.kinds ?? ['endpoint', 'midpoint', 'center', 'intersection', 'nearest'];
  let best: SnapResult | null = null;
  for (const candidate of candidates) {
    if (!kinds.includes(candidate.kind)) continue;
    const dist = distance(point, candidate.point);
    if (dist <= tolerance && (!best || dist < best.distance)) {
      best = { point: candidate.point, kind: candidate.kind, distance: dist };
    }
  }
  if (best) return best;
  if (options.grid && options.grid > 0 && kinds.includes('grid')) {
    const snapped = {
      x: Math.round(point.x / options.grid) * options.grid,
      y: Math.round(point.y / options.grid) * options.grid,
    };
    return { point: snapped, kind: 'grid', distance: distance(point, snapped) };
  }
  return null;
}

/** Builds a circle from two diameter points. */
export function circleFromTwoPoints(a: Point, b: Point): { center: Point; radius: number } {
  return {
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    radius: distance(a, b) / 2,
  };
}

/** Builds a circle through three points; null when the points are collinear. */
export function circleFromThreePoints(a: Point, b: Point, c: Point): { center: Point; radius: number } | null {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-9) return null;
  const aSq = a.x * a.x + a.y * a.y;
  const bSq = b.x * b.x + b.y * b.y;
  const cSq = c.x * c.x + c.y * c.y;
  const center = {
    x: (aSq * (b.y - c.y) + bSq * (c.y - a.y) + cSq * (a.y - b.y)) / d,
    y: (aSq * (c.x - b.x) + bSq * (a.x - c.x) + cSq * (b.x - a.x)) / d,
  };
  return { center, radius: distance(center, a) };
}

/** Samples an arc through three points (start, mid, end) as a polyline. */
export function arcFromThreePoints(start: Point, mid: Point, end: Point, segments = 24): [number, number][] | null {
  const circle = circleFromThreePoints(start, mid, end);
  if (!circle) return null;
  const angle = (point: Point) => Math.atan2(point.y - circle.center.y, point.x - circle.center.x);
  const startAngle = angle(start);
  const midAngle = angle(mid);
  const endAngle = angle(end);
  const normalize = (value: number) => ((value % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const sweepForward = normalize(endAngle - startAngle);
  const midForward = normalize(midAngle - startAngle);
  const direction = midForward <= sweepForward ? 1 : -1;
  const sweep = direction === 1 ? sweepForward : normalize(startAngle - endAngle);
  const points: [number, number][] = [];
  for (let index = 0; index <= segments; index += 1) {
    const theta = startAngle + direction * (sweep * index) / segments;
    points.push([
      circle.center.x + circle.radius * Math.cos(theta),
      circle.center.y + circle.radius * Math.sin(theta),
    ]);
  }
  return points;
}

/** Regular polygon (inscribed or circumscribed by radius) around a centre. */
export function polygonPoints(
  center: Point,
  sides: number,
  radius: number,
  options: { circumscribed?: boolean; rotationDeg?: number } = {},
): [number, number][] {
  const count = Math.max(3, Math.floor(sides));
  const effective = options.circumscribed ? radius / Math.cos(Math.PI / count) : radius;
  const rotation = toRadians(options.rotationDeg ?? 0);
  const points: [number, number][] = [];
  for (let index = 0; index < count; index += 1) {
    const angle = rotation + (index * Math.PI * 2) / count;
    points.push([center.x + effective * Math.cos(angle), center.y + effective * Math.sin(angle)]);
  }
  return points;
}

/** Parallel line at `distance` on the left of the direction start→end. */
export function offsetLine(start: Point, end: Point, offset: number): [Point, Point] {
  const length = distance(start, end);
  if (length < 1e-9) return [start, end];
  const nx = -(end.y - start.y) / length;
  const ny = (end.x - start.x) / length;
  return [
    { x: start.x + nx * offset, y: start.y + ny * offset },
    { x: end.x + nx * offset, y: end.y + ny * offset },
  ];
}

/** Perpendicular from a point to the infinite line through start→end. */
export function perpendicularThrough(point: Point, start: Point, end: Point): [Point, Point] {
  const foot = nearestOnSegment(
    { x: point.x + (end.y - start.y) * 1e6, y: point.y - (end.x - start.x) * 1e6 },
    { x: start.x + (end.x - start.x) * 1e6, y: start.y + (end.y - start.y) * 1e6 },
    { x: start.x - (end.x - start.x) * 1e6, y: start.y - (end.y - start.y) * 1e6 },
  );
  // Project directly for accuracy on long lines.
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy || 1;
  const t = ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared;
  const projected = { x: start.x + t * dx, y: start.y + t * dy };
  void foot;
  return [point, projected];
}

/** Angle bisector from `vertex` between directions to `a` and `b`. */
export function angleBisector(vertex: Point, a: Point, b: Point, length: number): [Point, Point] {
  const normalize = (point: Point) => {
    const len = distance(vertex, point) || 1;
    return { x: vertex.x + ((point.x - vertex.x) / len) * length, y: vertex.y + ((point.y - vertex.y) / len) * length };
  };
  const p1 = normalize(a);
  const p2 = normalize(b);
  const tip = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
  return [vertex, tip];
}

/** Distance from a point to a segment (used for nearest-snap tests). */
export function distanceToSegment(point: Point, start: Point, end: Point): number {
  return distance(point, nearestOnSegment(point, start, end));
}
