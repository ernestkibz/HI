import { parseDxf, type DxfDocument, type DxfEntity } from './dxf.ts';

export interface DrawingLayer {
  name: string;
  color: number;
}

export interface DrawingEntity {
  id: string;
  type: 'line' | 'polyline' | 'circle' | 'text';
  layer: string;
  points: [number, number][];
  closed?: boolean;
  radius?: number;
  text?: string;
  height?: number;
  rotation?: number;
}

export interface DrawingDocument {
  layers: DrawingLayer[];
  entities: DrawingEntity[];
}

export function createDrawing(): DrawingDocument {
  return {
    layers: [{ name: '0', color: 7 }],
    entities: [],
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

/** Convert the DXF subset the viewer understands into editable HI entities. */
export function importDrawing(document: DxfDocument): DrawingDocument {
  const layers = document.layers.map((layer) => ({ name: layer.name, color: layer.color >= 0 ? layer.color : 7 }));
  if (!layers.some((layer) => layer.name === '0')) layers.unshift({ name: '0', color: 7 });
  const entities: DrawingEntity[] = [];
  for (const entity of document.entities) {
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
    }
  }
  return { layers, entities };
}

const pair = (code: number, value: string | number): string => `${code}\n${value}\n`;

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
  output += pair(0, 'SECTION') + pair(2, 'ENTITIES');
  for (const entity of drawing.entities) {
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
    } else if (entity.type === 'text' && entity.points.length) {
      output += pair(0, 'TEXT') + pair(8, entity.layer);
      output += pair(10, entity.points[0][0]) + pair(20, entity.points[0][1]);
      output += pair(40, entity.height ?? 2.5) + pair(1, (entity.text ?? '').replace(/[\r\n]+/g, ' '));
      output += pair(50, entity.rotation ?? 0);
    }
  }
  output += pair(0, 'ENDSEC') + pair(0, 'EOF');
  return output;
}

export function previewDrawing(drawing: DrawingDocument): DxfDocument {
  return parseDxf(writeDxf(drawing));
}
