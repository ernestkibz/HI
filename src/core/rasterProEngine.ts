export interface ToneSettings {
  brightness: number;
  contrast: number;
  saturation: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const NEUTRAL_TONE: ToneSettings = { brightness: 0, contrast: 0, saturation: 0 };

export function clampChannel(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function clampTone(settings: Partial<ToneSettings>): ToneSettings {
  const clamp = (value: number, limit: number): number =>
    Number.isFinite(value) ? Math.max(-limit, Math.min(limit, value)) : 0;
  return {
    brightness: clamp(settings.brightness ?? 0, 100),
    contrast: clamp(settings.contrast ?? 0, 100),
    saturation: clamp(settings.saturation ?? 0, 100),
  };
}

export function luminance(r: number, g: number, b: number): number {
  return clampChannel(0.2126 * r + 0.7152 * g + 0.0722 * b);
}

/** Apply a deterministic tonal transform to one pixel. */
export function adjustPixel(
  r: number,
  g: number,
  b: number,
  settings: Partial<ToneSettings>,
): [number, number, number] {
  const tone = clampTone(settings);
  const contrast = 1 + tone.contrast / 100;
  const brightness = (tone.brightness / 100) * 255;
  const mix = (channel: number): number => (channel - 128) * contrast + 128 + brightness;
  let nextR = mix(r);
  let nextG = mix(g);
  let nextB = mix(b);
  if (tone.saturation !== 0) {
    const gray = luminance(nextR, nextG, nextB);
    const factor = 1 + tone.saturation / 100;
    nextR = gray + (nextR - gray) * factor;
    nextG = gray + (nextG - gray) * factor;
    nextB = gray + (nextB - gray) * factor;
  }
  return [clampChannel(nextR), clampChannel(nextG), clampChannel(nextB)];
}

/** Transform an RGBA buffer in place and return it. */
export function applyToneToRgba(data: Uint8ClampedArray, settings: Partial<ToneSettings>): Uint8ClampedArray {
  for (let index = 0; index + 3 < data.length; index += 4) {
    const [r, g, b] = adjustPixel(data[index], data[index + 1], data[index + 2], settings);
    data[index] = r;
    data[index + 1] = g;
    data[index + 2] = b;
  }
  return data;
}

export interface RasterGrade {
  exposure: number;
  contrast: number;
  saturation: number;
  temperature: number;
  highlights: number;
  shadows: number;
}

export const NEUTRAL_GRADE: RasterGrade = {
  exposure: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  highlights: 0,
  shadows: 0,
};

export function clampGrade(settings: Partial<RasterGrade>): RasterGrade {
  const clamp = (value: number) => (Number.isFinite(value) ? Math.max(-100, Math.min(100, value)) : 0);
  return {
    exposure: clamp(settings.exposure ?? 0),
    contrast: clamp(settings.contrast ?? 0),
    saturation: clamp(settings.saturation ?? 0),
    temperature: clamp(settings.temperature ?? 0),
    highlights: clamp(settings.highlights ?? 0),
    shadows: clamp(settings.shadows ?? 0),
  };
}

/** Apply a six-axis photo grade while preserving alpha. */
export function gradePixel(r: number, g: number, b: number, settings: Partial<RasterGrade>): [number, number, number] {
  const grade = clampGrade(settings);
  const luma = luminance(r, g, b);
  const exposure = (grade.exposure / 100) * 110;
  const contrast = 1 + grade.contrast / 100;
  const saturation = 1 + grade.saturation / 100;
  const highlightWeight = Math.max(0, (luma - 110) / 145);
  const shadowWeight = Math.max(0, (145 - luma) / 145);
  const tonal = exposure + grade.highlights * 0.8 * highlightWeight + grade.shadows * 0.8 * shadowWeight;
  const mix = (channel: number) => (channel - 128) * contrast + 128 + tonal;
  let nextR = mix(r) + grade.temperature * 0.6;
  let nextG = mix(g);
  let nextB = mix(b) - grade.temperature * 0.6;
  const gray = luminance(nextR, nextG, nextB);
  nextR = gray + (nextR - gray) * saturation;
  nextG = gray + (nextG - gray) * saturation;
  nextB = gray + (nextB - gray) * saturation;
  return [clampChannel(nextR), clampChannel(nextG), clampChannel(nextB)];
}

export interface RasterHistogram {
  r: number[];
  g: number[];
  b: number[];
  luma: number[];
}

/** 48 bins per channel, sampled from an RGBA buffer. */
export function histogram48(data: Uint8ClampedArray): RasterHistogram {
  const histogram: RasterHistogram = {
    r: new Array<number>(48).fill(0),
    g: new Array<number>(48).fill(0),
    b: new Array<number>(48).fill(0),
    luma: new Array<number>(48).fill(0),
  };
  for (let index = 0; index + 3 < data.length; index += 4) {
    if (data[index + 3] === 0) continue;
    const bin = (value: number) => Math.min(47, Math.floor((value / 256) * 48));
    histogram.r[bin(data[index])] += 1;
    histogram.g[bin(data[index + 1])] += 1;
    histogram.b[bin(data[index + 2])] += 1;
    histogram.luma[bin(luminance(data[index], data[index + 1], data[index + 2]))] += 1;
  }
  return histogram;
}

export function normalizeRect(rect: Rect): Rect {
  return {
    x: Math.max(0, Math.round(rect.x)),
    y: Math.max(0, Math.round(rect.y)),
    width: Math.max(1, Math.round(rect.width)),
    height: Math.max(1, Math.round(rect.height)),
  };
}

export function clampRectToCanvas(rect: Rect, canvasWidth: number, canvasHeight: number): Rect {
  const safe = normalizeRect(rect);
  const x = Math.min(Math.max(0, safe.x), Math.max(0, canvasWidth - 1));
  const y = Math.min(Math.max(0, safe.y), Math.max(0, canvasHeight - 1));
  return {
    x,
    y,
    width: Math.min(safe.width, Math.max(1, canvasWidth - x)),
    height: Math.min(safe.height, Math.max(1, canvasHeight - y)),
  };
}

export function fitWithin(width: number, height: number, maxWidth: number, maxHeight: number): { width: number; height: number } {
  if (!(width > 0) || !(height > 0) || !(maxWidth > 0) || !(maxHeight > 0)) return { width: 0, height: 0 };
  const scale = Math.min(maxWidth / width, maxHeight / height, 1);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function rotatedSize(width: number, height: number, quarterTurns: number): { width: number; height: number } {
  const turns = ((Math.round(quarterTurns) % 4) + 4) % 4;
  return turns % 2 === 0 ? { width, height } : { width: height, height: width };
}

export function exportScale(canvasWidth: number, canvasHeight: number, maxEdge: number): number {
  const longest = Math.max(canvasWidth, canvasHeight);
  if (!(longest > 0) || !(maxEdge > 0)) return 1;
  return Math.min(1, maxEdge / longest);
}
