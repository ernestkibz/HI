import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  animationSteps,
  appendSlide,
  applyDeckTheme,
  applySpeakerNoteFormat,
  createDeck,
  duplicateSlide,
  exportPptx,
  importPptx,
  moveSlide,
  newSlideShape,
  normaliseDeck,
  parseSpeakerNotes,
  plainSpeakerNotes,
  removeSlide,
  slideAnimationView,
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

test('slide shapes have safe defaults and are normalised from JSON', () => {
  const shape = newSlideShape('rect', '#123456', '#ffffff');
  assert.equal(shape.kind, 'rect');
  assert.equal(shape.fill, '#123456');
  assert.equal(shape.outline, '#ffffff');
  assert.ok(shape.x >= 0 && shape.y >= 0 && shape.w > 0 && shape.h > 0);

  const deck = normaliseDeck({
    slides: [
      {
        shapes: [
          { id: 'sh1', kind: 'rect', x: 10, y: 20, w: 30, h: 25, fill: '#123456', outline: '#abcdef', outlineWidth: 2 },
          { id: 'bad', kind: 'not-a-shape' },
          { id: 'sh2', kind: 'ellipse', x: 500, y: -20, w: 300, h: 0, fill: 'javascript:alert(1)', outline: 'url(x)', outlineWidth: 50 },
        ],
      },
    ],
  });
  const shapes = deck.slides[0].shapes ?? [];
  assert.equal(shapes.length, 2);
  assert.deepEqual(shapes[0], {
    id: 'sh1',
    kind: 'rect',
    w: 30,
    h: 25,
    x: 10,
    y: 20,
    fill: '#123456',
    gradient: '',
    shadow: false,
    outline: '#abcdef',
    outlineWidth: 2,
  });
  assert.equal(shapes[1].id, 'sh2');
  assert.equal(shapes[1].kind, 'ellipse');
  assert.equal(shapes[1].w, 100);
  assert.equal(shapes[1].h, 1);
  assert.equal(shapes[1].x, 0);
  assert.equal(shapes[1].y, 0);
  assert.equal(shapes[1].fill, '#9a6b2f');
  assert.equal(shapes[1].outline, '#2a251e');
  assert.equal(shapes[1].outlineWidth, 20);
});

test('exportPptx serialises slide shapes with fill and outline', async () => {
  const deck = createDeck('Shape export');
  deck.slides[0].shapes = [
    {
      id: 'sh1',
      kind: 'ellipse',
      x: 10,
      y: 20,
      w: 30,
      h: 40,
      fill: '#123456',
      outline: '#abcdef',
      outlineWidth: 2,
    },
  ];
  const bytes = await exportPptx(deck);
  const zip = await JSZip.loadAsync(bytes);
  const xml = (await zip.file('ppt/slides/slide1.xml')!.async('string')).toLowerCase();
  assert.ok(xml.includes('prst="ellipse"'));
  assert.ok(xml.includes('123456'));
  assert.ok(xml.includes('abcdef'));
});

test('exportPptx writes elbow connectors, gradient fills and drop shadows', async () => {
  const deck = createDeck('Shape effects');
  deck.slides[0].shapes = [
    { id: 'elbow', kind: 'elbowConnector', x: 10, y: 10, w: 40, h: 30, fill: 'none', outline: '#334455', outlineWidth: 2 },
    { id: 'grad', kind: 'rect', x: 20, y: 20, w: 30, h: 30, fill: '#112233', gradient: '#aabbcc', shadow: true, outline: '#000000', outlineWidth: 1 },
  ];
  const bytes = await exportPptx(deck);
  const zip = await JSZip.loadAsync(bytes);
  const xml = (await zip.file('ppt/slides/slide1.xml')!.async('string')).toLowerCase();
  assert.ok(xml.includes('bentconnector3'));
  assert.ok(xml.includes('gradfill'));
  assert.ok(xml.includes('112233') && xml.includes('aabbcc'));
  assert.ok(xml.includes('effectlst') || xml.includes('outershdw'));
  const reloaded = normaliseDeck(JSON.parse(JSON.stringify(deck)));
  assert.equal(reloaded.slides[0].shapes?.[1].gradient, '#aabbcc');
  assert.equal(reloaded.slides[0].shapes?.[1].shadow, true);
});

test('importPptx restores text, notes and shapes from a deck exported by HI', async () => {
  const deck = createDeck('Round trip');
  deck.slides[0].title = 'Quarterly round trip';
  deck.slides[0].notes = 'Speaker note for the deck';
  deck.slides[0].shapes = [
    {
      id: 's1', kind: 'rect', x: 10, y: 20, w: 30, h: 40,
      fill: '#112233', gradient: '#445566', shadow: true, outline: '#000000', outlineWidth: 2,
    },
    {
      id: 's2', kind: 'elbowConnector', x: 40, y: 10, w: 30, h: 20,
      fill: 'none', outline: '#223344', outlineWidth: 2.5,
    },
    {
      id: 's3', kind: 'ellipse', x: 50, y: 50, w: 20, h: 20,
      fill: '#aabbcc', outline: '#334455', outlineWidth: 1,
    },
  ];
  const bytes = await exportPptx(deck);
  const back = await importPptx(bytes);
  assert.equal(back.slides.length, deck.slides.length);
  assert.equal(back.slides[0].title, 'Quarterly round trip');
  assert.match(back.slides[0].notes ?? '', /Speaker note for the deck/);
  const shapes = back.slides[0].shapes ?? [];
  const kinds = shapes.map((shape) => shape.kind);
  assert.ok(kinds.includes('rect'));
  assert.ok(kinds.includes('elbowConnector'));
  assert.ok(kinds.includes('ellipse'));
  const rect = shapes.find((shape) => shape.kind === 'rect' && shape.fill === '#112233');
  assert.ok(rect);
  assert.equal(rect.gradient, '#445566');
  assert.equal(rect.shadow, true);
  const ellipse = shapes.find((shape) => shape.kind === 'ellipse');
  assert.ok(ellipse);
  assert.equal(ellipse.fill, '#aabbcc');
  assert.equal(ellipse.outline, '#334455');
  assert.ok(ellipse.x >= 49 && ellipse.x <= 51);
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

test('normaliseDeck preserves slide transitions and animation timing', () => {
  const deck = normaliseDeck({
    slides: [
      {
        title: 'Motion',
        transition: { kind: 'push-left', duration: 800, trigger: 'after', after: 4500 },
        animations: [
          { id: 'a1', target: 'title', effect: 'fade-in', trigger: 'on-click', duration: 600, delay: 100 },
          { id: 'a2', target: 'body', effect: 'fly-in', trigger: 'with-previous', duration: 700, delay: 0 },
          { id: 'a3', target: 'image', effect: 'fly-out', trigger: 'after-previous', duration: 500, delay: 0, direction: 'top' },
          { id: 'bad', target: 'title', effect: 'explode', trigger: 'on-click', duration: 500, delay: 0 },
        ],
      },
    ],
  });
  assert.deepEqual(deck.slides[0].transition, {
    kind: 'push-left',
    duration: 800,
    trigger: 'after',
    after: 4500,
  });
  assert.equal(deck.slides[0].animations?.length, 3);
  assert.equal(deck.slides[0].animations?.[0].id, 'a1');
  assert.equal(deck.slides[0].animations?.[1].direction, 'left');
  assert.equal(deck.slides[0].animations?.[2].direction, 'top');
});

test('normaliseDeck clamps hostile motion timing and drops unknown effects', () => {
  const deck = normaliseDeck({
    slides: [
      {
        transition: { kind: 'explode', duration: 999999, trigger: 'after', after: -200 },
        animations: [
          { target: 'body', effect: 'fade-in', trigger: 'bogus', duration: -50, delay: 999999, direction: 'north' },
        ],
      },
    ],
  });
  assert.deepEqual(deck.slides[0].transition, {
    kind: 'none',
    duration: 10000,
    trigger: 'after',
    after: 0,
  });
  const animation = deck.slides[0].animations?.[0];
  assert.equal(animation?.trigger, 'on-click');
  assert.equal(animation?.duration, 0);
  assert.equal(animation?.delay, 10000);
  assert.equal(animation?.direction, undefined);
});

test('animationSteps groups click cues and resolves with/after-previous timing', () => {
  const slide = createDeck().slides[0];
  slide.animations = [
    { id: 'a1', target: 'title', effect: 'fade-in', trigger: 'on-click', duration: 500, delay: 100 },
    { id: 'a2', target: 'body', effect: 'fly-in', trigger: 'with-previous', duration: 600, delay: 50, direction: 'left' },
    { id: 'a3', target: 'image', effect: 'fade-out', trigger: 'after-previous', duration: 400, delay: 0 },
    { id: 'a4', target: 'title', effect: 'pulse', trigger: 'on-click', duration: 300, delay: 0 },
  ];
  const steps = animationSteps(slide);
  assert.equal(steps.length, 2);
  assert.deepEqual(steps[0].cues.map((cue) => cue.startDelay), [100, 150, 750]);
  assert.equal(steps[0].duration, 1150);
  assert.equal(steps[1].cues.length, 1);
  assert.equal(steps[1].duration, 300);
});

test('slideAnimationView hides pending entrances and activates played cues', () => {
  const slide = createDeck().slides[0];
  slide.animations = [
    { id: 'a1', target: 'title', effect: 'fade-in', trigger: 'on-click', duration: 500, delay: 100 },
    { id: 'a2', target: 'body', effect: 'fly-in', trigger: 'with-previous', duration: 600, delay: 50, direction: 'left' },
    { id: 'a3', target: 'image', effect: 'fade-out', trigger: 'after-previous', duration: 400, delay: 0 },
    { id: 'a4', target: 'title', effect: 'pulse', trigger: 'on-click', duration: 300, delay: 0 },
  ];
  const before = slideAnimationView(slide, 0);
  assert.deepEqual([...before.hidden].sort(), ['body', 'title']);
  assert.equal(Object.keys(before.active).length, 0);
  const afterOne = slideAnimationView(slide, 1);
  assert.equal(afterOne.hidden.length, 0);
  assert.equal(afterOne.active.title?.animation.effect, 'fade-in');
  assert.equal(afterOne.active.body?.startDelay, 150);
  assert.equal(afterOne.active.image?.animation.effect, 'fade-out');
  const afterTwo = slideAnimationView(slide, 2);
  assert.equal(afterTwo.active.title?.animation.effect, 'pulse');
});

test('duplicating a slide copies its motion with fresh animation ids', () => {
  const deck = createDeck('Motion');
  const source = deck.slides[1];
  source.transition = { kind: 'zoom', duration: 900, trigger: 'after', after: 2500 };
  source.animations = [
    { id: 'a-src', target: 'title', effect: 'fade-in', trigger: 'on-click', duration: 500, delay: 0 },
  ];
  const next = duplicateSlide(deck, 1);
  const copy = next.slides[2];
  assert.deepEqual(copy.transition, source.transition);
  assert.notEqual(copy.transition, source.transition);
  assert.equal(copy.animations?.length, 1);
  assert.notEqual(copy.animations?.[0].id, 'a-src');
});

test('speaker notes parse rich inline styles and bullet lists without HTML', () => {
  const blocks = parseSpeakerNotes(
    'Welcome **back** to *today*.\n- __Important__ point\n\n*italic with **bold** inside*',
  );
  assert.equal(blocks.length, 4);
  assert.equal(blocks[0].type, 'paragraph');
  assert.deepEqual(blocks[0].runs, [
    { text: 'Welcome ' },
    { text: 'back', bold: true },
    { text: ' to ' },
    { text: 'today', italic: true },
    { text: '.' },
  ]);
  assert.equal(blocks[1].type, 'bullet');
  assert.deepEqual(blocks[1].runs, [
    { text: 'Important', underline: true },
    { text: ' point' },
  ]);
  assert.deepEqual(blocks[2].runs, []);
  assert.deepEqual(blocks[3].runs, [
    { text: 'italic with ', italic: true },
    { text: 'bold', bold: true, italic: true },
    { text: ' inside', italic: true },
  ]);
  assert.deepEqual(parseSpeakerNotes('See *this later')[0].runs, [{ text: 'See *this later' }]);
});

test('plainSpeakerNotes strips note formatting for plain-text consumers', () => {
  assert.equal(plainSpeakerNotes('**Hi** there\n- One\n- *Two*'), 'Hi there\n• One\n• Two');
});

test('speaker note formatting wraps, unwraps and bullet-lists a selection', () => {
  const bold = applySpeakerNoteFormat('Say hello', 4, 9, 'bold');
  assert.equal(bold.text, 'Say **hello**');
  assert.equal(bold.selectionStart, 6);
  assert.equal(bold.selectionEnd, 11);
  const unbold = applySpeakerNoteFormat(bold.text, bold.selectionStart, bold.selectionEnd, 'bold');
  assert.equal(unbold.text, 'Say hello');
  assert.equal(unbold.selectionStart, 4);
  assert.equal(unbold.selectionEnd, 9);
  assert.equal(applySpeakerNoteFormat('Say hello', 4, 9, 'italic').text, 'Say *hello*');
  assert.equal(applySpeakerNoteFormat('Say hello', 4, 9, 'underline').text, 'Say __hello__');
  const bullet = applySpeakerNoteFormat('One\nTwo\nThree', 0, 7, 'bullet');
  assert.equal(bullet.text, '- One\n- Two\nThree');
  const plain = applySpeakerNoteFormat(bullet.text, bullet.selectionStart, bullet.selectionEnd, 'bullet');
  assert.equal(plain.text, 'One\nTwo\nThree');
});
