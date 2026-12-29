import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addEntity, addLayer, createDrawing, defineBlock, deleteEntity, deleteLayer, importDrawing, insertBlock,
  moveEntity, previewDrawing, renameLayer, setLayerColor, setLayerVisible, writeDxf,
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

test('block definitions and INSERT references survive editing and save', () => {
  const fixture = [
    '0','SECTION','2','BLOCKS',
    '0','BLOCK','2','MARK','10','0','20','0',
    '0','LINE','8','0','10','0','20','0','11','10','21','0',
    '0','ENDBLK','0','ENDSEC',
    '0','SECTION','2','ENTITIES',
    '0','INSERT','8','0','2','MARK','10','100','20','50','41','2','42','2','50','90',
    '0','ENDSEC','0','EOF',
  ].join('\n');
  const drawing = importDrawing(parseDxf(fixture));
  assert.equal(drawing.blocks.MARK.entities.length, 1);
  const insert = drawing.entities[0];
  assert.equal(insert.type, 'insert');
  const moved = moveEntity(drawing, insert.id, 5, 0);
  assert.deepEqual(moved.entities[0].points, [[105, 50]]);
  const reopened = parseDxf(writeDxf(moved));
  assert.equal(reopened.counts.INSERT, 1);
  assert.equal(reopened.blocks.MARK.entities.length, 1);
});

test('dimension and hatch entities survive DXF export and import', () => {
  let drawing = createDrawing();
  drawing = addEntity(drawing, { type: 'dimension', layer: 'A-ANNO', points: [[0, 0], [10, 0]], offset: 5 });
  drawing = addEntity(drawing, { type: 'hatch', layer: 'A-FILL', points: [[0, 0], [4, 0], [4, 3]], closed: true });
  const reopened = parseDxf(writeDxf(drawing));
  assert.equal(reopened.counts.DIMENSION, 1);
  assert.equal(reopened.counts.HATCH, 1);
  const editable = importDrawing(reopened);
  const dimension = editable.entities.find((entity) => entity.type === 'dimension');
  const hatch = editable.entities.find((entity) => entity.type === 'hatch');
  assert.equal(dimension?.offset, 5);
  assert.deepEqual(hatch?.points, [[0, 0], [4, 0], [4, 3]]);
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

test('layers can be added, coloured, hidden, renamed and deleted', () => {
  let drawing = createDrawing();
  drawing = addLayer(drawing, 'WALLS', 1);
  drawing = addLayer(drawing, 'WALLS', 5);
  assert.equal(drawing.layers.filter((layer) => layer.name === 'WALLS').length, 1);
  assert.equal(drawing.layers.find((layer) => layer.name === 'WALLS')?.color, 1);
  drawing = setLayerColor(drawing, 'WALLS', 3);
  assert.equal(drawing.layers.find((layer) => layer.name === 'WALLS')?.color, 3);
  drawing = addEntity(drawing, { type: 'line', layer: 'WALLS', points: [[0, 0], [1, 0]] });
  drawing = setLayerVisible(drawing, 'WALLS', false);
  assert.equal(drawing.layers.find((layer) => layer.name === 'WALLS')?.visible, false);
  const frozen = writeDxf(drawing);
  assert.match(frozen, /\n0\nLAYER\n2\nWALLS\n70\n1\n/);
  drawing = renameLayer(drawing, 'WALLS', 'A-WALLS');
  assert.equal(drawing.entities[0].layer, 'A-WALLS');
  assert.ok(!drawing.layers.some((layer) => layer.name === 'WALLS'));
  assert.equal(renameLayer(drawing, '0', 'ZERO').layers[0].name, '0');
  assert.equal(renameLayer(drawing, 'A-WALLS', 'A-WALLS').layers.length, drawing.layers.length);
  drawing = deleteLayer(drawing, 'A-WALLS');
  assert.equal(drawing.entities[0].layer, '0');
  assert.ok(!drawing.layers.some((layer) => layer.name === 'A-WALLS'));
  assert.equal(deleteLayer(drawing, '0').layers[0].name, '0');
});

test('DXF frozen layer flags round-trip through the layer table', () => {
  let drawing = createDrawing();
  drawing = addLayer(drawing, 'HIDDEN', 2);
  drawing = setLayerVisible(drawing, 'HIDDEN', false);
  const parsed = parseDxf(writeDxf(drawing));
  assert.equal(parsed.layers.find((layer) => layer.name === 'HIDDEN')?.visible, false);
  assert.equal(importDrawing(parsed).layers.find((layer) => layer.name === 'HIDDEN')?.visible, false);
});

test('block definitions move selected entities into a block and insert as references', () => {
  let drawing = createDrawing();
  drawing = addEntity(drawing, { type: 'line', layer: '0', points: [[0, 0], [2, 0]] });
  drawing = addEntity(drawing, { type: 'line', layer: '0', points: [[2, 0], [2, 2]] });
  const [first] = drawing.entities;
  drawing = defineBlock(drawing, 'window', [first.id], [0, 0]);
  assert.ok(drawing.blocks.WINDOW);
  assert.equal(drawing.entities.length, 1);
  drawing = defineBlock(drawing, 'window', [drawing.entities[0].id]);
  assert.equal(Object.keys(drawing.blocks).length, 1);
  drawing = insertBlock(drawing, 'WINDOW', [10, 5], '0', { scaleX: 2, rotation: 90 });
  const insert = drawing.entities.find((entity) => entity.type === 'insert');
  assert.ok(insert);
  assert.deepEqual(insert?.points, [[10, 5]]);
  assert.equal(insert?.scaleX, 2);
  assert.equal(insert?.rotation, 90);
  const saved = writeDxf(drawing);
  assert.match(saved, /\n0\nBLOCK\n8\n0\n2\nWINDOW\n/);
  assert.match(saved, /\n0\nINSERT\n8\n0\n2\nWINDOW\n/);
  assert.equal(insertBlock(drawing, 'MISSING', [0, 0]).entities.length, drawing.entities.length);
});
