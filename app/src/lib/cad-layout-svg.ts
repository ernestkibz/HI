/**
 * HI-owned paper-space SVG: draws a layout sheet with each viewport showing its
 * model rectangle (plot window applied) at its plot scale, clipped to the frame.
 */
import type { DrawingDocument } from './drawing.ts';
import { previewDrawing } from './drawing.ts';
import { renderDxfSvg } from './dxf.ts';
import {
  paperSize, plotWindowRect, viewportShowsLayer, type CadLayout, type CadViewport,
} from './cad-layout.ts';

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

interface InnerDrawing {
  content: string;
  extents: { minX: number; minY: number; maxX: number; maxY: number };
  pad: number;
}

function innerDrawing(drawing: DrawingDocument, hidden: string[]): InnerDrawing {
  const preview = previewDrawing(drawing);
  const { minX, minY, maxX, maxY } = preview.extents;
  const width = Math.max(maxX - minX, 1);
  const height = Math.max(maxY - minY, 1);
  const pad = Math.max(width, height) * 0.05;
  const svg = renderDxfSvg(preview, hidden);
  const content = svg
    .replace(/^<svg[^>]*>/, '')
    .replace(/^<rect[^>]*\/>/, '')
    .replace(/<\/svg>$/, '');
  return { content, extents: { minX, minY, maxX, maxY }, pad };
}

function viewportSvg(viewport: CadViewport, layout: CadLayout, drawing: DrawingDocument, paperHeight: number): string {
  const rect = plotWindowRect(layout, viewport);
  if (!rect) return '';
  const layers = (previewDrawing(drawing).layers ?? []).map((layer) => layer.name);
  const hidden = layers.filter((layer) => !viewportShowsLayer(viewport, layer));
  const inner = innerDrawing(drawing, hidden);
  const viewBoxX = rect.minX - inner.extents.minX + inner.pad;
  const viewBoxY = inner.extents.maxY - rect.maxY + inner.pad;
  const viewBoxWidth = rect.maxX - rect.minX;
  const viewBoxHeight = rect.maxY - rect.minY;
  const originX = viewport.x + viewport.width / 2;
  const originY = viewport.y + viewport.height / 2;
  const paperX = originX + (rect.minX - viewport.centerX) / viewport.scale;
  const paperY = originY + (rect.maxY - viewport.centerY) / viewport.scale;
  const paperWidth = viewBoxWidth / viewport.scale;
  const paperHeightMm = viewBoxHeight / viewport.scale;
  const top = paperHeight - paperY;
  return `<svg x="${paperX.toFixed(3)}" y="${top.toFixed(3)}" width="${paperWidth.toFixed(3)}" height="${paperHeightMm.toFixed(3)}" ` +
    `viewBox="${viewBoxX.toFixed(4)} ${viewBoxY.toFixed(4)} ${viewBoxWidth.toFixed(4)} ${viewBoxHeight.toFixed(4)}" preserveAspectRatio="none">` +
    `${inner.content}</svg>`;
}

/** Renders a layout sheet (paper-space) to an SVG string sized in millimetres. */
export function renderLayoutSvg(drawing: DrawingDocument, layout: CadLayout): string {
  const paper = paperSize(layout);
  const parts: string[] = [];
  parts.push(`<rect x="0" y="0" width="${paper.width}" height="${paper.height}" fill="#ffffff"/>`);
  for (const viewport of layout.viewports) {
    const content = viewportSvg(viewport, layout, drawing, paper.height);
    if (!content) continue;
    parts.push(content);
    const frameX = viewport.x;
    const frameY = paper.height - (viewport.y + viewport.height);
    parts.push(`<rect x="${frameX.toFixed(3)}" y="${frameY.toFixed(3)}" width="${viewport.width.toFixed(3)}" height="${viewport.height.toFixed(3)}" fill="none" stroke="#94a3b8" stroke-width="0.35"/>`);
    parts.push(`<text x="${(frameX + 1.5).toFixed(3)}" y="${(frameY + viewport.height - 1.5).toFixed(3)}" font-size="2.4" fill="#64748b">${escapeXml(viewport.width.toFixed(0))} x ${escapeXml(viewport.height.toFixed(0))} mm - 1:${viewport.scale}</text>`);
  }
  const window = layout.plotWindow;
  if (window) {
    for (const viewport of layout.viewports) {
      const rect = plotWindowRect(layout, viewport);
      if (!rect) continue;
      const originX = viewport.x + viewport.width / 2;
      const originY = viewport.y + viewport.height / 2;
      const x = originX + (rect.minX - viewport.centerX) / viewport.scale;
      const width = (rect.maxX - rect.minX) / viewport.scale;
      const height = (rect.maxY - rect.minY) / viewport.scale;
      const y = paper.height - (originY + (rect.maxY - viewport.centerY) / viewport.scale);
      parts.push(`<rect x="${x.toFixed(3)}" y="${y.toFixed(3)}" width="${width.toFixed(3)}" height="${height.toFixed(3)}" fill="none" stroke="#dc2626" stroke-width="0.3" stroke-dasharray="2 1.5"/>`);
    }
  }
  parts.push(`<text x="4" y="${(paper.height - 3).toFixed(2)}" font-size="2.6" fill="#475569">HI layout - ${escapeXml(layout.name)} - ${paper.width} x ${paper.height} mm</text>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${paper.width * 3}" height="${paper.height * 3}" viewBox="0 0 ${paper.width} ${paper.height}">${parts.join('')}</svg>`;
}
