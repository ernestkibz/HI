import assert from 'node:assert/strict';
import test from 'node:test';
import {
  booleanRectangles,
  deleteNode,
  documentToSvg,
  insertNode,
  makeNodeCusp,
  pathD,
  reversePath,
  svgToDocument,
  vectorBounds,
  type VectorDocument,
  type VectorPath,
  type VectorRect,
} from '../src/lib/vector.ts';

function style() {
  return { fill: '#4f8cff', stroke: '#1b2540', strokeWidth: 1, opacity: 1 };
}

test('path serialisation uses cubic segments for handles and closes the outline', () => {
  const path: VectorPath = {
    id: 'curve',
    kind: 'path',
    closed: true,
    ...style(),
    nodes: [
      { x: 0, y: 0, inX: 0, inY: 0, outX: 10, outY: 20 },
      { x: 40, y: 40, inX: 20, inY: 30, outX: 40, outY: 40 },
      { x: 80, y: 0, inX: 80, inY: 0, outX: 80, outY: 0 },
    ],
  };
  const d = pathD(path);
  assert.match(d, /^M 0 0/);
  assert.match(d, /C 10 20/);
  assert.match(d, /Z$/);
});

test('insertNode splits a curve without changing its endpoints', () => {
  const source: VectorPath = {
    id: 'curve',
    kind: 'path',
    closed: false,
    ...style(),
    nodes: [
      { x: 0, y: 0, inX: 0, inY: 0, outX: 20, outY: 40 },
      { x: 80, y: 0, inX: 60, inY: 40, outX: 80, outY: 0 },
    ],
  };
  const split = insertNode(source, 0, 0.5);
  assert.equal(split.nodes.length, 3);
  assert.deepEqual([split.nodes[0].x, split.nodes[0].y], [0, 0]);
  assert.deepEqual([split.nodes[2].x, split.nodes[2].y], [80, 0]);
  assert.ok(split.nodes[1].x > 0 && split.nodes[1].x < 80);
});

test('node deletion, cusp conversion and reversal maintain a valid path', () => {
  const source: VectorPath = {
    id: 'curve',
    kind: 'path',
    closed: false,
    ...style(),
    nodes: [
      { x: 0, y: 0, inX: 0, inY: 0, outX: 10, outY: 10 },
      { x: 30, y: 20, inX: 20, inY: 20, outX: 40, outY: 20 },
      { x: 60, y: 0, inX: 50, inY: 10, outX: 60, outY: 0 },
    ],
  };
  assert.equal(deleteNode(source, 0).nodes.length, 2);
  const cusp = makeNodeCusp(source, 1);
  assert.equal(cusp.nodes[1].outX, cusp.nodes[1].x);
  const reversed = reversePath(source);
  assert.equal(reversed.nodes[0].x, 60);
  assert.equal(reversed.nodes[0].outX, source.nodes[2].inX);
});

test('rectangle booleans produce the expected areas and one compound object', () => {
  const first: VectorRect = { id: 'a', kind: 'rect', x: 0, y: 0, width: 10, height: 10, radius: 0, ...style() };
  const second: VectorRect = { id: 'b', kind: 'rect', x: 5, y: 5, width: 10, height: 10, radius: 0, ...style() };
  const area = (result: ReturnType<typeof booleanRectangles>) =>
    result?.rects.reduce((total, rect) => total + rect.width * rect.height, 0) ?? 0;
  assert.equal(area(booleanRectangles(first, second, 'union')), 175);
  assert.equal(area(booleanRectangles(first, second, 'intersection')), 25);
  assert.equal(area(booleanRectangles(first, second, 'difference')), 75);
  assert.equal(area(booleanRectangles(first, second, 'exclusion')), 150);
  assert.equal(booleanRectangles(first, second, 'intersection')?.kind, 'compound');
});

test('SVG export and import round-trip the HI-supported elements', () => {
  const document: VectorDocument = {
    width: 400,
    height: 300,
    objects: [
      { id: 'r', kind: 'rect', x: 10, y: 20, width: 80, height: 40, radius: 3, ...style() },
      { id: 'e', kind: 'ellipse', x: 100, y: 30, width: 50, height: 30, ...style() },
      { id: 't', kind: 'text', x: 20, y: 100, text: 'HI <Design>', fontSize: 24, fontFamily: 'sans-serif', fontWeight: 700, letterSpacing: 0, ...style() },
      {
        id: 'p',
        kind: 'path',
        closed: false,
        ...style(),
        nodes: [
          { x: 5, y: 5, inX: 5, inY: 5, outX: 20, outY: 40 },
          { x: 80, y: 60, inX: 60, inY: 80, outX: 80, outY: 60 },
        ],
      },
    ],
  };
  const imported = svgToDocument(documentToSvg(document));
  assert.equal(imported.width, 400);
  assert.equal(imported.height, 300);
  assert.deepEqual(imported.objects.map((object) => object.kind), ['rect', 'ellipse', 'text', 'path']);
  const text = imported.objects[2];
  assert.equal(text.kind === 'text' ? text.text : '', 'HI <Design>');
  const path = imported.objects[3];
  assert.equal(path.kind === 'path' ? path.nodes.length : 0, 2);
  assert.equal(path.kind === 'path' ? path.nodes[0].outX : 0, 20);
});

test('bounds cover Bezier handles and compound contours', () => {
  const path: VectorPath = {
    id: 'curve',
    kind: 'path',
    closed: false,
    ...style(),
    nodes: [
      { x: 10, y: 10, inX: 10, inY: 10, outX: 30, outY: 10 },
      { x: 40, y: 20, inX: 60, inY: 20, outX: 40, outY: 20 },
    ],
  };
  const bounds = vectorBounds(path);
  assert.equal(bounds.x, 0);
  assert.ok(bounds.width >= 60);
});

test('linear gradients round-trip through SVG export and import', () => {
  const document: VectorDocument = {
    width: 200,
    height: 100,
    objects: [
      {
        id: 'grad-rect',
        kind: 'rect',
        x: 0,
        y: 0,
        width: 100,
        height: 50,
        radius: 0,
        ...style(),
        gradient: { from: '#ff0000', to: '#0000ff', angle: 90 },
      },
    ],
  };
  const svg = documentToSvg(document);
  assert.match(svg, /<linearGradient id="hi-gradient-grad-rect"/);
  assert.match(svg, /fill="url\(#hi-gradient-grad-rect\)"/);
  assert.match(svg, /stop-color="#ff0000"/);
  assert.match(svg, /stop-color="#0000ff"/);
  const back = svgToDocument(svg);
  assert.deepEqual(back.objects[0].gradient, { from: '#ff0000', to: '#0000ff', angle: 90 });
  assert.equal(back.objects[0].fill, '#ff0000');
});
