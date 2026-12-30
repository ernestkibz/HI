/**
 * Hi DXF codec (M1, original HI-authored code).
 *
 * A minimal ASCII DXF (AC1009 / R12) writer and reader for the entity kinds
 * Hi CAD supports: LINE, CIRCLE, ARC and LWPOLYLINE. Nothing here uses ODA,
 * a third-party parser or a commercial SDK. Unsupported entities are skipped
 * and reported, never silently dropped.
 */

import type { Point2 } from './cadGeometry';
import type {
  CadArcEntity,
  CadCircleEntity,
  CadDocumentState,
  CadEntity,
  CadLineEntity,
  CadPolylineEntity,
} from './cadDocument';

const LAYER = '0';

function pair(code: number, value: string | number): string {
  return `${code}\n${value}\n`;
}

function pointPairs(baseX: number, baseY: number, point: Point2): string {
  return pair(baseX, point.x) + pair(baseY, point.y);
}

/** Serialize a CAD document as ASCII DXF. */
export function writeDxf(state: CadDocumentState): string {
  let out = '';
  out += pair(0, 'SECTION') + pair(2, 'HEADER');
  out += pair(9, '$ACADVER') + pair(1, 'AC1009');
  out += pair(9, '$INSUNITS') + pair(70, '4'); // millimetres
  out += pair(0, 'ENDSEC');
  out += pair(0, 'SECTION') + pair(2, 'ENTITIES');

  for (const entity of state.entities) {
    if (entity.kind === 'line') {
      out += pair(0, 'LINE') + pair(8, entity.layer || LAYER);
      out += pointPairs(10, 20, entity.start) + pointPairs(11, 21, entity.end);
    } else if (entity.kind === 'circle') {
      out += pair(0, 'CIRCLE') + pair(8, entity.layer || LAYER);
      out += pointPairs(10, 20, entity.center) + pair(40, entity.radius);
    } else if (entity.kind === 'arc') {
      out += pair(0, 'ARC') + pair(8, entity.layer || LAYER);
      out += pointPairs(10, 20, entity.center) + pair(40, entity.radius);
      out += pair(50, entity.startAngle) + pair(51, entity.endAngle);
    } else {
      out += pair(0, 'LWPOLYLINE') + pair(8, entity.layer || LAYER);
      out += pair(90, entity.points.length) + pair(70, entity.closed ? 1 : 0);
      for (const point of entity.points) out += pointPairs(10, 20, point);
    }
  }

  out += pair(0, 'ENDSEC') + pair(0, 'EOF');
  return out;
}

export interface DxfParseResult {
  entities: CadEntity[];
  /** Entity type names found in the file that this codec does not support. */
  skipped: string[];
}

interface RawEntity {
  type: string;
  values: Map<number, string[]>;
}

function numbers(raw: RawEntity, code: number): number[] {
  return (raw.values.get(code) ?? []).map(Number);
}

function number(raw: RawEntity, code: number): number | undefined {
  const list = raw.values.get(code);
  if (!list || list.length === 0) return undefined;
  const value = Number(list[0]);
  return Number.isFinite(value) ? value : undefined;
}

function label(raw: RawEntity): string {
  return raw.values.get(8)?.[0]?.trim() || LAYER;
}

/**
 * Parse ASCII DXF text into Hi CAD entities. Malformed or unsupported entities
 * are reported in `skipped` rather than throwing.
 */
export function parseDxf(text: string): DxfParseResult {
  const lines = text.split(/\r?\n/);
  const pairs: Array<[number, string]> = [];
  for (let index = 0; index + 1 < lines.length; index += 2) {
    const code = Number(lines[index].trim());
    if (!Number.isFinite(code)) continue;
    pairs.push([code, lines[index + 1].trim()]);
  }

  const rawEntities: RawEntity[] = [];
  let current: RawEntity | null = null;
  let inEntities = false;

  for (let index = 0; index < pairs.length; index += 1) {
    const [code, value] = pairs[index];
    if (code === 0 && value === 'SECTION') {
      const next = pairs[index + 1];
      inEntities = next?.[0] === 2 && next[1] === 'ENTITIES';
      index += 1;
      continue;
    }
    if (code === 0 && value === 'ENDSEC') {
      inEntities = false;
      current = null;
      continue;
    }
    if (code === 0 && inEntities) {
      current = { type: value, values: new Map() };
      rawEntities.push(current);
      continue;
    }
    if (inEntities && current) {
      const list = current.values.get(code) ?? [];
      list.push(value);
      current.values.set(code, list);
    }
  }

  const entities: CadEntity[] = [];
  const skipped: string[] = [];
  let counter = 0;
  const nextId = (prefix: string) => `${prefix}-${(counter += 1)}`;

  for (const raw of rawEntities) {
    const layer = label(raw);
    if (raw.type === 'LINE') {
      const x1 = number(raw, 10);
      const y1 = number(raw, 20);
      const x2 = number(raw, 11);
      const y2 = number(raw, 21);
      if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) {
        skipped.push('LINE (incomplete coordinates)');
        continue;
      }
      const entity: CadLineEntity = {
        id: nextId('dxf'),
        layer,
        kind: 'line',
        start: { x: x1, y: y1 },
        end: { x: x2, y: y2 },
      };
      entities.push(entity);
    } else if (raw.type === 'CIRCLE') {
      const cx = number(raw, 10);
      const cy = number(raw, 20);
      const radius = number(raw, 40);
      if (cx === undefined || cy === undefined || radius === undefined || !(radius > 0)) {
        skipped.push('CIRCLE (incomplete geometry)');
        continue;
      }
      const entity: CadCircleEntity = {
        id: nextId('dxf'),
        layer,
        kind: 'circle',
        center: { x: cx, y: cy },
        radius,
      };
      entities.push(entity);
    } else if (raw.type === 'ARC') {
      const cx = number(raw, 10);
      const cy = number(raw, 20);
      const radius = number(raw, 40);
      const startAngle = number(raw, 50);
      const endAngle = number(raw, 51);
      if (
        cx === undefined ||
        cy === undefined ||
        radius === undefined ||
        !(radius > 0) ||
        startAngle === undefined ||
        endAngle === undefined
      ) {
        skipped.push('ARC (incomplete geometry)');
        continue;
      }
      const entity: CadArcEntity = {
        id: nextId('dxf'),
        layer,
        kind: 'arc',
        center: { x: cx, y: cy },
        radius,
        startAngle,
        endAngle,
      };
      entities.push(entity);
    } else if (raw.type === 'LWPOLYLINE') {
      const xs = numbers(raw, 10);
      const ys = numbers(raw, 20);
      const count = Math.min(xs.length, ys.length);
      const points: Point2[] = [];
      for (let index = 0; index < count; index += 1) {
        if (Number.isFinite(xs[index]) && Number.isFinite(ys[index])) {
          points.push({ x: xs[index], y: ys[index] });
        }
      }
      if (points.length < 2) {
        skipped.push('LWPOLYLINE (fewer than two points)');
        continue;
      }
      const flags = number(raw, 70) ?? 0;
      const entity: CadPolylineEntity = {
        id: nextId('dxf'),
        layer,
        kind: 'polyline',
        points,
        closed: (flags & 1) === 1,
      };
      entities.push(entity);
    } else {
      skipped.push(raw.type);
    }
  }

  return { entities, skipped };
}
