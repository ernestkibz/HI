import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, PDFString, StandardFonts, rgb } from 'pdf-lib';
import { readPdfDocument, searchPdfDocument, tokenisePdfContent } from '../src/lib/pdf-engine.ts';

function asBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

async function samplePdf(): Promise<string> {
  const pdf = await PDFDocument.create();
  pdf.setTitle('HI PDF Title');
  pdf.setAuthor('HI Team');
  pdf.setSubject('Document model test');
  pdf.setKeywords(['office', 'pdf']);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([420, 595]);
  page.drawText('Quarterly report', { x: 40, y: 520, size: 16, font });
  page.drawText('Revenue grows in the third quarter', { x: 40, y: 480, size: 12, font });
  const appendix = pdf.addPage([420, 595]);
  appendix.drawText('Appendix material', { x: 40, y: 520, size: 14, font });
  return asBase64(await pdf.save());
}

test('reads PDF metadata and page geometry', async () => {
  const model = await readPdfDocument(await samplePdf());
  assert.equal(model.pageCount, 2);
  assert.equal(model.title, 'HI PDF Title');
  assert.equal(model.author, 'HI Team');
  assert.equal(model.subject, 'Document model test');
  assert.equal(model.pages[0].width, 420);
  assert.equal(model.pages[0].height, 595);
  assert.equal(model.pages[1].index, 2);
  assert.deepEqual(
    model.pages.map((page) => page.label),
    ['1', '2'],
  );
});

test('reads a page-label number tree with styles and prefixes', async () => {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 8; i += 1) pdf.addPage([300, 400]);
  pdf.catalog.set(
    PDFName.of('PageLabels'),
    pdf.context.obj({
      Nums: [
        0,
        pdf.context.obj({ S: PDFName.of('r') }),
        2,
        pdf.context.obj({ S: PDFName.of('R'), St: 4 }),
        4,
        pdf.context.obj({ S: PDFName.of('A'), P: PDFString.of('A-') }),
        5,
        pdf.context.obj({ S: PDFName.of('a'), St: 27 }),
        6,
        pdf.context.obj({ S: PDFName.of('D'), St: 10, P: PDFString.of('App-') }),
      ],
    }),
  );
  const model = await readPdfDocument(asBase64(await pdf.save()));
  assert.deepEqual(
    model.pages.map((page) => page.label),
    ['i', 'ii', 'IV', 'V', 'A-A', 'aa', 'App-10', 'App-11'],
  );
});

test('extracts the text layer of each page', async () => {
  const model = await readPdfDocument(await samplePdf());
  assert.match(model.pages[0].text, /Quarterly report/);
  assert.match(model.pages[0].text, /Revenue grows in the third quarter/);
  assert.match(model.pages[1].text, /Appendix material/);
  assert.equal(model.pages[0].hasText, true);
  assert.equal(model.pages[1].hasText, true);
});

test('searches extracted text with page hits and snippets', async () => {
  const model = await readPdfDocument(await samplePdf());
  const hits = searchPdfDocument(model.pages, 'REVENUE');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].page, 1);
  assert.equal(hits[0].count, 1);
  assert.match(hits[0].snippets[0], /Revenue grows/);
  assert.deepEqual(searchPdfDocument(model.pages, '   '), []);
  assert.deepEqual(searchPdfDocument(model.pages, 'not-present'), []);
});

test('supports case-sensitive and whole-word PDF search', async () => {
  const model = await readPdfDocument(await samplePdf());
  assert.equal(searchPdfDocument(model.pages, 'REVENUE', { caseSensitive: true }).length, 0);
  assert.equal(searchPdfDocument(model.pages, 'Revenue', { caseSensitive: true }).length, 1);
  assert.equal(searchPdfDocument(model.pages, 'Rev', { wholeWord: true }).length, 0);
  assert.equal(searchPdfDocument(model.pages, 'Rev').length, 1);
  assert.equal(searchPdfDocument(model.pages, 'Revenue', { wholeWord: true }).length, 1);
  const hits = searchPdfDocument(model.pages, 'quarter');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].count, 2);
  assert.equal(hits[0].starts.length, 2);
});

test('tokenises content-stream arrays, escapes and operators', () => {
  const tokens = tokenisePdfContent('BT /F1 12 Tf 40 100 Td [(Hel) 120 (lo \\(pdf\\))] TJ 0 -12 Td (next) Tj ET');
  const operators = tokens.filter((token) => token.type === 'operator').map((token) => token.type === 'operator' && token.value);
  assert.deepEqual(operators, ['BT', 'Tf', 'Td', 'TJ', 'Td', 'Tj', 'ET']);
  const array = tokens.find((token) => token.type === 'array');
  assert.ok(array && array.type === 'array');
  if (array && array.type === 'array') {
    const strings = array.items.filter((item) => item.type === 'string');
    assert.equal(strings.length, 2);
    const text = strings
      .map((item) => (item.type === 'string' ? Buffer.from(item.bytes).toString('latin1') : ''))
      .join('');
    assert.equal(text, 'Hello (pdf)');
    const gap = array.items.find((item) => item.type === 'number');
    assert.ok(gap && gap.type === 'number' && gap.value === 120);
  }
});

test('extracts visual paths and positioned text for page rendering', async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([420, 595]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawRectangle({ x: 30, y: 500, width: 100, height: 40, color: rgb(0.2, 0.4, 0.6) });
  page.drawLine({ start: { x: 30, y: 470 }, end: { x: 130, y: 470 }, thickness: 2, color: rgb(1, 0, 0) });
  page.drawText('Visual page', { x: 40, y: 440, size: 14, font });
  const model = await readPdfDocument(asBase64(await pdf.save()));
  const graphics = model.pages[0].graphics;
  assert.ok(graphics.shapes.length >= 2);
  const filled = graphics.shapes.find((shape) => shape.fill);
  assert.ok(filled);
  assert.match(filled.d, /M/);
  assert.match(filled.d, /Z/);
  const text = graphics.texts.find((item) => item.text.includes('Visual page'));
  assert.ok(text);
  assert.equal(Math.round(text.x), 40);
  assert.equal(Math.round(text.y), 440);
  assert.equal(Math.round(text.size), 14);
});
