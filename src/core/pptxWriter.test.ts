import test from 'node:test';
import assert from 'node:assert/strict';
import { pptxContentTypes, slideToXml, slidesToPptx } from './pptxWriter';
import type { SlidesDocumentState } from './slidesDocument';

const deck: SlidesDocumentState = {
  title: 'Roadmap',
  slides: [
    { id: 's1', title: 'Roadmap 2027 & beyond', body: 'Line one\nLine two' },
    { id: 's2', title: 'Risks', body: '' },
    { id: 's3', title: 'Thanks <all>', body: 'Questions?' },
  ],
};

test('a slide holds a title and a body text box with escaped text', () => {
  const slide = slideToXml(deck.slides[0].title, deck.slides[0].body);

  assert.match(slide, /<p:cNvPr id="2" name="Title"\/>/);
  assert.match(slide, /<p:cNvPr id="3" name="Content"\/>/);
  assert.match(slide, /Roadmap 2027 &amp; beyond/);
  assert.match(slide, /<a:t>Line one<\/a:t>/);
  assert.match(slide, /<a:t>Line two<\/a:t>/);
  assert.equal((slide.match(/<a:p>/g) ?? []).length, 3); // title + two body lines
  assert.equal(slideToXml('Thanks <all>', 'x').includes('<all>'), false);
});

test('an empty body becomes one empty paragraph', () => {
  const slide = slideToXml('Title', '');
  assert.match(slide, /<p:cNvPr id="3" name="Content"\/><p:cNvSpPr txBox="1"\/>/);
  const content = slide.slice(slide.indexOf('name="Content"'));
  assert.match(content, /<a:p><a:endParaRPr lang="en-US" sz="2000"\/><\/a:p>/);
});

test('presentation parts list every slide with unique ids', () => {
  const bytes = slidesToPptx(deck);
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);

  const text = new TextDecoder('latin1').decode(bytes);
  for (const part of [
    'ppt/presentation.xml',
    'ppt/_rels/presentation.xml.rels',
    'ppt/slideMasters/slideMaster1.xml',
    'ppt/slideLayouts/slideLayout1.xml',
    'ppt/theme/theme1.xml',
    'ppt/slides/slide1.xml',
    'ppt/slides/slide2.xml',
    'ppt/slides/slide3.xml',
    'ppt/slides/_rels/slide1.xml.rels',
  ]) {
    assert.ok(text.includes(part), `missing part ${part}`);
  }

  const presentation = text.slice(text.indexOf('<p:presentation'));
  const sldIds = [...presentation.matchAll(/<p:sldId id="(\d+)" r:id="(rId\d+)"\/>/g)];
  assert.equal(sldIds.length, deck.slides.length);
  assert.deepEqual(new Set(sldIds.map((match) => match[2])), new Set(['rId2', 'rId3', 'rId4']));
});

test('content types cover every slide part', () => {
  const types = pptxContentTypes(deck.slides.length);
  assert.match(types, /\/ppt\/presentation\.xml/);
  assert.match(types, /\/ppt\/slides\/slide3\.xml/);
  assert.equal((types.match(/presentationml\.slide\+xml/g) ?? []).length, deck.slides.length);
});

test('layouts, backgrounds and shapes are written as native PowerPoint XML', () => {
  const blank = slideToXml('Hidden', 'Hidden', { layout: 'blank' });
  assert.equal(blank.includes('name="Title"'), false);
  assert.equal(blank.includes('name="Content"'), false);

  const slide = slideToXml('Cover', 'Intro', {
    layout: 'title-body',
    background: '#EEF4FD',
    shapes: [
      { id: 'box', kind: 'rect', x: 10, y: 60, w: 30, h: 20, fill: '#1d4ed8', text: '' },
      { id: 'dot', kind: 'ellipse', x: 50, y: 10, w: 10, h: 10, fill: '#dc2626', text: 'A & B' },
      { id: 'note', kind: 'text', x: 5, y: 85, w: 80, h: 10, fill: '#111827', text: 'Footnote' },
    ],
  });
  assert.match(slide, /<p:bg><p:bgPr><a:solidFill><a:srgbClr val="EEF4FD"\/><\/a:solidFill>/);
  assert.match(slide, /name="HI Shape box"/);
  assert.match(slide, /<a:off x="1219200" y="4114800"\/><a:ext cx="3657600" cy="1371600"\/>/);
  assert.match(slide, /<a:prstGeom prst="rect">/);
  assert.match(slide, /<a:srgbClr val="1D4ED8"\/>/);
  assert.match(slide, /name="HI Shape dot"/);
  assert.match(slide, /<a:prstGeom prst="ellipse">/);
  assert.match(slide, /A &amp; B/);
  assert.match(slide, /name="HI Shape note"/);
  assert.match(slide, /<a:t>Footnote<\/a:t>/);
});
