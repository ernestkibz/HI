/** HI-owned raster pixel operations (S9 DS-1..DS-4). No external image engine. */
import { applyFilter, DEFAULT_FILTER, type FilterSettings } from './filters.ts';

export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface Adjustments {
  brightness: number;
  contrast: number;
  saturation: number;
  grayscale: boolean;
  sepia: boolean;
  invert: boolean;
  blur: number;
}

export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay';
export type MaskShape = 'none' | 'radial' | 'linear';
export type SelectionShape = 'rectangle' | 'ellipse';

export interface SelectionRegion {
  shape: SelectionShape;
  x: number;
  y: number;
  width: number;
  height: number;
  feather: number;
}

export const DEFAULT_ADJUSTMENTS: Adjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 100,
  grayscale: false,
  sepia: false,
  invert: false,
  blur: 0,
};

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function imageFrom(data: Uint8ClampedArray, width: number, height: number): RgbaImage {
  return { width, height, data: new Uint8ClampedArray(data) };
}

export function emptyImage(width: number, height: number): RgbaImage {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

export function hexToRgba(hex: string): [number, number, number, number] {
  const cleaned = hex.replace('#', '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((part) => part + part)
          .join('')
      : cleaned.padEnd(8, 'f').slice(0, 8);
  if (!/^[0-9a-fA-F]{8}$/.test(full)) return [0, 0, 0, 255];
  const value = Number.parseInt(full, 16);
  if (!Number.isFinite(value)) return [0, 0, 0, 255];
  return [
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  ];
}

export function rgbaToHex(r: number, g: number, b: number, a = 255): string {
  const bytes = [r, g, b, a].map((value) => value.toString(16).padStart(2, '0'));
  return `#${bytes.join('')}`;
}

/** Apply colour adjustments without changing dimensions. */
export function applyAdjustments(image: RgbaImage, options: Adjustments): RgbaImage {
  const out = imageFrom(image.data, image.width, image.height);
  const brightness = options.brightness * 2.55;
  const contrast = options.contrast * 2.55;
  const contrastFactor = (259 * (contrast + 255)) / (255 * (259 - contrast));
  const saturation = options.saturation / 100;
  const data = out.data;
  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3] === 0) continue;
    let r = data[index] + brightness;
    let g = data[index + 1] + brightness;
    let b = data[index + 2] + brightness;

    r = contrastFactor * (r - 128) + 128;
    g = contrastFactor * (g - 128) + 128;
    b = contrastFactor * (b - 128) + 128;

    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = luminance + (r - luminance) * saturation;
    g = luminance + (g - luminance) * saturation;
    b = luminance + (b - luminance) * saturation;

    if (options.grayscale) {
      const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = gray;
      g = gray;
      b = gray;
    }
    if (options.sepia) {
      const sr = 0.393 * r + 0.769 * g + 0.189 * b;
      const sg = 0.349 * r + 0.686 * g + 0.168 * b;
      const sb = 0.272 * r + 0.534 * g + 0.131 * b;
      r = sr;
      g = sg;
      b = sb;
    }
    if (options.invert) {
      r = 255 - r;
      g = 255 - g;
      b = 255 - b;
    }
    data[index] = clampByte(r);
    data[index + 1] = clampByte(g);
    data[index + 2] = clampByte(b);
  }
  return out;
}

/** Pure flip/rotate transform. Rotations are clockwise and swap dimensions when 90/270. */
export function transformImage(
  image: RgbaImage,
  options: { rotate: 0 | 90 | 180 | 270; flipHorizontal: boolean; flipVertical: boolean },
): RgbaImage {
  let current = imageFrom(image.data, image.width, image.height);
  if (options.flipHorizontal) {
    const out = emptyImage(current.width, current.height);
    for (let y = 0; y < current.height; y += 1) {
      for (let x = 0; x < current.width; x += 1) {
        const source = (y * current.width + x) * 4;
        const target = (y * current.width + (current.width - 1 - x)) * 4;
        out.data.set(current.data.subarray(source, source + 4), target);
      }
    }
    current = out;
  }
  if (options.flipVertical) {
    const out = emptyImage(current.width, current.height);
    for (let y = 0; y < current.height; y += 1) {
      for (let x = 0; x < current.width; x += 1) {
        const source = (y * current.width + x) * 4;
        const target = ((current.height - 1 - y) * current.width + x) * 4;
        out.data.set(current.data.subarray(source, source + 4), target);
      }
    }
    current = out;
  }
  if (options.rotate === 90) {
    const out = emptyImage(current.height, current.width);
    for (let y = 0; y < current.height; y += 1) {
      for (let x = 0; x < current.width; x += 1) {
        const source = (y * current.width + x) * 4;
        const target = (x * current.height + (current.height - 1 - y)) * 4;
        out.data.set(current.data.subarray(source, source + 4), target);
      }
    }
    current = out;
  } else if (options.rotate === 180) {
    const out = emptyImage(current.width, current.height);
    for (let y = 0; y < current.height; y += 1) {
      for (let x = 0; x < current.width; x += 1) {
        const source = (y * current.width + x) * 4;
        const target = ((current.height - 1 - y) * current.width + (current.width - 1 - x)) * 4;
        out.data.set(current.data.subarray(source, source + 4), target);
      }
    }
    current = out;
  } else if (options.rotate === 270) {
    const out = emptyImage(current.height, current.width);
    for (let y = 0; y < current.height; y += 1) {
      for (let x = 0; x < current.width; x += 1) {
        const source = (y * current.width + x) * 4;
        const target = ((current.width - 1 - x) * current.height + y) * 4;
        out.data.set(current.data.subarray(source, source + 4), target);
      }
    }
    current = out;
  }
  return current;
}

/** Separable box blur; radius is clamped to 32 for predictable memory and latency. */
export function boxBlur(image: RgbaImage, radius: number): RgbaImage {
  const r = Math.max(0, Math.min(32, Math.floor(radius)));
  if (r === 0) return imageFrom(image.data, image.width, image.height);
  const { width, height } = image;
  const horizontal = new Uint8ClampedArray(image.data.length);
  const out = new Uint8ClampedArray(image.data.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let rr = 0;
      let gg = 0;
      let bb = 0;
      let aa = 0;
      let count = 0;
      for (let dx = -r; dx <= r; dx += 1) {
        const sx = Math.max(0, Math.min(width - 1, x + dx));
        const source = (y * width + sx) * 4;
        rr += image.data[source];
        gg += image.data[source + 1];
        bb += image.data[source + 2];
        aa += image.data[source + 3];
        count += 1;
      }
      const target = (y * width + x) * 4;
      horizontal[target] = rr / count;
      horizontal[target + 1] = gg / count;
      horizontal[target + 2] = bb / count;
      horizontal[target + 3] = aa / count;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let rr = 0;
      let gg = 0;
      let bb = 0;
      let aa = 0;
      let count = 0;
      for (let dy = -r; dy <= r; dy += 1) {
        const sy = Math.max(0, Math.min(height - 1, y + dy));
        const source = (sy * width + x) * 4;
        rr += horizontal[source];
        gg += horizontal[source + 1];
        bb += horizontal[source + 2];
        aa += horizontal[source + 3];
        count += 1;
      }
      const target = (y * width + x) * 4;
      out[target] = rr / count;
      out[target + 1] = gg / count;
      out[target + 2] = bb / count;
      out[target + 3] = aa / count;
    }
  }
  return { width, height, data: out };
}

/** Build a white selection mask with soft edges; values are clipped to the image. */
export function selectionMask(width: number, height: number, region: SelectionRegion): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  const x0 = Math.min(region.x, region.x + region.width);
  const y0 = Math.min(region.y, region.y + region.height);
  const x1 = Math.max(region.x, region.x + region.width);
  const y1 = Math.max(region.y, region.y + region.height);
  const rx = Math.max(0.5, (x1 - x0) / 2);
  const ry = Math.max(0.5, (y1 - y0) / 2);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const feather = Math.max(0, region.feather);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      let signedDistance: number;
      if (region.shape === 'ellipse') {
        const distance = Math.hypot((px - cx) / rx, (py - cy) / ry);
        signedDistance = (1 - distance) * Math.min(rx, ry);
      } else {
        signedDistance = Math.min(px - x0, x1 - px, py - y0, y1 - py);
      }
      const value =
        feather > 0
          ? Math.max(0, Math.min(1, signedDistance / feather + 0.5))
          : signedDistance >= 0
            ? 1
            : 0;
      const index = (y * width + x) * 4;
      data[index] = Math.round(value * 255);
      data[index + 1] = Math.round(value * 255);
      data[index + 2] = Math.round(value * 255);
      data[index + 3] = 255;
    }
  }
  return { width, height, data };
}

export function invertMask(mask: RgbaImage): RgbaImage {
  const out = imageFrom(mask.data, mask.width, mask.height);
  for (let index = 0; index < out.data.length; index += 4) {
    const value = 255 - out.data[index];
    out.data[index] = value;
    out.data[index + 1] = value;
    out.data[index + 2] = value;
  }
  return out;
}

export function fillLayer(width: number, height: number, color: string): RgbaImage {
  const [r, g, b, a] = hexToRgba(color);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < data.length; index += 4) {
    data[index] = r;
    data[index + 1] = g;
    data[index + 2] = b;
    data[index + 3] = a;
  }
  return { width, height, data };
}

/** A grayscale mask suitable for compositing and export. */
export function shapeMask(width: number, height: number, shape: MaskShape): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const maxDistance = Math.max(1, Math.hypot(cx, cy));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let value = 255;
      if (shape === 'radial') {
        const distance = Math.hypot(x - cx, y - cy) / maxDistance;
        value = Math.max(0, Math.min(255, (1 - distance) * 255));
      } else if (shape === 'linear') {
        value = Math.round((width > 1 ? x / (width - 1) : 0) * 255);
      }
      const index = (y * width + x) * 4;
      data[index] = value;
      data[index + 1] = value;
      data[index + 2] = value;
      data[index + 3] = 255;
    }
  }
  return { width, height, data };
}

function blendChannel(base: number, top: number, mode: BlendMode): number {
  if (mode === 'multiply') return (base * top) / 255;
  if (mode === 'screen') return 255 - ((255 - base) * (255 - top)) / 255;
  if (mode === 'overlay') {
    return base < 128
      ? (2 * base * top) / 255
      : 255 - (2 * (255 - base) * (255 - top)) / 255;
  }
  return top;
}

export function compositeLayer(
  base: RgbaImage,
  overlay: RgbaImage,
  options: { opacity: number; blend: BlendMode; mask?: RgbaImage | null },
): RgbaImage {
  if (base.width !== overlay.width || base.height !== overlay.height) {
    throw new Error('Layer dimensions must match the base image.');
  }
  const out = imageFrom(base.data, base.width, base.height);
  const opacity = Math.max(0, Math.min(1, options.opacity));
  const mask = options.mask && options.mask.width === base.width && options.mask.height === base.height
    ? options.mask
    : null;
  for (let index = 0; index < out.data.length; index += 4) {
    const maskAlpha = mask ? mask.data[index + 3] * (mask.data[index] / 255) / 255 : 1;
    const topAlpha = (overlay.data[index + 3] / 255) * opacity * maskAlpha;
    if (topAlpha <= 0) continue;
    const baseAlpha = base.data[index + 3] / 255;
    const outAlpha = topAlpha + baseAlpha * (1 - topAlpha);
    if (outAlpha <= 0) continue;
    for (let channel = 0; channel < 3; channel += 1) {
      const blended = blendChannel(
        base.data[index + channel],
        overlay.data[index + channel],
        options.blend,
      );
      out.data[index + channel] = clampByte(
        (blended * topAlpha + base.data[index + channel] * baseAlpha * (1 - topAlpha)) / outAlpha,
      );
    }
    out.data[index + 3] = clampByte(outAlpha * 255);
  }
  return out;
}

export function flattenPipeline(
  image: RgbaImage,
  adjustments: Adjustments,
  geometry: { rotate: 0 | 90 | 180 | 270; flipHorizontal: boolean; flipVertical: boolean },
  layer: { enabled: boolean; color: string; opacity: number; blend: BlendMode; mask: MaskShape } | null,
  selection: SelectionRegion | null = null,
  filter: FilterSettings = DEFAULT_FILTER,
): RgbaImage {
  const base = transformImage(image, geometry);
  let out = applyAdjustments(base, adjustments);
  if (adjustments.blur > 0) out = boxBlur(out, adjustments.blur);
  if (layer && layer.enabled) {
    out = compositeLayer(out, fillLayer(out.width, out.height, layer.color), {
      opacity: layer.opacity,
      blend: layer.blend,
      mask: layer.mask === 'none' ? null : shapeMask(out.width, out.height, layer.mask),
    });
  }
  if (filter.kind !== 'none') out = applyFilter(out, filter);
  if (selection) {
    const mask = selectionMask(out.width, out.height, selection);
    out = compositeLayer(base, out, { opacity: 1, blend: 'normal', mask });
  }
  return out;
}
