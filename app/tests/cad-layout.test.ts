import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addLayout,
  addViewport,
  createLayout,
  fitViewportToBounds,
  formatScale,
  paperSize,
  parseLayouts,
  parseScale,
  plotWindowRect,
  removeLayout,
  removeViewport,
  renameLayout,
  updateLayout,
  updateViewport,
  serializeLayouts,
  viewportModelRect,
  viewportPaperRect,
  viewportShowsLayer,
} from '../src/lib/cad-layout.ts';
import { renderLayoutSvg } from '../src/lib/cad-layout-svg.ts';
import { addEntity, createDrawing } from '../src/lib/drawing.ts';
import { plotLayoutPdf } from '../src/lib/drawing-pdf.ts';
import { PDFDocument } from 'pdf-lib';

test('layouts can be created, renamed, updated and removed', () => {
  let layouts = [createLayout('Model sheet')];
  assert.equal(layouts[0].paper, 'A4');
  assert.equal(paperSize(layouts[0]).width, 297);
  layouts = addLayout(layouts);
  assert.equal(layouts.length, 2);
  assert.equal(layouts[1].name, 'Layout 2');
  layouts = renameLayout(layouts, layouts[1].id, '  Sheet B  ');
  assert.equal(layouts[1].name, 'Sheet B');
  layouts = updateLayout(layouts, layouts[1].id, { paper: 'A3', orientation: 'portrait' });
  assert.deepEqual(paperSize(layouts[1]), { width: 297, height: 420 });
  layouts = removeLayout(layouts, layouts[1].id);
  assert.equal(layouts.length, 1);
  assert.equal(removeLayout(layouts, layouts[0].id).length, 1);
});

test('viewports validate size and scale and expose a model rectangle', () => {
  let layout = createLayout();
  const base = { x: 10, y: 10, width: 150, height: 100, centerX: 0, centerY: 0, scale: 50, locked: false, layers: null };
  layout = addViewport(layout, base);
  assert.equal(layout.viewports.length, 1);
  assert.equal(addViewport(layout, { ...base, scale: 0 }).viewports.length, 1);
  assert.equal(addViewport(layout, { ...base, width: -1 }).viewports.length, 1);
  const rect = viewportModelRect(layout.viewports[0]);
  assert.deepEqual(rect, { minX: -3750, minY: -2500, maxX: 3750, maxY: 2500 });
  const scaled = updateViewport(layout, layout.viewports[0].id, { scale: 100, locked: true });
  assert.equal(scaled.viewports[0].scale, 100);
  assert.equal(scaled.viewports[0].locked, true);
  assert.equal(removeViewport(scaled, scaled.viewports[0].id).viewports.length, 0);
});

test('scale parsing and formatting round-trip', () => {
  assert.equal(formatScale(50), '1:50');
  assert.equal(parseScale('1:50'), 50);
  assert.equal(parseScale('2'), 2);
  assert.equal(parseScale('1:0'), null);
  assert.equal(parseScale('abc'), null);
});

test('fitting a viewport computes scale unless locked', () => {
  let layout = createLayout();
  layout = addViewport(layout, {
    x: 0, y: 0, width: 100, height: 100, centerX: 0, centerY: 0, scale: 1, locked: false, layers: null,
  });
  const fit = fitViewportToBounds(layout, layout.viewports[0].id, { minX: 0, minY: 0, maxX: 5000, maxY: 2000 });
  assert.equal(fit.viewports[0].centerX, 2500);
  assert.equal(fit.viewports[0].centerY, 1000);
  assert.equal(fit.viewports[0].scale, 50);
  const locked = updateViewport(layout, layout.viewports[0].id, { locked: true });
  const lockedFit = fitViewportToBounds(locked, locked.viewports[0].id, { minX: 0, minY: 0, maxX: 5000, maxY: 2000 });
  assert.equal(lockedFit.viewports[0].scale, 1);
});

test('viewport layer visibility overrides the global layer list', () => {
  const viewport = {
    ...createLayout().viewports, x: 0, y: 0, width: 10, height: 10, centerX: 0, centerY: 0, scale: 1, locked: false,
    layers: ['WALLS'],
  };
  assert.equal(viewportShowsLayer(viewport as never, 'WALLS'), true);
  assert.equal(viewportShowsLayer(viewport as never, 'NOTES'), false);
  const all = { ...(viewport as never as Record<string, unknown>), layers: null };
  assert.equal(viewportShowsLayer(all as never, 'NOTES'), true);
});

test('a layout plots a PDF page at its paper size', async () => {
  let drawing = createDrawing();
  drawing = addEntity(drawing, { type: 'line', layer: '0', points: [[0, 0], [5000, 0]] });
  let layout = createLayout('Sheet A');
  layout = addViewport(layout, {
    x: 20, y: 20, width: 200, height: 120, centerX: 2500, centerY: 0, scale: 50, locked: false, layers: null,
  });
  const bytes = await plotLayoutPdf(drawing, layout);
  assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), '%PDF-');
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 1);
  const page = pdf.getPage(0);
  assert.ok(Math.abs(page.getWidth() - 297 * (72 / 25.4)) < 0.01);
  assert.ok(Math.abs(page.getHeight() - 210 * (72 / 25.4)) < 0.01);
});

test('plot window intersects the viewport model rect and maps to paper', () => {
  let layout = createLayout();
  layout = addViewport(layout, {
    x: 20, y: 20, width: 200, height: 120, centerX: 0, centerY: 0, scale: 50, locked: false, layers: null,
  });
  const viewport = layout.viewports[0];
  assert.deepEqual(plotWindowRect(layout, viewport), viewportModelRect(viewport));

  layout = { ...layout, plotWindow: { minX: -1000, minY: -500, maxX: 1000, maxY: 500 } };
  assert.deepEqual(plotWindowRect(layout, viewport), { minX: -1000, minY: -500, maxX: 1000, maxY: 500 });
  const paper = viewportPaperRect(layout, viewport);
  assert.ok(paper);
  assert.equal(Math.round((paper.maxX - paper.minX) * 100) / 100, 40);
  assert.equal(Math.round((paper.maxY - paper.minY) * 100) / 100, 20);

  layout = { ...layout, plotWindow: { minX: 9000, minY: 9000, maxX: 9500, maxY: 9500 } };
  assert.equal(plotWindowRect(layout, viewport), null);
  assert.equal(viewportPaperRect(layout, viewport), null);
});

test('layouts persist to JSON and restore with validation', () => {
  let layout = createLayout('Sheet A');
  layout = addViewport(layout, {
    x: 20, y: 20, width: 200, height: 120, centerX: 2500, centerY: 0, scale: 50,
    locked: true, layers: ['WALLS'],
  });
  layout = { ...layout, paper: 'A3', orientation: 'portrait', plotGreyscale: true, plotWindow: { minX: 0, minY: -500, maxX: 5000, maxY: 500 } };
  const text = serializeLayouts([layout]);
  const restored = parseLayouts(text);
  assert.equal(restored.length, 1);
  assert.equal(restored[0].name, 'Sheet A');
  assert.equal(restored[0].paper, 'A3');
  assert.equal(restored[0].orientation, 'portrait');
  assert.equal(restored[0].plotGreyscale, true);
  assert.deepEqual(restored[0].plotWindow, { minX: 0, minY: -500, maxX: 5000, maxY: 500 });
  assert.equal(restored[0].viewports.length, 1);
  assert.deepEqual(restored[0].viewports[0].layers, ['WALLS']);
  assert.equal(restored[0].viewports[0].locked, true);
  assert.equal(restored[0].viewports[0].scale, 50);

  assert.deepEqual(parseLayouts('not json'), []);
  assert.deepEqual(parseLayouts('{"layouts": "nope"}'), []);
  const sanitized = parseLayouts(JSON.stringify({
    layouts: [{ paper: 'B9', orientation: 'sideways', viewports: [{ width: -5, scale: 0, layers: 'x' }] }],
  }));
  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].paper, 'A4');
  assert.equal(sanitized[0].orientation, 'landscape');
  assert.equal(sanitized[0].viewports[0].width, 1);
  assert.equal(sanitized[0].viewports[0].scale, 0.001);
  assert.equal(sanitized[0].viewports[0].layers, null);
});

test('paper-space SVG embeds each viewport at its scale and honors layer overrides', () => {
  let drawing = createDrawing();
  drawing = addEntity(drawing, { type: 'line', layer: '0', points: [[0, 0], [5000, 0]] });
  let layout = createLayout('Sheet A');
  layout = addViewport(layout, {
    x: 20, y: 20, width: 200, height: 120, centerX: 2500, centerY: 0, scale: 50, locked: false, layers: null,
  });
  const svg = renderLayoutSvg(drawing, layout);
  assert.match(svg, /^<svg /);
  assert.match(svg, /viewBox="0 0 297 210"/);
  assert.match(svg, /HI layout - Sheet A/);
  assert.match(svg, /<svg x="20\.000" y="70\.000" width="200\.000" height="120\.000"/);
  assert.match(svg, /stroke="#94a3b8"/);

  layout = updateViewport(layout, layout.viewports[0].id, { layers: ['NOTES'] });
  const filtered = renderLayoutSvg(drawing, layout);
  assert.match(filtered, /<svg x="20\.000"/);
  assert.doesNotMatch(filtered, /#000000/);

  layout = { ...layout, viewports: [], plotWindow: { minX: -1000, minY: -500, maxX: 1000, maxY: 500 } };
  const empty = renderLayoutSvg(drawing, layout);
  assert.match(empty, /<rect x="0" y="0" width="297" height="210"/);
});
