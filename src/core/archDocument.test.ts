import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentHost } from './documentHost';
import {
  archCommands,
  archToScheduleCsv,
  archToSvg,
  initialArchState,
  makeArchRoom,
  roomArea,
  roomPerimeter,
  totalFloorArea,
  totalPerimeter,
  type ArchDocumentState,
} from './archDocument';

function newHost() {
  return new DocumentHost<ArchDocumentState>('arch-test', initialArchState, archCommands);
}

const human = { id: 'u1', kind: 'human' as const };

test('room area and perimeter follow width and height', () => {
  const room = { id: 'r', name: 'R', x: 0, y: 0, w: 4, h: 3 };
  assert.equal(roomArea(room), 12);
  assert.equal(roomPerimeter(room), 14);
});

test('total area sums every room', () => {
  assert.ok(Math.abs(totalFloorArea(initialArchState) - (5.2 * 4 + 3.4 * 4 + 4 * 3.4)) < 1e-9);
  assert.ok(totalPerimeter(initialArchState) > 0);
});

test('arch.addRoom validates dimensions and updateRoom rejects bad values', () => {
  const host = newHost();
  host.execute({ command: 'arch.addRoom', args: { room: makeArchRoom('room-4', 3) }, actor: human });
  assert.equal(host.state.rooms.length, 4);
  assert.throws(() =>
    host.execute({
      command: 'arch.addRoom',
      args: { room: { ...makeArchRoom('room-5', 4), w: 0 } },
      actor: human,
    }),
  );
  assert.throws(() =>
    host.execute({
      command: 'arch.updateRoom',
      args: { id: 'room-1', patch: { x: -1 } },
      actor: human,
    }),
  );
  assert.throws(() =>
    host.execute({
      command: 'arch.updateRoom',
      args: { id: 'room-1', patch: { name: '   ' } },
      actor: human,
    }),
  );
});

test('archToSvg draws each room with its name and area', () => {
  const svg = archToSvg(initialArchState);
  assert.match(svg, /^<svg /);
  assert.match(svg, /Living/);
  assert.match(svg, /20\.8 m²/);
  assert.equal((svg.match(/<rect [^>]*fill="#e8f0fe"/g) ?? []).length, initialArchState.rooms.length);
});

test('archToScheduleCsv has a header, one row per room and a total row', () => {
  const csv = archToScheduleCsv(initialArchState);
  const rows = csv.split('\n');
  assert.equal(rows[0], 'Room,Width (m),Depth (m),Area (m2),Perimeter (m)');
  assert.equal(rows.length, initialArchState.rooms.length + 2);
  assert.match(rows[rows.length - 1], /^"Total",,,/);
});
