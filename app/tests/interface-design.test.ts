import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addInstance,
  createInterfaceDocument,
  instanceCss,
  resolveInstance,
  resizePreset,
} from '../src/lib/interface-design.ts';

test('two Button instances can show different variant states', () => {
  const base = createInterfaceDocument();
  const component = base.components[0];
  let document = addInstance(base, component.id, 'default');
  document = addInstance(document, component.id, 'default');
  assert.equal(document.instances.length, 2);
  document.instances[0].state = 'hover';
  const first = resolveInstance(document, document.instances[0]);
  const second = resolveInstance(document, document.instances[1]);
  assert.equal(first?.state, 'hover');
  assert.equal(second?.state, 'default');
  assert.notEqual(first?.fill, second?.fill);
});

test('instance text/colour overrides do not mutate the component variant', () => {
  const base = createInterfaceDocument();
  const component = base.components[0];
  let document = addInstance(base, component.id, 'default');
  document.instances[0] = {
    ...document.instances[0],
    labelOverride: 'Continue',
    colorOverride: '#12aa66',
  };
  const resolved = resolveInstance(document, document.instances[0]);
  assert.equal(resolved?.label, 'Continue');
  assert.equal(resolved?.fill, '#12aa66');
  assert.equal(component.variants[0].fill, '#4f8cff');
});

test('inspect CSS reflects the selected state', () => {
  const base = createInterfaceDocument();
  const component = base.components[0];
  let document = addInstance(base, component.id, 'default');
  document.instances[0].state = 'hover';
  const css = instanceCss(component, document.instances[0]);
  assert.match(css, /\.button:hover/);
  assert.match(css, /background-color: #2f6fe0/);
  document.instances[0].state = 'disabled';
  assert.match(instanceCss(component, document.instances[0]), /color: #8a96ad/);
});

test('device presets update the artboard size', () => {
  let document = createInterfaceDocument('desktop');
  assert.equal(document.width, 1440);
  document = resizePreset(document, 'phone');
  assert.equal(document.width, 390);
  assert.equal(document.height, 844);
});
