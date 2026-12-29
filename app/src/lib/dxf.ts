import { hatchPatternLines } from './cad-hatch.ts';
import {
  arcSvgPath, DEFAULT_DIMENSION_STYLE, dimensionKindFromDxf, dimensionShape,
  type DimensionAxis, type DimensionKind, type DimensionStyle,
} from './cad-dimension.ts';

export interface DxfLayer {
  name: string;
  color: number;
  linetype: string;
  visible: boolean;
}

export interface DxfEntity {
  type: string;
  layer: string;
  color: number;
  x?: number;
  y?: number;
  x2?: number;
  y2?: number;
  radius?: number;
  startAngle?: number;
  endAngle?: number;
  majorX?: number;
  majorY?: number;
  ratio?: number;
  closed?: boolean;
  points: [number, number][];
  text?: string;
  height?: number;
  rotation?: number;
  name?: string;
  offset?: number;
  scaleX?: number;
  scaleY?: number;
  /** Hatch pattern name (SOLID when absent), scale factor and angle in degrees. */
  pattern?: string;
  patternScale?: number;
  patternAngle?: number;
  /** Dimension style name from group 3 of a DIMENSION entity. */
  dimStyleName?: string;
  /** Dimension kind decoded from group 70 of a DIMENSION entity. */
  dimKind?: DimensionKind;
  /** Ordinate measuring direction decoded from the group 70 flag. */
  dimAxis?: DimensionAxis;
}

export interface DxfBlock {
  name: string;
  baseX: number;
  baseY: number;
  entities: DxfEntity[];
}

export interface DxfDocument {
  version: string;
  insUnits: number;
  unitLabel: string;
  layers: DxfLayer[];
  entities: DxfEntity[];
  blocks: Record<string, DxfBlock>;
  counts: Record<string, number>;
  extents: { minX: number; minY: number; maxX: number; maxY: number };
  unsupported: string[];
}

type Group = [number, string];
interface DxfRecord { type: string; groups: Group[] }

const UNIT_LABELS: Record<number, string> = {
  0: 'Unitless', 1: 'Inches', 2: 'Feet', 3: 'Miles', 4: 'Millimetres', 5: 'Centimetres',
  6: 'Metres', 7: 'Kilometres', 8: 'Microinches', 9: 'Mils', 10: 'Yards', 11: 'Angstroms',
  12: 'Nanometres', 13: 'Microns', 14: 'Decimetres', 15: 'Decametres', 16: 'Hectometres', 17: 'Gigametres',
};

const STANDARD_COLORS: Record<number, string> = {
  1: '#e53935', 2: '#fdd835', 3: '#43a047', 4: '#00acc1', 5: '#1e88e5', 6: '#d81b60',
  7: '#263238', 8: '#757575', 9: '#b0bec5',
};

const SUPPORTED = new Set([
  'LINE', 'CIRCLE', 'ARC', 'ELLIPSE', 'LWPOLYLINE', 'POLYLINE', 'SPLINE', 'TEXT', 'MTEXT',
  'INSERT', 'POINT', 'SOLID', 'FACE3D', 'HATCH', 'LEADER', 'DIMENSION', 'VIEWPORT',
]);

export function dxfColor(index: number): string {
  const absolute = Math.abs(index);
  if (STANDARD_COLORS[absolute]) return STANDARD_COLORS[absolute];
  const hue = (absolute * 47) % 360;
  const light = absolute % 2 === 0 ? 42 : 58;
  return `hsl(${hue} 58% ${light}%)`;
}

function pairs(text: string): Group[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  if (lines.length % 2 !== 0) throw new Error('DXF has an incomplete group-code pair');
  const result: Group[] = [];
  for (let index = 0; index < lines.length; index += 2) {
    const code = Number.parseInt(lines[index].trim(), 10);
    if (!Number.isInteger(code)) throw new Error(`Invalid DXF group code at line ${index + 1}`);
    result.push([code, lines[index + 1] ?? '']);
  }
  return result;
}

const value = (groups: Group[], code: number): string | undefined =>
  groups.find(([groupCode]) => groupCode === code)?.[1];
const numberValue = (groups: Group[], code: number): number | undefined => {
  const raw = value(groups, code);
  if (raw === undefined || raw.trim() === '') return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
};
const allNumbers = (groups: Group[], code: number): number[] =>
  groups.filter(([groupCode]) => groupCode === code)
    .map(([, raw]) => Number(raw))
    .filter(Number.isFinite);

function parseLayer(record: DxfRecord): DxfLayer | null {
  const name = value(record.groups, 2)?.trim();
  if (!name) return null;
  const color = numberValue(record.groups, 62) ?? 7;
  const flags = numberValue(record.groups, 70) ?? 0;
  return {
    name,
    color,
    linetype: value(record.groups, 6)?.trim() || 'Continuous',
    visible: color >= 0 && (flags & 1) === 0,
  };
}

function makeBase(record: DxfRecord, layers: Map<string, DxfLayer>): DxfEntity {
  const layerName = value(record.groups, 8)?.trim() || '0';
  return {
    type: record.type,
    layer: layerName,
    color: numberValue(record.groups, 62) ?? layers.get(layerName)?.color ?? 7,
    points: [],
  };
}

function parseEntity(record: DxfRecord, layers: Map<string, DxfLayer>, records: DxfRecord[]): DxfEntity[] {
  const groups = record.groups;
  const entity = makeBase(record, layers);
  if (record.type === 'LINE') {
    entity.x = numberValue(groups, 10) ?? 0;
    entity.y = numberValue(groups, 20) ?? 0;
    entity.x2 = numberValue(groups, 11) ?? 0;
    entity.y2 = numberValue(groups, 21) ?? 0;
    entity.points = [[entity.x, entity.y], [entity.x2, entity.y2]];
    return [entity];
  }
  if (record.type === 'CIRCLE' || record.type === 'ARC') {
    entity.x = numberValue(groups, 10) ?? 0;
    entity.y = numberValue(groups, 20) ?? 0;
    entity.radius = Math.max(0, numberValue(groups, 40) ?? 0);
    if (record.type === 'ARC') {
      entity.startAngle = numberValue(groups, 50) ?? 0;
      entity.endAngle = numberValue(groups, 51) ?? 360;
    }
    return [entity];
  }
  if (record.type === 'ELLIPSE') {
    entity.x = numberValue(groups, 10) ?? 0;
    entity.y = numberValue(groups, 20) ?? 0;
    entity.majorX = numberValue(groups, 11) ?? 1;
    entity.majorY = numberValue(groups, 21) ?? 0;
    entity.ratio = numberValue(groups, 40) ?? 1;
    entity.startAngle = (numberValue(groups, 41) ?? 0) * 180 / Math.PI;
    entity.endAngle = (numberValue(groups, 42) ?? Math.PI * 2) * 180 / Math.PI;
    return [entity];
  }
  if (record.type === 'LWPOLYLINE') {
    const xs = allNumbers(groups, 10);
    const ys = allNumbers(groups, 20);
    entity.points = xs.map((x, index) => [x, ys[index] ?? 0] as [number, number]);
    entity.closed = ((numberValue(groups, 70) ?? 0) & 1) === 1;
    return [entity];
  }
  if (record.type === 'SPLINE') {
    const xs = allNumbers(groups, 10);
    const ys = allNumbers(groups, 20);
    entity.points = xs.map((x, index) => [x, ys[index] ?? 0] as [number, number]);
    return [entity];
  }
  if (record.type === 'TEXT' || record.type === 'MTEXT') {
    entity.x = numberValue(groups, 10) ?? 0;
    entity.y = numberValue(groups, 20) ?? 0;
    entity.text = groups.filter(([code]) => code === 1 || code === 3).map(([, raw]) => raw).join('');
    entity.height = numberValue(groups, 40) ?? 2.5;
    entity.rotation = numberValue(groups, 50) ?? 0;
    return [entity];
  }
  if (record.type === 'POINT') {
    entity.x = numberValue(groups, 10) ?? 0;
    entity.y = numberValue(groups, 20) ?? 0;
    entity.points = [[entity.x, entity.y]];
    return [entity];
  }
  if (record.type === 'INSERT') {
    entity.x = numberValue(groups, 10) ?? 0;
    entity.y = numberValue(groups, 20) ?? 0;
    entity.name = value(groups, 2) ?? '';
    entity.scaleX = numberValue(groups, 41) ?? 1;
    entity.scaleY = numberValue(groups, 42) ?? 1;
    entity.rotation = numberValue(groups, 50) ?? 0;
    return [entity];
  }
  if (record.type === 'DIMENSION') {
    const typeCode = numberValue(groups, 70) ?? 0;
    const kind = dimensionKindFromDxf(typeCode);
    entity.dimKind = kind;
    const lineX = numberValue(groups, 10) ?? 0;
    const lineY = numberValue(groups, 20) ?? 0;
    if (kind === 'radius' || kind === 'diameter') {
      const centerX = numberValue(groups, 10) ?? 0;
      const centerY = numberValue(groups, 20) ?? 0;
      const pointX = numberValue(groups, 15) ?? numberValue(groups, 13) ?? centerX;
      const pointY = numberValue(groups, 25) ?? numberValue(groups, 23) ?? centerY;
      entity.points = [[centerX, centerY], [pointX, pointY]];
      entity.offset = 0;
    } else if (kind === 'angular') {
      const vertexX = numberValue(groups, 15) ?? 0;
      const vertexY = numberValue(groups, 25) ?? 0;
      const firstX = numberValue(groups, 13) ?? vertexX;
      const firstY = numberValue(groups, 23) ?? vertexY;
      const secondX = numberValue(groups, 14) ?? firstX;
      const secondY = numberValue(groups, 24) ?? firstY;
      entity.points = [[vertexX, vertexY], [firstX, firstY], [secondX, secondY]];
      entity.offset = Math.hypot(lineX - vertexX, lineY - vertexY);
    } else if (kind === 'ordinate') {
      const originX = numberValue(groups, 10) ?? 0;
      const originY = numberValue(groups, 20) ?? 0;
      const pointX = numberValue(groups, 13) ?? originX;
      const pointY = numberValue(groups, 23) ?? originY;
      entity.points = [[originX, originY], [pointX, pointY]];
      entity.offset = 0;
      entity.dimAxis = (typeCode & 64) === 64 ? 'x' : 'y';
    } else {
      const x1 = numberValue(groups, 13) ?? 0;
      const y1 = numberValue(groups, 23) ?? 0;
      const x2 = numberValue(groups, 14) ?? x1;
      const y2 = numberValue(groups, 24) ?? y1;
      const length = Math.hypot(x2 - x1, y2 - y1) || 1;
      const normalX = -(y2 - y1) / length;
      const normalY = (x2 - x1) / length;
      entity.points = [[x1, y1], [x2, y2]];
      entity.offset = (lineX - x2) * normalX + (lineY - y2) * normalY;
    }
    entity.text = value(groups, 1) ?? '';
    entity.dimStyleName = value(groups, 3) ?? 'STANDARD';
    return [entity];
  }
  if (record.type === 'HATCH') {
    entity.points = allNumbers(groups, 10).map((x, index) => [x, allNumbers(groups, 20)[index] ?? 0] as [number, number]);
    entity.closed = true;
    entity.pattern = value(groups, 2) ?? 'SOLID';
    entity.patternScale = numberValue(groups, 41) ?? 1;
    entity.patternAngle = numberValue(groups, 52) ?? 0;
    return [entity];
  }
  if (record.type === 'SOLID' || record.type === 'FACE3D') {
    for (let corner = 0; corner < 4; corner += 1) {
      const x = numberValue(groups, 10 + corner);
      const y = numberValue(groups, 20 + corner);
      if (x !== undefined && y !== undefined) entity.points.push([x, y]);
    }
    entity.closed = true;
    return [entity];
  }
  return [entity];
}

function approximateArcPoints(entity: DxfEntity, segments = 24): [number, number][] {
  const start = entity.startAngle ?? 0;
  const end = entity.endAngle ?? 360;
  const sweep = ((end - start + 360) % 360) || 360;
  const result: [number, number][] = [];
  for (let index = 0; index <= segments; index += 1) {
    const angle = (start + sweep * index / segments) * Math.PI / 180;
    result.push([
      (entity.x ?? 0) + (entity.radius ?? 0) * Math.cos(angle),
      (entity.y ?? 0) + (entity.radius ?? 0) * Math.sin(angle),
    ]);
  }
  return result;
}

function pointsForExtents(entity: DxfEntity): [number, number][] {
  if (entity.type === 'CIRCLE') {
    return [[entity.x! - entity.radius!, entity.y! - entity.radius!], [entity.x! + entity.radius!, entity.y! + entity.radius!]];
  }
  if (entity.type === 'ARC') return approximateArcPoints(entity);
  if (entity.type === 'DIMENSION' && entity.points.length >= 2) {
    const [p1, p2] = entity.points;
    const length = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) || 1;
    const nx = -(p2[1] - p1[1]) / length;
    const ny = (p2[0] - p1[0]) / length;
    const offset = entity.offset ?? 0;
    return [p1, p2, [p1[0] + nx * offset, p1[1] + ny * offset], [p2[0] + nx * offset, p2[1] + ny * offset]];
  }
  if (entity.type === 'ELLIPSE') {
    const rx = Math.hypot(entity.majorX ?? 0, entity.majorY ?? 0);
    const ry = rx * Math.abs(entity.ratio ?? 1);
    return [[entity.x! - rx, entity.y! - ry], [entity.x! + rx, entity.y! + ry]];
  }
  if (entity.text !== undefined) {
    const height = entity.height ?? 2.5;
    return [[entity.x!, entity.y! - height], [entity.x! + Math.max(height, entity.text.length * height * 0.55), entity.y!]];
  }
  if (entity.points.length) return entity.points;
  if (entity.x !== undefined && entity.y !== undefined) return [[entity.x, entity.y]];
  return [];
}

function extentsOf(entities: DxfEntity[]): DxfDocument['extents'] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const entity of entities) {
    for (const [x, y] of pointsForExtents(entity)) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : { minX: 0, minY: 0, maxX: 1, maxY: 1 };
}

function transformBlockEntity(entity: DxfEntity, insert: DxfEntity, block: DxfBlock): DxfEntity {
  const sx = insert.scaleX ?? 1;
  const sy = insert.scaleY ?? 1;
  const radians = (insert.rotation ?? 0) * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const point = (x: number, y: number): [number, number] => {
    const localX = (x - block.baseX) * sx;
    const localY = (y - block.baseY) * sy;
    return [insert.x! + localX * cos - localY * sin, insert.y! + localX * sin + localY * cos];
  };
  const scale = Math.sqrt(Math.abs(sx * sy)) || 1;
  const clone: DxfEntity = { ...entity, points: entity.points.map(([x, y]) => point(x, y)) };
  if (entity.x !== undefined) {
    const [x, y] = point(entity.x, entity.y ?? 0);
    clone.x = x;
    clone.y = y;
  }
  if (entity.x2 !== undefined) {
    const [x, y] = point(entity.x2, entity.y2 ?? 0);
    clone.x2 = x;
    clone.y2 = y;
  }
  if (entity.radius !== undefined) clone.radius = entity.radius * scale;
  if (entity.majorX !== undefined || entity.majorY !== undefined) {
    const mx = (entity.majorX ?? 0) * sx;
    const my = (entity.majorY ?? 0) * sy;
    clone.majorX = mx * cos - my * sin;
    clone.majorY = mx * sin + my * cos;
  }
  if (entity.height !== undefined) clone.height = entity.height * scale;
  if (entity.rotation !== undefined) clone.rotation = entity.rotation + (insert.rotation ?? 0);
  if (entity.offset !== undefined) clone.offset = entity.offset * scale;
  return clone;
}

/** Expand INSERT references while leaving unknown or cyclic references as markers. */
export function expandDxfBlocks(
  entities: DxfEntity[],
  blocks: Record<string, DxfBlock>,
  depth = 0,
  stack: Set<string> = new Set(),
): DxfEntity[] {
  const result: DxfEntity[] = [];
  for (const entity of entities) {
    if (entity.type !== 'INSERT' || !entity.name) {
      result.push(entity);
      continue;
    }
    const block = blocks[entity.name];
    if (!block || depth >= 8 || stack.has(entity.name)) {
      result.push(entity);
      continue;
    }
    const nextStack = new Set(stack);
    nextStack.add(entity.name);
    const children = expandDxfBlocks(block.entities, blocks, depth + 1, nextStack);
    for (const child of children) result.push(transformBlockEntity(child, entity, block));
  }
  return result;
}

function parseRecords(records: DxfRecord[], layerMap: Map<string, DxfLayer>): DxfEntity[] {
  const entities: DxfEntity[] = [];
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    if (!record.type) continue;
    if (record.type === 'POLYLINE') {
      const entity = makeBase(record, layerMap);
      entity.closed = ((numberValue(record.groups, 70) ?? 0) & 1) === 1;
      let cursor = index + 1;
      while (cursor < records.length && records[cursor].type === 'VERTEX') {
        const vertex = records[cursor].groups;
        entity.points.push([numberValue(vertex, 10) ?? 0, numberValue(vertex, 20) ?? 0]);
        cursor += 1;
      }
      entities.push(entity);
      index = cursor - 1;
      continue;
    }
    if (record.type === 'VERTEX' || record.type === 'SEQEND') continue;
    if (!SUPPORTED.has(record.type)) {
      entities.push(makeBase(record, layerMap));
      continue;
    }
    entities.push(...parseEntity(record, layerMap, records));
  }
  return entities;
}

export function parseDxf(text: string): DxfDocument {
  if (!text.trim()) throw new Error('DXF file is empty');
  const groups = pairs(text);
  let version = '';
  let insUnits = 0;
  const layers: DxfLayer[] = [];
  const records: DxfRecord[] = [];
  const blockRecords: { name: string; baseX: number; baseY: number; records: DxfRecord[] }[] = [];
  let currentBlock: { name: string; baseX: number; baseY: number; records: DxfRecord[] } | null = null;
  let section = '';
  for (let index = 0; index < groups.length; index += 1) {
    const [code, raw] = groups[index];
    const token = raw.trim();
    if (code === 0 && token === 'SECTION') {
      const next = groups[index + 1];
      if (next?.[0] === 2) {
        section = next[1].trim();
        index += 1;
      }
      continue;
    }
    if (code === 0 && token === 'ENDSEC') {
      section = '';
      continue;
    }
    if (section === 'HEADER') {
      if (code === 9 && token === '$ACADVER') version = groups[index + 1]?.[1]?.trim() ?? '';
      if (code === 9 && token === '$INSUNITS') insUnits = Number(groups[index + 1]?.[1] ?? 0) || 0;
      continue;
    }
    if (section === 'TABLES') {
      if (code === 0 && token === 'LAYER') {
        const layer: DxfRecord = { type: 'LAYER', groups: [] };
        let cursor = index + 1;
        while (cursor < groups.length && groups[cursor][0] !== 0) {
          layer.groups.push(groups[cursor]);
          cursor += 1;
        }
        const parsed = parseLayer(layer);
        if (parsed) layers.push(parsed);
        index = cursor - 1;
      }
      continue;
    }
    if (section === 'BLOCKS' && code === 0) {
      if (token === 'BLOCK') {
        const header: Group[] = [];
        let cursor = index + 1;
        while (cursor < groups.length && groups[cursor][0] !== 0) {
          header.push(groups[cursor]);
          cursor += 1;
        }
        currentBlock = {
          name: value(header, 2)?.trim() || '',
          baseX: numberValue(header, 10) ?? 0,
          baseY: numberValue(header, 20) ?? 0,
          records: [],
        };
        index = cursor - 1;
      } else if (token === 'ENDBLK') {
        if (currentBlock) blockRecords.push(currentBlock);
        currentBlock = null;
        let cursor = index + 1;
        while (cursor < groups.length && groups[cursor][0] !== 0) cursor += 1;
        index = cursor - 1;
      } else if (currentBlock) {
        const record: DxfRecord = { type: token.toUpperCase(), groups: [] };
        let cursor = index + 1;
        while (cursor < groups.length && groups[cursor][0] !== 0) {
          record.groups.push(groups[cursor]);
          cursor += 1;
        }
        currentBlock.records.push(record);
        index = cursor - 1;
      }
      continue;
    }
    if (section === 'ENTITIES' && code === 0) {
      const record: DxfRecord = { type: token.toUpperCase(), groups: [] };
      let cursor = index + 1;
      while (cursor < groups.length && groups[cursor][0] !== 0) {
        record.groups.push(groups[cursor]);
        cursor += 1;
      }
      records.push(record);
      index = cursor - 1;
    }
  }

  const layerMap = new Map(layers.map((layer) => [layer.name, layer]));
  if (!layerMap.has('0')) {
    layerMap.set('0', { name: '0', color: 7, linetype: 'Continuous', visible: true });
    layers.unshift(layerMap.get('0')!);
  }
  const blocks: Record<string, DxfBlock> = {};
  for (const block of blockRecords) {
    if (!block.name) continue;
    blocks[block.name] = {
      name: block.name, baseX: block.baseX, baseY: block.baseY,
      entities: parseRecords(block.records, layerMap),
    };
  }
  const entities = parseRecords(records, layerMap);

  const counts: Record<string, number> = {};
  for (const entity of entities) counts[entity.type] = (counts[entity.type] ?? 0) + 1;
  const unsupported = Object.keys(counts).filter((type) => !SUPPORTED.has(type));
  return {
    version: version || 'Unknown',
    insUnits,
    unitLabel: UNIT_LABELS[insUnits] ?? `Unit code ${insUnits}`,
    layers,
    entities,
    blocks,
    counts,
    extents: extentsOf(expandDxfBlocks(entities, blocks)),
    unsupported,
  };
}

const escapeXml = (value: string): string => value
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

function pathFromPoints(points: [number, number][], closed: boolean): string {
  if (!points.length) return '';
  return points.map(([x, y], index) => `${index ? 'L' : 'M'} ${x} ${y}`).join(' ') + (closed ? ' Z' : '');
}

export function renderDxfSvg(document: DxfDocument, hiddenLayers: string[] = []): string {
  const hidden = new Set(hiddenLayers);
  const { minX, minY, maxX, maxY } = document.extents;
  const width = Math.max(maxX - minX, 1);
  const height = Math.max(maxY - minY, 1);
  const padding = Math.max(width, height) * 0.05;
  const viewWidth = width + padding * 2;
  const viewHeight = height + padding * 2;
  const mapX = (x: number) => x - minX + padding;
  const mapY = (y: number) => maxY - y + padding;
  const path = (points: [number, number][], closed = false) =>
    pathFromPoints(points.map(([x, y]) => [mapX(x), mapY(y)]), closed);
  const parts: string[] = [];
  for (const entity of expandDxfBlocks(document.entities, document.blocks ?? {})) {
    if (hidden.has(entity.layer)) continue;
    const color = dxfColor(entity.color);
    const stroke = `fill="none" stroke="${color}" stroke-width="${Math.max(width, height) / 500}"`;
    if (entity.type === 'LINE' || entity.type === 'LWPOLYLINE' || entity.type === 'POLYLINE' || entity.type === 'SPLINE') {
      parts.push(`<path d="${path(entity.points, entity.closed)}" ${stroke}/>`);
    } else if (entity.type === 'CIRCLE') {
      parts.push(`<circle cx="${mapX(entity.x ?? 0)}" cy="${mapY(entity.y ?? 0)}" r="${entity.radius ?? 0}" ${stroke}/>`);
    } else if (entity.type === 'ARC') {
      const arc = approximateArcPoints(entity);
      parts.push(`<path d="${path(arc)}" ${stroke}/>`);
    } else if (entity.type === 'ELLIPSE') {
      const rx = Math.hypot(entity.majorX ?? 0, entity.majorY ?? 0);
      const ry = rx * Math.abs(entity.ratio ?? 1);
      const rotation = -Math.atan2(entity.majorY ?? 0, entity.majorX ?? 0) * 180 / Math.PI;
      parts.push(`<ellipse cx="${mapX(entity.x ?? 0)}" cy="${mapY(entity.y ?? 0)}" rx="${rx}" ry="${ry}" transform="rotate(${rotation} ${mapX(entity.x ?? 0)} ${mapY(entity.y ?? 0)})" ${stroke}/>`);
    } else if (entity.type === 'TEXT' || entity.type === 'MTEXT') {
      const rotation = -(entity.rotation ?? 0);
      parts.push(`<text x="${mapX(entity.x ?? 0)}" y="${mapY(entity.y ?? 0)}" font-size="${entity.height ?? 2.5}" fill="${color}" transform="rotate(${rotation} ${mapX(entity.x ?? 0)} ${mapY(entity.y ?? 0)})">${escapeXml(entity.text ?? '')}</text>`);
    } else if (entity.type === 'POINT') {
      const x = mapX(entity.x ?? 0);
      const y = mapY(entity.y ?? 0);
      parts.push(`<path d="M ${x - 3} ${y} L ${x + 3} ${y} M ${x} ${y - 3} L ${x} ${y + 3}" ${stroke}/>`);
    } else if (entity.type === 'DIMENSION' && entity.points.length >= 2) {
      const shape = dimensionShape({
        kind: entity.dimKind ?? 'aligned',
        points: entity.points,
        offset: entity.offset ?? 0,
        axis: entity.dimAxis,
        text: entity.text,
        style: DEFAULT_DIMENSION_STYLE,
      });
      if (shape) {
        const strokes = shape.segments
          .map((segment) => `M ${mapX(segment.from[0])} ${mapY(segment.from[1])} L ${mapX(segment.to[0])} ${mapY(segment.to[1])}`)
          .join(' ');
        const arcStroke = shape.arc ? arcSvgPath(shape.arc, mapX, mapY) : '';
        parts.push(`<path d="${strokes}${arcStroke ? ` ${arcStroke}` : ''}" fill="none" ${stroke}/>`);
        const size = Math.max(1.2, (shape.kind === 'angular' ? (shape.arc?.radius ?? 10) : shape.value) * 0.08);
        parts.push(`<text x="${mapX(shape.labelAt[0])}" y="${mapY(shape.labelAt[1])}" font-size="${size}" fill="${color}" text-anchor="middle">${escapeXml(shape.label)}</text>`);
      }
    } else if (entity.type === 'HATCH') {
      const polygon = entity.points.map(([x, y]) => `${mapX(x)},${mapY(y)}`).join(' ');
      const pattern = entity.pattern ?? 'SOLID';
      if (pattern === 'SOLID') {
        parts.push(`<polygon points="${polygon}" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="${Math.max(width, height) / 600}"/>`);
      } else {
        parts.push(`<polygon points="${polygon}" fill="none" stroke="${color}" stroke-width="${Math.max(width, height) / 600}"/>`);
        const lines = hatchPatternLines(entity.points, pattern as Parameters<typeof hatchPatternLines>[1], {
          scale: entity.patternScale ?? 1,
          angle: entity.patternAngle ?? 0,
        });
        const strokeWidth = Math.max(width, height) / 900;
        const pathData = lines
          .map((line) => `M ${mapX(line.from[0])} ${mapY(line.from[1])} L ${mapX(line.to[0])} ${mapY(line.to[1])}`)
          .join(' ');
        if (pathData) parts.push(`<path d="${pathData}" fill="none" stroke="${color}" stroke-width="${strokeWidth}"/>`);
      }
    } else if (entity.type === 'SOLID' || entity.type === 'FACE3D') {
      const polygon = entity.points.map(([x, y]) => `${mapX(x)},${mapY(y)}`).join(' ');
      parts.push(`<polygon points="${polygon}" fill="${color}" fill-opacity="0.15" stroke="${color}" stroke-width="${Math.max(width, height) / 600}"/>`);
    } else if (entity.type === 'INSERT') {
      const x = mapX(entity.x ?? 0);
      const y = mapY(entity.y ?? 0);
      parts.push(`<rect x="${x - 3}" y="${y - 3}" width="6" height="6" ${stroke}/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewWidth} ${viewHeight}" role="img" aria-label="DXF drawing"><rect x="0" y="0" width="${viewWidth}" height="${viewHeight}" fill="#ffffff"/>${parts.join('')}</svg>`;
}


