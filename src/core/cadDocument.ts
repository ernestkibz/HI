/**
 * Hi CAD document (M1 vertical slice): 2D entities on layers.
 * Lines, circles, arcs and polylines — the first slice of the original HI
 * CAD kernel. Coordinates are millimetres, origin at 0,0, y up.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';
import {
  emptyBounds,
  extendBounds,
  normalizeAngle,
  type Bounds,
  type Point2,
} from './cadGeometry';
import {
  normalizeSolid,
  validateSolid,
  type CadBoxSolid,
  type CadCylinderSolid,
  type CadExtrudeSolid,
  type CadSolid,
} from './cadSolid';

export type CadSolidPatch = Partial<Omit<CadBoxSolid, 'id' | 'kind'>> &
  Partial<Omit<CadCylinderSolid, 'id' | 'kind'>> &
  Partial<Omit<CadExtrudeSolid, 'id' | 'kind'>>;

export type CadEntityKind = 'line' | 'circle' | 'arc' | 'polyline';

export const CAD_ENTITY_KINDS: readonly CadEntityKind[] = ['line', 'circle', 'arc', 'polyline'];

export interface CadEntityBase {
  id: string;
  layer: string;
}

export interface CadLineEntity extends CadEntityBase {
  kind: 'line';
  start: Point2;
  end: Point2;
}

export interface CadCircleEntity extends CadEntityBase {
  kind: 'circle';
  center: Point2;
  radius: number;
}

export interface CadArcEntity extends CadEntityBase {
  kind: 'arc';
  center: Point2;
  radius: number;
  /** Degrees, CCW from +x. */
  startAngle: number;
  endAngle: number;
}

export interface CadPolylineEntity extends CadEntityBase {
  kind: 'polyline';
  points: Point2[];
  closed: boolean;
}

export type CadEntity = CadLineEntity | CadCircleEntity | CadArcEntity | CadPolylineEntity;

export interface CadDocumentState {
  title: string;
  units: 'mm';
  entities: CadEntity[];
  /** 3D solids; absent in drawings saved before the 3D slice. */
  solids?: CadSolid[];
}

export const initialCadState: CadDocumentState = {
  title: 'Untitled drawing',
  units: 'mm',
  solids: [],
  entities: [
    { id: 'ent-1', layer: '0', kind: 'line', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 } },
    { id: 'ent-2', layer: '0', kind: 'line', start: { x: 4000, y: 0 }, end: { x: 4000, y: 2600 } },
    { id: 'ent-3', layer: '0', kind: 'circle', center: { x: 1200, y: 1300 }, radius: 600 },
    { id: 'ent-4', layer: '0', kind: 'arc', center: { x: 3000, y: 1300 }, radius: 800, startAngle: 30, endAngle: 200 },
  ],
};

export function makeCadEntity(kind: CadEntityKind, id: string, index: number): CadEntity {
  const x = 300 + (index % 5) * 400;
  const y = 300 + (index % 3) * 300;
  if (kind === 'circle') return { id, layer: '0', kind, center: { x, y }, radius: 250 };
  if (kind === 'arc') {
    return { id, layer: '0', kind, center: { x, y }, radius: 250, startAngle: 0, endAngle: 120 };
  }
  if (kind === 'polyline') {
    return {
      id,
      layer: '0',
      kind,
      closed: false,
      points: [
        { x, y },
        { x: x + 500, y },
        { x: x + 500, y: y + 300 },
      ],
    };
  }
  return { id, layer: '0', kind, start: { x, y }, end: { x: x + 500, y: y + 200 } };
}

function findEntity(state: CadDocumentState, id: string): CadEntity {
  const entity = state.entities.find((item) => item.id === id);
  if (!entity) throw new Error(`Unknown CAD entity: ${id}`);
  return entity;
}

export function translateEntity(entity: CadEntity, dx: number, dy: number): CadEntity {
  if (entity.kind === 'line') {
    return {
      ...entity,
      start: { x: entity.start.x + dx, y: entity.start.y + dy },
      end: { x: entity.end.x + dx, y: entity.end.y + dy },
    };
  }
  if (entity.kind === 'circle' || entity.kind === 'arc') {
    return { ...entity, center: { x: entity.center.x + dx, y: entity.center.y + dy } };
  }
  return {
    ...entity,
    points: entity.points.map((point) => ({ x: point.x + dx, y: point.y + dy })),
  };
}

/** Points sampled along an arc (degrees, CCW). */
export function arcPoints(
  entity: Pick<CadArcEntity, 'center' | 'radius' | 'startAngle' | 'endAngle'>,
  segments = 24,
): Point2[] {
  const start = normalizeAngle(entity.startAngle);
  let sweep = normalizeAngle(entity.endAngle) - start;
  if (sweep <= 0) sweep += 360;
  const points: Point2[] = [];
  for (let index = 0; index <= segments; index += 1) {
    const angle = ((start + (sweep * index) / segments) * Math.PI) / 180;
    points.push({
      x: entity.center.x + entity.radius * Math.cos(angle),
      y: entity.center.y + entity.radius * Math.sin(angle),
    });
  }
  return points;
}

export function cadEntityBounds(state: CadDocumentState): Bounds {
  let bounds = emptyBounds();
  for (const entity of state.entities) {
    if (entity.kind === 'line') {
      bounds = extendBounds(bounds, entity.start);
      bounds = extendBounds(bounds, entity.end);
    } else if (entity.kind === 'circle') {
      bounds = extendBounds(bounds, { x: entity.center.x - entity.radius, y: entity.center.y - entity.radius });
      bounds = extendBounds(bounds, { x: entity.center.x + entity.radius, y: entity.center.y + entity.radius });
    } else if (entity.kind === 'arc') {
      for (const point of arcPoints(entity, 24)) bounds = extendBounds(bounds, point);
    } else {
      for (const point of entity.points) bounds = extendBounds(bounds, point);
    }
  }
  return bounds;
}

/** Plan preview rendered from the same entities the document stores. */
export function cadToSvg(state: CadDocumentState): string {
  const bounds = cadEntityBounds(state);
  if (!Number.isFinite(bounds.minX)) {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200"></svg>';
  }
  const pad = 20;
  const width = bounds.maxX - bounds.minX + pad * 2;
  const height = bounds.maxY - bounds.minY + pad * 2;
  const tx = (x: number) => x - bounds.minX + pad;
  const ty = (y: number) => bounds.maxY - y + pad; // y up (CAD) → y down (SVG)

  const parts: string[] = [];
  for (const entity of state.entities) {
    if (entity.kind === 'line') {
      parts.push(
        `<line x1="${tx(entity.start.x)}" y1="${ty(entity.start.y)}" x2="${tx(entity.end.x)}" y2="${ty(entity.end.y)}" stroke="#0b1a33" stroke-width="2" />`,
      );
    } else if (entity.kind === 'circle') {
      parts.push(
        `<circle cx="${tx(entity.center.x)}" cy="${ty(entity.center.y)}" r="${entity.radius}" fill="none" stroke="#1d4ed8" stroke-width="2" />`,
      );
    } else if (entity.kind === 'arc') {
      const points = arcPoints(entity, 24)
        .map((point) => `${tx(point.x).toFixed(2)},${ty(point.y).toFixed(2)}`)
        .join(' ');
      parts.push(`<polyline points="${points}" fill="none" stroke="#059669" stroke-width="2" />`);
    } else {
      const points = entity.points
        .map((point) => `${tx(point.x).toFixed(2)},${ty(point.y).toFixed(2)}`)
        .join(' ');
      const tag = entity.closed ? 'polygon' : 'polyline';
      parts.push(`<${tag} points="${points}" fill="none" stroke="#b45309" stroke-width="2" />`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#ffffff" />${parts.join('')}</svg>`;
}

function validateEntity(entity: CadEntity): void {
  if (!entity.id) throw new Error('An entity id is required');
  if (entity.kind === 'circle' || entity.kind === 'arc') {
    if (!(entity.radius > 0)) throw new Error('Radius must be greater than 0');
  }
  if (entity.kind === 'polyline') {
    if (entity.points.length < 2) throw new Error('A polyline needs at least two points');
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const cadCommands: CommandDefinition<CadDocumentState, any>[] = [
  {
    name: 'cad.addEntity',
    risk: 'write',
    reversible: true,
    validate: (state, args: { entity: CadEntity }) => {
      if (state.entities.some((entity) => entity.id === args.entity.id)) {
        throw new Error(`Duplicate entity id: ${args.entity.id}`);
      }
      validateEntity(args.entity);
    },
    apply: (state, args: { entity: CadEntity }) => ({
      ...state,
      entities: [...state.entities, args.entity],
    }),
  },
  {
    name: 'cad.addEntities',
    risk: 'write',
    reversible: true,
    validate: (state, args: { entities: CadEntity[] }) => {
      if (!Array.isArray(args.entities) || args.entities.length === 0) {
        throw new Error('At least one entity is required');
      }
      const ids = new Set(state.entities.map((entity) => entity.id));
      for (const entity of args.entities) {
        if (ids.has(entity.id)) throw new Error(`Duplicate entity id: ${entity.id}`);
        ids.add(entity.id);
        validateEntity(entity);
      }
    },
    apply: (state, args: { entities: CadEntity[] }) => ({
      ...state,
      entities: [...state.entities, ...args.entities],
    }),
  },
  {
    name: 'cad.removeEntity',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string }) => {
      findEntity(state, args.id);
    },
    apply: (state, args: { id: string }) => ({
      ...state,
      entities: state.entities.filter((entity) => entity.id !== args.id),
    }),
  },
  {
    name: 'cad.updateEntity',
    risk: 'write',
    reversible: true,
    validate: (state, args: { entity: CadEntity }) => {
      findEntity(state, args.entity.id);
      validateEntity(args.entity);
    },
    apply: (state, args: { entity: CadEntity }) => ({
      ...state,
      entities: state.entities.map((entity) => (entity.id === args.entity.id ? args.entity : entity)),
    }),
  },
  {
    name: 'cad.moveEntity',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string; dx: number; dy: number }) => {
      findEntity(state, args.id);
      if (!Number.isFinite(args.dx) || !Number.isFinite(args.dy)) {
        throw new Error('Move must be finite');
      }
    },
    apply: (state, args: { id: string; dx: number; dy: number }) => ({
      ...state,
      entities: state.entities.map((entity) =>
        entity.id === args.id ? translateEntity(entity, args.dx, args.dy) : entity,
      ),
    }),
  },
  {
    name: 'cad.addSolid',
    risk: 'write',
    reversible: true,
    validate: (state, args: { solid: CadSolid }) => {
      validateSolid(args.solid);
      if ((state.solids ?? []).some((solid) => solid.id === args.solid.id)) {
        throw new Error(`Duplicate solid id: ${args.solid.id}`);
      }
    },
    apply: (state, args: { solid: CadSolid }) => ({
      ...state,
      solids: [...(state.solids ?? []), normalizeSolid(args.solid)],
    }),
  },
  {
    name: 'cad.updateSolid',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string; patch: CadSolidPatch }) => {
      const solid = (state.solids ?? []).find((item) => item.id === args.id);
      if (!solid) throw new Error(`Unknown CAD solid: ${args.id}`);
      if ((args.patch as { kind?: unknown }).kind !== undefined) {
        throw new Error('A solid kind cannot be changed; add a new solid instead');
      }
      validateSolid({ ...solid, ...args.patch, id: solid.id } as CadSolid);
    },
    apply: (state, args: { id: string; patch: CadSolidPatch }) => ({
      ...state,
      solids: (state.solids ?? []).map((solid) =>
        solid.id === args.id
          ? normalizeSolid({ ...solid, ...args.patch, id: solid.id } as CadSolid)
          : solid,
      ),
    }),
  },
  {
    name: 'cad.removeSolid',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string }) => {
      if (!(state.solids ?? []).some((solid) => solid.id === args.id)) {
        throw new Error(`Unknown CAD solid: ${args.id}`);
      }
    },
    apply: (state, args: { id: string }) => ({
      ...state,
      solids: (state.solids ?? []).filter((solid) => solid.id !== args.id),
    }),
  },
  {
    name: 'cad.rename',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { title: string }) => {
      if (!args.title.trim()) throw new Error('Title cannot be empty');
    },
    apply: (state, args: { title: string }) => ({ ...state, title: args.title.trim() }),
  },
];

export const cadDocumentSpec: DocumentSpec<CadDocumentState> = {
  id: 'cad-1',
  app: 'cad',
  title: 'Untitled drawing',
  initialState: initialCadState,
  commands: cadCommands,
};
