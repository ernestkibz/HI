import type { RgbaImage } from './raster';

export type FilterKind =
  | 'none'
  | 'gaussian'
  | 'unsharp'
  | 'motion'
  | 'median'
  | 'noise'
  | 'edge'
  | 'solarize'
  | 'posterize';

export interface FilterSettings {
  kind: FilterKind;
  /** Gaussian radius / unsharp radius / motion distance. */
  radius: number;
  /** Unsharp amount (0–3), noise strength (0–128) or posterize/solarize threshold. */
  amount: number;
  angle: number;
  threshold: number;
  monochrome: boolean;
  levels: number;
  seed: number;
}

export const DEFAULT_FILTER: FilterSettings = {
  kind: 'none',
  radius: 4,
  amount: 0.8,
  angle: 0,
  threshold: 0,
  monochrome: false,
  levels: 4,
  seed: 1,
};

function copyOf(image: RgbaImage): RgbaImage {
  return { width: image.width, height: image.height, data: new Uint8ClampedArray(image.data) };
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

function gaussianKernel(radius: number, sigma: number): number[] {
  const size = Math.max(1, Math.min(30, Math.ceil(radius)));
  const weights: number[] = [];
  let sum = 0;
  for (let offset = -size; offset <= size; offset += 1) {
    const weight = Math.exp(-(offset * offset) / (2 * sigma * sigma));
    weights.push(weight);
    sum += weight;
  }
  return weights.map((weight) => weight / sum);
}

function gaussianBlur(image: RgbaImage, radius: number): RgbaImage {
  if (radius <= 0.05) return copyOf(image);
  const sigma = Math.max(0.3, radius / 2);
  const kernel = gaussianKernel(radius, sigma);
  const reach = (kernel.length - 1) / 2;
  const { width, height, data } = image;
  const horizontal = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const total = [0, 0, 0, 0];
      for (let k = -reach; k <= reach; k += 1) {
        const sourceX = clamp(x + k, 0, width - 1);
        const index = (y * width + sourceX) * 4;
        const weight = kernel[k + reach];
        for (let channel = 0; channel < 4; channel += 1) total[channel] += data[index + channel] * weight;
      }
      const index = (y * width + x) * 4;
      for (let channel = 0; channel < 4; channel += 1) horizontal[index + channel] = total[channel];
    }
  }
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const total = [0, 0, 0, 0];
      for (let k = -reach; k <= reach; k += 1) {
        const sourceY = clamp(y + k, 0, height - 1);
        const index = (sourceY * width + x) * 4;
        const weight = kernel[k + reach];
        for (let channel = 0; channel < 4; channel += 1) total[channel] += horizontal[index + channel] * weight;
      }
      const index = (y * width + x) * 4;
      for (let channel = 0; channel < 4; channel += 1) out[index + channel] = total[channel];
    }
  }
  return { width, height, data: out };
}

function unsharpMask(image: RgbaImage, radius: number, amount: number, threshold: number): RgbaImage {
  const blurred = gaussianBlur(image, radius);
  const out = copyOf(image);
  for (let index = 0; index < out.data.length; index += 4) {
    for (let channel = 0; channel < 3; channel += 1) {
      const original = image.data[index + channel];
      const difference = original - blurred.data[index + channel];
      if (Math.abs(difference) >= threshold) {
        out.data[index + channel] = clamp(original + difference * amount, 0, 255);
      }
    }
  }
  return out;
}

function motionBlur(image: RgbaImage, distance: number, angle: number): RgbaImage {
  const steps = Math.max(1, Math.min(30, Math.round(distance)));
  if (distance <= 0) return copyOf(image);
  const radians = (angle * Math.PI) / 180;
  const dx = Math.cos(radians);
  const dy = Math.sin(radians);
  const out = copyOf(image);
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const total = [0, 0, 0, 0];
      for (let sample = -steps; sample <= steps; sample += 1) {
        const sx = clamp(Math.round(x + dx * sample), 0, image.width - 1);
        const sy = clamp(Math.round(y + dy * sample), 0, image.height - 1);
        const sourceIndex = (sy * image.width + sx) * 4;
        for (let channel = 0; channel < 4; channel += 1) total[channel] += image.data[sourceIndex + channel];
      }
      const index = (y * image.width + x) * 4;
      for (let channel = 0; channel < 4; channel += 1) out.data[index + channel] = total[channel] / (steps * 2 + 1);
    }
  }
  return out;
}

function medianFilter(image: RgbaImage, radius: number): RgbaImage {
  const reach = Math.max(1, Math.min(3, Math.round(radius)));
  const out = copyOf(image);
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const values = [[], [], []] as number[][];
      for (let dy = -reach; dy <= reach; dy += 1) {
        for (let dx = -reach; dx <= reach; dx += 1) {
          const sx = clamp(x + dx, 0, image.width - 1);
          const sy = clamp(y + dy, 0, image.height - 1);
          const sourceIndex = (sy * image.width + sx) * 4;
          for (let channel = 0; channel < 3; channel += 1) values[channel].push(image.data[sourceIndex + channel]);
        }
      }
      const index = (y * image.width + x) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        values[channel].sort((a, b) => a - b);
        out.data[index + channel] = values[channel][Math.floor(values[channel].length / 2)];
      }
    }
  }
  return out;
}

function addNoise(image: RgbaImage, amount: number, monochrome: boolean, seed: number): RgbaImage {
  const out = copyOf(image);
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const base = Math.sin((x + 1) * 12.9898 + (y + 1) * 78.233 + seed * 1.618) * 43758.5453;
      const random = (base - Math.floor(base)) * 2 - 1;
      const index = (y * image.width + x) * 4;
      const shared = random * amount;
      for (let channel = 0; channel < 3; channel += 1) {
        const value = monochrome
          ? shared
          : ((Math.sin(base * (channel + 1.7) + channel) - Math.floor(Math.sin(base * (channel + 1.7) + channel))) * 2 - 1) * amount;
        out.data[index + channel] = clamp(image.data[index + channel] + value, 0, 255);
      }
    }
  }
  return out;
}

function edgeDetection(image: RgbaImage): RgbaImage {
  const out = copyOf(image);
  const luminance = (x: number, y: number) => {
    const index = (clamp(y, 0, image.height - 1) * image.width + clamp(x, 0, image.width - 1)) * 4;
    return image.data[index] * 0.299 + image.data[index + 1] * 0.587 + image.data[index + 2] * 0.114;
  };
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const gx =
        -luminance(x - 1, y - 1) +
        luminance(x + 1, y - 1) -
        2 * luminance(x - 1, y) +
        2 * luminance(x + 1, y) -
        luminance(x - 1, y + 1) +
        luminance(x + 1, y + 1);
      const gy =
        -luminance(x - 1, y - 1) -
        2 * luminance(x, y - 1) -
        luminance(x + 1, y - 1) +
        luminance(x - 1, y + 1) +
        2 * luminance(x, y + 1) +
        luminance(x + 1, y + 1);
      const value = clamp(Math.hypot(gx, gy), 0, 255);
      const index = (y * image.width + x) * 4;
      out.data[index] = value;
      out.data[index + 1] = value;
      out.data[index + 2] = value;
    }
  }
  return out;
}

function posterize(image: RgbaImage, levels: number): RgbaImage {
  const count = Math.max(2, Math.min(16, Math.round(levels)));
  const out = copyOf(image);
  for (let index = 0; index < out.data.length; index += 4) {
    for (let channel = 0; channel < 3; channel += 1) {
      const step = Math.round((image.data[index + channel] / 255) * (count - 1));
      out.data[index + channel] = (step / (count - 1)) * 255;
    }
  }
  return out;
}

function solarize(image: RgbaImage, threshold: number): RgbaImage {
  const out = copyOf(image);
  for (let index = 0; index < out.data.length; index += 4) {
    for (let channel = 0; channel < 3; channel += 1) {
      if (image.data[index + channel] > threshold) out.data[index + channel] = 255 - image.data[index + channel];
    }
  }
  return out;
}

/** Apply one non-destructive filter operation to a decoded HI image. */
export function applyFilter(image: RgbaImage, settings: FilterSettings): RgbaImage {
  switch (settings.kind) {
    case 'gaussian':
      return gaussianBlur(image, settings.radius);
    case 'unsharp':
      return unsharpMask(image, settings.radius, settings.amount, settings.threshold);
    case 'motion':
      return motionBlur(image, settings.radius, settings.angle);
    case 'median':
      return medianFilter(image, settings.radius);
    case 'noise':
      return addNoise(image, settings.amount, settings.monochrome, settings.seed);
    case 'edge':
      return edgeDetection(image);
    case 'posterize':
      return posterize(image, settings.levels);
    case 'solarize':
      return solarize(image, settings.threshold);
    default:
      return copyOf(image);
  }
}

export const FILTER_GALLERY: { id: FilterKind; label: string; detail: string }[] = [
  { id: 'none', label: 'No filter', detail: 'Pass pixels through unchanged' },
  { id: 'gaussian', label: 'Gaussian blur', detail: 'Separable soft blur' },
  { id: 'unsharp', label: 'Unsharp mask', detail: 'Sharpen soft edges' },
  { id: 'motion', label: 'Motion blur', detail: 'Directional streak' },
  { id: 'median', label: 'Median', detail: 'Reduce speckles' },
  { id: 'noise', label: 'Add noise', detail: 'Deterministic grain' },
  { id: 'edge', label: 'Find edges', detail: 'Sobel gradient' },
  { id: 'posterize', label: 'Posterize', detail: 'Reduce colour bands' },
  { id: 'solarize', label: 'Solarize', detail: 'Invert highlights' },
];
