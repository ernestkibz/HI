import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { exportAnnotatedPdf, normaliseInkPoints } from '../src/lib/pdf-annotate.ts';
import { readPdfDocument } from '../src/lib/pdf-engine.ts';

function asBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

async function samplePdf(): Promise<string> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([420, 595]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText('Original page', { x: 40, y: 520, size: 12, font });
  return asBase64(await pdf.save());
}

test('flattens a highlight region and a page note into a new PDF', async () => {
  const source = await samplePdf();
  const output = await exportAnnotatedPdf(source, [
    {
      id: 'h1',
      file: 'sample.pdf',
      page: 1,
      note: 'Key sentence',
      created: 1,
      kind: 'highlight',
      color: '#ffe066',
      rect: { x: 0.1, y: 0.12, w: 0.5, h: 0.1 },
    },
    {
      id: 'n1',
      file: 'sample.pdf',
      page: 1,
      note: 'Follow up on this',
      created: 2,
    },
  ]);

  const model = await readPdfDocument(asBase64(output));
  assert.equal(model.pageCount, 1);
  assert.match(model.pages[0].text, /Original page/);
  assert.match(model.pages[0].text, /HI highlight/);
  assert.match(model.pages[0].text, /Key sentence/);
  assert.match(model.pages[0].text, /HI note/);
  assert.match(model.pages[0].text, /Follow up/);
  assert.ok(model.pages[0].graphics.shapes.length >= 1);
});

test('flattens a freehand ink stroke and clamps its points', async () => {
  const source = await samplePdf();
  const points = normaliseInkPoints([
    { x: 0.2, y: 0.3 },
    { x: 0.2, y: 0.3 },
    { x: 0.4, y: 0.5 },
    { x: 1.6, y: -0.4 },
  ]);
  assert.deepEqual(points, [
    { x: 0.2, y: 0.3 },
    { x: 0.4, y: 0.5 },
    { x: 1, y: 0 },
  ]);
  const output = await exportAnnotatedPdf(source, [
    {
      id: 'i1',
      file: 'sample.pdf',
      page: 1,
      note: 'Circle around the figure',
      created: 3,
      kind: 'ink',
      color: '#d43a3a',
      width: 2,
      points,
    },
  ]);
  const model = await readPdfDocument(asBase64(output));
  assert.match(model.pages[0].text, /HI ink/);
  assert.match(model.pages[0].text, /Circle around the figure/);
  assert.ok(model.pages[0].graphics.shapes.length >= 2);
});

test('skips annotations for pages that do not exist and empty notes', async () => {
  const source = await samplePdf();
  const output = await exportAnnotatedPdf(source, [
    { id: 'x', file: 'sample.pdf', page: 9, note: 'Missing page', created: 1 },
    { id: 'y', file: 'sample.pdf', page: 1, note: '   ', created: 2 },
  ]);

  const model = await readPdfDocument(asBase64(output));
  assert.equal(model.pageCount, 1);
  assert.doesNotMatch(model.pages[0].text, /Missing page/);
  assert.doesNotMatch(model.pages[0].text, /HI note/);
});
