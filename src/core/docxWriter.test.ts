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
