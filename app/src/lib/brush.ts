/** HI-owned brush preset serialisation, dab dynamics and dab interpolation (S9 DS-5, DS-7). */

export type BrushTip = 'round-soft' | 'round-hard' | 'flat' | 'fan';

export interface BrushPreset {
  id: string;
  label: string;
  size: number;
  hardness: number;
  opacity: number;
  spacing: number;
  color: string;
  erase: boolean;
  /** Flow applied to each dab (0..1). */
  flow: number;
  /** Tip rotation in degrees. */
  angle: number;
  /** 1 = circular, lower = flattened ellipse. */
  roundness: number;
  tip: BrushTip;
  /** Scatter radius as a fraction of brush size (0..1). */
  scatter: number;
  /** Dabs per step when scattered (1..8). */
  scatterCount: number;
  opacityJitter: number;
  hueJitter: number;
  brightnessJitter: number;
  /** 0 = raw pointer, 1 = heavy weighted moving average. */
  stabilizer: number;
}

export interface BrushDab {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  color: string;
  angle: number;
  roundness: number;
  hardness: number;
  tip: BrushTip;
  flow: number;
  erase: boolean;
}

export type Rng = () => number;

/** Deterministic PRNG so dab dynamics are repeatable in tests. */
export function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let next = state;
    next = Math.imul(next ^ (next >>> 15), next | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BrushPoint {
  x: number;
  y: number;
}

export const BRUSH_CONFIG_PATH = '.hi/brushes.json';

export const DEFAULT_BRUSHES: BrushPreset[] = [
  {
    id: 'ink', label: 'Hard ink', size: 8, hardness: 1, opacity: 1, spacing: 0.15, color: '#111827', erase: false,
    flow: 1, angle: 0, roundness: 1, tip: 'round-hard', scatter: 0, scatterCount: 1,
    opacityJitter: 0, hueJitter: 0, brightnessJitter: 0, stabilizer: 0,
  },
  {
    id: 'soft', label: 'Soft round', size: 36, hardness: 0.15, opacity: 0.65, spacing: 0.2, color: '#4f8cff', erase: false,
    flow: 0.6, angle: 0, roundness: 1, tip: 'round-soft', scatter: 0, scatterCount: 1,
    opacityJitter: 0, hueJitter: 0, brightnessJitter: 0, stabilizer: 0.2,
  },
  {
    id: 'marker', label: 'Marker', size: 22, hardness: 0.8, opacity: 0.9, spacing: 0.1, color: '#e05a47', erase: false,
    flow: 0.8, angle: 0, roundness: 1, tip: 'round-hard', scatter: 0, scatterCount: 1,
    opacityJitter: 0, hueJitter: 0, brightnessJitter: 0, stabilizer: 0,
  },
  {
    id: 'eraser', label: 'Soft eraser', size: 28, hardness: 0.3, opacity: 1, spacing: 0.2, color: '#000000', erase: true,
    flow: 1, angle: 0, roundness: 1, tip: 'round-soft', scatter: 0, scatterCount: 1,
    opacityJitter: 0, hueJitter: 0, brightnessJitter: 0, stabilizer: 0.2,
  },
  {
    id: 'scatter', label: 'Scatter round', size: 14, hardness: 0.6, opacity: 0.9, spacing: 0.25, color: '#f59e0b', erase: false,
    flow: 0.7, angle: 0, roundness: 1, tip: 'round-soft', scatter: 0.4, scatterCount: 4,
    opacityJitter: 0.4, hueJitter: 0.05, brightnessJitter: 0.1, stabilizer: 0.3,
  },
];

function bounded(value: unknown, min: number, max: number, fallback: number): number {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

function hexColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

export function normalizeBrushPreset(input: unknown, fallback: BrushPreset): BrushPreset {
  if (!input || typeof input !== 'object') return { ...fallback };
  const value = input as Record<string, unknown>;
  const id = typeof value.id === 'string' && value.id.trim() ? value.id.trim().slice(0, 40) : fallback.id;
  return {
    id,
    label:
      typeof value.label === 'string' && value.label.trim()
        ? value.label.trim().slice(0, 60)
        : fallback.label,
    size: bounded(value.size, 1, 400, fallback.size),
    hardness: bounded(value.hardness, 0, 1, fallback.hardness),
    opacity: bounded(value.opacity, 0.01, 1, fallback.opacity),
    spacing: bounded(value.spacing, 0.05, 2, fallback.spacing),
    color: hexColor(value.color, fallback.color),
    erase: typeof value.erase === 'boolean' ? value.erase : fallback.erase,
    flow: bounded(value.flow, 0.01, 1, fallback.flow),
    angle: bounded(value.angle, -180, 180, fallback.angle),
    roundness: bounded(value.roundness, 0.05, 1, fallback.roundness),
    tip: tipOf(value.tip, fallback.tip),
    scatter: bounded(value.scatter, 0, 1, fallback.scatter),
    scatterCount: Math.round(bounded(value.scatterCount, 1, 8, fallback.scatterCount)),
    opacityJitter: bounded(value.opacityJitter, 0, 1, fallback.opacityJitter),
    hueJitter: bounded(value.hueJitter, 0, 1, fallback.hueJitter),
    brightnessJitter: bounded(value.brightnessJitter, 0, 1, fallback.brightnessJitter),
    stabilizer: bounded(value.stabilizer, 0, 0.95, fallback.stabilizer),
  };
}

function tipOf(value: unknown, fallback: BrushTip): BrushTip {
  return value === 'round-soft' || value === 'round-hard' || value === 'flat' || value === 'fan' ? value : fallback;
}

/** Invalid or empty configuration falls back to the built-in brushes. */
export function parseBrushPresets(text: string | null | undefined): BrushPreset[] {
  if (!text) return DEFAULT_BRUSHES.map((preset) => ({ ...preset }));
  try {
    const parsed: unknown = JSON.parse(text);
    const values = Array.isArray(parsed)
      ? parsed
      : (parsed as { presets?: unknown } | null)?.presets;
    if (!Array.isArray(values) || values.length === 0) {
      return DEFAULT_BRUSHES.map((preset) => ({ ...preset }));
    }
    const presets = values.slice(0, 24).map((item, index) =>
      normalizeBrushPreset(item, DEFAULT_BRUSHES[index % DEFAULT_BRUSHES.length]),
    );
    const seen = new Set<string>();
    return presets.map((preset, index) => {
      let id = preset.id || `brush-${index}`;
      if (seen.has(id)) id = `${id}-${index}`;
      seen.add(id);
      return { ...preset, id };
    });
  } catch {
    return DEFAULT_BRUSHES.map((preset) => ({ ...preset }));
  }
}

export function serializeBrushPresets(presets: BrushPreset[]): string {
  return JSON.stringify({ version: 1, presets }, null, 2) + '\n';
}

/** Points spaced along a segment for the dab renderer. Includes the final point. */
export function stampPoints(from: BrushPoint, to: BrushPoint, size: number, spacing: number): BrushPoint[] {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const step = Math.max(0.5, size * Math.max(0.05, spacing));
  const count = Math.max(1, Math.ceil(distance / step));
  const points: BrushPoint[] = [];
  for (let index = 1; index <= count; index += 1) {
    const t = index / count;
    points.push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
  }
  return points;
}

/* ----------------------------- dynamics ------------------------------ */

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [Number.parseInt(value.slice(0, 2), 16), Number.parseInt(value.slice(2, 4), 16), Number.parseInt(value.slice(4, 6), 16)];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const lightness = (max + min) / 2;
  let hue = 0;
  let saturation = 0;
  if (max !== min) {
    const delta = max - min;
    saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    if (max === rn) hue = (gn - bn) / delta + (gn < bn ? 6 : 0);
    else if (max === gn) hue = (bn - rn) / delta + 2;
    else hue = (rn - gn) / delta + 4;
    hue /= 6;
  }
  return [hue, saturation, lightness];
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const h = ((hue % 1) + 1) % 1;
  const s = clamp(saturation, 0, 1);
  const l = clamp(lightness, 0, 1);
  const channel = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    const value = l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
    return Math.round(value * 255).toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** Applies hue/saturation/brightness jitter to a hex colour. */
export function jitterColor(
  hex: string,
  jitter: { hue: number; saturation?: number; brightness: number },
  rng: Rng,
): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
  if (!jitter.hue && !jitter.brightness && !jitter.saturation) return hex;
  const [r, g, b] = hexToRgb(hex);
  const [h, s, l] = rgbToHsl(r, g, b);
  const hue = h + (rng() * 2 - 1) * jitter.hue;
  const saturation = s + (rng() * 2 - 1) * (jitter.saturation ?? 0);
  const lightness = clamp(l + (rng() * 2 - 1) * jitter.brightness, 0, 1);
  return hslToHex(hue, saturation, lightness);
}

/** Weighted moving average used by the brush stabilizer. */
export function stabilizePoint(previous: BrushPoint | null, point: BrushPoint, strength: number): BrushPoint {
  if (!previous || strength <= 0) return point;
  const weight = clamp(strength, 0, 0.95);
  return {
    x: previous.x * weight + point.x * (1 - weight),
    y: previous.y * weight + point.y * (1 - weight),
  };
}

/** Builds the scattered dabs for one pointer step. */
export function brushDabsAt(preset: BrushPreset, point: BrushPoint, rng: Rng = mulberry32(1)): BrushDab[] {
  const dabs: BrushDab[] = [];
  const count = preset.scatter > 0 ? Math.max(1, preset.scatterCount) : 1;
  for (let index = 0; index < count; index += 1) {
    const spreadAngle = rng() * Math.PI * 2;
    const spreadRadius = Math.sqrt(rng()) * preset.scatter * preset.size;
    const x = point.x + Math.cos(spreadAngle) * spreadRadius;
    const y = point.y + Math.sin(spreadAngle) * spreadRadius;
    const alpha = clamp(preset.opacity * (1 - preset.opacityJitter * rng()), 0.01, 1);
    dabs.push({
      x,
      y,
      radius: Math.max(0.5, preset.size / 2),
      alpha,
      color: jitterColor(
        preset.color,
        { hue: preset.hueJitter, brightness: preset.brightnessJitter },
        rng,
      ),
      angle: preset.angle,
      roundness: preset.roundness,
      hardness: preset.hardness,
      tip: preset.tip,
      flow: preset.flow,
      erase: preset.erase,
    });
  }
  return dabs;
}

/** Interpolates a full stroke between two pointer positions. */
export function strokeDabs(
  preset: BrushPreset,
  from: BrushPoint,
  to: BrushPoint,
  rng: Rng = mulberry32(1),
): BrushDab[] {
  const points = stampPoints(from, to, preset.size, preset.spacing);
  const dabs: BrushDab[] = [];
  for (const point of points) dabs.push(...brushDabsAt(preset, point, rng));
  return dabs;
}
