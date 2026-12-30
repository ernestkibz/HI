import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentHost } from './documentHost';
import {
  initialSlidesState,
  slidesCommands,
  slidesToText,
  type SlidesDocumentState,
} from './slidesDocument';

function newHost() {
  return new DocumentHost<SlidesDocumentState>('slides-test', initialSlidesState, slidesCommands);
}

const human = { id: 'u1', kind: 'human' as const };

test('slides.addSlide inserts after the chosen slide', () => {
  const host = newHost();
  host.execute({ command: 'slides.addSlide', args: { id: 'slide-3', afterSlideId: 'slide-1' }, actor: human });
  assert.deepEqual(host.state.slides.map((s) => s.id), ['slide-1', 'slide-3', 'slide-2']);
});

test('slides.moveSlide reorders and refuses to move past the edges', () => {
  const host = newHost();
  host.execute({ command: 'slides.moveSlide', args: { slideId: 'slide-2', direction: 'up' }, actor: human });
  assert.deepEqual(host.state.slides.map((s) => s.id), ['slide-2', 'slide-1']);
  assert.throws(() =>
    host.execute({ command: 'slides.moveSlide', args: { slideId: 'slide-2', direction: 'up' }, actor: human }),
  );
});

test('slides.removeSlide keeps at least one slide', () => {
  const host = newHost();
  host.execute({ command: 'slides.removeSlide', args: { slideId: 'slide-2' }, actor: human });
  assert.equal(host.state.slides.length, 1);
  assert.throws(() =>
    host.execute({ command: 'slides.removeSlide', args: { slideId: 'slide-1' }, actor: human }),
  );
});

test('slides.setSlideTitle and setSlideBody edit the target slide only', () => {
  const host = newHost();
  host.execute({ command: 'slides.setSlideTitle', args: { slideId: 'slide-1', title: 'Intro' }, actor: human });
  host.execute({ command: 'slides.setSlideBody', args: { slideId: 'slide-1', body: 'Point one' }, actor: human });
  assert.equal(host.state.slides[0].title, 'Intro');
  assert.equal(host.state.slides[0].body, 'Point one');
  assert.equal(host.state.slides[1].title, 'Next slide');
});

test('slides.rename trims and rejects empty titles', () => {
  const host = newHost();
  host.execute({ command: 'slides.rename', args: { title: '  Pitch deck  ' }, actor: human });
  assert.equal(host.state.title, 'Pitch deck');
  assert.throws(() => host.execute({ command: 'slides.rename', args: { title: ' ' }, actor: human }));
});

test('slidesToText numbers slides and includes bodies', () => {
  const text = slidesToText(initialSlidesState);
  assert.match(text, /^# 1\. Untitled deck/);
  assert.match(text, /# 2\. Next slide/);
});

test('layout and background commands validate and are reversible', () => {
  const host = newHost();
  host.execute({ command: 'slides.setSlideLayout', args: { slideId: 'slide-1', layout: 'blank' }, actor: human });
  assert.equal(host.state.slides[0].layout, 'blank');
  assert.throws(() =>
    host.execute({ command: 'slides.setSlideLayout', args: { slideId: 'slide-1', layout: 'grid' }, actor: human }),
  );

  host.execute({
    command: 'slides.setSlideBackground',
    args: { slideId: 'slide-1', background: '#EEF4FD' },
    actor: human,
  });
  assert.equal(host.state.slides[0].background, '#eef4fd');
  assert.throws(() =>
    host.execute({ command: 'slides.setSlideBackground', args: { slideId: 'slide-1', background: 'blue' }, actor: human }),
  );

  const cleared = host.execute({
    command: 'slides.setSlideBackground',
    args: { slideId: 'slide-1', background: '' },
    actor: human,
  });
  assert.equal(host.state.slides[0].background, undefined);
  host.undo(cleared.id, human);
  assert.equal(host.state.slides[0].background, '#eef4fd');
});

test('shape commands add, update and remove shapes as reversible edits', () => {
  const host = newHost();
  host.execute({
    command: 'slides.addShape',
    args: {
      slideId: 'slide-1',
      shape: { id: 'shape-1', kind: 'rect', x: 10, y: 20, w: 30, h: 15, fill: '#1D4ED8', text: 'Box' },
    },
    actor: human,
  });
  assert.deepEqual(host.state.slides[0].shapes, [
    { id: 'shape-1', kind: 'rect', x: 10, y: 20, w: 30, h: 15, fill: '#1d4ed8', text: 'Box' },
  ]);

  assert.throws(() =>
    host.execute({
      command: 'slides.addShape',
      args: {
        slideId: 'slide-1',
        shape: { id: 'shape-1', kind: 'rect', x: 10, y: 20, w: 30, h: 15, fill: '#1d4ed8', text: '' },
      },
      actor: human,
    }),
  );
  assert.throws(() =>
    host.execute({
      command: 'slides.addShape',
      args: {
        slideId: 'slide-1',
        shape: { id: 'shape-2', kind: 'rect', x: 80, y: 20, w: 30, h: 15, fill: '#1d4ed8', text: '' },
      },
      actor: human,
    }),
  );
  assert.throws(() =>
    host.execute({
      command: 'slides.addShape',
      args: {
        slideId: 'slide-1',
        shape: { id: 'shape-2', kind: 'star', x: 10, y: 20, w: 30, h: 15, fill: '#1d4ed8', text: '' },
      },
      actor: human,
    }),
  );

  host.execute({
    command: 'slides.updateShape',
    args: { slideId: 'slide-1', shapeId: 'shape-1', patch: { kind: 'text', fill: '#dc2626', text: 'Note' } },
    actor: human,
  });
  assert.deepEqual(host.state.slides[0].shapes?.[0], {
    id: 'shape-1',
    kind: 'text',
    x: 10,
    y: 20,
    w: 30,
    h: 15,
    fill: '#dc2626',
    text: 'Note',
  });
  assert.throws(() =>
    host.execute({
      command: 'slides.updateShape',
      args: { slideId: 'slide-1', shapeId: 'missing', patch: { text: 'x' } },
      actor: human,
    }),
  );

  host.execute({ command: 'slides.removeShape', args: { slideId: 'slide-1', shapeId: 'shape-1' }, actor: human });
  assert.deepEqual(host.state.slides[0].shapes, []);
});
