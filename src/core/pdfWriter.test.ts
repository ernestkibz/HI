import test from 'node:test';
import assert from 'node:assert/strict';
import { pdfString, wrapPdfText, writerToPdf } from './pdfWriter';
import type { WriterDocumentState } from './writerDocument';

function asText(bytes: Uint8Array): string {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return text;
}

const simple: WriterDocumentState = {
  title: 'Report',
  blocks: [
    { id: 'b1', style: 'title', text: 'Quarterly report' },
    { id: 'b2', style: 'h2', text: 'Summary' },
    { id: 'b3', style: 'normal', text: 'First paragraph (with parentheses).' },
  ],
};

test('PDF export writes a valid header, trailer and xref offsets', () => {
  const { bytes, report } = writerToPdf(simple);
  const text = asText(bytes);
  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.ok(text.includes('/Type /Catalog'));
  assert.ok(text.includes('/Type /Pages'));
  assert.ok(text.includes('startxref'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
  assert.equal(report.pages, 1);

  // Every xref offset points at the start of its object.
  const xrefAt = Number(/startxref\n(\d+)/.exec(text)![1]);
  const xref = text.slice(xrefAt);
  const entries = [...xref.matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
  assert.ok(entries.length > 3);
  entries.forEach((offset, index) => {
    assert.ok(
      text.startsWith(`${index + 1} 0 obj`, offset),
      `xref entry ${index + 1} should point at object ${index + 1}`,
    );
  });
});

test('PDF export embeds the standard Helvetica font family', () => {
  const text = asText(writerToPdf(simple).bytes);
  assert.ok(text.includes('/BaseFont /Helvetica '));
  assert.ok(text.includes('/BaseFont /Helvetica-Bold '));
  assert.ok(text.includes('/BaseFont /Helvetica-Oblique '));
  assert.ok(text.includes('/Encoding /WinAnsiEncoding'));
});

test('PDF export writes styled paragraph text and escapes parentheses', () => {
  const text = asText(writerToPdf(simple).bytes);
  assert.ok(text.includes('(Quarterly report) Tj'));
  assert.ok(text.includes('/F2 24 Tf'));
  assert.ok(text.includes('(First paragraph \\(with parentheses\\).) Tj'));
});

test('pdfString escapes backslashes and parentheses', () => {
  assert.equal(pdfString('a(b)c\\d'), 'a\\(b\\)c\\\\d');
});

test('wrapPdfText breaks long paragraphs at word boundaries', () => {
  const lines = wrapPdfText('one two three four five six', 11, 60);
  assert.ok(lines.length > 1);
  assert.equal(lines.join(' '), 'one two three four five six');
  for (const line of lines) assert.ok(line.length <= 10);
});

test('long documents produce multiple pages and page numbers', () => {
  const blocks = Array.from({ length: 120 }, (_, index) => ({
    id: `b${index}`,
    style: 'normal' as const,
    text: `Paragraph ${index} ${'lorem ipsum dolor sit amet '.repeat(3)}`,
  }));
  const { bytes, report } = writerToPdf({ title: 'Long', blocks });
  const text = asText(bytes);
  assert.ok(report.pages > 1);
  assert.ok(text.includes(`(${report.pages} / ${report.pages}) Tj`));
  assert.ok(text.includes('(1 / '));
});

test('tables are drawn as bordered cells', () => {
  const state: WriterDocumentState = {
    title: 'Table',
    blocks: [
      { id: 't1', style: 'normal', text: '', table: { rows: [['Name', 'Score'], ['Ada', '42']] } },
    ],
  };
  const text = asText(writerToPdf(state).bytes);
  assert.ok(text.includes('(Name) Tj'));
  assert.ok(text.includes('(42) Tj'));
  assert.ok(text.includes(' re S'));
});

test('comments are listed in a Comments section and counted in the report', () => {
  const state: WriterDocumentState = {
    title: 'Commented',
    blocks: [
      { id: 'p1', style: 'normal', text: 'A paragraph about budgets' },
      { id: 't1', style: 'normal', text: '', table: { rows: [['A', 'B'], ['1', '2']] } },
      {
        id: 'i1',
        style: 'normal',
        text: '',
        image: { mime: 'image/png', data: 'iVBORw0KGgo=', alt: 'logo', widthPx: 1, heightPx: 1 },
      },
    ],
    comments: [
      { id: 'c1', blockId: 'p1', author: 'Reviewer', text: 'Clarify the numbers', createdAt: '2026-12-30T10:00:00.000Z' },
      {
        id: 'c2',
        blockId: 't1',
        author: 'Reviewer',
        text: 'Fix table wording',
        createdAt: '2026-12-30T10:00:00.000Z',
        resolved: true,
      },
      { id: 'c3', blockId: 'i1', author: 'Reviewer', text: 'Swap logo', createdAt: '2026-12-30T10:00:00.000Z' },
      { id: 'c4', blockId: 'gone', author: 'Reviewer', text: 'Orphan comment', createdAt: '2026-12-30T10:00:00.000Z' },
    ],
  };
  const { report, bytes } = writerToPdf(state);
  assert.equal(report.comments, 3);
  const text = asText(bytes);
  assert.ok(text.includes('(Comments) Tj'));
  assert.ok(text.includes('(1. Reviewer - normal paragraph'));
  assert.ok(text.includes('Clarify the numbers'));
  assert.ok(text.includes('2. Reviewer \\(resolved\\) - Table \\(2 rows\\)'));
  assert.ok(text.includes('Fix table wording'));
  assert.ok(text.includes('3. Reviewer - Image: logo'));
  assert.ok(text.includes('Swap logo'));
  assert.equal(text.includes('Orphan comment'), false);
});

test('image blocks are reported as skipped, not silently lost', () => {
  const state: WriterDocumentState = {
    title: 'With image',
    blocks: [
      { id: 'i1', style: 'normal', text: '', image: { mime: 'image/png', data: 'iVBORw0KGgo=', alt: 'x', widthPx: 1, heightPx: 1 } },
      { id: 'p1', style: 'normal', text: 'after' },
    ],
  };
  const { report, bytes } = writerToPdf(state);
  assert.equal(report.skippedImages, 1);
  assert.ok(asText(bytes).includes('(after) Tj'));
});

test('characters outside WinAnsi are replaced and counted', () => {
  const state: WriterDocumentState = {
    title: 'Unicode',
    blocks: [{ id: 'p1', style: 'normal', text: 'héllo 世界' }],
  };
  const { report, bytes } = writerToPdf(state);
  assert.equal(report.replacedCharacters, 2);
  assert.ok(asText(bytes).includes('(h\u00e9llo ??) Tj'));
});

test('the same document always renders identical bytes', () => {
  const first = writerToPdf(simple).bytes;
  const second = writerToPdf(simple).bytes;
  assert.deepEqual(first, second);
});

test('PDF page setup sets the MediaBox, orientation and margins', () => {
  const text = asText(
    writerToPdf({
      ...simple,
      page: { size: 'letter', orientation: 'landscape', marginMm: 25 },
    }).bytes,
  );
  assert.ok(text.includes('/MediaBox [0 0 792 612]'));
  // 25 mm = 70.87 pt; paragraph text starts at the left margin.
  assert.ok(text.includes('Tm (First paragraph \\(with parentheses\\).) Tj'));
  assert.ok(text.includes(' 71 '));
});

test('PDF header and footer text is drawn on every page', () => {
  const blocks = Array.from({ length: 120 }, (_, index) => ({
    id: `b${index}`,
    style: 'normal' as const,
    text: 'lorem ipsum dolor sit amet '.repeat(4),
  }));
  const { bytes, report } = writerToPdf({
    title: 'Long',
    blocks,
    header: 'HI header',
    footer: 'HI footer',
  });
  const text = asText(bytes);
  assert.ok(report.pages > 1);
  assert.equal(text.split('(HI header) Tj').length - 1, report.pages);
  assert.equal(text.split('(HI footer) Tj').length - 1, report.pages);
});

test('PDF defaults stay A4 portrait', () => {
  const text = asText(writerToPdf(simple).bytes);
  assert.ok(text.includes('/MediaBox [0 0 595 842]'));
});
