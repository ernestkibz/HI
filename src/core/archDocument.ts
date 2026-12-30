/**
 * Hi Arch document (M1 vertical slice): a simple floor-plan schedule.
 * Rooms are axis-aligned rectangles in metres; areas and the schedule are
 * derived from the same room list that renders the plan.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';

export interface ArchRoom {
  id: string;
  name: string;
  /** metres from the plan origin */
  x: number;
  y: number;
  /** metres */
  w: number;
  h: number;
}

export const ARCH_PLAN_SCALE = 80; // pixels per metre in the SVG plan

export interface ArchDocumentState {
  title: string;
  wallThickness: number; // metres
  ceilingHeight: number; // metres
  rooms: ArchRoom[];
}

export const initialArchState: ArchDocumentState = {
  title: 'Untitled floor plan',
  wallThickness: 0.2,
  ceilingHeight: 2.7,
  rooms: [
    { id: 'room-1', name: 'Living', x: 0, y: 0, w: 5.2, h: 4.0 },
    { id: 'room-2', name: 'Kitchen', x: 5.2, y: 0, w: 3.4, h: 4.0 },
    { id: 'room-3', name: 'Bedroom', x: 0, y: 4.0, w: 4.0, h: 3.4 },
  ],
};

export function makeArchRoom(id: string, index: number): ArchRoom {
  return {
    id,
    name: `Room ${index + 1}`,
    x: 0,
    y: 0,
    w: 3 + (index % 3) * 0.5,
    h: 3,
  };
}

export function roomArea(room: ArchRoom): number {
  return room.w * room.h;
}

export function roomPerimeter(room: ArchRoom): number {
  return 2 * (room.w + room.h);
}

export function totalFloorArea(state: ArchDocumentState): number {
  return state.rooms.reduce((sum, room) => sum + roomArea(room), 0);
}

export function totalPerimeter(state: ArchDocumentState): number {
  return state.rooms.reduce((sum, room) => sum + roomPerimeter(room), 0);
}

function findRoom(state: ArchDocumentState, id: string): ArchRoom {
  const room = state.rooms.find((item) => item.id === id);
  if (!room) throw new Error(`Unknown room: ${id}`);
  return room;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const archCommands: CommandDefinition<ArchDocumentState, any>[] = [
  {
    name: 'arch.addRoom',
    risk: 'write',
    reversible: true,
    validate: (state, args: { room: ArchRoom }) => {
      if (!args.room?.id) throw new Error('A room id is required');
      if (state.rooms.some((room) => room.id === args.room.id)) {
        throw new Error(`Duplicate room id: ${args.room.id}`);
      }
      if (args.room.w <= 0 || args.room.h <= 0) throw new Error('Room dimensions must be positive');
    },
    apply: (state, args: { room: ArchRoom }) => ({ ...state, rooms: [...state.rooms, args.room] }),
  },
  {
    name: 'arch.removeRoom',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string }) => {
      findRoom(state, args.id);
    },
    apply: (state, args: { id: string }) => ({
      ...state,
      rooms: state.rooms.filter((room) => room.id !== args.id),
    }),
  },
  {
    name: 'arch.updateRoom',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string; patch: Partial<ArchRoom> }) => {
      const room = findRoom(state, args.id);
      const next = { ...room, ...args.patch };
      for (const key of ['x', 'y', 'w', 'h'] as const) {
        if (typeof next[key] !== 'number' || !Number.isFinite(next[key])) {
          throw new Error(`${key} must be a finite number`);
        }
      }
      if (next.w <= 0 || next.h <= 0) throw new Error('Room dimensions must be positive');
      if (next.x < 0 || next.y < 0) throw new Error('Room position cannot be negative');
      if ('name' in args.patch && args.patch.name !== undefined && !args.patch.name.trim()) {
        throw new Error('Room name cannot be empty');
      }
    },
    apply: (state, args: { id: string; patch: Partial<ArchRoom> }) => ({
      ...state,
      rooms: state.rooms.map((room) =>
        room.id === args.id ? { ...room, ...args.patch, id: room.id } : room,
      ),
    }),
  },
  {
    name: 'arch.rename',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { title: string }) => {
      if (!args.title.trim()) throw new Error('Title cannot be empty');
    },
    apply: (state, args: { title: string }) => ({ ...state, title: args.title.trim() }),
  },
];

export const archDocumentSpec: DocumentSpec<ArchDocumentState> = {
  id: 'arch-1',
  app: 'arch',
  title: 'Untitled floor plan',
  initialState: initialArchState,
  commands: archCommands,
};

/** Simple plan render (room outlines + names) for preview and export. */
export function archToSvg(state: ArchDocumentState): string {
  const pad = 30;
  const width = Math.max(320, ...state.rooms.map((room) => room.x + room.w)) * ARCH_PLAN_SCALE;
  const height = Math.max(240, ...state.rooms.map((room) => room.y + room.h)) * ARCH_PLAN_SCALE;
  const parts: string[] = [];
  for (const room of state.rooms) {
    const left = pad + room.x * ARCH_PLAN_SCALE;
    const top = pad + room.y * ARCH_PLAN_SCALE;
    const w = room.w * ARCH_PLAN_SCALE;
    const h = room.h * ARCH_PLAN_SCALE;
    parts.push(
      `<rect x="${left}" y="${top}" width="${w}" height="${h}" fill="#e8f0fe" stroke="#0b1a33" stroke-width="${Math.max(1, state.wallThickness * ARCH_PLAN_SCALE * 0.25)}" />`,
      `<text x="${left + 8}" y="${top + 20}" font-family="sans-serif" font-size="13" fill="#081224">${room.name.replace(/[<>&]/g, '')}</text>`,
      `<text x="${left + 8}" y="${top + 38}" font-family="sans-serif" font-size="11" fill="#1d4ed8">${roomArea(room).toFixed(1)} m²</text>`,
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width + pad}" height="${height + pad}" viewBox="0 0 ${width + pad} ${height + pad}"><rect width="100%" height="100%" fill="#ffffff" />${parts.join('')}</svg>`;
}

/** Area schedule as CSV for export. */
export function archToScheduleCsv(state: ArchDocumentState): string {
  const rows = ['Room,Width (m),Depth (m),Area (m2),Perimeter (m)'];
  for (const room of state.rooms) {
    rows.push(
      `"${room.name.replace(/"/g, '""')}",${room.w},${room.h},${roomArea(room).toFixed(2)},${roomPerimeter(room).toFixed(2)}`,
    );
  }
  rows.push(`"Total",,,${totalFloorArea(state).toFixed(2)},${totalPerimeter(state).toFixed(2)}`);
  return rows.join('\n');
}
