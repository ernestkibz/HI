/** Palette conversion and export for DS-14. */

export type PaletteFormat = 'json' | 'css' | 'scss';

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
