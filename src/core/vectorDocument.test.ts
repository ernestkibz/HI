import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentHost } from './documentHost';
import {
  initialVectorState,
  makeShape,
  vectorCommands,
  vectorToSvg,
  type VectorDocumentState,
} from './vectorDocument';

function newHost() {
  return new DocumentHost<VectorDocumentState>('vector-test', initialVectorState, vectorCommands);
}

const human = { id: 'u1', kind: 'human' as const };

test('vector.addShape and removeShape change the shape list', () => {
  const host = newHost();
  host.execute({
    command: 'vector.addShape',
    args: { shape: makeShape('ellipse', 'shape-3', 2) },
    actor: human,
  });
  assert.equal(host.state.shapes.length, 3);
  host.execute({ command: 'vector.removeShape', args: { id: 'shape-3' }, actor: human });
  assert.equal(host.state.shapes.length, 2);
  assert.throws(() =>
    host.execute({ command: 'vector.addShape', args: { shape: makeShape('rect', 'shape-1', 0) }, actor: human }),
  );
});

test('vector.updateShape patches fields and rejects negative sizes', () => {
  const host = newHost();
  host.execute({
    command: 'vector.updateShape',
    args: { id: 'shape-1', patch: { x: 300, fill: '#ff0000' } },
    actor: human,
  });
  assert.equal(host.state.shapes[0].x, 300);
  assert.equal(host.state.shapes[0].fill, '#ff0000');
  assert.throws(() =>
    host.execute({
      command: 'vector.updateShape',
      args: { id: 'shape-1', patch: { w: -5 } },
      actor: human,
    }),
  );
});

test('vectorToSvg renders each shape kind and escapes text', () => {
  const state: VectorDocumentState = {
    ...initialVectorState,
    shapes: [
      { id: 'r', kind: 'rect', x: 0, y: 0, w: 10, h: 10, fill: 'none', stroke: '#000', strokeWidth: 1 },
      { id: 'e', kind: 'ellipse', x: 0, y: 0, w: 10, h: 10, fill: 'none', stroke: '#000', strokeWidth: 1 },
      { id: 'l', kind: 'line', x: 0, y: 0, w: 10, h: 10, fill: 'none', stroke: '#000', strokeWidth: 1 },
      { id: 't', kind: 'text', x: 0, y: 0, w: 10, h: 10, fill: '#000', stroke: 'none', strokeWidth: 0, text: 'a<b' },
    ],
  };
  const svg = vectorToSvg(state);
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="800" height="600"/);
  assert.match(svg, /<rect /);
  assert.match(svg, /<ellipse /);
  assert.match(svg, /<line /);
  assert.match(svg, /&lt;b/);
  assert.match(svg, /<\/svg>$/);
});
