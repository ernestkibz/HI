import type { CadEntity } from './cadDocument';

export interface CadLayer {
  id: string;
  name: string;
  color: string;
  lineWidth: number;
  visible: boolean;
  locked: boolean;
}

export const DEFAULT_CAD_LAYERS: readonly CadLayer[] = [
  { id: '0', name: '0', color: '#94a3b8', lineWidth: 1.2, visible: true, locked: false },
  { id: 'A-WALL', name: 'A-WALL', color: '#dbe7f7', lineWidth: 1.6, visible: true, locked: false },
  { id: 'A-GLAZ', name: 'A-GLAZ', color: '#38bdf8', lineWidth: 1.2, visible: true, locked: false },
  { id: 'A-DOOR', name: 'A-DOOR', color: '#f472b6', lineWidth: 1.2, visible: true, locked: false },
  { id: 'S-GRID', name: 'S-GRID', color: '#f59e0b', lineWidth: 0.9, visible: true, locked: true },
  { id: 'A-DIMS', name: 'A-DIMS', color: '#34d399', lineWidth: 1, visible: true, locked: false },
];

export interface Point2 {
  x: number;
  y: number;
}

export interface CadBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  empty: boolean;
}

export type CadTransform =
  | { kind: 'move'; dx: number; dy: number }
  | { kind: 'rotate'; angle: number; center?: Point2 }
  | { kind: 'scale'; factor: number; center?: Point2 }
  | { kind: 'mirror-x'; axis: number }
  | { kind: 'mirror-y'; axis: number };

export const EMPTY_CAD_BOUNDS: CadBounds = {
  minX: 0,
  minY: 0,
  maxX: 0,
  maxY: 0,
  empty: true,
};

export function distance(a: Point2, b: Point2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function rotatePoint(point: Point2, angleDeg: number, center: Point2 = { x: 0, y: 0 }): Point2 {
  const angle = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  return { x: center.x + dx * cos - dy * sin, y: center.y + dx * sin + dy * cos };
}

function scalePoint(point: Point2, factor: number, center: Point2 = { x: 0, y: 0 }): Point2 {
  return {
    x: center.x + (point.x - center.x) * factor,
    y: center.y + (point.y - center.y) * factor,
  };
}

type PointTransform = (point: Point2) => Point2;

function pointTransform(transform: CadTransform): PointTransform {
  switch (transform.kind) {
    case 'move':
      return (point) => ({ x: point.x + transform.dx, y: point.y + transform.dy });
    case 'rotate':
      return (point) => rotatePoint(point, transform.angle, transform.center);
    case 'scale':
      return (point) => scalePoint(point, transform.factor, transform.center);
    case 'mirror-x':
      return (point) => ({ x: 2 * transform.axis - point.x, y: point.y });
    case 'mirror-y':
      return (point) => ({ x: point.x, y: 2 * transform.axis - point.y });
  }
}

function transformAngle(angleDeg: number, transform: CadTransform): number {
  if (transform.kind === 'rotate') return angleDeg + transform.angle;
  if (transform.kind === 'mirror-x') return 180 - angleDeg;
  if (transform.kind === 'mirror-y') return -angleDeg;
  return angleDeg;
}

/** Immutable geometry transform shared by inspector actions and canvas nudges. */
export function transformCadEntity(entity: CadEntity, transform: CadTransform): CadEntity {
  const point = pointTransform(transform);
  const factor = transform.kind === 'scale' ? Math.abs(transform.factor) : 1;
  if (entity.kind === 'line') {
    return { ...entity, start: point(entity.start), end: point(entity.end) };
  }
  if (entity.kind === 'circle') {
    return { ...entity, center: point(entity.center), radius: Math.max(0.001, entity.radius * factor) };
  }
  if (entity.kind === 'arc') {
    const mirrored = transform.kind === 'mirror-x' || transform.kind === 'mirror-y';
    const startAngle = transformAngle(entity.startAngle, transform);
    const endAngle = transformAngle(entity.endAngle, transform);
    return {
      ...entity,
      center: point(entity.center),
      radius: Math.max(0.001, entity.radius * factor),
      startAngle: mirrored ? endAngle : startAngle,
      endAngle: mirrored ? startAngle : endAngle,
    };
  }
  return { ...entity, points: entity.points.map(point) };
}

export function cadBounds(entities: readonly CadEntity[]): CadBounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const add = (point: Point2) => {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  };
  for (const entity of entities) {
    if (entity.kind === 'line') {
      add(entity.start);
      add(entity.end);
    } else if (entity.kind === 'circle') {
      add({ x: entity.center.x - entity.radius, y: entity.center.y - entity.radius });
      add({ x: entity.center.x + entity.radius, y: entity.center.y + entity.radius });
    } else if (entity.kind === 'arc') {
      for (const point of sampleArc(entity, 32)) add(point);
    } else {
      for (const point of entity.points) add(point);
    }
  }
  if (!Number.isFinite(minX)) return EMPTY_CAD_BOUNDS;
  return { minX, minY, maxX, maxY, empty: false };
}

export function sampleArc(
  arc: Extract<CadEntity, { kind: 'arc' }>,
  segments = 32,
): Point2[] {
  let sweep = arc.endAngle - arc.startAngle;
  while (sweep <= -360) sweep += 360;
  while (sweep > 360) sweep -= 360;
  if (sweep < 0) sweep += 360;
  const points: Point2[] = [];
  const count = Math.max(2, Math.ceil(segments));
  for (let index = 0; index <= count; index += 1) {
    const angle = ((arc.startAngle + (sweep * index) / count) * Math.PI) / 180;
    points.push({
      x: arc.center.x + Math.cos(angle) * arc.radius,
      y: arc.center.y + Math.sin(angle) * arc.radius,
    });
  }
  return points;
}

function distanceToSegment(point: Point2, start: Point2, end: Point2): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return distance(point, start);
  let t = ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared;
  t = Math.max(0, Math.min(1, t));
  return distance(point, { x: start.x + t * dx, y: start.y + t * dy });
}

/** Screen-space pick with a tolerance expressed in world units. */
export function hitTestCadEntity(entity: CadEntity, point: Point2, tolerance: number): boolean {
  if (entity.kind === 'line') return distanceToSegment(point, entity.start, entity.end) <= tolerance;
  if (entity.kind === 'circle') {
    return Math.abs(distance(point, entity.center) - entity.radius) <= tolerance;
  }
  if (entity.kind === 'arc') {
    const samples = sampleArc(entity, 48);
    return samples.some((sample) => distance(sample, point) <= tolerance);
  }
  for (let index = 0; index < entity.points.length - 1; index += 1) {
    if (distanceToSegment(point, entity.points[index], entity.points[index + 1]) <= tolerance) return true;
  }
  return (
    entity.closed &&
    entity.points.length > 2 &&
    distanceToSegment(point, entity.points[entity.points.length - 1], entity.points[0]) <= tolerance
  );
}

export interface SnapOptions {
  grid: number;
  ortho: boolean;
  origin?: Point2;
}

/** Snap to the grid first, then constrain to the nearest orthogonal axis. */
export function snapCadPoint(point: Point2, options: SnapOptions): Point2 {
  const origin = options.origin;
  const grid = options.grid > 0 ? options.grid : 1;
  const snapped = {
    x: Math.round(point.x / grid) * grid,
    y: Math.round(point.y / grid) * grid,
  };
  if (!options.ortho || !origin) return snapped;
  const dx = snapped.x - origin.x;
  const dy = snapped.y - origin.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return { x: snapped.x, y: origin.y };
  }
  return { x: origin.x, y: snapped.y };
}

export interface CadMeasurement {
  length: number | null;
  area: number | null;
  label: string;
}

export function measureCadEntity(entity: CadEntity): CadMeasurement {
  if (entity.kind === 'line') {
    const length = distance(entity.start, entity.end);
    return { length, area: null, label: `${length.toFixed(1)} mm` };
  }
  if (entity.kind === 'circle') {
    const area = Math.PI * entity.radius * entity.radius;
    return {
      length: 2 * Math.PI * entity.radius,
      area,
      label: `R ${entity.radius.toFixed(1)} · A ${area.toFixed(0)} mm²`,
    };
  }
  if (entity.kind === 'arc') {
    let sweep = entity.endAngle - entity.startAngle;
    while (sweep < 0) sweep += 360;
    const length = (Math.abs(sweep) * Math.PI * entity.radius) / 180;
    return { length, area: null, label: `${length.toFixed(1)} mm arc` };
  }
  let length = 0;
  for (let index = 0; index < entity.points.length - 1; index += 1) {
    length += distance(entity.points[index], entity.points[index + 1]);
  }
  if (entity.closed && entity.points.length > 1) {
    length += distance(entity.points[entity.points.length - 1], entity.points[0]);
  }
  let area = 0;
  if (entity.closed) {
    for (let index = 0; index < entity.points.length; index += 1) {
      const next = (index + 1) % entity.points.length;
      area += entity.points[index].x * entity.points[next].y - entity.points[next].x * entity.points[index].y;
    }
    area = Math.abs(area) / 2;
  }
  return { length, area, label: `${length.toFixed(1)} mm${entity.closed ? ' closed' : ''}` };
}

export function describeCadKind(entity: CadEntity): string {
  if (entity.kind === 'line') return `Line · ${entity.layer}`;
  if (entity.kind === 'circle') return `Circle · ${entity.layer}`;
  if (entity.kind === 'arc') return `Arc · ${entity.layer}`;
  return `${entity.closed ? 'Polygon' : 'Polyline'} · ${entity.layer}`;
}

export function cadLayerStamp(entities: readonly CadEntity[], layers: readonly CadLayer[]): string {
  return layers.map((layer) => `${layer.id}:${layer.color}:${layer.visible}:${layer.locked}`).join('|') +
    entities.map((entity) => entity.layer).join(',');
}

export function distance2(a: Point2, b: Point2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function angleDeg(from: Point2, to: Point2): number {
  const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
  return angle < 0 ? angle + 360 : angle;
}

export function polygonArea(points: readonly Point2[]): number {
  if (points.length < 3) return 0;
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const next = (index + 1) % points.length;
    area += points[index].x * points[next].y - points[next].x * points[index].y;
  }
  return Math.abs(area) / 2;
}

export function entityLength(entity: CadEntity): number {
  if (entity.kind === 'line') return distance2(entity.start, entity.end);
  if (entity.kind === 'circle') return 2 * Math.PI * entity.radius;
  if (entity.kind === 'arc') {
    let sweep = entity.endAngle - entity.startAngle;
    while (sweep < 0) sweep += 360;
    return (Math.abs(sweep) * Math.PI * entity.radius) / 180;
  }
  let total = 0;
  for (let index = 0; index < entity.points.length - 1; index += 1) {
    total += distance2(entity.points[index], entity.points[index + 1]);
  }
  if (entity.closed && entity.points.length > 1) {
    total += distance2(entity.points[entity.points.length - 1], entity.points[0]);
  }
  return total;
}

export function applyOrtho(origin: Point2, point: Point2): Point2 {
  const dx = point.x - origin.x;
  const dy = point.y - origin.y;
  return Math.abs(dx) >= Math.abs(dy)
    ? { x: point.x, y: origin.y }
    : { x: origin.x, y: point.y };
}

export interface OsnapPoint extends Point2 {
  kind: 'endpoint' | 'center' | 'quadrant' | 'midpoint';
}

/** All meaningful snap candidates in the current drawing. */
export function collectOsnapPoints(entities: readonly CadEntity[]): OsnapPoint[] {
  const result: OsnapPoint[] = [];
  const push = (point: Point2, kind: OsnapPoint['kind']) => {
    if (result.length < 400) result.push({ x: point.x, y: point.y, kind });
  };
  for (const entity of entities) {
    if (entity.kind === 'line') {
      push(entity.start, 'endpoint');
      push(entity.end, 'endpoint');
      push({ x: (entity.start.x + entity.end.x) / 2, y: (entity.start.y + entity.end.y) / 2 }, 'midpoint');
    } else if (entity.kind === 'circle' || entity.kind === 'arc') {
      push(entity.center, 'center');
      if (entity.kind === 'circle') {
        push({ x: entity.center.x + entity.radius, y: entity.center.y }, 'quadrant');
        push({ x: entity.center.x - entity.radius, y: entity.center.y }, 'quadrant');
        push({ x: entity.center.x, y: entity.center.y + entity.radius }, 'quadrant');
        push({ x: entity.center.x, y: entity.center.y - entity.radius }, 'quadrant');
      } else {
        const samples = sampleArc(entity, 4);
        for (const sample of samples) push(sample, 'endpoint');
      }
    } else {
      for (let index = 0; index < entity.points.length; index += 1) {
        push(entity.points[index], 'endpoint');
        const next = entity.points[(index + 1) % entity.points.length];
        if (index < entity.points.length - 1 || entity.closed) {
          push(
            { x: (entity.points[index].x + next.x) / 2, y: (entity.points[index].y + next.y) / 2 },
            'midpoint',
          );
        }
      }
    }
  }
  return result;
}

export interface SolveSnapOptions extends SnapOptions {
  osnap: boolean;
  tolerance: number;
  snapPoints?: readonly OsnapPoint[];
}

export interface SnapResult {
  point: Point2;
  kind: 'grid' | 'ortho' | 'endpoint' | 'center' | 'quadrant' | 'midpoint' | 'free';
}

/** Resolve an object snap first, then grid, then the orthogonal constraint. */
export function solveSnap(point: Point2, options: SolveSnapOptions): SnapResult {
  if (options.osnap && options.snapPoints) {
    let nearest: OsnapPoint | null = null;
    let best = options.tolerance;
    for (const candidate of options.snapPoints) {
      const d = distance2(point, candidate);
      if (d <= best) {
        best = d;
        nearest = candidate;
      }
    }
    if (nearest) return { point: { x: nearest.x, y: nearest.y }, kind: nearest.kind };
  }
  const snapped = snapCadPoint(point, options);
  const gridChanged =
    snapped.x !== point.x || snapped.y !== point.y;
  const kind = options.ortho && options.origin ? 'ortho' : gridChanged ? 'grid' : 'free';
  return { point: snapped, kind };
}

export function rotateEntity(entity: CadEntity, angle: number, center?: Point2): CadEntity {
  return transformCadEntity(entity, { kind: 'rotate', angle, center });
}

export function mirrorEntity(entity: CadEntity, axis: 'x' | 'y', axisValue = 0): CadEntity {
  return transformCadEntity(entity, {
    kind: axis === 'x' ? 'mirror-x' : 'mirror-y',
    axis: axisValue,
  });
}

function offsetPoints(points: readonly Point2[], amount: number, closed: boolean): Point2[] {
  return points.map((point, index) => {
    const previous = points[index === 0 ? (closed ? points.length - 1 : 0) : index - 1];
    const next = points[index === points.length - 1 ? (closed ? 0 : points.length - 1) : index + 1];
    const dx = next.x - previous.x;
    const dy = next.y - previous.y;
    const length = Math.hypot(dx, dy) || 1;
    return { x: point.x - (dy / length) * amount, y: point.y + (dx / length) * amount };
  });
}

/** Offset toward the left of the travel direction for lines and polylines. */
export function offsetEntity(entity: CadEntity, amount: number): CadEntity {
  if (entity.kind === 'line') {
    const dx = entity.end.x - entity.start.x;
    const dy = entity.end.y - entity.start.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) return entity;
    const nx = (-dy / length) * amount;
    const ny = (dx / length) * amount;
    return {
      ...entity,
      start: { x: entity.start.x + nx, y: entity.start.y + ny },
      end: { x: entity.end.x + nx, y: entity.end.y + ny },
    };
  }
  if (entity.kind === 'circle' || entity.kind === 'arc') {
    return { ...entity, radius: Math.max(0.001, entity.radius + amount) };
  }
  return { ...entity, points: offsetPoints(entity.points, amount, entity.closed) };
}

export type ProCadCommand =
  | { type: 'line'; start: Point2; end: Point2 }
  | { type: 'circle'; center: Point2; radius: number }
  | { type: 'rect'; corner: Point2; width: number; height: number }
  | { type: 'polyline'; points: Point2[]; closed: boolean }
  | { type: 'offset'; amount: number }
  | { type: 'measure' }
  | { type: 'help' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'fit' }
  | { type: 'erase' }
  | { type: 'invalid'; reason: string };

function proNumbers(input: string): number[] {
  return (input.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
}

function proPoint(x: number | undefined, y: number | undefined): Point2 | null {
  return x !== undefined && y !== undefined && Number.isFinite(x) && Number.isFinite(y)
    ? { x, y }
    : null;
}

/** Command-line parser for the drafting workbench; all values are millimetres. */
export function parseProCadCommand(input: string): ProCadCommand {
  const raw = input.trim();
  if (!raw) return { type: 'invalid', reason: 'Type a command or HELP.' };
  const upper = raw.toUpperCase();
  const [keyword] = upper.split(/\s+/);
  const numbers = proNumbers(raw);
  if (keyword === 'LINE') {
    const start = proPoint(numbers[0], numbers[1]);
    const end = proPoint(numbers[2], numbers[3]);
    return start && end
      ? { type: 'line', start, end }
      : { type: 'invalid', reason: 'LINE needs x1,y1 x2,y2.' };
  }
  if (keyword === 'CIRCLE') {
    const center = proPoint(numbers[0], numbers[1]);
    return center && numbers[2] !== undefined && numbers[2] > 0
      ? { type: 'circle', center, radius: numbers[2] }
      : { type: 'invalid', reason: 'CIRCLE needs x,y radius greater than 0.' };
  }
  if (keyword === 'RECT' || keyword === 'RECTANGLE') {
    const corner = proPoint(numbers[0], numbers[1]);
    return corner && numbers[2] !== undefined && numbers[3] !== undefined
      ? { type: 'rect', corner, width: Math.abs(numbers[2]), height: Math.abs(numbers[3]) }
      : { type: 'invalid', reason: 'RECT needs x,y width,height.' };
  }
  if (keyword === 'PLINE' || keyword === 'POLYLINE') {
    const points: Point2[] = [];
    for (let index = 0; index + 1 < numbers.length; index += 2) {
      points.push({ x: numbers[index], y: numbers[index + 1] });
    }
    return points.length >= 2
      ? { type: 'polyline', points, closed: /\bCLOSE\b|\bCLOSED\b/.test(upper) }
      : { type: 'invalid', reason: 'PLINE needs at least two x,y pairs.' };
  }
  if (keyword === 'OFFSET') {
    return numbers[0] !== undefined && numbers[0] !== 0
      ? { type: 'offset', amount: numbers[0] }
      : { type: 'invalid', reason: 'OFFSET needs one non-zero distance.' };
  }
  if (keyword === 'MEASURE' || keyword === 'MEASUREMENT' || keyword === 'DIST') return { type: 'measure' };
  if (keyword === 'HELP' || keyword === '?') return { type: 'help' };
  if (keyword === 'UNDO' || keyword === 'U') return { type: 'undo' };
  if (keyword === 'REDO') return { type: 'redo' };
  if (keyword === 'FIT' || keyword === 'ZOOM') return { type: 'fit' };
  if (keyword === 'ERASE' || keyword === 'DELETE' || keyword === 'DEL') return { type: 'erase' };
  return {
    type: 'invalid',
    reason: 'Unknown command. Try LINE, RECT, CIRCLE, PLINE, OFFSET, MEASURE, HELP.',
  };
}

export function snapStepLabel(step: number): string {
  return `${Math.round(step)} mm`;
}
