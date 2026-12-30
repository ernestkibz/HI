import test from 'node:test';
import assert from 'node:assert/strict';
import { slidesToPdf } from './slidesPdf';
import type { SlidesDocumentState } from './slidesDocument';

function asText(bytes: Uint8Array): string {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return text;
}

const deck: SlidesDocumentState = {
  title: 'Deck',
  slides: [
    {
      id: 's1',
      title: 'First slide (test)',
      body: 'Line one\nLine two',
      layout: 'title-body',
      background: '#eef4fd',
      shapes: [
        { id: 'box', kind: 'rect', x: 10, y: 60, w: 30, h: 20, fill: '#1d4ed8', text: 'Label' },
        { id: 'oval', kind: 'ellipse', x: 50, y: 20, w: 20, h: 20, fill: '#22c55e', text: '' },
        { id: 'cap', kind: 'text', x: 5, y: 85, w: 60, h: 10, fill: '#b91c1c', text: 'Footnote text' },
      ],
    },
    { id: 's2', title: 'Second slide', body: '', layout: 'title-only' },
  ],
};

test('slides PDF export writes a valid PDF with one landscape page per slide', () => {
  const { bytes, report } = slidesToPdf(deck);
  const text = asText(bytes);
  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.ok(text.includes('/MediaBox [0 0 720 405]'));
  assert.ok(text.includes('/Count 2'));
  assert.equal(report.pages, 2);
  assert.ok(text.trimEnd().endsWith('%%EOF'));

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

test('slides PDF draws the background, placeholder text and shapes', () => {
  const text = asText(slidesToPdf(deck).bytes);
  // Background #eef4fd covers the page.
  assert.ok(text.includes('0.933 0.957 0.992 rg 0 0 720 405 re f'));
  // Title and body text are escaped and placed as Helvetica text.
  assert.ok(text.includes('(First slide \\(test\\)) Tj'));
  assert.ok(text.includes('(Line one) Tj'));
  assert.ok(text.includes('(Line two) Tj'));
  // Rectangle fill #1d4ed8 at 10%,60% with 30%x20% size.
  assert.ok(text.includes('0.114 0.306 0.847 rg 72 81 216 81 re f'));
  // Centered shape text and text shape text.
  assert.ok(text.includes('(Label) Tj'));
  assert.ok(text.includes('(Footnote text) Tj'));
  // Ellipse is drawn with cubic Bezier curves.
  assert.ok(text.includes(' c\n'));
  assert.ok(text.includes('h f'));
  // Second slide title appears on page two.
  assert.ok(text.includes('(Second slide) Tj'));
});

test('blank layout hides title and body while title-only hides the body', () => {
  const text = asText(
    slidesToPdf({
      title: 'Deck',
      slides: [
        { id: 's1', title: 'Hidden title', body: 'Hidden body', layout: 'blank' },
        { id: 's2', title: 'Shown title', body: 'Hidden body', layout: 'title-only' },
      ],
    }).bytes,
  );
  assert.equal(text.includes('Hidden title'), false);
  assert.equal(text.includes('Hidden body'), false);
  assert.ok(text.includes('(Shown title) Tj'));
});

test('slides PDF reports characters outside WinAnsi instead of dropping them', () => {
  const { bytes, report } = slidesToPdf({
    title: 'Unicode',
    slides: [{ id: 's1', title: 'Price €5', body: 'ok', layout: 'title-only' }],
  });
  assert.equal(report.replacedCharacters, 1);
  assert.ok(asText(bytes).includes('(Price ?5) Tj'));
});

test('the same deck always renders identical PDF bytes', () => {
  assert.deepEqual(slidesToPdf(deck).bytes, slidesToPdf(deck).bytes);
});
