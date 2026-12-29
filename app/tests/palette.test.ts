import assert from 'node:assert/strict';
import test from 'node:test';
import {
  describeSwatch,
  paletteExport,
  paletteFileName,
  paletteImport,
  paletteToAse,
  parseAse,
  rgbToHsl,
  rgbToHsv,
} from '../src/lib/palette.ts';

test('swatch captures hex, rgb, hsl and hsv conversions', () => {
  assert.deepEqual(rgbToHsl(255, 0, 0), [0, 100, 50]);
  assert.deepEqual(rgbToHsv(0, 128, 255), [210, 100, 100]);
  const red = describeSwatch('#ff0000');
  assert.deepEqual(red, {
    hex: '#ff0000',
    rgb: 'rgb(255, 0, 0)',
    hsl: 'hsl(0, 100%, 50%)',
    hsv: 'hsv(0, 100%, 100%)',
  });
  assert.equal(describeSwatch('invalid'), null);
});

test('palette exports JSON, CSS custom properties and SCSS variables', () => {
  const colors = ['#ff0000', '#00ff00', '#0000ff'];
  const json = JSON.parse(paletteExport(colors, 'Brand', 'json'));
  assert.equal(json.name, 'Brand');
  assert.deepEqual(json.colors, colors);
  assert.equal(json.swatches.length, 3);
  const css = paletteExport(colors, 'Brand', 'css');
  assert.match(css, /--hi-color-1: #ff0000;/);
  assert.match(css, /--hi-color-3: #0000ff;/);
  const scss = paletteExport(colors, 'Brand', 'scss');
  assert.match(scss, /\$hi_color_1: #ff0000;/);
  assert.match(scss, /\$hi_color_3: #0000ff;/);
});

test('palette file names are confined to the palette folder', () => {
  assert.equal(paletteFileName('My Logo.PNG', 'json'), '.hi/palettes/my-logo.json');
  assert.equal(paletteFileName('../../escape', 'css'), '.hi/palettes/palette.css');
  assert.equal(paletteFileName('', 'scss'), '.hi/palettes/palette.scss');
  assert.equal(paletteFileName('Brand Colours', 'ase'), '.hi/palettes/brand-colours.ase');
});

test('ASE export round-trips through the reader', () => {
  const colors = ['#ff0000', '#00ff00', '#0000ff'];
  const bytes = paletteToAse('Brand', colors);
  assert.equal(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]), 'ASEF');
  assert.deepEqual(parseAse(bytes), colors);
});

test('ASE reader rejects malformed and non-ASE data', () => {
  assert.throws(() => parseAse(new Uint8Array(4)), /truncated/);
  assert.throws(() => parseAse(new Uint8Array(16)), /Not an Adobe Swatch Exchange file/);
  assert.throws(() => parseAse(paletteToAse('x', ['#000000']).subarray(0, 14)), /truncated|exceeds/);
});

test('palette JSON import accepts the HI palette shape and a plain hex array', () => {
  assert.deepEqual(paletteImport('{"colors":["#FF0000","#00FF00"]}'), ['#ff0000', '#00ff00']);
  assert.deepEqual(paletteImport('["#0000ff"]'), ['#0000ff']);
  assert.throws(() => paletteImport('{"name":"x"}'), /no colour list/);
  assert.throws(() => paletteImport('["nope"]'), /no recognisable colours/);
});
