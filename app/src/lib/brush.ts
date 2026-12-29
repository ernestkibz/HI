/** HI-owned brush preset serialisation and dab interpolation (S9 DS-5). */

export interface BrushPreset {
  id: string;
  label: string;
  size: number;
  hardness: number;
  opacity: number;
  spacing: number;
  color: string;
  erase: boolean;
}

export interface BrushPoint {
  x: number;
  y: number;
}

export const BRUSH_CONFIG_PATH = '.hi/brushes.json';

export const DEFAULT_BRUSHES: BrushPreset[] = [
  { id: 'ink', label: 'Hard ink', size: 8, hardness: 1, opacity: 1, spacing: 0.15, color: '#111827', erase: false },
  { id: 'soft', label: 'Soft round', size: 36, hardness: 0.15, opacity: 0.65, spacing: 0.2, color: '#4f8cff', erase: false },
  { id: 'marker', label: 'Marker', size: 22, hardness: 0.8, opacity: 0.9, spacing: 0.1, color: '#e05a47', erase: false },
  { id: 'eraser', label: 'Soft eraser', size: 28, hardness: 0.3, opacity: 1, spacing: 0.2, color: '#000000', erase: true },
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
  };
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
