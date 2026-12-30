import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentHost } from './documentHost';
import {
  initialRenderState,
  makeRenderSphere,
  renderCommands,
  renderScene,
  type RenderDocumentState,
} from './renderDocument';

function newHost() {
  return new DocumentHost<RenderDocumentState>('render-test', initialRenderState, renderCommands);
}

const human = { id: 'u1', kind: 'human' as const };

test('render.addSphere validates the sphere and updatesSphere rejects a zero radius', () => {
  const host = newHost();
  host.execute({
    command: 'render.addSphere',
    args: { sphere: makeRenderSphere('sphere-3', 2) },
    actor: human,
  });
  assert.equal(host.state.spheres.length, 3);
  assert.throws(() =>
    host.execute({
      command: 'render.updateSphere',
      args: { id: 'sphere-1', patch: { r: 0 } },
      actor: human,
    }),
  );
  assert.throws(() =>
    host.execute({
      command: 'render.updateSphere',
      args: { id: 'missing', patch: { r: 1 } },
      actor: human,
    }),
  );
});

test('renderScene returns an RGBA buffer of the requested size', () => {
  const width = 64;
  const height = 48;
  const pixels = renderScene(initialRenderState, width, height);
  assert.equal(pixels.length, width * height * 4);
  let opaque = true;
  for (let index = 3; index < pixels.length; index += 4) {
    if (pixels[index] !== 255) opaque = false;
  }
  assert.equal(opaque, true);
});

test('renderScene shows the spheres against the background', () => {
  const width = 64;
  const height = 48;
  const pixels = renderScene(initialRenderState, width, height);
  const background = [0x0b, 0x1a, 0x33];
  let differing = 0;
  for (let index = 0; index < pixels.length; index += 4) {
    if (
      pixels[index] !== background[0] ||
      pixels[index + 1] !== background[1] ||
      pixels[index + 2] !== background[2]
    ) {
      differing += 1;
    }
  }
  assert.ok(differing > 100, `expected spheres to cover pixels, got ${differing}`);
});

test('an empty scene renders only the background colour', () => {
  const pixels = renderScene({ ...initialRenderState, spheres: [] }, 16, 12);
  for (let index = 0; index < pixels.length; index += 4) {
    assert.equal(pixels[index], 0x0b);
    assert.equal(pixels[index + 1], 0x1a);
    assert.equal(pixels[index + 2], 0x33);
  }
});
