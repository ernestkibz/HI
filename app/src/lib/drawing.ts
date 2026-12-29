import { expandDxfBlocks, parseDxf, type DxfDocument, type DxfEntity } from './dxf.ts';

export interface DrawingLayer {
  name: string;
  color: number;
}

export interface DrawingEntity {
  id: string;
  type: 'line' | 'polyline' | 'circle' | 'text' | 'dimension' | 'hatch' | 'insert';
  layer: string;
  points: [number, number][];
  closed?: boolean;
  radius?: number;
  text?: string;
  height?: number;
  rotation?: number;
  offset?: number;
  blockName?: string;
  scaleX?: number;
  scaleY?: number;
}

export interface DrawingBlock {
  name: string;
  baseX: number;
  baseY: number;
  entities: DrawingEntity[];
}

export interface DrawingDocument {
  layers: DrawingLayer[];
  entities: DrawingEntity[];
  blocks: Record<string, DrawingBlock>;
}

export function createDrawing(): DrawingDocument {
  return {
    layers: [{ name: '0', color: 7 }],
    entities: [],
    blocks: {},
  };
}

let idCounter = 0;
export function drawingId(): string {
  idCounter += 1;
  return `entity-${Date.now().toString(36)}-${idCounter}`;
}

export function ensureLayer(drawing: DrawingDocument, name: string, color = 7): DrawingDocument {
  if (drawing.layers.some((layer) => layer.name === name)) return drawing;
  return { ...drawing, layers: [...drawing.layers, { name, color }] };
}

export function addEntity(drawing: DrawingDocument, entity: Omit<DrawingEntity, 'id'>): DrawingDocument {
  const next = ensureLayer(drawing, entity.layer, 7);
  return { ...next, entities: [...next.entities, { ...entity, id: drawingId() }] };
}

export function moveEntity(drawing: DrawingDocument, id: string, dx: number, dy: number): DrawingDocument {
  return {
    ...drawing,
    entities: drawing.entities.map((entity) => entity.id === id
      ? { ...entity, points: entity.points.map(([x, y]) => [x + dx, y + dy] as [number, number]) }
      : entity),
  };
}

export function deleteEntity(drawing: DrawingDocument, id: string): DrawingDocument {
  return { ...drawing, entities: drawing.entities.filter((entity) => entity.id !== id) };
}

function arcPoints(entity: DxfEntity): [number, number][] {
  const start = entity.startAngle ?? 0;
  const end = entity.endAngle ?? 360;
  const sweep = ((end - start + 360) % 360) || 360;
  const points: [number, number][] = [];
  for (let index = 0; index <= 16; index += 1) {
    const angle = (start + sweep * index / 16) * Math.PI / 180;
    points.push([(entity.x ?? 0) + (entity.radius ?? 0) * Math.cos(angle), (entity.y ?? 0) + (entity.radius ?? 0) * Math.sin(angle)]);
  }
  return points;
}

function ellipsePoints(entity: DxfEntity): [number, number][] {
  const major = Math.hypot(entity.majorX ?? 0, entity.majorY ?? 0);
  const rotation = Math.atan2(entity.majorY ?? 0, entity.majorX ?? 0);
  const minor = major * Math.abs(entity.ratio ?? 1);
  const points: [number, number][] = [];
  for (let index = 0; index < 32; index += 1) {
    const angle = index / 32 * Math.PI * 2;
    const x = major * Math.cos(angle);
    const y = minor * Math.sin(angle);
    points.push([
      (entity.x ?? 0) + x * Math.cos(rotation) - y * Math.sin(rotation),
      (entity.y ?? 0) + x * Math.sin(rotation) + y * Math.cos(rotation),
    ]);
  }
  return points;
}

function convertEntities(source: DxfEntity[], blockNames: Set<string>): DrawingEntity[] {
  const entities: DrawingEntity[] = [];
  for (const entity of source) {
    const base = { id: drawingId(), layer: entity.layer, points: [] as [number, number][] };
    if (entity.type === 'LINE' && entity.points.length >= 2) {
      entities.push({ ...base, type: 'line', points: [entity.points[0], entity.points[1]] });
    } else if (entity.type === 'LWPOLYLINE' || entity.type === 'POLYLINE' || entity.type === 'SPLINE') {
      if (entity.points.length >= 2) entities.push({ ...base, type: 'polyline', points: entity.points, closed: entity.closed });
    } else if (entity.type === 'CIRCLE') {
      entities.push({ ...base, type: 'circle', points: [[entity.x ?? 0, entity.y ?? 0]], radius: entity.radius ?? 1 });
    } else if (entity.type === 'ARC') {
      entities.push({ ...base, type: 'polyline', points: arcPoints(entity) });
    } else if (entity.type === 'ELLIPSE') {
      entities.push({ ...base, type: 'polyline', points: ellipsePoints(entity), closed: true });
    } else if ((entity.type === 'TEXT' || entity.type === 'MTEXT') && entity.text !== undefined) {
      entities.push({ ...base, type: 'text', points: [[entity.x ?? 0, entity.y ?? 0]], text: entity.text, height: entity.height, rotation: entity.rotation });
    } else if (entity.type === 'DIMENSION' && entity.points.length >= 2) {
      entities.push({ ...base, type: 'dimension', points: [entity.points[0], entity.points[1]], offset: entity.offset ?? 0, text: entity.text });
    } else if (entity.type === 'HATCH' && entity.points.length >= 3) {
      entities.push({ ...base, type: 'hatch', points: entity.points, closed: true });
    } else if (entity.type === 'INSERT' && entity.name && blockNames.has(entity.name)) {
      entities.push({
        ...base, type: 'insert', points: [[entity.x ?? 0, entity.y ?? 0]], blockName: entity.name,
        scaleX: entity.scaleX ?? 1, scaleY: entity.scaleY ?? 1, rotation: entity.rotation ?? 0,
      });
    }
  }
  return entities;
}

/** Convert the supported DXF subset into editable HI entities and blocks. */
export function importDrawing(document: DxfDocument): DrawingDocument {
  const layers = document.layers.map((layer) => ({ name: layer.name, color: layer.color >= 0 ? layer.color : 7 }));
  if (!layers.some((layer) => layer.name === '0')) layers.unshift({ name: '0', color: 7 });
  const blockNames = new Set(Object.keys(document.blocks ?? {}));
  const blocks: Record<string, DrawingBlock> = {};
  for (const block of Object.values(document.blocks ?? {})) {
    blocks[block.name] = {
      name: block.name, baseX: block.baseX, baseY: block.baseY,
      entities: convertEntities(block.entities, blockNames),
    };
  }
  return { layers, entities: convertEntities(document.entities, blockNames), blocks };
}

export function flattenDrawing(drawing: DrawingDocument): DrawingDocument {
  const parsed = previewDrawing(drawing);
  return importDrawing({
    ...parsed,
    entities: expandDxfBlocks(parsed.entities, parsed.blocks),
    blocks: {},
  });
}

const pair = (code: number, value: string | number): string => `${code}\n${value}\n`;

function writeEntity(entity: DrawingEntity): string {
  let output = '';
  if (entity.type === 'line' && entity.points.length >= 2) {
    const [start, end] = entity.points;
    output += pair(0, 'LINE') + pair(8, entity.layer);
    output += pair(10, start[0]) + pair(20, start[1]);
    output += pair(11, end[0]) + pair(21, end[1]);
  } else if (entity.type === 'polyline' && entity.points.length >= 2) {
    output += pair(0, 'LWPOLYLINE') + pair(90, entity.points.length) + pair(70, entity.closed ? 1 : 0) + pair(8, entity.layer);
    for (const [x, y] of entity.points) output += pair(10, x) + pair(20, y);
  } else if (entity.type === 'circle' && entity.points.length) {
    output += pair(0, 'CIRCLE') + pair(8, entity.layer);
    output += pair(10, entity.points[0][0]) + pair(20, entity.points[0][1]) + pair(40, entity.radius ?? 1);
  } else if (entity.type === 'dimension' && entity.points.length >= 2) {
    const [p1, p2] = entity.points;
    const length = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) || 1;
    const offset = entity.offset ?? 0;
    const nx = -(p2[1] - p1[1]) / length;
    const ny = (p2[0] - p1[0]) / length;
    output += pair(0, 'DIMENSION') + pair(8, entity.layer) + pair(70, 1);
    output += pair(13, p1[0]) + pair(23, p1[1]) + pair(14, p2[0]) + pair(24, p2[1]);
    output += pair(10, p2[0] + nx * offset) + pair(20, p2[1] + ny * offset);
    output += pair(11, (p1[0] + p2[0]) / 2 + nx * offset) + pair(21, (p1[1] + p2[1]) / 2 + ny * offset);
    output += pair(1, entity.text ?? '');
  } else if (entity.type === 'hatch' && entity.points.length >= 3) {
    output += pair(0, 'HATCH') + pair(8, entity.layer) + pair(70, 1) + pair(91, 1) + pair(92, 1) + pair(72, 0) + pair(93, entity.points.length);
    for (const [x, y] of entity.points) output += pair(10, x) + pair(20, y);
    output += pair(75, 0);
  } else if (entity.type === 'text' && entity.points.length) {
    output += pair(0, 'TEXT') + pair(8, entity.layer);
    output += pair(10, entity.points[0][0]) + pair(20, entity.points[0][1]);
    output += pair(40, entity.height ?? 2.5) + pair(1, (entity.text ?? '').replace(/[\r\n]+/g, ' '));
    output += pair(50, entity.rotation ?? 0);
  } else if (entity.type === 'insert' && entity.blockName && entity.points.length) {
    output += pair(0, 'INSERT') + pair(8, entity.layer) + pair(2, entity.blockName);
    output += pair(10, entity.points[0][0]) + pair(20, entity.points[0][1]);
    output += pair(41, entity.scaleX ?? 1) + pair(42, entity.scaleY ?? 1) + pair(50, entity.rotation ?? 0);
  }
  return output;
}

export function writeDxf(drawing: DrawingDocument): string {
  const layers = drawing.layers.length ? drawing.layers : [{ name: '0', color: 7 }];
  let output = '';
  output += pair(0, 'SECTION') + pair(2, 'HEADER');
  output += pair(9, '$ACADVER') + pair(1, 'AC1021');
  output += pair(9, '$INSUNITS') + pair(70, 4);
  output += pair(0, 'ENDSEC');
  output += pair(0, 'SECTION') + pair(2, 'TABLES');
  output += pair(0, 'TABLE') + pair(2, 'LAYER') + pair(70, layers.length);
  for (const layer of layers) {
    output += pair(0, 'LAYER') + pair(2, layer.name) + pair(70, 0) + pair(62, layer.color) + pair(6, 'Continuous');
  }
  output += pair(0, 'ENDTAB') + pair(0, 'ENDSEC');
  if (Object.keys(drawing.blocks).length) {
    output += pair(0, 'SECTION') + pair(2, 'BLOCKS');
    for (const block of Object.values(drawing.blocks)) {
      output += pair(0, 'BLOCK') + pair(8, '0') + pair(2, block.name) + pair(70, 0);
      output += pair(10, block.baseX) + pair(20, block.baseY) + pair(30, 0) + pair(3, block.name) + pair(1, '');
      for (const entity of block.entities) output += writeEntity(entity);
      output += pair(0, 'ENDBLK') + pair(8, '0');
    }
    output += pair(0, 'ENDSEC');
  }
  output += pair(0, 'SECTION') + pair(2, 'ENTITIES');
  for (const entity of drawing.entities) output += writeEntity(entity);
  output += pair(0, 'ENDSEC') + pair(0, 'EOF');
  return output;
}

export function previewDrawing(drawing: DrawingDocument): DxfDocument {
  return parseDxf(writeDxf(drawing));
}
