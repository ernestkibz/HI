/**
 * HI-owned 2D CAD modify operations: rotate, scale, mirror, offset, rectangular
 * arrays, line trim against a cutting line and line/line fillet construction.
 */
import type { DrawingEntity } from './drawing.ts';
import { distance, lineLineIntersection, offsetLine, type Point } from './cad-geometry.ts';

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const degrees = (value: number) => (value * 180) / Math.PI;

export function rotatePoint(point: Point, base: Point, angleDeg: number): Point {
  const angle = radians(angleDeg);
  const dx = point.x - base.x;
  const dy = point.y - base.y;
  return {
    x: base.x + dx * Math.cos(angle) - dy * Math.sin(angle),
    y: base.y + dx * Math.sin(angle) + dy * Math.cos(angle),
  };
}

export function scalePoint(point: Point, base: Point, factor: number): Point {
  return {
    x: base.x + (point.x - base.x) * factor,
    y: base.y + (point.y - base.y) * factor,
  };
}

/** Reflects a point across the infinite line through a and b. */
export function mirrorPoint(point: Point, a: Point, b: Point): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared < 1e-12) return point;
  const t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared;
  const projection = { x: a.x + t * dx, y: a.y + t * dy };
  return { x: 2 * projection.x - point.x, y: 2 * projection.y - point.y };
}

type EntityPatch = Omit<DrawingEntity, 'id'>;

const mapPoints = (entity: DrawingEntity, map: (point: Point) => Point): EntityPatch => ({
  ...entity,
  points: entity.points.map(([x, y]) => {
    const mapped = map({ x, y });
    return [mapped.x, mapped.y] as [number, number];
  }),
});

export function rotateEntity(entity: DrawingEntity, base: Point, angleDeg: number): EntityPatch {
  const patch = mapPoints(entity, (point) => rotatePoint(point, base, angleDeg));
  if (entity.type === 'text') patch.rotation = (entity.rotation ?? 0) + angleDeg;
  return patch;
}

export function scaleEntity(entity: DrawingEntity, base: Point, factor: number): EntityPatch {
  if (!Number.isFinite(factor) || factor <= 0) return { ...entity };
  const patch = mapPoints(entity, (point) => scalePoint(point, base, factor));
  if (entity.radius) patch.radius = entity.radius * factor;
  if (entity.height) patch.height = entity.height * factor;
  if (entity.offset) patch.offset = entity.offset * factor;
  return patch;
}

export function mirrorEntity(entity: DrawingEntity, a: Point, b: Point): EntityPatch {
  const patch = mapPoints(entity, (point) => mirrorPoint(point, a, b));
  if (entity.type === 'text') {
    const axis = degrees(Math.atan2(b.y - a.y, b.x - a.x));
    patch.rotation = 2 * axis - (entity.rotation ?? 0);
  }
  return patch;
}

/** Offsets an entity by `distance` (left of the direction for open polylines). */
export function offsetEntity(entity: DrawingEntity, distanceValue: number): EntityPatch | null {
  if (entity.type === 'line' && entity.points.length >= 2) {
    const [start, end] = entity.points;
    const [p1, p2] = offsetLine(
      { x: start[0], y: start[1] },
      { x: end[0], y: end[1] },
      distanceValue,
    );
    return { ...entity, points: [[p1.x, p1.y], [p2.x, p2.y]] };
  }
  if (entity.type === 'circle' && entity.points.length && entity.radius) {
    const radius = entity.radius + distanceValue;
    if (radius <= 0) return null;
    return { ...entity, radius };
  }
  if (entity.type === 'polyline' && entity.points.length >= 2) {
    const points = entity.points.map(([x, y]) => ({ x, y }));
    const segments: [Point, Point][] = [];
    for (let index = 0; index < points.length - 1; index += 1) {
      segments.push(offsetLine(points[index], points[index + 1], distanceValue) as [Point, Point]);
    }
    const offset: [number, number][] = [];
    for (let index = 0; index < points.length; index += 1) {
      if (index === 0) {
        offset.push([segments[0][0].x, segments[0][0].y]);
      } else if (index === points.length - 1) {
        const last = segments[segments.length - 1];
        offset.push([last[1].x, last[1].y]);
      } else {
        const before = segments[index - 1];
        const after = segments[index];
        const join = lineLineIntersection(before[0], before[1], after[0], after[1]);
        const fallback = { x: after[0].x, y: after[0].y };
        const point = join ?? fallback;
        offset.push([point.x, point.y]);
      }
    }
    return { ...entity, points: offset };
  }
  return null;
}

/** Rectangular array copies of an entity (not including the original). */
export function arrayEntity(
  entity: DrawingEntity,
  options: { rows: number; columns: number; spacingX: number; spacingY: number },
): EntityPatch[] {
  const copies: EntityPatch[] = [];
  const rows = Math.max(1, Math.floor(options.rows));
  const columns = Math.max(1, Math.floor(options.columns));
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (row === 0 && column === 0) continue;
      const dx = column * options.spacingX;
      const dy = row * options.spacingY;
      copies.push({
        ...entity,
        points: entity.points.map(([x, y]) => [x + dx, y + dy] as [number, number]),
      });
    }
  }
  return copies;
}

/** Trims a line at the cutting line; `pick` selects the part to remove. */
export function trimLine(
  start: Point,
  end: Point,
  cutStart: Point,
  cutEnd: Point,
  pick: Point,
): [Point, Point] | null {
  const crossing = lineLineIntersection(start, end, cutStart, cutEnd);
  if (!crossing) return null;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared < 1e-12) return null;
  const param = (point: Point) => ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared;
  const tCut = param(crossing);
  const tPick = param(pick);
  if (tPick >= tCut) return [start, crossing];
  return [crossing, end];
}

export interface FilletResult {
  center: Point;
  tangent1: Point;
  tangent2: Point;
  radius: number;
  arc: [number, number][];
}

/** Fillets two lines with an arc of `radius` around their intersection. */
export function filletLines(
  a1: Point,
  a2: Point,
  b1: Point,
  b2: Point,
  radiusValue: number,
  segments = 16,
): FilletResult | null {
  if (radiusValue <= 0) return null;
  const corner = lineLineIntersection(a1, a2, b1, b2);
  if (!corner) return null;
  const unit = (from: Point, to: Point): Point => {
    const length = distance(from, to) || 1;
    return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  };
  const u1 = unit(corner, a2);
  const u2 = unit(corner, b2);
  const cosTheta = Math.max(-1, Math.min(1, u1.x * u2.x + u1.y * u2.y));
  const theta = Math.acos(cosTheta);
  if (theta < 1e-6 || Math.abs(Math.PI - theta) < 1e-6) return null;
  const tangentDistance = radiusValue / Math.tan(theta / 2);
  const tangent1 = { x: corner.x + u1.x * tangentDistance, y: corner.y + u1.y * tangentDistance };
  const tangent2 = { x: corner.x + u2.x * tangentDistance, y: corner.y + u2.y * tangentDistance };
  const bisector = { x: u1.x + u2.x, y: u1.y + u2.y };
  const bisectorLength = Math.hypot(bisector.x, bisector.y) || 1;
  const centerDistance = radiusValue / Math.sin(theta / 2);
  const center = {
    x: corner.x + (bisector.x / bisectorLength) * centerDistance,
    y: corner.y + (bisector.y / bisectorLength) * centerDistance,
  };
  const startAngle = Math.atan2(tangent1.y - center.y, tangent1.x - center.x);
  let endAngle = Math.atan2(tangent2.y - center.y, tangent2.x - center.x);
  let sweep = endAngle - startAngle;
  if (sweep > Math.PI) sweep -= Math.PI * 2;
  if (sweep < -Math.PI) sweep += Math.PI * 2;
  const arc: [number, number][] = [];
  for (let index = 0; index <= segments; index += 1) {
    const angle = startAngle + (sweep * index) / segments;
    arc.push([center.x + radiusValue * Math.cos(angle), center.y + radiusValue * Math.sin(angle)]);
  }
  return { center, tangent1, tangent2, radius: radiusValue, arc };
}
