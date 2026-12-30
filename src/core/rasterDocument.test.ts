import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentHost } from './documentHost';
import {
  drawRasterDocument,
  initialRasterState,
  makeRasterOp,
  rasterCommands,
  type RasterContext2D,
  type RasterDocumentState,
} from './rasterDocument';

function newHost() {
  return new DocumentHost<RasterDocumentState>('raster-test', initialRasterState, rasterCommands);
}

const human = { id: 'u1', kind: 'human' as const };

test('raster.addOp and removeOp change the op list', () => {
  const host = newHost();
  host.execute({ command: 'raster.addOp', args: { op: makeRasterOp('rect', 'op-9', 3) }, actor: human });
  assert.equal(host.state.ops.length, 3);
  host.execute({ command: 'raster.removeOp', args: { id: 'op-9' }, actor: human });
  assert.equal(host.state.ops.length, 2);
  assert.throws(() =>
    host.execute({ command: 'raster.addOp', args: { op: makeRasterOp('rect', 'op-1', 0) }, actor: human }),
  );
});

test('raster.updateOp rejects non-positive sizes and accepts colour edits', () => {
  const host = newHost();
  host.execute({
    command: 'raster.updateOp',
    args: { id: 'op-1', patch: { color: '#000000' } },
    actor: human,
  });
  assert.equal(host.state.ops[0].color, '#000000');
  assert.throws(() =>
    host.execute({ command: 'raster.updateOp', args: { id: 'op-1', patch: { w: 0 } }, actor: human }),
  );
});

test('drawRasterDocument fills the background then draws each op', () => {
  const calls: string[] = [];
  const ctx: RasterContext2D = {
    fillStyle: '',
    fillRect(x, y, w, h) {
      calls.push(`rect:${this.fillStyle}:${x},${y},${w},${h}`);
    },
    beginPath() {
      calls.push('begin');
    },
    ellipse() {
      calls.push('ellipse');
    },
    fill() {
      calls.push(`fill:${this.fillStyle}`);
    },
  };
  drawRasterDocument(initialRasterState, ctx);
  assert.equal(calls[0], `rect:${initialRasterState.background}:0,0,640,480`);
  assert.ok(calls.includes('ellipse'));
  assert.ok(calls.includes('fill:#1d4ed8'));
  assert.ok(calls.some((call) => call.startsWith('rect:#38bdf8')));
});

test('raster undo restores the previous background', () => {
  const host = newHost();
  const entry = host.execute({
    command: 'raster.setBackground',
    args: { color: '#ffffff' },
    actor: human,
  });
  host.undo(entry.id, human);
  assert.equal(host.state.background, initialRasterState.background);
});
