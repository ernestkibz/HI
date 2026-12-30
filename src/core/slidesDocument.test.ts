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
