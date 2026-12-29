import assert from 'node:assert/strict';
import test from 'node:test';
import {
  describeSwatch,
  labToHex,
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

function aseWithLab(l: number, a: number, b: number): Uint8Array {
  const units = 2; // "L" followed by the UTF-16 NUL terminator
  const payloadLength = 2 + units * 2 + 4 + 12;
  const bytes = new Uint8Array(12 + 6 + payloadLength);
  const view = new DataView(bytes.buffer);
  const header = 'ASEF';
  for (let i = 0; i < header.length; i += 1) bytes[i] = header.charCodeAt(i);
  view.setUint16(4, 1, false);
  view.setUint16(6, 0, false);
  view.setUint32(8, 1, false);
  view.setUint16(12, 0x0001, false);
  view.setUint32(14, payloadLength, false);
  let position = 18;
  view.setUint16(position, units, false);
  position += 2;
  view.setUint16(position, 'L'.charCodeAt(0), false);
  position += 4;
  const model = 'LAB ';
  for (let i = 0; i < model.length; i += 1) bytes[position + i] = model.charCodeAt(i);
  position += 4;
  view.setFloat32(position, l, false);
  view.setFloat32(position + 4, a, false);
  view.setFloat32(position + 8, b, false);
  return bytes;
}

function channels(hex: string): number[] {
  return [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
}

test('ASE reader converts LAB entries from D50 to sRGB', () => {
  const white = parseAse(aseWithLab(100, 0, 0));
  assert.equal(white.length, 1);
  assert.ok(channels(white[0]).every((value) => value >= 252), `white was ${white[0]}`);
  const red = parseAse(aseWithLab(54.29, 80.81, 69.89));
  assert.equal(red.length, 1);
  const [r, g, b] = channels(red[0]);
  assert.ok(r >= 250, `red channel ${r}`);
  assert.ok(g <= 6 && b <= 6, `green/blue ${g}/${b}`);
  assert.equal(labToHex(0, 0, 0), '#000000');
});

test('palette JSON import accepts the HI palette shape and a plain hex array', () => {
  assert.deepEqual(paletteImport('{"colors":["#FF0000","#00FF00"]}'), ['#ff0000', '#00ff00']);
  assert.deepEqual(paletteImport('["#0000ff"]'), ['#0000ff']);
  assert.throws(() => paletteImport('{"name":"x"}'), /no colour list/);
  assert.throws(() => paletteImport('["nope"]'), /no recognisable colours/);
});
