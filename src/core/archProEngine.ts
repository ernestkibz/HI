/**
 * Hi Arch Pro engine: a pure, testable layer for drafting walls, doors,
 * windows and rooms on multiple stories on top of the real arch document.
 *
 * The persisted document keeps every original archDocument field, command
 * name and export. This module only adds new fields (`stories`, `walls`,
 * `openings` and an optional `storyId` on rooms) and new commands; the
 * workspace still attaches the same `arch-1` document through
 * useProjectDocument, so persistence, undo/redo and the journal are the
 * host's, not a private copy.
 */

import {
  archCommands,
  initialArchState,
  roomArea,
  roomPerimeter,
  type ArchDocumentState,
  type ArchRoom,
} from './archDocument';
import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';

export interface ArchPoint {
  x: number;
  y: number;
}

/** A floor level. `level` is the finished floor height above ground in metres. */
export interface ArchStory {
  id: string;
  name: string;
  level: number;
  /** floor-to-floor construction height in metres */
  height: number;
}

/** A straight wall segment in plan metres. */
export interface ArchWall {
  id: string;
  storyId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness: number;
}

/**
 * A door or window cut into a wall. `offset` is the centre distance from the
 * wall start along the wall, `width` the opening width. Sill/height describe
 * the opening in elevation (used for the IFC export).
 */
export interface ArchOpening {
  id: string;
  wallId: string;
  kind: 'door' | 'window';
  offset: number;
  width: number;
  sill: number;
  height: number;
}

export type ArchProRoom = ArchRoom & { storyId?: string };

export type ArchProState = Omit<ArchDocumentState, 'rooms'> & {
  rooms: ArchProRoom[];
  stories: ArchStory[];
  walls: ArchWall[];
  openings: ArchOpening[];
};

export interface ArchRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ArchBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const STORY_HEIGHT_LIMIT = 20;
export const MIN_ROOM_SIZE = 0.5;
export const MIN_WALL_LENGTH = 0.1;
export const DOOR_WIDTH = 0.9;
export const WINDOW_WIDTH = 1.2;
export const DOOR_HEIGHT = 2.05;
export const WINDOW_HEIGHT = 1.2;
export const WINDOW_SILL = 0.9;

const round4 = (value: number) => Math.round(value * 10000) / 10000;
const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/* ------------------------------------------------------------------ */
/* Pure geometry helpers                                              */
/* ------------------------------------------------------------------ */

/** Snap a scalar to the nearest multiple of `step`. Non-positive steps are a no-op. */
export function snapValue(value: number, step: number): number {
  if (!Number.isFinite(value) || !(step > 0)) return value;
  return round4(Math.round(value / step) * step);
}

/** Snap a plan point to the grid, never letting it fall below the origin. */
export function snapPoint(point: ArchPoint, step: number): ArchPoint {
  return {
    x: Math.max(0, snapValue(point.x, step)),
    y: Math.max(0, snapValue(point.y, step)),
  };
}

/** Normalise a drag between two corners into a positive rectangle of at least `min`. */
export function rectFromDrag(a: ArchPoint, b: ArchPoint, min = MIN_ROOM_SIZE): ArchRect {
  const x = Math.max(0, Math.min(a.x, b.x));
  const y = Math.max(0, Math.min(a.y, b.y));
  const w = Math.max(min, Math.abs(b.x - a.x));
  const h = Math.max(min, Math.abs(b.y - a.y));
  return { x: round4(x), y: round4(y), w: round4(w), h: round4(h) };
}

export function rectArea(rect: ArchRect): number {
  return rect.w * rect.h;
}

export function rectsOverlap(a: ArchRect, b: ArchRect, tolerance = 0): boolean {
  return (
    a.x < b.x + b.w - tolerance &&
    a.x + a.w > b.x + tolerance &&
    a.y < b.y + b.h - tolerance &&
    a.y + a.h > b.y + tolerance
  );
}

/** Point-in-rectangle test; the boundary counts as inside. */
export function pointInRect(rect: ArchRect, point: ArchPoint): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.w &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.h
  );
}

export function wallLength(wall: Pick<ArchWall, 'x1' | 'y1' | 'x2' | 'y2'>): number {
  return Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1);
}

/** Distance from a point to a finite segment, plus the closest point and parameter. */
export function projectPointOnSegment(
  point: ArchPoint,
  a: ArchPoint,
  b: ArchPoint,
): { t: number; distance: number; point: ArchPoint } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  const t =
    lengthSq === 0
      ? 0
      : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq));
  const closest = { x: a.x + dx * t, y: a.y + dy * t };
  return { t, distance: Math.hypot(point.x - closest.x, point.y - closest.y), point: closest };
}

/**
 * Where an opening sits on its wall: distances along the wall and the two
 * end points of the cut. Offsets are always clamped to stay on the wall.
 */
export function openingSpan(
  wall: ArchWall,
  opening: Pick<ArchOpening, 'offset' | 'width'>,
): { start: number; end: number; a: ArchPoint; b: ArchPoint } | null {
  const length = wallLength(wall);
  if (length === 0) return null;
  const width = Math.min(Math.max(0, opening.width), length);
  const start = Math.max(0, Math.min(length - width, opening.offset - width / 2));
  const end = start + width;
  const ux = (wall.x2 - wall.x1) / length;
  const uy = (wall.y2 - wall.y1) / length;
  return {
    start,
    end,
    a: { x: wall.x1 + ux * start, y: wall.y1 + uy * start },
    b: { x: wall.x1 + ux * end, y: wall.y1 + uy * end },
  };
}

export function openingCenter(wall: ArchWall, opening: Pick<ArchOpening, 'offset'>): ArchPoint {
  const length = wallLength(wall);
  if (length === 0) return { x: wall.x1, y: wall.y1 };
  const t = Math.max(0, Math.min(1, opening.offset / length));
  return { x: wall.x1 + (wall.x2 - wall.x1) * t, y: wall.y1 + (wall.y2 - wall.y1) * t };
}

/** Clamp a requested opening centre so the whole opening stays inside the wall. */
export function clampOpeningOffset(wall: ArchWall, offset: number, width: number): number {
  const length = wallLength(wall);
  const safeWidth = Math.min(Math.max(0.05, width), length);
  const lo = safeWidth / 2;
  const hi = length - safeWidth / 2;
  return round4(Math.max(lo, Math.min(hi, offset)));
}

/** Drop a door/window at the point closest to `point` on the wall. */
export function placeOpening(
  wall: ArchWall,
  point: ArchPoint,
  width: number,
): { offset: number; width: number } | null {
  const length = wallLength(wall);
  if (length < 0.3) return null;
  const safeWidth = Math.min(Math.max(0.3, width), length);
  const { t } = projectPointOnSegment(point, { x: wall.x1, y: wall.y1 }, { x: wall.x2, y: wall.y2 });
  return { offset: clampOpeningOffset(wall, t * length, safeWidth), width: round4(safeWidth) };
}

/** Nearest wall to a point within `tolerance` metres, if any. */
export function nearestWall(
  walls: readonly ArchWall[],
  point: ArchPoint,
  tolerance: number,
): ArchWall | null {
  let best: ArchWall | null = null;
  let bestDistance = tolerance;
  for (const wall of walls) {
    const { distance } = projectPointOnSegment(point, { x: wall.x1, y: wall.y1 }, { x: wall.x2, y: wall.y2 });
    if (distance <= bestDistance) {
      best = wall;
      bestDistance = distance;
    }
  }
  return best;
}

/** Topmost room under a point (later rooms paint over earlier ones). */
export function roomAtPoint(rooms: readonly ArchRoom[], point: ArchPoint): ArchRoom | null {
  for (let index = rooms.length - 1; index >= 0; index -= 1) {
    if (pointInRect(rooms[index], point)) return rooms[index];
  }
  return null;
}

/** Door/window marker nearest to a point, within tolerance metres of the cut. */
export function openingAtPoint(
  walls: readonly ArchWall[],
  openings: readonly ArchOpening[],
  point: ArchPoint,
  tolerance: number,
): ArchOpening | null {
  let best: ArchOpening | null = null;
  let bestDistance = tolerance;
  for (const opening of openings) {
    const wall = walls.find((item) => item.id === opening.wallId);
    if (!wall) continue;
    const span = openingSpan(wall, opening);
    if (!span) continue;
    const { distance } = projectPointOnSegment(point, span.a, span.b);
    if (distance <= bestDistance) {
      best = opening;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Derive boundary walls from rectangular rooms, without duplicating a wall
 * that two rooms share with identical end points. Used when a saved document
 * predates walls, so old plans keep a drawn outline.
 */
export function wallsFromRooms(
  rooms: readonly ArchProRoom[],
  storyId: string,
  thickness: number,
): ArchWall[] {
  const seen = new Set<string>();
  const walls: ArchWall[] = [];
  const add = (x1: number, y1: number, x2: number, y2: number) => {
    const a = { x: round4(x1), y: round4(y1) };
    const b = { x: round4(x2), y: round4(y2) };
    // Normalise direction so shared edges compare equal either way round.
    const forward = a.x < b.x || (a.x === b.x && a.y <= b.y);
    const [p, q] = forward ? [a, b] : [b, a];
    const key = `${storyId}:${p.x},${p.y}:${q.x},${q.y}`;
    if (seen.has(key)) return;
    seen.add(key);
    walls.push({
      id: `wall-auto-${walls.length + 1}`,
      storyId,
      x1: p.x,
      y1: p.y,
      x2: q.x,
      y2: q.y,
      thickness,
    });
  };
  for (const room of rooms) {
    if ((room.storyId ?? storyId) !== storyId) continue;
    add(room.x, room.y, room.x + room.w, room.y);
    add(room.x + room.w, room.y, room.x + room.w, room.y + room.h);
    add(room.x + room.w, room.y + room.h, room.x, room.y + room.h);
    add(room.x, room.y + room.h, room.x, room.y);
  }
  return walls;
}

/** Plan bounds for one story, including wall endpoints and room footprints. */
export function storyBounds(state: ArchProState, storyId: string): ArchBounds | null {
  let bounds: ArchBounds | null = null;
  const include = (x: number, y: number, margin = 0) => {
    if (!bounds) {
      bounds = { minX: x - margin, minY: y - margin, maxX: x + margin, maxY: y + margin };
      return;
    }
    bounds.minX = Math.min(bounds.minX, x - margin);
    bounds.minY = Math.min(bounds.minY, y - margin);
    bounds.maxX = Math.max(bounds.maxX, x + margin);
    bounds.maxY = Math.max(bounds.maxY, y + margin);
  };
  for (const room of state.rooms) {
    if ((room.storyId ?? storyId) !== storyId) continue;
    include(room.x, room.y);
    include(room.x + room.w, room.y + room.h);
  }
  for (const wall of state.walls) {
    if (wall.storyId !== storyId) continue;
    const margin = wall.thickness / 2;
    include(wall.x1, wall.y1, margin);
    include(wall.x2, wall.y2, margin);
  }
  return bounds;
}

/* ------------------------------------------------------------------ */
/* State shape, upgrade and derived totals                            */
/* ------------------------------------------------------------------ */

export const GROUND_STORY_ID = 'story-1';

export function makeStory(id: string, name: string, level: number, height: number): ArchStory {
  return { id, name, level, height };
}

/** Build the Pro state for a brand-new document; includes walls for the sample rooms. */
export function createInitialArchProState(): ArchProState {
  const base = initialArchState;
  const story: ArchStory = {
    id: GROUND_STORY_ID,
    name: 'Ground floor',
    level: 0,
    height: base.ceilingHeight,
  };
  const rooms: ArchProRoom[] = base.rooms.map((room) => ({ ...room, storyId: story.id }));
  return {
    title: base.title,
    wallThickness: base.wallThickness,
    ceilingHeight: base.ceilingHeight,
    rooms,
    stories: [story],
    walls: wallsFromRooms(rooms, story.id, base.wallThickness),
    openings: [],
  };
}

export const initialArchProState: ArchProState = createInitialArchProState();

function normalizeStory(raw: unknown, index: number, fallbackHeight: number): ArchStory | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<ArchStory>;
  if (typeof candidate.id !== 'string' || !candidate.id.trim()) return null;
  const height =
    isFiniteNumber(candidate.height) && candidate.height > 0 && candidate.height <= STORY_HEIGHT_LIMIT
      ? candidate.height
      : fallbackHeight;
  return {
    id: candidate.id,
    name: typeof candidate.name === 'string' && candidate.name.trim() ? candidate.name.trim() : `Story ${index + 1}`,
    level: isFiniteNumber(candidate.level) ? candidate.level : 0,
    height,
  };
}

/**
 * Upgrade any saved arch document (including the pre-Pro shape) into a Pro
 * state. Missing walls are derived from the existing rooms so old plans keep
 * their outline; unknown references are repaired rather than dropped silently.
 */
export function upgradeArchProState(saved: unknown): ArchProState {
  const source = saved && typeof saved === 'object' ? (saved as Partial<ArchProState>) : {};
  const fallback = initialArchState;
  const wallThickness =
    isFiniteNumber(source.wallThickness) && source.wallThickness > 0 ? source.wallThickness : fallback.wallThickness;
  const ceilingHeight =
    isFiniteNumber(source.ceilingHeight) && source.ceilingHeight > 0 ? source.ceilingHeight : fallback.ceilingHeight;

  const storiesSource = Array.isArray(source.stories) ? source.stories : [];
  const seenStories = new Set<string>();
  const stories: ArchStory[] = [];
  storiesSource.forEach((raw, index) => {
    const story = normalizeStory(raw, index, ceilingHeight);
    if (!story || seenStories.has(story.id)) return;
    seenStories.add(story.id);
    stories.push(story);
  });
  if (stories.length === 0) {
    stories.push({ id: GROUND_STORY_ID, name: 'Ground floor', level: 0, height: ceilingHeight });
  }
  const firstStoryId = stories[0].id;

  const roomsSource = Array.isArray(source.rooms) ? source.rooms : fallback.rooms;
  const rooms: ArchProRoom[] = [];
  for (const raw of roomsSource) {
    if (!raw || typeof raw !== 'object') continue;
    const room = raw as ArchProRoom;
    if (typeof room.id !== 'string' || !isFiniteNumber(room.x) || !isFiniteNumber(room.y)) continue;
    if (!isFiniteNumber(room.w) || !isFiniteNumber(room.h) || room.w <= 0 || room.h <= 0) continue;
    rooms.push({
      ...room,
      name: typeof room.name === 'string' && room.name.trim() ? room.name : 'Room',
      storyId:
        typeof room.storyId === 'string' && seenStories.has(room.storyId) ? room.storyId : firstStoryId,
    });
  }

  const wallsSource = Array.isArray(source.walls) ? source.walls : null;
  const seenWalls = new Set<string>();
  const walls: ArchWall[] = [];
  if (wallsSource) {
    for (const raw of wallsSource) {
      if (!raw || typeof raw !== 'object') continue;
      const wall = raw as Partial<ArchWall>;
      if (typeof wall.id !== 'string' || seenWalls.has(wall.id)) continue;
      if (![wall.x1, wall.y1, wall.x2, wall.y2].every(isFiniteNumber)) continue;
      const storyId =
        typeof wall.storyId === 'string' && seenStories.has(wall.storyId) ? wall.storyId : firstStoryId;
      const candidate: ArchWall = {
        id: wall.id,
        storyId,
        x1: wall.x1 as number,
        y1: wall.y1 as number,
        x2: wall.x2 as number,
        y2: wall.y2 as number,
        thickness:
          isFiniteNumber(wall.thickness) && wall.thickness > 0 ? wall.thickness : wallThickness,
      };
      if (wallLength(candidate) < MIN_WALL_LENGTH) continue;
      seenWalls.add(candidate.id);
      walls.push(candidate);
    }
  } else {
    // Pre-Pro documents had no walls: draw them from the room outlines.
    let auto = 0;
    for (const story of stories) {
      for (const wall of wallsFromRooms(rooms, story.id, wallThickness)) {
        auto += 1;
        walls.push({ ...wall, id: `wall-auto-${auto}` });
      }
    }
  }

  const openingsSource = Array.isArray(source.openings) ? source.openings : [];
  const openings: ArchOpening[] = [];
  const seenOpenings = new Set<string>();
  for (const raw of openingsSource) {
    if (!raw || typeof raw !== 'object') continue;
    const opening = raw as Partial<ArchOpening>;
    if (typeof opening.id !== 'string' || seenOpenings.has(opening.id)) continue;
    const wall = walls.find((item) => item.id === opening.wallId);
    if (!wall) continue;
    if (opening.kind !== 'door' && opening.kind !== 'window') continue;
    if (!isFiniteNumber(opening.width) || opening.width <= 0) continue;
    const width = Math.min(opening.width, wallLength(wall));
    const offset = clampOpeningOffset(wall, isFiniteNumber(opening.offset) ? opening.offset : width / 2, width);
    seenOpenings.add(opening.id);
    openings.push({
      id: opening.id,
      wallId: wall.id,
      kind: opening.kind,
      offset,
      width: round4(width),
      sill: isFiniteNumber(opening.sill) && opening.sill >= 0 ? opening.sill : opening.kind === 'door' ? 0 : WINDOW_SILL,
      height:
        isFiniteNumber(opening.height) && opening.height > 0
          ? opening.height
          : opening.kind === 'door'
            ? DOOR_HEIGHT
            : WINDOW_HEIGHT,
    });
  }

  return {
    title: typeof source.title === 'string' && source.title.trim() ? source.title : fallback.title,
    wallThickness,
    ceilingHeight,
    rooms,
    stories,
    walls,
    openings,
  };
}

export interface ArchStoryTotals {
  rooms: number;
  roomArea: number;
  roomPerimeter: number;
  wallLength: number;
  doors: number;
  windows: number;
}

/** Derived totals for one story; computed from the same arrays the plan renders. */
export function storyTotals(state: ArchProState, storyId: string): ArchStoryTotals {
  const rooms = state.rooms.filter((room) => (room.storyId ?? storyId) === storyId);
  const walls = state.walls.filter((wall) => wall.storyId === storyId);
  const wallIds = new Set(walls.map((wall) => wall.id));
  const openings = state.openings.filter((opening) => wallIds.has(opening.wallId));
  return {
    rooms: rooms.length,
    roomArea: rooms.reduce((sum, room) => sum + roomArea(room), 0),
    roomPerimeter: rooms.reduce((sum, room) => sum + roomPerimeter(room), 0),
    wallLength: walls.reduce((sum, wall) => sum + wallLength(wall), 0),
    doors: openings.filter((opening) => opening.kind === 'door').length,
    windows: openings.filter((opening) => opening.kind === 'window').length,
  };
}

/** Derived totals for the whole building, summed story by story. */
export function buildingTotals(state: ArchProState): ArchStoryTotals {
  return state.stories.reduce<ArchStoryTotals>(
    (total, story) => {
      const part = storyTotals(state, story.id);
      return {
        rooms: total.rooms + part.rooms,
        roomArea: total.roomArea + part.roomArea,
        roomPerimeter: total.roomPerimeter + part.roomPerimeter,
        wallLength: total.wallLength + part.wallLength,
        doors: total.doors + part.doors,
        windows: total.windows + part.windows,
      };
    },
    { rooms: 0, roomArea: 0, roomPerimeter: 0, wallLength: 0, doors: 0, windows: 0 },
  );
}

/** Next free spot to the right of the current plan, for a one-click room add. */
export function nextRoomOrigin(state: ArchProState, storyId: string, width: number): ArchPoint {
  const bounds = storyBounds(state, storyId);
  if (!bounds) return { x: snapValue(width, 0.1), y: 0 };
  return { x: round4(bounds.maxX + 0.4), y: round4(Math.max(0, bounds.minY)) };
}

/** Small unique-enough id for entities created from the UI. */
export function makeEntityId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/* ------------------------------------------------------------------ */
/* Commands (all changes go through the real document host)           */
/* ------------------------------------------------------------------ */

function findWall(state: ArchProState, id: string): ArchWall {
  const wall = state.walls.find((item) => item.id === id);
  if (!wall) throw new Error(`Unknown wall: ${id}`);
  return wall;
}

function findOpening(state: ArchProState, id: string): ArchOpening {
  const opening = state.openings.find((item) => item.id === id);
  if (!opening) throw new Error(`Unknown opening: ${id}`);
  return opening;
}

function findStory(state: ArchProState, id: string): ArchStory {
  const story = state.stories.find((item) => item.id === id);
  if (!story) throw new Error(`Unknown story: ${id}`);
  return story;
}

function assertStoryShape(story: ArchStory): void {
  if (!story.id?.trim()) throw new Error('A story id is required');
  if (!story.name?.trim()) throw new Error('Story name cannot be empty');
  if (!isFiniteNumber(story.level)) throw new Error('Story level must be a finite number');
  if (!isFiniteNumber(story.height) || story.height <= 0 || story.height > STORY_HEIGHT_LIMIT) {
    throw new Error(`Story height must be between 0 and ${STORY_HEIGHT_LIMIT} m`);
  }
}

function assertWallShape(wall: ArchWall, state: ArchProState): void {
  if (!wall.id?.trim()) throw new Error('A wall id is required');
  if (!state.stories.some((story) => story.id === wall.storyId)) {
    throw new Error(`Unknown story: ${wall.storyId}`);
  }
  if (![wall.x1, wall.y1, wall.x2, wall.y2].every(isFiniteNumber)) {
    throw new Error('Wall coordinates must be finite numbers');
  }
  if (wallLength(wall) < MIN_WALL_LENGTH) throw new Error('A wall needs two distinct end points');
  if (!isFiniteNumber(wall.thickness) || wall.thickness <= 0 || wall.thickness > 1) {
    throw new Error('Wall thickness must be between 0 and 1 m');
  }
}

function assertOpeningShape(opening: ArchOpening, state: ArchProState): ArchWall {
  const wall = findWall(state, opening.wallId);
  if (opening.kind !== 'door' && opening.kind !== 'window') throw new Error('Opening kind must be door or window');
  if (!isFiniteNumber(opening.width) || opening.width < 0.3) throw new Error('Opening width must be at least 0.3 m');
  if (!isFiniteNumber(opening.offset)) throw new Error('Opening offset must be a finite number');
  const length = wallLength(wall);
  if (opening.width > length) throw new Error('Opening is wider than its wall');
  if (opening.offset - opening.width / 2 < -1e-6 || opening.offset + opening.width / 2 > length + 1e-6) {
    throw new Error('Opening must fit inside its wall');
  }
  if (!isFiniteNumber(opening.sill) || opening.sill < 0) throw new Error('Opening sill cannot be negative');
  if (!isFiniteNumber(opening.height) || opening.height <= 0) throw new Error('Opening height must be positive');
  return wall;
}

type WallPatch = Partial<Omit<ArchWall, 'id' | 'storyId'>>;
type OpeningPatch = Partial<Omit<ArchOpening, 'id' | 'wallId' | 'kind'>>;
type StoryPatch = Partial<Pick<ArchStory, 'name' | 'level' | 'height'>>;

/** New Pro-only commands. The original arch.* commands are kept beside them. */
export const archProExtraCommands: CommandDefinition<ArchProState, any>[] = [
  {
    name: 'arch.addWall',
    risk: 'write',
    reversible: true,
    validate: (state, args: { wall: ArchWall }) => {
      if (!args.wall?.id) throw new Error('A wall id is required');
      if (state.walls.some((wall) => wall.id === args.wall.id)) throw new Error(`Duplicate wall id: ${args.wall.id}`);
      assertWallShape(args.wall, state);
    },
    apply: (state, args: { wall: ArchWall }) => ({ ...state, walls: [...state.walls, args.wall] }),
  },
  {
    name: 'arch.updateWall',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string; patch: WallPatch }) => {
      const wall = findWall(state, args.id);
      const patch = { ...args.patch };
      if ('storyId' in patch) throw new Error('A wall cannot change story; redraw it instead');
      assertWallShape({ ...wall, ...patch, id: wall.id, storyId: wall.storyId }, state);
    },
    apply: (state, args: { id: string; patch: WallPatch }) => {
      const walls = state.walls.map((wall) =>
        wall.id === args.id ? { ...wall, ...args.patch, id: wall.id, storyId: wall.storyId } : wall,
      );
      const next = { ...state, walls };
      // Openings must still fit the edited wall: clamp the offset, drop what cannot fit.
      const openings: ArchOpening[] = [];
      for (const opening of state.openings) {
        if (opening.wallId !== args.id) {
          openings.push(opening);
          continue;
        }
        const wall = walls.find((item) => item.id === opening.wallId);
        if (!wall || wallLength(wall) < 0.3) continue;
        const width = Math.min(opening.width, wallLength(wall));
        openings.push({ ...opening, width: round4(width), offset: clampOpeningOffset(wall, opening.offset, width) });
      }
      return { ...next, openings };
    },
  },
  {
    name: 'arch.removeWall',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string }) => {
      findWall(state, args.id);
    },
    apply: (state, args: { id: string }) => ({
      ...state,
      walls: state.walls.filter((wall) => wall.id !== args.id),
      openings: state.openings.filter((opening) => opening.wallId !== args.id),
    }),
  },
  {
    name: 'arch.addOpening',
    risk: 'write',
    reversible: true,
    validate: (state, args: { opening: ArchOpening }) => {
      if (!args.opening?.id) throw new Error('An opening id is required');
      if (state.openings.some((item) => item.id === args.opening.id)) {
        throw new Error(`Duplicate opening id: ${args.opening.id}`);
      }
      assertOpeningShape(args.opening, state);
    },
    apply: (state, args: { opening: ArchOpening }) => ({
      ...state,
      openings: [...state.openings, args.opening],
    }),
  },
  {
    name: 'arch.updateOpening',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string; patch: OpeningPatch }) => {
      const opening = findOpening(state, args.id);
      const next = { ...opening, ...args.patch, id: opening.id, wallId: opening.wallId, kind: opening.kind };
      assertOpeningShape(next, state);
    },
    apply: (state, args: { id: string; patch: OpeningPatch }) => ({
      ...state,
      openings: state.openings.map((opening) =>
        opening.id === args.id
          ? { ...opening, ...args.patch, id: opening.id, wallId: opening.wallId, kind: opening.kind }
          : opening,
      ),
    }),
  },
  {
    name: 'arch.removeOpening',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string }) => {
      findOpening(state, args.id);
    },
    apply: (state, args: { id: string }) => ({
      ...state,
      openings: state.openings.filter((opening) => opening.id !== args.id),
    }),
  },
  {
    name: 'arch.addStory',
    risk: 'write',
    reversible: true,
    validate: (state, args: { story: ArchStory }) => {
      if (!args.story?.id) throw new Error('A story id is required');
      if (state.stories.some((story) => story.id === args.story.id)) {
        throw new Error(`Duplicate story id: ${args.story.id}`);
      }
      assertStoryShape(args.story);
    },
    apply: (state, args: { story: ArchStory }) => ({ ...state, stories: [...state.stories, args.story] }),
  },
  {
    name: 'arch.updateStory',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string; patch: StoryPatch }) => {
      const story = findStory(state, args.id);
      assertStoryShape({ ...story, ...args.patch, id: story.id });
    },
    apply: (state, args: { id: string; patch: StoryPatch }) => ({
      ...state,
      stories: state.stories.map((story) =>
        story.id === args.id ? { ...story, ...args.patch, id: story.id } : story,
      ),
    }),
  },
  {
    name: 'arch.removeStory',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string }) => {
      findStory(state, args.id);
      if (state.stories.length <= 1) throw new Error('A plan needs at least one story');
    },
    apply: (state, args: { id: string }) => {
      const removedWalls = new Set(state.walls.filter((wall) => wall.storyId === args.id).map((wall) => wall.id));
      return {
        ...state,
        stories: state.stories.filter((story) => story.id !== args.id),
        rooms: state.rooms.filter((room) => room.storyId !== args.id),
        walls: state.walls.filter((wall) => wall.storyId !== args.id),
        openings: state.openings.filter((opening) => !removedWalls.has(opening.wallId)),
      };
    },
  },
];

/**
 * The real arch document, upgraded in place. Same document id ('arch-1'),
 * same original commands and same export helpers; extra commands add walls,
 * openings and stories.
 */
export const archProDocumentSpec: DocumentSpec<ArchProState> = {
  id: 'arch-1',
  app: 'arch',
  title: 'Untitled floor plan',
  initialState: initialArchProState,
  commands: [
    ...(archCommands as unknown as CommandDefinition<ArchProState, any>[]),
    ...archProExtraCommands,
  ],
  migrate: upgradeArchProState,
};

/* ------------------------------------------------------------------ */
/* Exports                                                            */
/* ------------------------------------------------------------------ */

export const ARCH_PRO_PRESENTATION_SCALE = 80; // SVG pixels per metre

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const fmt = (value: number, digits = 2) => value.toFixed(digits);
const xmlId = (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, '_');

/** Door and window markers for one opening, in SVG metres. */
function openingSvg(wall: ArchWall, opening: ArchOpening, storyHeight: number): string {
  const span = openingSpan(wall, opening);
  if (!span) return '';
  const angle = (Math.atan2(wall.y2 - wall.y1, wall.x2 - wall.x1) * 180) / Math.PI;
  const center = openingCenter(wall, opening);
  const w = span.end - span.start;
  const outline = wall.thickness + 0.02;
  const parts: string[] = [];
  // Cut the wall so the opening reads as a real gap in the plan.
  parts.push(
    `<rect x="${fmt(-w / 2)}" y="${fmt(-outline / 2)}" width="${fmt(w)}" height="${fmt(outline)}" fill="#ffffff" stroke="none" />`,
  );
  if (opening.kind === 'door') {
    parts.push(
      `<line x1="${fmt(-w / 2)}" y1="0" x2="${fmt(-w / 2)}" y2="${fmt(-w)}" stroke="#0b1a33" stroke-width="0.035" />`,
      `<path d="M ${fmt(w / 2)} 0 A ${fmt(w)} ${fmt(w)} 0 0 1 ${fmt(-w / 2)} ${fmt(-w)}" fill="none" stroke="#64748b" stroke-width="0.02" stroke-dasharray="0.07 0.05" />`,
      `<line x1="${fmt(-w / 2)}" y1="${fmt(-outline / 2)}" x2="${fmt(-w / 2)}" y2="${fmt(outline / 2)}" stroke="#0b1a33" stroke-width="0.035" />`,
      `<line x1="${fmt(w / 2)}" y1="${fmt(-outline / 2)}" x2="${fmt(w / 2)}" y2="${fmt(outline / 2)}" stroke="#0b1a33" stroke-width="0.035" />`,
    );
  } else {
    const sill = isFiniteNumber(opening.sill) ? opening.sill : WINDOW_SILL;
    const head = Math.min(storyHeight, sill + opening.height);
    parts.push(
      `<rect x="${fmt(-w / 2)}" y="${fmt(-outline / 2)}" width="${fmt(w)}" height="${fmt(outline)}" fill="#e0f2fe" stroke="none" />`,
      `<line x1="${fmt(-w / 2)}" y1="${fmt(-outline / 2)}" x2="${fmt(w / 2)}" y2="${fmt(-outline / 2)}" stroke="#0369a1" stroke-width="0.03" />`,
      `<line x1="${fmt(-w / 2)}" y1="${fmt(outline / 2)}" x2="${fmt(w / 2)}" y2="${fmt(outline / 2)}" stroke="#0369a1" stroke-width="0.03" />`,
      `<line x1="${fmt(-w / 2)}" y1="0" x2="${fmt(w / 2)}" y2="0" stroke="#0369a1" stroke-width="0.02" />`,
      `<title>${escapeXml(`Window ${fmt(opening.width, 2)} m wide, sill ${fmt(sill, 2)} m, head ${fmt(head, 2)} m`)}</title>`,
    );
  }
  return `<g transform="translate(${fmt(center.x)} ${fmt(center.y)}) rotate(${fmt(angle)})" data-opening="${escapeXml(opening.id)}" data-kind="${opening.kind}">${parts.join('')}</g>`;
}

export interface ArchSvgOptions {
  /** story to draw; defaults to the first story */
  storyId?: string;
  /** draw a light one-metre grid under the plan (default true) */
  grid?: boolean;
}

/**
 * Complete plan drawing for one story: grid, dimensions, room areas, walls
 * and door/window markers. Shared by the on-screen viewport and SVG export.
 */
export function archProToSvg(state: ArchProState, options: ArchSvgOptions = {}): string {
  const storyId = options.storyId ?? state.stories[0]?.id ?? GROUND_STORY_ID;
  const story = state.stories.find((item) => item.id === storyId);
  const storyHeight = story?.height ?? state.ceilingHeight;
  const rooms = state.rooms.filter((room) => (room.storyId ?? storyId) === storyId);
  const walls = state.walls.filter((wall) => wall.storyId === storyId);
  const wallIds = new Set(walls.map((wall) => wall.id));
  const openings = state.openings.filter((opening) => wallIds.has(opening.wallId));
  const totals = storyTotals(state, storyId);
  const bounds = storyBounds(state, storyId) ?? { minX: 0, minY: 0, maxX: 10, maxY: 7 };
  const pad = 1.1;
  const minX = bounds.minX - pad;
  const minY = bounds.minY - pad;
  const width = Math.max(6, bounds.maxX - bounds.minX + pad * 2);
  const height = Math.max(4.5, bounds.maxY - bounds.minY + pad * 2);
  const scale = ARCH_PRO_PRESENTATION_SCALE;
  const parts: string[] = [];

  if (options.grid !== false) {
    const gridLines: string[] = [];
    for (let x = Math.floor(minX); x <= Math.ceil(minX + width); x += 1) {
      gridLines.push(
        `<line x1="${x}" y1="${fmt(minY)}" x2="${x}" y2="${fmt(minY + height)}" stroke="${x === 0 ? '#cbd5e1' : '#e2e8f0'}" stroke-width="0.012" />`,
      );
    }
    for (let y = Math.floor(minY); y <= Math.ceil(minY + height); y += 1) {
      gridLines.push(
        `<line x1="${fmt(minX)}" y1="${y}" x2="${fmt(minX + width)}" y2="${y}" stroke="${y === 0 ? '#cbd5e1' : '#e2e8f0'}" stroke-width="0.012" />`,
      );
    }
    parts.push(`<g data-layer="grid">${gridLines.join('')}</g>`);
  }

  const roomParts: string[] = [];
  for (const room of rooms) {
    const area = roomArea(room);
    const dim = 0.3;
    roomParts.push(
      `<rect x="${fmt(room.x)}" y="${fmt(room.y)}" width="${fmt(room.w)}" height="${fmt(room.h)}" fill="#e8f0fe" stroke="#93b4ea" stroke-width="0.025" data-room="${xmlId(room.id)}" />`,
      `<text x="${fmt(room.x + room.w / 2)}" y="${fmt(room.y + room.h / 2 - 0.08)}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="0.24" font-weight="600" fill="#0b1a33">${escapeXml(room.name)}</text>`,
      `<text x="${fmt(room.x + room.w / 2)}" y="${fmt(room.y + room.h / 2 + 0.2)}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="0.17" fill="#1d4ed8">${fmt(area, 1)} m²</text>`,
      // Width dimension below the room.
      `<line x1="${fmt(room.x)}" y1="${fmt(room.y + room.h + dim)}" x2="${fmt(room.x + room.w)}" y2="${fmt(room.y + room.h + dim)}" stroke="#64748b" stroke-width="0.016" />`,
      `<line x1="${fmt(room.x)}" y1="${fmt(room.y + room.h + dim - 0.09)}" x2="${fmt(room.x)}" y2="${fmt(room.y + room.h + dim + 0.09)}" stroke="#64748b" stroke-width="0.016" />`,
      `<line x1="${fmt(room.x + room.w)}" y1="${fmt(room.y + room.h + dim - 0.09)}" x2="${fmt(room.x + room.w)}" y2="${fmt(room.y + room.h + dim + 0.09)}" stroke="#64748b" stroke-width="0.016" />`,
      `<text x="${fmt(room.x + room.w / 2)}" y="${fmt(room.y + room.h + dim + 0.2)}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="0.14" fill="#475569">${fmt(room.w)} m</text>`,
      // Depth dimension to the left of the room.
      `<line x1="${fmt(room.x - dim)}" y1="${fmt(room.y)}" x2="${fmt(room.x - dim)}" y2="${fmt(room.y + room.h)}" stroke="#64748b" stroke-width="0.016" />`,
      `<line x1="${fmt(room.x - dim - 0.09)}" y1="${fmt(room.y)}" x2="${fmt(room.x - dim + 0.09)}" y2="${fmt(room.y)}" stroke="#64748b" stroke-width="0.016" />`,
      `<line x1="${fmt(room.x - dim - 0.09)}" y1="${fmt(room.y + room.h)}" x2="${fmt(room.x - dim + 0.09)}" y2="${fmt(room.y + room.h)}" stroke="#64748b" stroke-width="0.016" />`,
      `<text x="${fmt(room.x - dim - 0.12)}" y="${fmt(room.y + room.h / 2)}" text-anchor="middle" transform="rotate(-90 ${fmt(room.x - dim - 0.12)} ${fmt(room.y + room.h / 2)})" font-family="Segoe UI, Arial, sans-serif" font-size="0.14" fill="#475569">${fmt(room.h)} m</text>`,
    );
  }
  parts.push(`<g data-layer="rooms">${roomParts.join('')}</g>`);

  const wallParts: string[] = [];
  for (const wall of walls) {
    wallParts.push(
      `<line x1="${fmt(wall.x1)}" y1="${fmt(wall.y1)}" x2="${fmt(wall.x2)}" y2="${fmt(wall.y2)}" stroke="#0b1a33" stroke-width="${fmt(wall.thickness)}" stroke-linecap="square" data-wall="${escapeXml(wall.id)}"><title>${escapeXml(`${fmt(wallLength(wall))} m wall · ${fmt(wall.thickness * 100, 0)} cm`)}</title></line>`,
    );
  }
  parts.push(`<g data-layer="walls">${wallParts.join('')}</g>`);

  const openingParts: string[] = [];
  for (const opening of openings) {
    const wall = walls.find((item) => item.id === opening.wallId);
    if (wall) openingParts.push(openingSvg(wall, opening, storyHeight));
  }
  parts.push(`<g data-layer="openings">${openingParts.join('')}</g>`);

  const blocks = Math.max(1, Math.ceil(height / 0.9));
  const footer: string[] = [];
  for (let row = 0; row < blocks; row += 1) {
    footer.push(
      `<rect x="${fmt(minX)}" y="${fmt(minY + height - 0.9 * (blocks - row))}" width="${fmt(width)}" height="0.9" fill="none" stroke="#e2e8f0" stroke-width="0.012" />`,
    );
  }
  parts.push(
    `<g data-layer="titleblock">${footer.join('')}` +
      `<text x="${fmt(minX + 0.2)}" y="${fmt(minY + height - 0.32)}" font-family="Segoe UI, Arial, sans-serif" font-size="0.28" font-weight="700" fill="#0b1a33">${escapeXml(state.title)}</text>` +
      `<text x="${fmt(minX + 0.2)}" y="${fmt(minY + height - 0.09)}" font-family="Segoe UI, Arial, sans-serif" font-size="0.14" fill="#475569">${escapeXml(story?.name ?? 'Floor')} · ${fmt(totals.roomArea, 1)} m² · ${totals.doors} doors · ${totals.windows} windows · ${fmt(totals.wallLength, 1)} m wall</text>` +
      `</g>`,
  );

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(width * scale)}" height="${Math.round(height * scale)}" ` +
    `viewBox="${fmt(minX)} ${fmt(minY)} ${fmt(width)} ${fmt(height)}" data-arch-plan="1">` +
    `<rect x="${fmt(minX)}" y="${fmt(minY)}" width="${fmt(width)}" height="${fmt(height)}" fill="#ffffff" />` +
    parts.join('') +
    `</svg>`
  );
}

/** Multi-story schedule as CSV: rooms per story, then wall/opening totals. */
export function archProToCsv(state: ArchProState): string {
  const rows: string[] = ['Room schedule'];
  rows.push(['Story', 'Room', 'Width (m)', 'Depth (m)', 'Area (m2)', 'Perimeter (m)'].map(csvCell).join(','));
  for (const story of state.stories) {
    for (const room of state.rooms) {
      if ((room.storyId ?? story.id) !== story.id) continue;
      rows.push(
        [
          story.name,
          room.name,
          fmt(room.w),
          fmt(room.h),
          fmt(roomArea(room)),
          fmt(roomPerimeter(room)),
        ]
          .map(csvCell)
          .join(','),
      );
    }
  }
  rows.push('');
  rows.push('Story summary');
  rows.push(['Story', 'Level (m)', 'Height (m)', 'Rooms', 'Floor area (m2)', 'Wall length (m)', 'Doors', 'Windows'].map(csvCell).join(','));
  for (const story of state.stories) {
    const totals = storyTotals(state, story.id);
    rows.push(
      [
        story.name,
        fmt(story.level),
        fmt(story.height),
        totals.rooms,
        fmt(totals.roomArea),
        fmt(totals.wallLength),
        totals.doors,
        totals.windows,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  const totals = buildingTotals(state);
  rows.push(
    [
      'Total',
      '',
      '',
      totals.rooms,
      fmt(totals.roomArea),
      fmt(totals.wallLength),
      totals.doors,
      totals.windows,
    ]
      .map(csvCell)
      .join(','),
  );
  return rows.join('\n');
}

const IFC_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

/** Deterministic 22-character IFC GlobalId derived from a stable seed. */
export function ifcGuid(seed: string): string {
  let a = 2166136261;
  let b = 33554467;
  let c = 123456789;
  let d = 987654321;
  for (let index = 0; index < seed.length; index += 1) {
    const code = seed.charCodeAt(index);
    a = Math.imul(a ^ code, 16777619);
    b = Math.imul(b + code, 2246822519);
    c = Math.imul(c ^ (code << (index % 8)), 3266489917);
    d = Math.imul(d + Math.imul(code, index + 1), 668265263);
  }
  let out = '';
  for (let index = 0; index < 22; index += 1) {
    a = Math.imul(a ^ (a >>> 15), 2246822507);
    b = Math.imul(b ^ (b >>> 13), 3266489909);
    c = Math.imul(c ^ (c >>> 16), 668265263);
    d = Math.imul(d ^ (d >>> 12), 2246822519);
    const value = (a ^ b ^ c ^ d) >>> (index % 24);
    out += IFC_ALPHABET[value % 64];
  }
  return out;
}

function stepNumber(value: number): string {
  const rounded = Math.round(value * 1e6) / 1e6;
  if (Object.is(rounded, -0) || rounded === 0) return '0.';
  return Number.isInteger(rounded) ? `${rounded}.` : String(rounded);
}

function stepString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * IFC4 model export built only from the real document state: project, site,
 * building, one building storey per story, IfcSpace per room, IfcWall per
 * wall, and IfcDoor/IfcWindow per opening. Geometry is extruded from the same
 * metres the plan draws. This is an exchange model, not a certification.
 */
export function archProToIfc(state: ArchProState, options: { now?: Date } = {}): string {
  const entities: string[] = [];
  let sequence = 0;
  const add = (entity: string): string => {
    sequence += 1;
    entities.push(`#${sequence}= ${entity};`);
    return `#${sequence}`;
  };
  const num = stepNumber;
  const now = options.now ?? new Date();
  const timestamp = Math.floor(now.getTime() / 1000);

  const person = add(`IFCPERSON($,$,'Hi Arch',$,$,$,$,$,$,$,$)`);
  const organization = add(`IFCORGANIZATION($,'Hi Arch',$,$,$,$,$,$)`);
  const personOrg = add(`IFCPERSONANDORGANIZATION(${person},${organization},$)`);
  const application = add(`IFCAPPLICATION(${organization},'1.0','Hi Arch Pro',$)`);
  const owner = add(`IFCOWNERHISTORY(${personOrg},${application},$,.NOCHANGE.,$,$,${timestamp})`);

  const lengthUnit = add(`IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)`);
  const areaUnit = add(`IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)`);
  const volumeUnit = add(`IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)`);
  const unitAssignment = add(`IFCUNITASSIGNMENT((${lengthUnit},${areaUnit},${volumeUnit}))`);

  const originPoint = add(`IFCCARTESIANPOINT((0.,0.,0.))`);
  const zAxis = add(`IFCDIRECTION((0.,0.,1.))`);
  const xAxis = add(`IFCDIRECTION((1.,0.,0.))`);
  const worldPlacement = add(`IFCAXIS2PLACEMENT3D(${originPoint},${zAxis},${xAxis})`);
  const context = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${worldPlacement},$)`);

  const dir = (x: number, y: number, z: number) => add(`IFCDIRECTION((${num(x)},${num(y)},${num(z)}))`);
  const point3 = (x: number, y: number, z: number) => add(`IFCCARTESIANPOINT((${num(x)},${num(y)},${num(z)}))`);
  const axis3 = (x: number, y: number, z: number, angle = 0) => {
    if (angle === 0) {
      return add(`IFCAXIS2PLACEMENT3D(${point3(x, y, z)},${zAxis},${xAxis})`);
    }
    return add(
      `IFCAXIS2PLACEMENT3D(${point3(x, y, z)},${zAxis},${dir(Math.cos(angle), Math.sin(angle), 0)})`,
    );
  };

  /** Axis-aligned box in local coordinates (x = box width, y = box depth), extruded up. */
  const boxShape = (xDim: number, yDim: number, depth: number, offsetX = 0, offsetY = 0): string => {
    const local = add(`IFCCARTESIANPOINT((${num(offsetX)},${num(offsetY)}))`);
    const pos2d = add(`IFCAXIS2PLACEMENT2D(${local},$)`);
    const profile = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${pos2d},${num(xDim)},${num(yDim)})`);
    const solid = add(`IFCEXTRUDEDAREASOLID(${profile},${worldPlacement},${zAxis},${num(depth)})`);
    const shape = add(`IFCSHAPEREPRESENTATION(${context},'Body','SweptSolid',(${solid}))`);
    return add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${shape}))`);
  };

  const guid = (kind: string, id: string) => ifcGuid(`arch:${state.title}:${kind}:${id}`);

  const project = add(
    `IFCPROJECT(${guid('project', '1')},${owner},${stepString(state.title)},$,$,$,$,(${context}),${unitAssignment})`,
  );
  const site = add(
    `IFCSITE(${guid('site', '1')},${owner},'Site',$,$,${worldPlacement},$,$,.ELEMENT.,$,$,$,$)`,
  );
  const building = add(
    `IFCBUILDING(${guid('building', '1')},${owner},${stepString(state.title)},$,$,${worldPlacement},$,$,.ELEMENT.,$,$,$)`,
  );
  add(
    `IFCRELAGGREGATES(${guid('rel', 'project-site')},${owner},$,$,${project},(${site}))`,
  );
  add(
    `IFCRELAGGREGATES(${guid('rel', 'site-building')},${owner},$,$,${site},(${building}))`,
  );

  const storeysInOrder = [...state.stories].sort((a, b) => a.level - b.level);
  const storeyIds = new Map<string, string>();
  for (const story of storeysInOrder) {
    const placement = axis3(0, 0, story.level);
    storeyIds.set(
      story.id,
      add(
        `IFCBUILDINGSTOREY(${guid('storey', story.id)},${owner},${stepString(story.name)},$,$,${placement},$,$,.ELEMENT.,${num(story.level)})`,
      ),
    );
  }
  add(
    `IFCRELAGGREGATES(${guid('rel', 'building-storeys')},${owner},$,$,${building},(${[...storeyIds.values()].join(',')}))`,
  );

  for (const story of storeysInOrder) {
    const storey = storeyIds.get(story.id);
    if (!storey) continue;
    const contained: string[] = [];
    const spaces: string[] = [];

    for (const room of state.rooms) {
      if ((room.storyId ?? state.stories[0]?.id) !== story.id) continue;
      const placement = axis3(room.x + room.w / 2, room.y + room.h / 2, story.level);
      const representation = boxShape(room.w, room.h, story.height);
      const area = roomArea(room);
      const space = add(
        `IFCSPACE(${guid('space', room.id)},${owner},${stepString(room.name)},${stepString(`${fmt(area, 2)} m2` )},'Space',${placement},${representation},$,$,.INTERNAL.,$)`,
      );
      spaces.push(space);
      contained.push(space);
    }

    for (const wall of state.walls) {
      if (wall.storyId !== story.id) continue;
      const length = wallLength(wall);
      const angle = Math.atan2(wall.y2 - wall.y1, wall.x2 - wall.x1);
      const placement = axis3(wall.x1, wall.y1, story.level, angle);
      const representation = boxShape(length, wall.thickness, story.height, length / 2, 0);
      const wallId = add(
        `IFCWALL(${guid('wall', wall.id)},${owner},${stepString(`Wall ${fmt(length, 2)} m`)},$,$,${placement},${representation},$,$,.STANDARD.)`,
      );
      contained.push(wallId);
    }

    for (const wall of state.walls) {
      if (wall.storyId !== story.id) continue;
      const length = wallLength(wall);
      const angle = Math.atan2(wall.y2 - wall.y1, wall.x2 - wall.x1);
      for (const opening of state.openings) {
        if (opening.wallId !== wall.id) continue;
        const center = openingCenter(wall, opening);
        const width = Math.min(opening.width, length);
        const sill = opening.kind === 'door' ? 0 : opening.sill;
        const height = Math.min(opening.height, Math.max(0.4, story.height - sill - 0.05));
        const placement = axis3(center.x, center.y, story.level + sill, angle);
        const representation = boxShape(width, opening.kind === 'door' ? 0.05 : 0.1, height, width / 2, 0);
        if (opening.kind === 'door') {
          contained.push(
            add(
              `IFCDOOR(${guid('door', opening.id)},${owner},'Door',$,$,${placement},${representation},$,${num(height)},${num(width)},.DOOR.,.SINGLE_SWING_LEFT.,$)`,
            ),
          );
        } else {
          contained.push(
            add(
              `IFCWINDOW(${guid('window', opening.id)},${owner},'Window',$,$,${placement},${representation},$,${num(height)},${num(width)},.WINDOW.,.SINGLE_PANEL.,$)`,
            ),
          );
        }
      }
    }

    if (spaces.length > 0) {
      add(
        `IFCRELAGGREGATES(${guid('rel', `storey-spaces-${story.id}`)},${owner},$,$,${storey},(${spaces.join(',')}))`,
      );
    }
    if (contained.length > 0) {
      add(
        `IFCRELCONTAINEDINSPATIALSTRUCTURE(${guid('rel', `storey-content-${story.id}`)},${owner},$,$,(${contained.join(',')}),${storey})`,
      );
    }
  }

  const iso = now.toISOString().slice(0, 19);
  return [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');",
    `FILE_NAME(${stepString(`${state.title || 'plan'}.ifc`).replace(/^'|'$/g, "'")},${stepString(iso)},(''),(''),'Hi Arch Pro','Hi Arch Pro','');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
    'DATA;',
    ...entities,
    'ENDSEC;',
    'END-ISO-10303-21;',
    '',
  ].join('\n');
}
