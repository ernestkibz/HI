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

export interface CadLayout {
  id: string;
  name: string;
  paper: PaperName;
  orientation: PaperOrientation;
  viewports: CadViewport[];
  plotGreyscale: boolean;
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
