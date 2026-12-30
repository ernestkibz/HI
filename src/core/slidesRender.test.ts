import test from 'node:test';
import assert from 'node:assert/strict';
import { isHexColor, slideToSvg, wrapText } from './slidesRender';
import type { Slide } from './slidesDocument';

test('wrapText keeps explicit breaks and wraps long words', () => {
  assert.deepEqual(wrapText('one two three', 7), ['one two', 'three']);
  assert.deepEqual(wrapText('a\n\nb', 5), ['a', '', 'b']);
  assert.deepEqual(wrapText('abcdefgh', 3), ['abc', 'def', 'gh']);
});

test('hex color validation accepts #rrggbb only', () => {
  assert.equal(isHexColor('#1D4ED8'), true);
  assert.equal(isHexColor('1d4ed8'), false);
  assert.equal(isHexColor('#fff'), false);
  assert.equal(isHexColor('red'), false);
});

test('slideToSvg renders title, body, background and shapes', () => {
  const slide: Slide = {
    id: 's1',
    title: 'Sales <2026>',
    body: 'First line\nSecond line',
    layout: 'title-body',
    background: '#f8fafc',
    shapes: [
      { id: 'a', kind: 'rect', x: 10, y: 10, w: 20, h: 10, fill: '#ff0000', text: '' },
      { id: 'b', kind: 'ellipse', x: 50, y: 50, w: 20, h: 20, fill: '#00ff00', text: '' },
      { id: 'c', kind: 'text', x: 5, y: 80, w: 60, h: 10, fill: '#0000ff', text: 'Footnote' },
    ],
  };
  const svg = slideToSvg(slide);
  assert.ok(svg.startsWith('<svg'));
  assert.ok(svg.includes('Sales &lt;2026&gt;'));
  assert.ok(svg.includes('fill="#f8fafc"'));
  assert.ok(svg.includes('<rect x="96.0" y="54.0" width="192.0" height="54.0" fill="#ff0000"/>'));
  assert.ok(svg.includes('<ellipse cx="576.0" cy="324.0" rx="96.0" ry="54.0" fill="#00ff00"/>'));
  assert.ok(svg.includes('fill="#0000ff"'));
  assert.ok(svg.includes('Footnote'));
});

test('blank and title-only layouts omit hidden placeholders', () => {
  const blank = slideToSvg({ id: 's', title: 'Hidden', body: 'Hidden too', layout: 'blank' });
  assert.equal(blank.includes('Hidden'), false);
  const titleOnly = slideToSvg({ id: 's', title: 'Shown', body: 'Hidden body', layout: 'title-only' });
  assert.ok(titleOnly.includes('Shown'));
  assert.equal(titleOnly.includes('Hidden body'), false);
});
