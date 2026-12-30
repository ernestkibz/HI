import test from 'node:test';
import assert from 'node:assert/strict';
import { initialCadState, type CadDocumentState } from './cadDocument';
import { parseDxf, writeDxf } from './dxfCodec';

test('writeDxf produces a minimal AC1009 ENTITIES section', () => {
  const text = writeDxf(initialCadState);
  assert.match(text, /SECTION\n2\nHEADER/);
  assert.match(text, /\$ACADVER\n1\nAC1009/);
  assert.match(text, /SECTION\n2\nENTITIES/);
  assert.match(text, /\n0\nLINE\n/);
  assert.match(text, /\n0\nCIRCLE\n/);
  assert.match(text, /\n0\nARC\n/);
  assert.match(text, /\n0\nENDSEC\n/);
  assert.match(text, /0\nEOF\n$/);
});

test('writeDxf then parseDxf round-trips all supported entities', () => {
  const state: CadDocumentState = {
    ...initialCadState,
    entities: [
      ...initialCadState.entities,
      {
        id: 'ent-5',
        layer: 'walls',
        kind: 'polyline',
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 100, y: 100 },
        ],
      },
    ],
  };
  const result = parseDxf(writeDxf(state));
  assert.equal(result.skipped.length, 0);
  assert.equal(result.entities.length, state.entities.length);
  const line = result.entities.find((entity) => entity.kind === 'line');
  assert.ok(line?.kind === 'line' && line.start.x === 0 && line.end.x === 4000);
  const circle = result.entities.find((entity) => entity.kind === 'circle');
  assert.ok(circle?.kind === 'circle' && circle.radius === 600);
  const arc = result.entities.find((entity) => entity.kind === 'arc');
  assert.ok(arc?.kind === 'arc' && arc.startAngle === 30 && arc.endAngle === 200);
  const polyline = result.entities.find((entity) => entity.kind === 'polyline');
  assert.ok(polyline?.kind === 'polyline' && polyline.closed && polyline.points.length === 3);
  assert.equal(polyline?.layer, 'walls');
});

test('parseDxf reports unsupported entities instead of throwing', () => {
  const text = ['0', 'SECTION', '2', 'ENTITIES', '0', 'TEXT', '8', '0', '1', 'hello', '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
  const result = parseDxf(text);
  assert.equal(result.entities.length, 0);
  assert.deepEqual(result.skipped, ['TEXT']);
});

test('parseDxf copes with CRLF line endings and malformed coordinates', () => {
  const text = [
    '0',
    'SECTION',
    '2',
    'ENTITIES',
    '0',
    'LINE',
    '8',
    '0',
    '10',
    'abc',
    '20',
    '0',
    '11',
    '1',
    '21',
    '1',
    '0',
    'ENDSEC',
    '0',
    'EOF',
    '',
  ].join('\r\n');
  const result = parseDxf(text);
  assert.equal(result.entities.length, 0);
  assert.equal(result.skipped.length, 1);
});
