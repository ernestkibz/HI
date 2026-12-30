import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DocxReadError, parseDocxBody, parseDocxContent, readDocx, writerStyleFromDocx } from './docxReader';
import { writerToDocx } from './docxWriter';
import type { WriterDocumentState } from './writerDocument';

const state: WriterDocumentState = {
  title: 'Quarterly report',
  blocks: [
    { id: 'a', style: 'title', text: 'Quarterly report' },
    { id: 'b', style: 'h1', text: 'Revenue' },
    { id: 'c', style: 'normal', text: 'First line\nsecond line' },
    { id: 'd', style: 'quote', text: 'A quoted <line> & more' },
    { id: 'e', style: 'subtitle', text: '' },
  ],
};

test('a Hi Writer document survives a DOCX export and import round trip', () => {
  const imported = readDocx(writerToDocx(state));

  assert.equal(imported.state.title, 'Quarterly report');
  assert.deepEqual(
    imported.state.blocks.map((block) => ({ style: block.style, text: block.text })),
    state.blocks.map((block) => ({ style: block.style, text: block.text })),
  );
  assert.equal(imported.report.paragraphs, 5);
  assert.equal(imported.report.images, 0);
});

test('Word paragraph styles map onto Hi Writer styles', () => {
  assert.equal(writerStyleFromDocx('Title'), 'title');
  assert.equal(writerStyleFromDocx('Heading 1'), 'h1');
  assert.equal(writerStyleFromDocx('Heading2'), 'h2');
  assert.equal(writerStyleFromDocx('heading_3'), 'h3');
  assert.equal(writerStyleFromDocx('Heading4'), 'h3');
  assert.equal(writerStyleFromDocx('Quote'), 'quote');
  assert.equal(writerStyleFromDocx('Subtitle'), 'subtitle');
  assert.equal(writerStyleFromDocx('ListParagraph'), 'normal');
  assert.equal(writerStyleFromDocx('ListBullet'), 'bullet');
  assert.equal(writerStyleFromDocx('List Number'), 'numbered');
  assert.equal(writerStyleFromDocx(null), 'normal');
});

test('paragraph parsing keeps runs, breaks and tabs in order', () => {
  const xml =
    '<w:body>' +
    '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>' +
    '<w:r><w:t>Hello </w:t></w:r><w:r><w:t xml:space="preserve">world</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t>A</w:t><w:br/><w:t>B</w:t><w:tab/><w:t>C</w:t></w:r></w:p>' +
    '</w:body>';
  assert.deepEqual(parseDocxBody(xml), [
    { styleId: 'Heading1', text: 'Hello world' },
    { styleId: null, text: 'A\nB\tC' },
  ]);
});

test('tables are flattened and counted; images are counted and not imported', () => {
  const xml =
    '<w:body>' +
    '<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>Report</w:t></w:r></w:p>' +
    '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cell A</w:t></w:r></w:p></w:tc>' +
    '<w:tc><w:p><w:r><w:t>Cell B</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
    '<w:p><w:r><w:drawing/></w:r></w:p>' +
    '</w:body>';
  const paragraphs = parseDocxBody(xml);
  assert.deepEqual(
    paragraphs.map((paragraph) => paragraph.text),
    ['Report', 'Cell A', 'Cell B', ''],
  );
  assert.equal((xml.match(/<w:tbl\b/g) ?? []).length, 1);
});

test('a real python-docx document imports headings, paragraphs, a table block and its core title', () => {
  const bytes = new Uint8Array(readFileSync('test-fixtures/python-docx-sample.docx'));
  const imported = readDocx(bytes);

  assert.equal(imported.state.title, 'Integration Report');
  assert.deepEqual(
    imported.state.blocks.map((block) =>
      block.table ? ['table', block.table.rows] : [block.style, block.text],
    ),
    [
      ['h1', 'Integration Report'],
      ['normal', 'This paragraph came from python-docx.'],
      ['h2', 'Findings'],
      ['normal', 'First line of a normal paragraph.\nSecond line after a soft break.'],
      ['normal', 'Quoted text with & and < symbols.'],
      ['table', [['Metric', 'Value']]],
      ['normal', 'Closing paragraph.'],
    ],
  );
  assert.equal(imported.report.paragraphs, 6);
  assert.equal(imported.report.tables, 1);
});

test('a table written by HI imports back as the same grid', () => {
  const withTable = {
    title: 'Table test',
    blocks: [
      { id: 'b1', style: 'title' as const, text: 'Table test' },
      { id: 'b2', style: 'normal' as const, text: '', table: { rows: [['A', 'B'], ['1', '2']] } },
      { id: 'b3', style: 'normal' as const, text: 'After' },
    ],
  };
  const imported = readDocx(writerToDocx(withTable));
  const table = imported.state.blocks.find((block) => block.table);
  assert.deepEqual(table?.table?.rows, [['A', 'B'], ['1', '2']]);
  assert.equal(imported.report.tables, 1);
  assert.equal(imported.report.paragraphs, 2);
});

test('parseDocxContent keeps tables in document order and pads ragged rows', () => {
  const xml =
    '<w:body>' +
    '<w:p><w:r><w:t>Before</w:t></w:r></w:p>' +
    '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>A</w:t></w:r></w:p></w:tc>' +
    '<w:tc><w:p><w:r><w:t>B</w:t></w:r></w:p></w:tc></w:tr>' +
    '<w:tr><w:tc><w:p><w:r><w:t>C</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
    '<w:p><w:r><w:t>After</w:t></w:r></w:p>' +
    '</w:body>';
  assert.deepEqual(parseDocxContent(xml), [
    { kind: 'paragraph', styleId: null, text: 'Before' },
    { kind: 'table', rows: [['A', 'B'], ['C', '']] },
    { kind: 'paragraph', styleId: null, text: 'After' },
  ]);
});

test('a package that is not a DOCX is refused with a clear error', () => {
  assert.throws(() => readDocx(new Uint8Array([1, 2, 3])), DocxReadError);
  const doc = writerToDocx(state);
  // Truncating the package breaks its directory or inflate step.
  assert.throws(() => readDocx(doc.slice(0, 12)), DocxReadError);
});

test('an image inserted in Hi Writer survives a DOCX round-trip', () => {
  const png =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const doc: WriterDocumentState = {
    title: 'Picture',
    blocks: [
      { id: 'b1', style: 'title', text: 'Picture' },
      {
        id: 'b2',
        style: 'normal',
        text: '',
        image: { mime: 'image/png', data: png, alt: 'dot', widthPx: 1, heightPx: 1 },
      },
    ],
  };
  const imported = readDocx(writerToDocx(doc));
  const imageBlock = imported.state.blocks.find((block) => block.image);
  assert.equal(imageBlock?.image?.mime, 'image/png');
  assert.equal(imageBlock?.image?.data, png);
  assert.equal(imageBlock?.image?.widthPx, 1);
  assert.equal(imageBlock?.image?.heightPx, 1);
  assert.equal(imported.report.images, 1);
  assert.equal(imported.state.blocks.length, 2);
});

test('page setup, header and footer survive a DOCX round trip', () => {
  const imported = readDocx(
    writerToDocx({
      ...state,
      page: { size: 'letter', orientation: 'landscape', marginMm: 12 },
      header: 'Confidential',
      footer: 'Quarterly report — page',
    }),
  );
  assert.deepEqual(imported.state.page, { size: 'letter', orientation: 'landscape', marginMm: 12 });
  assert.equal(imported.state.header, 'Confidential');
  assert.equal(imported.state.footer, 'Quarterly report — page');
  assert.equal(imported.report.header, true);
  assert.equal(imported.report.footer, true);
});

test('a document without header or footer imports no header or footer', () => {
  const imported = readDocx(writerToDocx(state));
  assert.equal(imported.state.header, undefined);
  assert.equal(imported.state.footer, undefined);
  assert.equal(imported.report.header, undefined);
});
