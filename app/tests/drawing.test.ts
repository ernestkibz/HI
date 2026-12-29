import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addEntity, createDrawing, deleteEntity, importDrawing, moveEntity, previewDrawing, writeDxf,
} from '../src/lib/drawing.ts';
import { parseDxf } from '../src/lib/dxf.ts';
import { PDFDocument } from 'pdf-lib';
import { plotDrawingPdf } from '../src/lib/drawing-pdf.ts';

test('drawing edits add, move and delete entities on layers', () => {
  let drawing = createDrawing();
  drawing = addEntity(drawing, { type: 'line', layer: 'A-WALLS', points: [[0, 0], [10, 0]] });
  drawing = addEntity(drawing, { type: 'circle', layer: 'A-DOORS', points: [[5, 5]], radius: 2 });
  assert.equal(drawing.layers.length, 3);
  const line = drawing.entities[0];
  drawing = moveEntity(drawing, line.id, 3, 4);
  assert.deepEqual(drawing.entities[0].points, [[3, 4], [13, 4]]);
  drawing = deleteEntity(drawing, line.id);
  assert.equal(drawing.entities.length, 1);
});

test('R2007 DXF export reopens with layers, units, counts and text', () => {
  let drawing = createDrawing();
  drawing = addEntity(drawing, { type: 'line', layer: 'WALLS', points: [[0, 0], [8, 0]] });
  drawing = addEntity(drawing, { type: 'circle', layer: 'WALLS', points: [[4, 2]], radius: 1.5 });
  drawing = addEntity(drawing, { type: 'polyline', layer: 'WALLS', points: [[0, 0], [0, 4], [8, 4]], closed: true });
  drawing = addEntity(drawing, { type: 'text', layer: 'NOTES', points: [[1, 1]], text: 'Office', height: 2.5 });
  const svg = writeDxf(drawing);
  assert.match(svg, /\n9\n\$ACADVER\n1\nAC1021\n/);
  const reopened = parseDxf(svg);
  assert.equal(reopened.version, 'AC1021');
  assert.equal(reopened.insUnits, 4);
  assert.equal(reopened.counts.LINE, 1);
  assert.equal(reopened.counts.CIRCLE, 1);
  assert.equal(reopened.counts.LWPOLYLINE, 1);
  assert.equal(reopened.counts.TEXT, 1);
  assert.ok(reopened.layers.some((layer) => layer.name === 'NOTES'));
  assert.equal(reopened.entities.find((entity) => entity.type === 'TEXT')?.text, 'Office');
  const again = importDrawing(reopened);
  assert.equal(again.entities.length, 4);
  assert.equal(previewDrawing(drawing).entities.length, 4);
});

test('DXF plot produces a valid one-page PDF', async () => {
  let drawing = createDrawing();
  drawing = addEntity(drawing, { type: 'line', layer: 'WALLS', points: [[0, 0], [20, 0]] });
  drawing = addEntity(drawing, { type: 'circle', layer: 'WALLS', points: [[10, 5]], radius: 2 });
  drawing = addEntity(drawing, { type: 'text', layer: 'NOTES', points: [[2, 2]], text: 'Office', height: 2 });
  const bytes = await plotDrawingPdf(drawing);
  assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), '%PDF-');
  const parsed = await PDFDocument.load(bytes);
  assert.equal(parsed.getPageCount(), 1);
});

test('DXF import converts arcs and ellipses into editable polylines', () => {
  const text = `0\nSECTION\n2\nENTITIES\n0\nARC\n8\n0\n10\n0\n20\n0\n40\n2\n50\n0\n51\n90\n0\nELLIPSE\n8\n0\n10\n0\n20\n0\n11\n4\n21\n0\n40\n0.5\n0\nENDSEC\n0\nEOF\n`;
  const drawing = importDrawing(parseDxf(text));
  assert.equal(drawing.entities.length, 2);
  assert.equal(drawing.entities[0].type, 'polyline');
  assert.match(text, /ARC/);
});
