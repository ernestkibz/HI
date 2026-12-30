import test from 'node:test';
import assert from 'node:assert/strict';
import {
  writerBlockToParagraphXml,
  writerToDocumentXml,
  writerToDocx,
} from './docxWriter';
import type { WriterDocumentState } from './writerDocument';

const state: WriterDocumentState = {
  title: 'Quarterly review',
  blocks: [
    { id: 'b1', style: 'title', text: 'Quarterly review' },
    { id: 'b2', style: 'h2', text: 'Findings & next steps' },
    { id: 'b3', style: 'normal', text: 'Line one\nLine two' },
    { id: 'b4', style: 'quote', text: 'Ship it' },
    { id: 'b5', style: 'normal', text: '' },
  ],
};

test('each block style maps to its Word style', () => {
  assert.match(writerBlockToParagraphXml('title', 'A'), /<w:pStyle w:val="Title"\/>/);
  assert.match(writerBlockToParagraphXml('subtitle', 'A'), /<w:pStyle w:val="Subtitle"\/>/);
  assert.match(writerBlockToParagraphXml('h1', 'A'), /<w:pStyle w:val="Heading1"\/>/);
  assert.match(writerBlockToParagraphXml('h2', 'A'), /<w:pStyle w:val="Heading2"\/>/);
  assert.match(writerBlockToParagraphXml('h3', 'A'), /<w:pStyle w:val="Heading3"\/>/);
  assert.match(writerBlockToParagraphXml('quote', 'A'), /<w:pStyle w:val="Quote"\/>/);
  assert.equal(writerBlockToParagraphXml('normal', 'A').includes('pStyle'), false);
});

test('text is XML-escaped and newlines become line breaks', () => {
  const paragraph = writerBlockToParagraphXml('normal', 'a < b & "c"\nd');
  assert.match(paragraph, /a &lt; b &amp; &quot;c&quot;/);
  assert.match(paragraph, /<w:br\/>/);

  const empty = writerBlockToParagraphXml('normal', '');
  assert.equal(empty, '<w:p></w:p>');
});

test('the document body holds one paragraph per block', () => {
  const documentXml = writerToDocumentXml(state);
  const paragraphs = documentXml.match(/<w:p>/g) ?? [];
  assert.equal(paragraphs.length, state.blocks.length);
  assert.match(documentXml, /<w:sectPr>/);
  assert.match(documentXml, /Findings &amp; next steps/);
});

test('the .docx package contains the five required parts', () => {
  const bytes = writerToDocx(state);
  assert.equal(bytes[0], 0x50); // P
  assert.equal(bytes[1], 0x4b); // K

  const text = new TextDecoder('latin1').decode(bytes);
  for (const name of [
    '[Content_Types].xml',
    '_rels/.rels',
    'word/document.xml',
    'word/styles.xml',
    'word/_rels/document.xml.rels',
  ]) {
    assert.ok(text.includes(name), `missing part ${name}`);
  }
});

test('every style id used in the body is defined in styles.xml', () => {
  const bytes = writerToDocx(state);
  const text = new TextDecoder('latin1').decode(bytes);
  const bodyPart = text.slice(text.indexOf('word/document.xml'));
  const used = new Set<string>();
  for (const match of writerToDocumentXml(state).matchAll(/w:pStyle w:val="([^"]+)"/g)) {
    used.add(match[1]);
  }
  assert.ok(used.has('Title'));
  assert.ok(used.has('Heading2'));
  assert.ok(used.has('Quote'));
  for (const id of used) {
    assert.ok(
      text.includes(`w:styleId="${id}"`),
      `style ${id} is used in the body but not defined`,
    );
  }
  assert.ok(bodyPart.length > 0);
});

test('page setup controls the section size, orientation and margins', () => {
  const letter = writerToDocumentXml({
    ...state,
    page: { size: 'letter', orientation: 'landscape', marginMm: 12 },
  });
  assert.match(letter, /<w:pgSz w:w="15840" w:h="12240" w:orient="landscape"\/>/);
  assert.match(letter, /<w:pgMar w:top="680" w:right="680" w:bottom="680" w:left="680"/);
  const a4 = writerToDocumentXml(state);
  assert.match(a4, /<w:pgSz w:w="11906" w:h="16838"\/>/);
  assert.match(a4, /<w:pgMar w:top="1134"/);
});

test('a header and footer are written as parts with relationships', () => {
  const bytes = writerToDocx({ ...state, header: 'HI header', footer: 'page footer' });
  const text = new TextDecoder('latin1').decode(bytes);
  assert.ok(text.includes('word/header1.xml'));
  assert.ok(text.includes('word/footer1.xml'));
  assert.match(text, /<w:headerReference w:type="default" r:id="rId\d+"\/>/);
  assert.match(text, /<w:footerReference w:type="default" r:id="rId\d+"\/>/);
  assert.ok(text.includes('HI header'));
  assert.ok(text.includes('page footer'));
});

test('no header or footer parts when they are empty', () => {
  const text = new TextDecoder('latin1').decode(writerToDocx(state));
  assert.equal(text.includes('header1.xml'), false);
  assert.equal(text.includes('footer1.xml'), false);
});

test('list blocks get numbering properties and a numbering part', () => {
  const listState: WriterDocumentState = {
    title: 'List',
    blocks: [
      { id: 'b1', style: 'bullet', text: 'First item' },
      { id: 'b2', style: 'numbered', text: 'Second item' },
    ],
  };
  const documentXml = writerToDocumentXml(listState);
  assert.match(documentXml, /<w:pStyle w:val="ListBullet"\/><w:numPr><w:ilvl w:val="0"\/><w:numId w:val="1"\/>/);
  assert.match(documentXml, /<w:pStyle w:val="ListNumber"\/><w:numPr><w:ilvl w:val="0"\/><w:numId w:val="2"\/>/);
  const text = new TextDecoder('latin1').decode(writerToDocx(listState));
  assert.ok(text.includes('word/numbering.xml'));
  assert.ok(text.includes('wordprocessingml.numbering+xml'));
  assert.ok(text.includes('relationships/numbering'));
  const plain = new TextDecoder('latin1').decode(writerToDocx(state));
  assert.equal(plain.includes('word/numbering.xml'), false);
});

test('comments on table and image blocks are exported and anchored', () => {
  const commented: WriterDocumentState = {
    title: 'Comments',
    blocks: [
      { id: 't1', style: 'normal', text: '', table: { rows: [['A', 'B'], ['1', '2']] } },
      {
        id: 'i1',
        style: 'normal',
        text: '',
        image: { mime: 'image/png', data: 'iVBORw0KGgo=', alt: 'chart', widthPx: 10, heightPx: 10 },
      },
      { id: 'p1', style: 'normal', text: 'Text' },
    ],
    comments: [
      { id: 'c1', blockId: 't1', author: 'Reviewer', text: 'Check table', createdAt: '2026-12-30T10:00:00.000Z' },
      {
        id: 'c2',
        blockId: 'i1',
        author: 'Reviewer',
        text: 'Swap image',
        createdAt: '2026-12-30T10:00:00.000Z',
        resolved: true,
      },
      { id: 'c3', blockId: 'missing', author: 'Reviewer', text: 'Orphan', createdAt: '2026-12-30T10:00:00.000Z' },
    ],
  };
  const documentXml = writerToDocumentXml(commented);
  assert.match(documentXml, /<w:commentRangeStart w:id="0"\/><w:tbl>/);
  assert.match(
    documentXml,
    /<\/w:tbl><w:p><w:commentRangeEnd w:id="0"\/><w:r><w:commentReference w:id="0"\/><\/w:r><\/w:p>/,
  );
  assert.match(documentXml, /<w:p><w:commentRangeStart w:id="1"\/><w:r><w:drawing>/);
  assert.match(
    documentXml,
    /<\/w:drawing><\/w:r><w:commentRangeEnd w:id="1"\/><w:r><w:commentReference w:id="1"\/><\/w:r><\/w:p>/,
  );
  const text = new TextDecoder('latin1').decode(writerToDocx(commented));
  assert.ok(text.includes('word/comments.xml'));
  assert.ok(text.includes('Check table'));
  assert.ok(text.includes('Swap image'));
  assert.equal(text.includes('Orphan'), false);
  assert.match(text, /w:id="1"[^>]*w15:done="1"/);
});
