/**
 * HI-owned 2D CAD paper space: layouts, paper sizes and viewports that show a
 * model-space region at a named plot scale.
 */

export type PaperName = 'A4' | 'A3' | 'A2' | 'Letter';
export type PaperOrientation = 'landscape' | 'portrait';

export interface CadViewport {
  id: string;
  /** Paper-space position and size in millimetres from the lower-left corner. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Model-space point shown at the centre of the viewport. */
  centerX: number;
  centerY: number;
  /** Plot scale denominator: 50 means 1:50. */
  scale: number;
  locked: boolean;
  /** Layer names visible in this viewport; null means all layers. */
  layers: string[] | null;
}

export interface CadPlotWindow {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface CadLayout {
  id: string;
  name: string;
  paper: PaperName;
  orientation: PaperOrientation;
  viewports: CadViewport[];
  plotGreyscale: boolean;
  /** Restricts plotted model content to this rectangle; null plots the whole viewport. */
  plotWindow?: CadPlotWindow | null;
}

export const PAPER_MM: Record<PaperName, { width: number; height: number }> = {
  A4: { width: 297, height: 210 },
  A3: { width: 420, height: 297 },
  A2: { width: 594, height: 420 },
  Letter: { width: 279.4, height: 215.9 },
};

let layoutCounter = 0;
function layoutId(prefix: string): string {
  layoutCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${layoutCounter}`;
}

/** Paper size in millimetres with the orientation applied. */
export function paperSize(layout: Pick<CadLayout, 'paper' | 'orientation'>): { width: number; height: number } {
  const base = PAPER_MM[layout.paper] ?? PAPER_MM.A4;
  return layout.orientation === 'portrait'
    ? { width: base.height, height: base.width }
    : { width: base.width, height: base.height };
}

export function createLayout(name = 'Layout 1', paper: PaperName = 'A4'): CadLayout {
  return {
    id: layoutId('layout'),
    name,
    paper,
    orientation: 'landscape',
    viewports: [],
    plotGreyscale: false,
    plotWindow: null,
  };
}

export function addLayout(layouts: CadLayout[], name?: string): CadLayout[] {
  const next = name?.trim() || `Layout ${layouts.length + 1}`;
  return [...layouts, createLayout(next)];
}

export function renameLayout(layouts: CadLayout[], id: string, name: string): CadLayout[] {
  const trimmed = name.trim().slice(0, 40);
  if (!trimmed) return layouts;
  return layouts.map((layout) => (layout.id === id ? { ...layout, name: trimmed } : layout));
}

export function removeLayout(layouts: CadLayout[], id: string): CadLayout[] {
  return layouts.length > 1 ? layouts.filter((layout) => layout.id !== id) : layouts;
}

export function updateLayout(layouts: CadLayout[], id: string, patch: Partial<CadLayout>): CadLayout[] {
  return layouts.map((layout) => (layout.id === id ? { ...layout, ...patch, id: layout.id } : layout));
}

/** Adds a viewport; a scale of 0 or less is rejected. */
export function addViewport(layout: CadLayout, viewport: Omit<CadViewport, 'id'>): CadLayout {
  if (viewport.width <= 0 || viewport.height <= 0 || viewport.scale <= 0) return layout;
  return { ...layout, viewports: [...layout.viewports, { ...viewport, id: layoutId('viewport') }] };
}

export function updateViewport(layout: CadLayout, id: string, patch: Partial<CadViewport>): CadLayout {
  return {
    ...layout,
    viewports: layout.viewports.map((viewport) => (viewport.id === id ? { ...viewport, ...patch, id: viewport.id } : viewport)),
  };
}

export function removeViewport(layout: CadLayout, id: string): CadLayout {
  return { ...layout, viewports: layout.viewports.filter((viewport) => viewport.id !== id) };
}

/** Model-space rectangle visible through a viewport (drawing units). */
export function viewportModelRect(viewport: CadViewport): { minX: number; minY: number; maxX: number; maxY: number } {
  const halfWidth = (viewport.width * viewport.scale) / 2;
  const halfHeight = (viewport.height * viewport.scale) / 2;
  return {
    minX: viewport.centerX - halfWidth,
    minY: viewport.centerY - halfHeight,
    maxX: viewport.centerX + halfWidth,
    maxY: viewport.centerY + halfHeight,
  };
}

/** Sets the model centre so a drawing's extents fit the viewport at its scale. */
export function fitViewportToBounds(
  layout: CadLayout,
  id: string,
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
): CadLayout {
  const viewport = layout.viewports.find((item) => item.id === id);
  if (!viewport) return layout;
  const width = Math.max(bounds.maxX - bounds.minX, 1);
  const height = Math.max(bounds.maxY - bounds.minY, 1);
  const denominator = Math.max(width / viewport.width, height / viewport.height);
  return updateViewport(layout, id, {
    centerX: (bounds.minX + bounds.maxX) / 2,
    centerY: (bounds.minY + bounds.maxY) / 2,
    scale: viewport.locked ? viewport.scale : Math.round(denominator * 1000) / 1000,
  });
}

export function formatScale(scale: number): string {
  const value = Math.round(scale * 1000) / 1000;
  return `1:${value}`;
}

/** Parses `1:50` (or a bare denominator) into the scale denominator. */
export function parseScale(text: string): number | null {
  const value = text.trim();
  if (!value) return null;
  const match = value.match(/^1\s*:\s*([0-9]*\.?[0-9]+)$/);
  const denominator = match ? Number(match[1]) : Number(value);
  if (!Number.isFinite(denominator) || denominator <= 0) return null;
  return denominator;
}

/** Layer names visible in a viewport for an entity's layer. */
export function viewportShowsLayer(viewport: CadViewport, layer: string): boolean {
  return viewport.layers === null || viewport.layers.includes(layer);
}

/**
 * Model-space rectangle a viewport actually plots after the layout plot window
 * is applied; null when the window lies entirely outside the viewport.
 */
export function plotWindowRect(layout: CadLayout, viewport: CadViewport): CadPlotWindow | null {
  const rect = viewportModelRect(viewport);
  const window = layout.plotWindow;
  if (!window) return rect;
  const minX = Math.max(rect.minX, Math.min(window.minX, window.maxX));
  const maxX = Math.min(rect.maxX, Math.max(window.minX, window.maxX));
  const minY = Math.max(rect.minY, Math.min(window.minY, window.maxY));
  const maxY = Math.min(rect.maxY, Math.max(window.minY, window.maxY));
  if (minX >= maxX || minY >= maxY) return null;
  return { minX, minY, maxX, maxY };
}

/** Paper-space box (millimetres, y up) that a viewport plots into. */
export function viewportPaperRect(layout: CadLayout, viewport: CadViewport): CadPlotWindow | null {
  const rect = plotWindowRect(layout, viewport);
  if (!rect) return null;
  const originX = viewport.x + viewport.width / 2;
  const originY = viewport.y + viewport.height / 2;
  return {
    minX: originX + (rect.minX - viewport.centerX) / viewport.scale,
    minY: originY + (rect.minY - viewport.centerY) / viewport.scale,
    maxX: originX + (rect.maxX - viewport.centerX) / viewport.scale,
    maxY: originY + (rect.maxY - viewport.centerY) / viewport.scale,
  };
}

const PAPER_NAMES: PaperName[] = ['A4', 'A3', 'A2', 'Letter'];

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function sanitizeViewport(raw: Record<string, unknown>, index: number): CadViewport {
  const layers = Array.isArray(raw.layers) ? raw.layers.filter((item): item is string => typeof item === 'string') : null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `viewport-${index + 1}`,
    x: numberOr(raw.x, 10),
    y: numberOr(raw.y, 10),
    width: Math.max(numberOr(raw.width, 100), 1),
    height: Math.max(numberOr(raw.height, 100), 1),
    centerX: numberOr(raw.centerX, 0),
    centerY: numberOr(raw.centerY, 0),
    scale: Math.max(numberOr(raw.scale, 1), 0.001),
    locked: raw.locked === true,
    layers,
  };
}

function sanitizeWindow(raw: unknown): CadPlotWindow | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  if (typeof source.minX !== 'number' || typeof source.minY !== 'number'
    || typeof source.maxX !== 'number' || typeof source.maxY !== 'number') return null;
  const window = { minX: source.minX, minY: source.minY, maxX: source.maxX, maxY: source.maxY };
  if (![window.minX, window.minY, window.maxX, window.maxY].every(Number.isFinite)) return null;
  if (window.minX >= window.maxX || window.minY >= window.maxY) return null;
  return window;
}

/** Persists layouts as HI-owned JSON stored beside the drawing. */
export function serializeLayouts(layouts: CadLayout[]): string {
  return JSON.stringify({ format: 'hi-layouts', version: 1, layouts }, null, 2);
}

/** Restores layouts from the JSON written by serializeLayouts; invalid input yields []. */
export function parseLayouts(text: string): CadLayout[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  const record = parsed as { layouts?: unknown } | null;
  if (!record || typeof record !== 'object' || !Array.isArray(record.layouts)) return [];
  const layouts: CadLayout[] = [];
  record.layouts.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return;
    const raw = entry as Record<string, unknown>;
    const paper = PAPER_NAMES.includes(raw.paper as PaperName) ? raw.paper as PaperName : 'A4';
    const viewports = Array.isArray(raw.viewports)
      ? raw.viewports.map((item, viewportIndex) => sanitizeViewport((item ?? {}) as Record<string, unknown>, viewportIndex))
      : [];
    layouts.push({
      id: typeof raw.id === 'string' && raw.id ? raw.id : layoutId('layout'),
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 40) : `Layout ${index + 1}`,
      paper,
      orientation: raw.orientation === 'portrait' ? 'portrait' : 'landscape',
      viewports,
      plotGreyscale: raw.plotGreyscale === true,
      plotWindow: sanitizeWindow(raw.plotWindow),
    });
  });
  return layouts;
}
