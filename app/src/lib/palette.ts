/** Palette conversion and export for DS-14. */

export type PaletteFormat = 'json' | 'css' | 'scss' | 'ase';

export interface PaletteSwatch {
  hex: string;
  rgb: string;
  hsl: string;
  hsv: string;
}

function parseHex(hex: string): [number, number, number] | null {
  const match = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!match) return null;
  const value = Number.parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function hexToRgb(hex: string): [number, number, number] | null {
  return parseHex(hex);
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  let hue = 0;
  if (delta !== 0) {
    if (max === red) hue = ((green - blue) / delta) % 6;
    else if (max === green) hue = (blue - red) / delta + 2;
    else hue = (red - green) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  const lightness = (max + min) / 2;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  return [Math.round(hue), Math.round(saturation * 100), Math.round(lightness * 100)];
}

export function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  let hue = 0;
  if (delta !== 0) {
    if (max === red) hue = ((green - blue) / delta) % 6;
    else if (max === green) hue = (blue - red) / delta + 2;
    else hue = (red - green) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  return [
    Math.round(hue),
    Math.round(max === 0 ? 0 : (delta / max) * 100),
    Math.round(max * 100),
  ];
}

export function describeSwatch(hex: string): PaletteSwatch | null {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb;
  const [h, s, l] = rgbToHsl(r, g, b);
  const [hv, sv, vv] = rgbToHsv(r, g, b);
  return {
    hex: `#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('')}`,
    rgb: `rgb(${r}, ${g}, ${b})`,
    hsl: `hsl(${h}, ${s}%, ${l}%)`,
    hsv: `hsv(${hv}, ${sv}%, ${vv}%)`,
  };
}

function variableName(index: number): string {
  return `hi-color-${index + 1}`;
}

export function paletteExport(palette: string[], name: string, format: PaletteFormat): string {
  const swatches = palette
    .map(describeSwatch)
    .filter((swatch): swatch is PaletteSwatch => Boolean(swatch));
  if (format === 'ase') throw new Error('ASE is a binary palette format; use paletteToAse');
  if (format === 'json') {
    return (
      JSON.stringify(
        {
          name,
          colors: swatches.map((swatch) => swatch.hex),
          swatches,
        },
        null,
        2,
      ) + '\n'
    );
  }
  if (format === 'css') {
    return (
      `:root {\n${swatches
        .map((swatch, index) => `  --${variableName(index)}: ${swatch.hex};`)
        .join('\n')}\n}\n`
    );
  }
  return `${swatches
    .map((swatch, index) => `$${variableName(index).replace(/-/g, '_')}: ${swatch.hex};`)
    .join('\n')}\n`;
}

export function paletteFileName(name: string, format: PaletteFormat): string {
  const base =
    name
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'palette';
  return `.hi/palettes/${base}.${format}`;
}

// ── Adobe Swatch Exchange (ASE) ─────────────────────────────────────────────

class AseWriter {
  bytes: number[] = [];
  u16(value: number): void {
    this.bytes.push((value >>> 8) & 0xff, value & 0xff);
  }
  u32(value: number): void {
    this.bytes.push((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
  }
  f32(value: number): void {
    const buffer = new ArrayBuffer(4);
    new DataView(buffer).setFloat32(0, value, false);
    this.bytes.push(...new Uint8Array(buffer));
  }
  ascii(text: string): void {
    for (let i = 0; i < text.length; i += 1) this.bytes.push(text.charCodeAt(i) & 0xff);
  }
  /** A UTF-16BE name with its trailing zero and the unit count that precedes it. */
  name(text: string): void {
    this.u16(text.length + 1);
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      this.bytes.push((code >>> 8) & 0xff, code & 0xff);
    }
    this.bytes.push(0, 0);
  }
  block(type: number, content: AseWriter): void {
    this.u16(type);
    this.u32(content.bytes.length);
    this.bytes.push(...content.bytes);
  }
}

/** Serialise a palette as an Adobe Swatch Exchange binary with one named group. */
export function paletteToAse(name: string, colors: string[]): Uint8Array {
  const out = new AseWriter();
  out.ascii('ASEF');
  out.u16(1);
  out.u16(0);
  out.u32(colors.length + 2);
  const group = new AseWriter();
  group.name(name || 'Palette');
  out.block(0xc001, group);
  colors.forEach((hex, index) => {
    const rgb = parseHex(hex);
    if (!rgb) return;
    const body = new AseWriter();
    body.name(`Colour ${index + 1}`);
    body.ascii('RGB ');
    body.f32(rgb[0] / 255);
    body.f32(rgb[1] / 255);
    body.f32(rgb[2] / 255);
    body.u16(2); // normal colour
    out.block(0x0001, body);
  });
  out.block(0xc002, new AseWriter());
  return new Uint8Array(out.bytes);
}

function componentToHex(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
}

/**
 * Convert a CIELAB colour to sRGB hex. ASE "LAB " entries use the D50 white
 * point, so the XYZ result is Bradford-adapted to D65 before the sRGB matrix.
 */
export function labToHex(l: number, a: number, b: number): string {
  const fy = (l + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const pivot = 6 / 29;
  const invert = (t: number) => (t > pivot ? t ** 3 : 3 * pivot ** 2 * (t - 4 / 29));
  const x50 = 0.96422 * invert(fx);
  const y50 = invert(fy);
  const z50 = 0.82521 * invert(fz);
  const x = 0.9555766 * x50 - 0.0230393 * y50 + 0.0631636 * z50;
  const y = -0.0282895 * x50 + 1.0099416 * y50 + 0.0210077 * z50;
  const z = 0.0122982 * x50 - 0.020483 * y50 + 1.3299098 * z50;
  const linear = [
    3.2406 * x - 1.5372 * y - 0.4986 * z,
    -0.9689 * x + 1.8758 * y + 0.0415 * z,
    0.0557 * x - 0.204 * y + 1.057 * z,
  ];
  const gamma = (value: number) =>
    value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
  return `#${linear.map((value) => componentToHex(gamma(value) * 255)).join('')}`;
}

/** Read RGB, CMYK, grey and LAB colour entries from an ASE file as hex values. */
export function parseAse(bytes: Uint8Array): string[] {
  if (bytes.length < 12) throw new Error('ASE file is truncated');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== 'ASEF') {
    throw new Error('Not an Adobe Swatch Exchange file');
  }
  const major = view.getUint16(4, false);
  if (major !== 1) throw new Error(`Unsupported ASE version ${major}`);
  const blockCount = view.getUint32(8, false);
  let offset = 12;
  const colors: string[] = [];
  for (let block = 0; block < blockCount; block += 1) {
    if (offset + 6 > bytes.length) throw new Error('ASE block is truncated');
    const type = view.getUint16(offset, false);
    const length = view.getUint32(offset + 2, false);
    const start = offset + 6;
    const end = start + length;
    if (end > bytes.length) throw new Error('ASE block exceeds the file');
    if (type === 0x0001) {
      let position = start;
      if (position + 2 > end) throw new Error('ASE colour entry is truncated');
      const units = view.getUint16(position, false);
      position += 2 + units * 2;
      if (position + 4 > end) throw new Error('ASE colour entry has no colour model');
      const model = String.fromCharCode(bytes[position], bytes[position + 1], bytes[position + 2], bytes[position + 3]);
      position += 4;
      if (model === 'RGB ' && position + 12 <= end) {
        const red = view.getFloat32(position, false) * 255;
        const green = view.getFloat32(position + 4, false) * 255;
        const blue = view.getFloat32(position + 8, false) * 255;
        colors.push(`#${componentToHex(red)}${componentToHex(green)}${componentToHex(blue)}`);
      } else if (model === 'CMYK' && position + 16 <= end) {
        const c = view.getFloat32(position, false);
        const m = view.getFloat32(position + 4, false);
        const y = view.getFloat32(position + 8, false);
        const k = view.getFloat32(position + 12, false);
        colors.push(`#${componentToHex(255 * (1 - c) * (1 - k))}${componentToHex(255 * (1 - m) * (1 - k))}${componentToHex(255 * (1 - y) * (1 - k))}`);
      } else if (model === 'Gray' && position + 4 <= end) {
        const value = view.getFloat32(position, false) * 255;
        colors.push(`#${componentToHex(value)}${componentToHex(value)}${componentToHex(value)}`);
      } else if (model === 'LAB ' && position + 12 <= end) {
        const l = view.getFloat32(position, false);
        const a = view.getFloat32(position + 4, false);
        const b = view.getFloat32(position + 8, false);
        colors.push(labToHex(l, a, b));
      }
      // Other colour models are skipped rather than guessed.
    }
    offset = end;
  }
  return colors;
}

/** Import a palette from the JSON shape HI writes (or a plain array of hex). */
export function paletteImport(text: string): string[] {
  const value: unknown = JSON.parse(text);
  const list = Array.isArray(value)
    ? value
    : (value as { colors?: unknown })?.colors;
  if (!Array.isArray(list)) throw new Error('Palette JSON has no colour list');
  const colors: string[] = [];
  for (const entry of list) {
    if (typeof entry !== 'string') continue;
    const swatch = describeSwatch(entry);
    if (swatch) colors.push(swatch.hex);
  }
  if (colors.length === 0) throw new Error('Palette contains no recognisable colours');
  return colors;
}
