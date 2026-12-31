import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentHost, type Actor } from './documentHost';
import { initialArchState, totalFloorArea } from './archDocument';
import {
  archProDocumentSpec,
  archProToCsv,
  archProToIfc,
  archProToSvg,
  buildingTotals,
  clampOpeningOffset,
  createInitialArchProState,
  ifcGuid,
  nearestWall,
  openingAtPoint,
  openingCenter,
  openingSpan,
  placeOpening,
  rectFromDrag,
  roomAtPoint,
  snapPoint,
  storyTotals,
  upgradeArchProState,
  wallLength,
  wallsFromRooms,
  type ArchOpening,
  type ArchProState,
  type ArchWall,
} from './archProEngine';

const ACTOR: Actor = { id: 'test-human', kind: 'human', label: 'Test' };

function hostFor(state: ArchProState = createInitialArchProState()): DocumentHost<ArchProState> {
  return new DocumentHost<ArchProState>('arch-1', state, archProDocumentSpec.commands);
}

const DOOR: ArchOpening = {
  id: 'door-1',
  wallId: 'wall-auto-1',
  kind: 'door',
  offset: 1.2,
  width: 0.9,
  sill: 0,
  height: 2.05,
};

test('snapPoint and rectFromDrag normalise and clamp drafting geometry', () => {
  assert.deepEqual(snapPoint({ x: 2.31, y: 4.87 }, 0.25), { x: 2.25, y: 4.75 });
  assert.deepEqual(snapPoint({ x: -1.2, y: 0.1 }, 0.25), { x: 0, y: 0 });

  // Dragging up and left still gives a positive rectangle.
  const rect = rectFromDrag({ x: 5, y: 4 }, { x: 1, y: 1 }, 1);
  assert.deepEqual(rect, { x: 1, y: 1, w: 4, h: 3 });

  // A tiny drag keeps the minimum room size instead of producing a sliver.
  const tiny = rectFromDrag({ x: 2, y: 2 }, { x: 2.05, y: 2.02 }, 0.5);
  assert.deepEqual(tiny, { x: 2, y: 2, w: 0.5, h: 0.5 });
});

test('placeOpening puts a door on the nearest wall point and clamps it inside the wall', () => {
  const wall: ArchWall = { id: 'w', storyId: 's', x1: 0, y1: 0, x2: 5, y2: 0, thickness: 0.2 };
  assert.deepEqual(placeOpening(wall, { x: 2.5, y: 0.4 }, 0.9), { offset: 2.5, width: 0.9 });
  assert.deepEqual(placeOpening(wall, { x: 0.05, y: 0.1 }, 0.9), { offset: 0.45, width: 0.9 });
  assert.deepEqual(placeOpening(wall, { x: 4.95, y: -0.1 }, 0.9), { offset: 4.55, width: 0.9 });
  // An opening wider than the wall is shortened to the wall length and centred.
  assert.deepEqual(placeOpening(wall, { x: 1, y: 0 }, 8), { offset: 2.5, width: 5 });
  assert.equal(placeOpening({ ...wall, x2: 0.2 }, { x: 0, y: 0 }, 0.9), null);
  assert.equal(wallLength(wall), 5);
});

test('openingSpan and openingCenter describe the wall cut, not the request offset', () => {
  const wall: ArchWall = { id: 'w', storyId: 's', x1: 0, y1: 0, x2: 4, y2: 4, thickness: 0.2 };
  const span = openingSpan(wall, { offset: 1, width: 1 });
  assert.ok(span);
  // The requested centre at 1 m along a 5.66 m wall would hang off the start, so it is clamped.
  const expectedStart = (1 - 0.5) / Math.hypot(4, 4);
  const startT = Math.hypot(span!.a.x, span!.a.y) / Math.hypot(4, 4);
  assert.ok(Math.abs(startT - expectedStart) < 1e-9);
  assert.ok(span!.start >= 0);
  assert.ok(span!.end <= wallLength(wall) + 1e-9);
  const center = openingCenter(wall, { offset: wallLength(wall) / 2 });
  assert.ok(Math.abs(center.x - 2) < 1e-9 && Math.abs(center.y - 2) < 1e-9);
  assert.equal(clampOpeningOffset(wall, -5, 1), 0.5);
});

test('nearestWall, openingAtPoint and roomAtPoint pick the entity under the cursor', () => {
  const wallA: ArchWall = { id: 'a', storyId: 's', x1: 0, y1: 0, x2: 4, y2: 0, thickness: 0.2 };
  const wallB: ArchWall = { id: 'b', storyId: 's', x1: 0, y1: 2, x2: 4, y2: 2, thickness: 0.2 };
  assert.equal(nearestWall([wallA, wallB], { x: 2, y: 0.15 }, 0.3)?.id, 'a');
  assert.equal(nearestWall([wallA, wallB], { x: 2, y: 1.2 }, 0.3), null);

  const opening: ArchOpening = { id: 'o', wallId: 'b', kind: 'window', offset: 2, width: 1.2, sill: 0.9, height: 1.2 };
  assert.equal(openingAtPoint([wallA, wallB], [opening], { x: 2.1, y: 1.9 }, 0.25)?.id, 'o');
  assert.equal(openingAtPoint([wallA, wallB], [opening], { x: 0.2, y: 2 }, 0.25), null);

  const rooms = [
    { id: 'r1', name: 'A', x: 0, y: 0, w: 4, h: 4 },
    { id: 'r2', name: 'B', x: 2, y: 2, w: 4, h: 4 },
  ];
  // The later room wins where they overlap, matching the paint order.
  assert.equal(roomAtPoint(rooms, { x: 3, y: 3 })?.id, 'r2');
  assert.equal(roomAtPoint(rooms, { x: 1, y: 1 })?.id, 'r1');
  assert.equal(roomAtPoint(rooms, { x: 9, y: 9 }), null);
});

test('wallsFromRooms draws each shared room edge once', () => {
  const rooms = [
    { id: 'a', name: 'A', x: 0, y: 0, w: 4, h: 3, storyId: 's' },
    { id: 'b', name: 'B', x: 4, y: 0, w: 3, h: 3, storyId: 's' },
  ];
  const walls = wallsFromRooms(rooms, 's', 0.2);
  // 4 + 4 edges minus the one shared edge (drawn by both rooms).
  assert.equal(walls.length, 7);
  assert.equal(walls.filter((wall) => wall.x1 === 4 && wall.x2 === 4).length, 1);
  assert.ok(walls.every((wall) => wall.storyId === 's' && wall.thickness === 0.2));
  assert.equal(new Set(walls.map((wall) => wall.id)).size, walls.length);
});

test('upgradeArchProState keeps legacy rooms and derives stories and walls', () => {
  const legacy = initialArchState;
  const upgraded = upgradeArchProState(legacy);
  assert.equal(upgraded.rooms.length, legacy.rooms.length);
  assert.equal(upgraded.title, legacy.title);
  assert.equal(upgraded.wallThickness, legacy.wallThickness);
  assert.equal(totalFloorArea(legacy), totalFloorArea(upgraded));
  assert.equal(upgraded.stories.length, 1);
  assert.ok(upgraded.walls.length >= 8);
  assert.ok(upgraded.rooms.every((room) => room.storyId === upgraded.stories[0].id));

  // Already-upgraded state round-trips without duplicating or dropping entities.
  const twice = upgradeArchProState(createInitialArchProState());
  assert.equal(twice.walls.length, createInitialArchProState().walls.length);
  assert.deepEqual(twice.stories, createInitialArchProState().stories);

  // Dangling references are repaired rather than crashing the editor.
  const broken = upgradeArchProState({
    ...legacy,
    rooms: [{ id: 'r', name: 'R', x: 0, y: 0, w: 2, h: 2, storyId: 'missing' }],
    walls: [{ id: 'w', storyId: 'missing', x1: 0, y1: 0, x2: 2, y2: 0, thickness: 0.2 }],
    openings: [{ id: 'o', wallId: 'w', kind: 'door', offset: 999, width: 0.9, sill: 0, height: 2 }],
  });
  assert.equal(broken.rooms[0].storyId, broken.stories[0].id);
  assert.equal(broken.walls[0].storyId, broken.stories[0].id);
  assert.ok(broken.openings[0].offset <= wallLength(broken.walls[0]));
});

test('the Pro document preserves every original command name and adds drafting commands', () => {
  const host = hostFor();
  const names = host.commandNames();
  for (const original of ['arch.addRoom', 'arch.removeRoom', 'arch.updateRoom', 'arch.rename']) {
    assert.ok(names.includes(original), `missing original command ${original}`);
  }
  for (const added of [
    'arch.addWall',
    'arch.updateWall',
    'arch.removeWall',
    'arch.addOpening',
    'arch.updateOpening',
    'arch.removeOpening',
    'arch.addStory',
    'arch.updateStory',
    'arch.removeStory',
  ]) {
    assert.ok(names.includes(added), `missing drafting command ${added}`);
  }
  assert.equal(archProDocumentSpec.id, 'arch-1');
  assert.equal(archProDocumentSpec.app, 'arch');
  assert.equal(typeof archProDocumentSpec.migrate, 'function');
});

test('doors, windows and walls commit through the host and undo/redo as one step each', () => {
  const host = hostFor();
  const wallCount = host.state.walls.length;
  const addWall = host.execute({
    command: 'arch.addWall',
    args: { wall: { id: 'w-new', storyId: host.state.stories[0].id, x1: 0, y1: 6, x2: 4, y2: 6, thickness: 0.2 } },
    actor: ACTOR,
  });
  assert.equal(host.state.walls.length, wallCount + 1);

  const addDoor = host.execute({ command: 'arch.addOpening', args: { opening: { ...DOOR, wallId: 'w-new' } }, actor: ACTOR });
  assert.equal(host.state.openings.length, 1);
  assert.equal(host.state.openings[0].kind, 'door');

  const addWindow = host.execute({
    command: 'arch.addOpening',
    args: { opening: { ...DOOR, id: 'win-1', wallId: 'w-new', kind: 'window', offset: 3, width: 1.2, sill: 0.9, height: 1.2 } },
    actor: ACTOR,
  });
  assert.equal(host.state.openings.length, 2);

  // Undo is strictly last-in-first-out on the host: each command is one step.
  host.undo(addWindow.id, ACTOR);
  assert.equal(host.state.openings.length, 1);
  assert.equal(host.state.openings[0].id, 'door-1');
  host.undo(addDoor.id, ACTOR);
  assert.equal(host.state.openings.length, 0);
  host.undo(addWall.id, ACTOR);
  assert.equal(host.state.walls.length, wallCount);
  host.redo(ACTOR);
  assert.equal(host.state.walls.length, wallCount + 1);
  host.redo(ACTOR);
  assert.equal(host.state.openings.length, 1);

  // Invalid writes are refused before they reach state.
  assert.throws(() =>
    host.execute({
      command: 'arch.addOpening',
      args: { opening: { ...DOOR, id: 'bad', wallId: 'w-new', offset: 0.1, width: 2 } },
      actor: ACTOR,
    }),
  );
  assert.throws(() =>
    host.execute({
      command: 'arch.addWall',
      args: { wall: { id: 'bad', storyId: 'nope', x1: 0, y1: 0, x2: 1, y2: 0, thickness: 0.2 } },
      actor: ACTOR,
    }),
  );
  assert.equal(host.state.walls.length, wallCount + 1);
});

test('editing or deleting a wall repairs its openings; deleting a story takes its content', () => {
  const host = hostFor();
  host.execute({
    command: 'arch.addOpening',
    args: { opening: DOOR },
    actor: ACTOR,
  });
  const wall = host.state.walls.find((item) => item.id === 'wall-auto-1');
  assert.ok(wall);
  const length = wallLength(wall!);

  // Shorten the wall so the old door offset no longer fits: offset is clamped.
  host.execute({
    command: 'arch.updateWall',
    args: { id: wall!.id, patch: { x2: 1.4 } },
    actor: ACTOR,
  });
  const moved = host.state.openings.find((item) => item.id === 'door-1');
  assert.ok(moved);
  assert.ok(moved!.offset + moved!.width / 2 <= 1.4 + 1e-9);
  assert.ok(moved!.offset - moved!.width / 2 >= -1e-9);
  assert.ok(length > 0);

  host.execute({ command: 'arch.removeWall', args: { id: wall!.id }, actor: ACTOR });
  assert.equal(host.state.openings.some((item) => item.id === 'door-1'), false);

  // A second story starts empty; removing it leaves the ground floor untouched.
  const groundArea = storyTotals(host.state, host.state.stories[0].id).roomArea;
  host.execute({
    command: 'arch.addStory',
    args: { story: { id: 'story-2', name: 'First floor', level: 3, height: 2.8 } },
    actor: ACTOR,
  });
  assert.equal(host.state.stories.length, 2);
  host.execute({
    command: 'arch.addRoom',
    args: { room: { id: 'up-1', name: 'Study', x: 0, y: 0, w: 3, h: 3, storyId: 'story-2' } },
    actor: ACTOR,
  });
  assert.equal(storyTotals(host.state, 'story-2').roomArea, 9);
  host.execute({ command: 'arch.removeStory', args: { id: 'story-2' }, actor: ACTOR });
  assert.equal(host.state.stories.length, 1);
  assert.equal(host.state.rooms.some((room) => room.id === 'up-1'), false);
  assert.equal(storyTotals(host.state, host.state.stories[0].id).roomArea, groundArea);
  assert.throws(() => host.execute({ command: 'arch.removeStory', args: { id: host.state.stories[0].id }, actor: ACTOR }));
});

test('story and building totals are derived from the same arrays the plan draws', () => {
  const state = upgradeArchProState({
    ...createInitialArchProState(),
    stories: [
      { id: 's1', name: 'Ground', level: 0, height: 2.7 },
      { id: 's2', name: 'First', level: 2.7, height: 2.7 },
    ],
    rooms: [
      { id: 'r1', name: 'A', x: 0, y: 0, w: 4, h: 3, storyId: 's1' },
      { id: 'r2', name: 'B', x: 0, y: 0, w: 2, h: 2, storyId: 's2' },
    ],
    walls: [
      { id: 'w1', storyId: 's1', x1: 0, y1: 0, x2: 4, y2: 0, thickness: 0.2 },
      { id: 'w2', storyId: 's2', x1: 0, y1: 0, x2: 0, y2: 2, thickness: 0.2 },
    ],
    openings: [
      { id: 'o1', wallId: 'w1', kind: 'door', offset: 1, width: 0.9, sill: 0, height: 2.05 },
      { id: 'o2', wallId: 'w2', kind: 'window', offset: 1, width: 1, sill: 0.9, height: 1.2 },
      { id: 'o3', wallId: 'w2', kind: 'window', offset: 1, width: 1, sill: 0.9, height: 1.2 },
    ],
  });
  const ground = storyTotals(state, 's1');
  assert.equal(ground.roomArea, 12);
  assert.equal(ground.wallLength, 4);
  assert.equal(ground.doors, 1);
  assert.equal(ground.windows, 0);
  const first = storyTotals(state, 's2');
  assert.equal(first.roomArea, 4);
  assert.equal(first.windows, 2);
  const total = buildingTotals(state);
  assert.equal(total.roomArea, 16);
  assert.equal(total.rooms, 2);
  assert.equal(total.doors + total.windows, 3);
  assert.equal(total.wallLength, 6);
});

test('SVG export draws rooms, dimensions, walls and opening markers and escapes names', () => {
  const state = upgradeArchProState({
    ...createInitialArchProState(),
    rooms: [{ id: 'r<1>', name: 'Living & "Dining"', x: 1, y: 1, w: 5, h: 4, storyId: 'story-1' }],
    walls: [{ id: 'w1', storyId: 'story-1', x1: 1, y1: 1, x2: 6, y2: 1, thickness: 0.2 }],
    openings: [
      { id: 'd1', wallId: 'w1', kind: 'door', offset: 2, width: 0.9, sill: 0, height: 2.05 },
      { id: 'v1', wallId: 'w1', kind: 'window', offset: 4.5, width: 1.2, sill: 0.9, height: 1.2 },
    ],
  });
  const svg = archProToSvg(state);
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.match(svg, /data-layer="rooms"/);
  assert.match(svg, /data-wall="w1"/);
  assert.match(svg, /data-opening="d1" data-kind="door"/);
  assert.match(svg, /data-opening="v1" data-kind="window"/);
  assert.match(svg, /Living &amp; &quot;Dining&quot;/);
  assert.doesNotMatch(svg, /Living & "Dining"/);
  assert.match(svg, /5\.00 m/);
  assert.match(svg, /4\.00 m/);
  assert.match(svg, /20\.0 m²/);
  assert.match(svg, /fill="#e8f0fe"/);
  // Unescaped markup from a room name must never reach the SVG.
  assert.match(svg, /data-room="r_1_"/);
  assert.equal((svg.match(/<svg/g) ?? []).length, 1);
});

test('IFC export includes model structure, spaces, walls, doors and windows', () => {
  const state = upgradeArchProState({
    ...createInitialArchProState(),
    stories: [
      { id: 'story-1', name: 'Ground floor', level: 0, height: 2.7 },
      { id: 'story-2', name: 'First floor', level: 2.7, height: 2.7 },
    ],
    rooms: [
      { id: 'r1', name: "O'Brien's Office", x: 0, y: 0, w: 5, h: 4, storyId: 'story-1' },
      { id: 'r2', name: 'Loft', x: 0, y: 0, w: 3, h: 3, storyId: 'story-2' },
    ],
    walls: [{ id: 'w1', storyId: 'story-1', x1: 0, y1: 0, x2: 5, y2: 0, thickness: 0.2 }],
    openings: [
      { id: 'd1', wallId: 'w1', kind: 'door', offset: 1.5, width: 0.9, sill: 0, height: 2.05 },
      { id: 'v1', wallId: 'w1', kind: 'window', offset: 3.5, width: 1.2, sill: 0.9, height: 1.2 },
    ],
  });
  const ifc = archProToIfc(state, { now: new Date('2026-01-02T03:04:05Z') });
  assert.match(ifc, /^ISO-10303-21;/);
  assert.match(ifc, /FILE_SCHEMA\(\('IFC4'\)\);/);
  assert.match(ifc, /IFCPROJECT\(/);
  assert.match(ifc, /IFCBUILDING\(/);
  assert.match(ifc, /IFCSITE\(/);
  assert.equal((ifc.match(/IFCBUILDINGSTOREY\(/g) ?? []).length, 2);
  assert.equal((ifc.match(/IFCSPACE\(/g) ?? []).length, 2);
  assert.equal((ifc.match(/IFCWALL\(/g) ?? []).length, 1);
  assert.equal((ifc.match(/IFCDOOR\(/g) ?? []).length, 1);
  assert.equal((ifc.match(/IFCWINDOW\(/g) ?? []).length, 1);
  assert.match(ifc, /'O''Brien''s Office'/);
  assert.ok(ifc.trimEnd().endsWith('END-ISO-10303-21;'));

  // Every #id reference must resolve to an entity defined in DATA.
  const defined = new Set([...ifc.matchAll(/^#(\d+)=/gm)].map((match) => match[1]));
  const referenced = new Set([...ifc.matchAll(/(?<![A-Z0-9])#(\d+)/g)].map((match) => match[1]));
  for (const id of referenced) assert.ok(defined.has(id), `missing IFC entity #${id}`);
  const serials = [...ifc.matchAll(/^#(\d+)=/gm)].map((match) => Number(match[1]));
  assert.equal(new Set(serials).size, serials.length);
  assert.deepEqual(serials, [...serials].sort((a, b) => a - b));

  assert.equal(ifcGuid('arch:plan:wall:1'), ifcGuid('arch:plan:wall:1'));
  assert.equal(ifcGuid('arch:plan:wall:1').length, 22);
  assert.notEqual(ifcGuid('arch:plan:wall:1'), ifcGuid('arch:plan:wall:2'));
});

test('CSV export lists rooms per story and consistent live totals', () => {
  const state = upgradeArchProState({
    ...createInitialArchProState(),
    stories: [
      { id: 'story-1', name: 'Ground floor', level: 0, height: 2.7 },
      { id: 'story-2', name: 'First floor', level: 2.7, height: 2.7 },
    ],
    rooms: [
      { id: 'r1', name: 'Living, "main"', x: 0, y: 0, w: 5, h: 4, storyId: 'story-1' },
      { id: 'r2', name: 'Study', x: 0, y: 0, w: 3, h: 2, storyId: 'story-2' },
    ],
    walls: [{ id: 'w1', storyId: 'story-1', x1: 0, y1: 0, x2: 5, y2: 0, thickness: 0.2 }],
    openings: [{ id: 'd1', wallId: 'w1', kind: 'door', offset: 1.5, width: 0.9, sill: 0, height: 2.05 }],
  });
  const csv = archProToCsv(state);
  const lines = csv.split('\n');
  assert.equal(lines[0], 'Room schedule');
  assert.ok(lines.includes('Story,Room,Width (m),Depth (m),Area (m2),Perimeter (m)'));
  assert.ok(lines.some((line) => line.startsWith('Ground floor,"Living, ""main""",5.00,4.00,20.00,18.00')));
  assert.ok(lines.some((line) => line.startsWith('First floor,2.70,2.70,1,6.00,0.00,0,0')));
  assert.ok(lines.some((line) => line.startsWith('Total,,,2,26.00,5.00,1,0')));
  assert.ok(!csv.includes('NaN'));
});
