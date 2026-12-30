import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PptxReadError, parseSlideShapes, readPptx } from './pptxReader';
import { slidesToPptx } from './pptxWriter';
import type { SlidesDocumentState } from './slidesDocument';

const deck: SlidesDocumentState = {
  title: 'Deck',
  slides: [
    { id: 's1', title: 'Welcome', body: 'First point\nSecond point' },
    { id: 's2', title: 'Summary', body: '' },
  ],
};

test('a Hi Slides deck survives a PPTX export and import round trip', () => {
  const imported = readPptx(slidesToPptx(deck));
  assert.equal(imported.state.slides.length, 2);
  assert.deepEqual(
    imported.state.slides.map((slide) => ({ title: slide.title, body: slide.body })),
    [
      { title: 'Welcome', body: 'First point\nSecond point' },
      { title: 'Summary', body: '' },
    ],
  );
  assert.equal(imported.report.slides, 2);
});

test('shape parsing picks the title placeholder and paragraph breaks', () => {
  const xml =
    '<p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>' +
    '<p:txBody><a:p><a:r><a:t>Head </a:t></a:r><a:r><a:t>line</a:t></a:r></a:p></p:txBody></p:sp>' +
    '<p:sp><p:nvSpPr><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr>' +
    '<p:txBody><a:p><a:r><a:t>One</a:t></a:r></a:p><a:p><a:r><a:t>Two</a:t></a:r></a:p></p:txBody></p:sp>';
  assert.deepEqual(parseSlideShapes(xml), [
    { placeholder: 'title', text: 'Head line' },
    { placeholder: null, text: 'One\nTwo' },
  ]);
});

test('a real python-pptx deck imports slide order, titles, bodies and reports tables and pictures', () => {
  const bytes = new Uint8Array(readFileSync('test-fixtures/python-pptx-sample.pptx'));
  const imported = readPptx(bytes);

  assert.equal(imported.state.title, 'Quarterly Review');
  assert.equal(imported.state.slides.length, 4);
  assert.deepEqual(
    imported.state.slides.map((slide) => slide.title),
    ['Quarterly Review', 'Highlights', 'Metrics', 'Picture'],
  );
  assert.equal(imported.state.slides[0].body, 'Prepared by HI');
  assert.equal(imported.state.slides[1].body, 'Revenue grew 12%\nCosts stayed flat');
  assert.equal(imported.report.tables, 1);
  assert.equal(imported.report.images, 1);
});

test('a package that is not a PPTX is refused', () => {
  assert.throws(() => readPptx(new Uint8Array([1, 2, 3])), PptxReadError);
});
