import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  appendSlide,
  applyDeckTheme,
  createDeck,
  duplicateSlide,
  exportPptx,
  moveSlide,
  normaliseDeck,
  removeSlide,
  slideInk,
} from '../src/lib/office-slides.ts';

test('new decks have an editable title slide and agenda', () => {
  const deck = createDeck('Quarterly review');
  assert.equal(deck.title, 'Quarterly review');
  assert.equal(deck.slides.length, 2);
  assert.equal(deck.slides[0].layout, 'title');
  assert.equal(deck.slides[1].title, 'Agenda');
});

test('normaliseDeck restores the native HI presentation shape from JSON', () => {
  const source = createDeck('Saved deck');
  source.slides[1].body = '• One\n• Two';
  source.slides[1].notes = 'Remember the second point.';
  const restored = normaliseDeck(JSON.parse(JSON.stringify(source)));
  assert.equal(restored.title, 'Saved deck');
  assert.equal(restored.slides.length, 2);
  assert.equal(restored.slides[1].body, '• One\n• Two');
  assert.equal(restored.slides[1].notes, 'Remember the second point.');
});

test('normaliseDeck rejects unsafe or mistyped fields from imported presentation JSON', () => {
  const deck = normaliseDeck({
    title: { unexpected: true },
    theme: { unexpected: true },
    slides: [
      {
        title: { unexpected: true },
        body: 42,
        notes: ['not', 'text'],
        background: 'url(https://example.invalid/track.png)',
        accent: 'javascript:alert(1)',
        image: 'https://example.invalid/track.png',
        imageCaption: { unexpected: true },
      },
    ],
  });
  assert.equal(deck.title, 'Untitled presentation');
  assert.equal(deck.theme, 'folio');
  assert.equal(deck.slides[0].title, '');
  assert.equal(deck.slides[0].body, '');
  assert.equal(deck.slides[0].notes, '');
  assert.equal(deck.slides[0].background, '#fbf8f2');
  assert.equal(deck.slides[0].accent, '#9a6b2f');
  assert.equal(deck.slides[0].image, undefined);
  assert.equal(deck.slides[0].imageCaption, undefined);
});

test('normaliseDeck accepts a safe embedded presentation image', () => {
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lD2JAAAAAElFTkSuQmCC';
  const deck = normaliseDeck({ slides: [{ image, imageCaption: 'Pixel' }] });
  assert.equal(deck.slides[0].image, image);
  assert.equal(deck.slides[0].imageCaption, 'Pixel');
});

test('slide add, duplicate, move and remove operations preserve sequence', () => {
  let deck = createDeck('Sequence');
  deck = appendSlide(deck, 'title-body');
  assert.equal(deck.slides.length, 3);
  deck = duplicateSlide(deck, 1);
  assert.equal(deck.slides.length, 4);
  assert.match(deck.slides[2].title, /\(copy\)$/);
  const moved = moveSlide(deck, 2, 1);
  assert.equal(moved.slides[2].title, '');
  assert.match(moved.slides[3].title, /\(copy\)$/);
  const shortened = removeSlide(moved, 0);
  assert.equal(shortened.slides.length, 3);
  assert.equal(removeSlide(normaliseDeck({ slides: [] }), 0).slides.length, 1);
});

test('theme changes replace only default colours and retain custom slide colours', () => {
  const deck = createDeck('Theme');
  deck.slides[1].background = '#112233';
  deck.slides[1].accent = '#aabbcc';
  const changed = applyDeckTheme(deck, 'dusk');
  assert.equal(changed.theme, 'dusk');
  assert.equal(changed.slides[0].background, '#2b2420');
  assert.equal(changed.slides[1].background, '#112233');
  assert.equal(changed.slides[1].accent, '#aabbcc');
});

test('slideInk returns opposite-tone text for dark and light backgrounds', () => {
  assert.equal(slideInk('#000000'), '#f5efe3');
  assert.equal(slideInk('#ffffff'), '#25221c');
  assert.equal(slideInk('not-a-colour'), '#25221c');
});

test('exportPptx produces a valid package containing every slide', async () => {
  const deck = createDeck('Export test');
  deck.slides[0].title = 'Hello from HI';
  deck.slides[1].body = '• First\n• Second';
  const bytes = await exportPptx(deck);
  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.length > 1000);
  const zip = await JSZip.loadAsync(bytes);
  const slideEntries = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name));
  assert.equal(slideEntries.length, 2);
  assert.ok(zip.file('ppt/presentation.xml'));
  assert.ok(zip.file('ppt/theme/theme1.xml'));
});
