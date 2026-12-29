import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCadCommand } from './cadParser';

test('parses LINE command with explicit coordinates', () => {
  const res = parseCadCommand('LINE 10,20 100,80', 'A-WALL', 2);
  assert.equal(res.kind, 'add');
  if (res.kind === 'add') {
    assert.equal(res.entity.type, 'line');
    assert.equal(res.entity.layer, 'A-WALL');
    assert.equal(res.entity.x1, 10);
    assert.equal(res.entity.y2, 80);
  }
});

test('parses CIRCLE command and rejects negative radius', () => {
  const ok = parseCadCommand('CIRCLE 200,150 40', 'S-COLS', 0);
  assert.equal(ok.kind, 'add');
  const bad = parseCadCommand('CIRCLE 200,150 -5', 'S-COLS', 0);
  assert.equal(bad.kind, 'error');
});

test('parses expanded POLYLINE, ARC, HATCH, DIM, OFFSET, and POLAR commands', () => {
  const pl = parseCadCommand('PLINE 10,10 100,10 100,80', 'A-WALL', 0);
  assert.equal(pl.kind, 'add');
  if (pl.kind === 'add') assert.equal(pl.entity.points?.length, 3);

  const arc = parseCadCommand('ARC 200,150 40', 'A-DOOR', 0);
  assert.equal(arc.kind, 'add');

  const hatch = parseCadCommand('HATCH 100,100 220,180', 'A-WALL', 0);
  assert.equal(hatch.kind, 'add');

  const dim = parseCadCommand('DIM 100,100 300,100', 'A-DIMS', 0);
  assert.equal(dim.kind, 'add');

  const off = parseCadCommand('OFFSET 20', 'A-WALL', 1);
  assert.equal(off.kind, 'modify');

  assert.equal(parseCadCommand('POLAR', '0', 0).kind, 'toggle');
  assert.equal(parseCadCommand('OSNAP', '0', 0).kind, 'toggle');
});

test('handles mode toggles and unknown commands cleanly', () => {
  assert.equal(parseCadCommand('ORTHO', '0', 0).kind, 'toggle');
  assert.equal(parseCadCommand('BOGUS', '0', 0).kind, 'error');
});
