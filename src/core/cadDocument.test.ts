import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentHost } from './documentHost';
import { makeCadSolid } from './cadSolid';
import {
  arcPoints,
  cadCommands,
  cadEntityBounds,
  cadToSvg,
  initialCadState,
  makeCadEntity,
  translateEntity,
  type CadDocumentState,
} from './cadDocument';

function newHost() {
  return new DocumentHost<CadDocumentState>('cad-test', initialCadState, cadCommands);
}

const human = { id: 'u1', kind: 'human' as const };

test('cad.addEntity and removeEntity maintain the entity list', () => {
  const host = newHost();
  const count = host.state.entities.length;
  host.execute({
    command: 'cad.addEntity',
    args: { entity: makeCadEntity('line', 'ent-9', 1) },
    actor: human,
  });
  assert.equal(host.state.entities.length, count + 1);
  host.execute({ command: 'cad.removeEntity', args: { id: 'ent-9' }, actor: human });
  assert.equal(host.state.entities.length, count);
});

test('cad.addEntity rejects duplicate ids and non-positive radii', () => {
  const host = newHost();
  assert.throws(() =>
    host.execute({
      command: 'cad.addEntity',
      args: { entity: makeCadEntity('line', 'ent-1', 0) },
      actor: human,
    }),
  );
  assert.throws(() =>
    host.execute({
      command: 'cad.addEntity',
      args: { entity: { ...(makeCadEntity('circle', 'ent-x', 0)), radius: 0 } as never },
      actor: human,
    }),
  );
});

test('cad.moveEntity translates every entity kind', () => {
  const host = newHost();
  host.execute({ command: 'cad.moveEntity', args: { id: 'ent-3', dx: 100, dy: -50 }, actor: human });
  const circle = host.state.entities.find((entity) => entity.id === 'ent-3');
  assert.equal(circle?.kind, 'circle');
  if (circle?.kind === 'circle') {
    assert.deepEqual(circle.center, { x: 1300, y: 1250 });
  }
  const line = translateEntity(
    { id: 'l', layer: '0', kind: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } },
    5,
    5,
  );
  assert.equal(line.kind, 'line');
  if (line.kind === 'line') assert.deepEqual(line.end, { x: 15, y: 5 });
});

test('arcPoints samples the CCW sweep from start to end', () => {
  const points = arcPoints({ center: { x: 0, y: 0 }, radius: 10, startAngle: 0, endAngle: 90 }, 4);
  assert.equal(points.length, 5);
  assert.ok(Math.abs(points[0].x - 10) < 1e-9);
  assert.ok(Math.abs(points[4].y - 10) < 1e-9);
});

test('cadEntityBounds and cadToSvg cover all entities', () => {
  const bounds = cadEntityBounds(initialCadState);
  assert.equal(bounds.minX, 0);
  assert.equal(bounds.maxY, 2600);
  const svg = cadToSvg(initialCadState);
  assert.match(svg, /^<svg /);
  assert.ok((svg.match(/<line /g) ?? []).length === 2);
  assert.ok((svg.match(/<circle /g) ?? []).length === 1);
  assert.ok((svg.match(/<polyline /g) ?? []).length === 1);
});

test('empty CAD document renders an empty svg', () => {
  const svg = cadToSvg({ ...initialCadState, entities: [] });
  assert.match(svg, /^<svg /);
});

test('solid commands add, update and remove 3D solids as reversible edits', () => {
  const host = newHost();
  host.execute({
    command: 'cad.addSolid',
    args: { solid: makeCadSolid('box', 'solid-1', 0) },
    actor: human,
  });
  assert.equal(host.state.solids?.length, 1);
  assert.equal(host.state.solids?.[0].kind, 'box');

  assert.throws(() =>
    host.execute({
      command: 'cad.addSolid',
      args: { solid: makeCadSolid('box', 'solid-1', 1) },
      actor: human,
    }),
  );

  const updated = host.execute({
    command: 'cad.updateSolid',
    args: { id: 'solid-1', patch: { name: 'Plinth', color: '#DC2626', h: 300 } },
    actor: human,
  });
  const solid = host.state.solids?.[0];
  assert.equal(solid?.name, 'Plinth');
  assert.equal(solid?.color, '#dc2626');
  if (solid?.kind === 'box') assert.equal(solid.h, 300);

  assert.throws(() =>
    host.execute({ command: 'cad.updateSolid', args: { id: 'solid-1', patch: { h: -5 } }, actor: human }),
  );
  assert.throws(() =>
    host.execute({ command: 'cad.updateSolid', args: { id: 'missing', patch: { name: 'x' } }, actor: human }),
  );

  host.undo(updated.id, human);
  assert.equal(host.state.solids?.[0].name, 'Box');
  assert.equal(host.state.solids?.[0].color, '#93c5fd');

  host.execute({ command: 'cad.removeSolid', args: { id: 'solid-1' }, actor: human });
  assert.deepEqual(host.state.solids, []);
});
