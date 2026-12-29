import {
  PDFDocument, StandardFonts, degrees, rgb, clip, endPath, popGraphicsState, pushGraphicsState, rectangle,
  type PDFFont, type PDFPage,
} from 'pdf-lib';
import { dxfColor } from './dxf.ts';
import type { DrawingDocument, DrawingEntity } from './drawing.ts';
import { paperSize, viewportPaperRect, viewportShowsLayer, type CadLayout } from './cad-layout.ts';
import { hatchPatternLines } from './cad-hatch.ts';
import { arcPoint, DEFAULT_DIMENSION_STYLE, dimensionShape } from './cad-dimension.ts';

function rgbFromIndex(index: number, grey = false) {
  const hex = dxfColor(index);
  if (/^#[0-9a-f]{6}$/i.test(hex)) {
    const red = parseInt(hex.slice(1, 3), 16) / 255;
    const green = parseInt(hex.slice(3, 5), 16) / 255;
    const blue = parseInt(hex.slice(5, 7), 16) / 255;
    if (grey) {
      const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      return rgb(luminance, luminance, luminance);
    }
    return rgb(red, green, blue);
  }
  return grey ? rgb(0.2, 0.2, 0.2) : rgb(0.15, 0.19, 0.25);
}

function boundsOf(drawing: DrawingDocument): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const entity of drawing.entities) {
    if (entity.type === 'circle') {
      const [x, y] = entity.points[0] ?? [0, 0];
      const r = entity.radius ?? 1;
      minX = Math.min(minX, x - r); maxX = Math.max(maxX, x + r);
      minY = Math.min(minY, y - r); maxY = Math.max(maxY, y + r);
    } else if (entity.type === 'text') {
      const [x, y] = entity.points[0] ?? [0, 0];
      const h = entity.height ?? 2.5;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x + (entity.text?.length ?? 0) * h * 0.55);
      minY = Math.min(minY, y - h * 0.2); maxY = Math.max(maxY, y + h);
    } else if (entity.type === 'dimension' && entity.points.length >= 2) {
      const [p1, p2] = entity.points;
      const length = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) || 1;
      const nx = -(p2[1] - p1[1]) / length;
      const ny = (p2[0] - p1[0]) / length;
      const offset = entity.offset ?? 0;
      for (const [x, y] of [p1, p2, [p1[0] + nx * offset, p1[1] + ny * offset], [p2[0] + nx * offset, p2[1] + ny * offset]] as [number, number][]) {
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
    } else {
      for (const [x, y] of entity.points) {
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
    }
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 100, maxY: 100 };
  return { minX, minY, maxX, maxY };
}

function drawEntity(
  page: PDFPage,
  entity: DrawingEntity,
  layerColor: number,
  mapX: (x: number) => number,
  mapY: (y: number) => number,
  scale: number,
  font: PDFFont,
  grey = false,
): void {
  const color = rgbFromIndex(layerColor, grey);
  const thickness = Math.max(0.35, Math.min(1.2, scale * 0.15));
  if (entity.type === 'line' || entity.type === 'polyline') {
    const points = entity.points;
    if (points.length < 2) return;
    const limit = entity.closed ? points.length : points.length - 1;
    for (let index = 0; index < limit; index += 1) {
      const start = points[index];
      const end = points[(index + 1) % points.length];
      page.drawLine({
        start: { x: mapX(start[0]), y: mapY(start[1]) },
        end: { x: mapX(end[0]), y: mapY(end[1]) },
        thickness,
        color,
      });
    }
  } else if (entity.type === 'circle') {
    const [x, y] = entity.points[0] ?? [0, 0];
    page.drawCircle({ x: mapX(x), y: mapY(y), size: (entity.radius ?? 1) * scale, borderColor: color, borderWidth: thickness });
  } else if (entity.type === 'dimension' && entity.points.length >= 2) {
    const shape = dimensionShape({
      kind: entity.dimKind ?? 'aligned',
      points: entity.points,
      offset: entity.offset ?? 0,
      axis: entity.dimAxis,
      text: entity.text,
      style: DEFAULT_DIMENSION_STYLE,
    });
    if (!shape) return;
    for (const segment of shape.segments) {
      page.drawLine({
        start: { x: mapX(segment.from[0]), y: mapY(segment.from[1]) },
        end: { x: mapX(segment.to[0]), y: mapY(segment.to[1]) },
        thickness,
        color,
      });
    }
    if (shape.arc) {
      const arc = shape.arc;
      const steps = 24;
      let previous = arcPoint(arc, arc.startAngle);
      for (let step = 1; step <= steps; step += 1) {
        const angle = arc.startAngle + ((arc.endAngle - arc.startAngle) * step) / steps;
        const next = arcPoint(arc, angle);
        page.drawLine({
          start: { x: mapX(previous[0]), y: mapY(previous[1]) },
          end: { x: mapX(next[0]), y: mapY(next[1]) },
          thickness,
          color,
        });
        previous = next;
      }
    }
    const size = Math.max(5, Math.min(16, (shape.kind === 'angular' ? shape.arc?.radius ?? 10 : shape.value) * 0.08 * scale));
    page.drawText(shape.label, {
      x: mapX(shape.labelAt[0]), y: mapY(shape.labelAt[1]) + 3, size, font, color,
    });
  } else if (entity.type === 'hatch' && entity.points.length >= 3) {
    const path = entity.points.map(([x, y], index) => `${index ? 'L' : 'M'} ${mapX(x)} ${mapY(y)}`).join(' ') + ' Z';
    if ((entity.pattern ?? 'SOLID') === 'SOLID') {
      page.drawSvgPath(path, { x: 0, y: 0, color, opacity: 0.22, borderColor: color, borderWidth: thickness });
    } else {
      const lines = hatchPatternLines(entity.points, entity.pattern as Parameters<typeof hatchPatternLines>[1], {
        scale: entity.patternScale ?? 1,
        angle: entity.patternAngle ?? 0,
      });
      for (const line of lines) {
        page.drawLine({
          start: { x: mapX(line.from[0]), y: mapY(line.from[1]) },
          end: { x: mapX(line.to[0]), y: mapY(line.to[1]) },
          thickness: Math.max(0.2, thickness * 0.6),
          color,
        });
      }
      page.drawSvgPath(path, { x: 0, y: 0, borderColor: color, borderWidth: thickness });
    }
  } else if (entity.type === 'text') {
    const [x, y] = entity.points[0] ?? [0, 0];
    const size = Math.max(4, Math.min(48, (entity.height ?? 2.5) * scale));
    page.drawText((entity.text ?? '').replace(/[\r\n]+/g, ' '), {
      x: mapX(x), y: mapY(y), size, font, color,
      rotate: degrees(entity.rotation ?? 0),
    });
  }
}

/** Plot an editable drawing onto an A4 landscape PDF, preserving aspect ratio. */
export async function plotDrawingPdf(drawing: DrawingDocument): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([841.89, 595.28]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bounds = boundsOf(drawing);
  const margin = 42;
  const footer = 28;
  const width = Math.max(bounds.maxX - bounds.minX, 1);
  const height = Math.max(bounds.maxY - bounds.minY, 1);
  const scale = Math.min((page.getWidth() - margin * 2) / width, (page.getHeight() - margin * 2 - footer) / height);
  const offsetX = (page.getWidth() - width * scale) / 2 - bounds.minX * scale;
  const offsetY = footer + (page.getHeight() - margin - footer - height * scale) / 2 - bounds.minY * scale;
  const mapX = (x: number) => offsetX + x * scale;
  const mapY = (y: number) => offsetY + y * scale;
  for (const entity of drawing.entities) {
    const layer = drawing.layers.find((item) => item.name === entity.layer);
    drawEntity(page, entity, layer?.color ?? 7, mapX, mapY, scale, font);
  }
  page.drawText(
    `HI DXF plot - ${drawing.entities.length} entities - ${width.toFixed(2)} x ${height.toFixed(2)} mm`,
    { x: margin, y: 14, size: 8, font, color: rgb(0.35, 0.4, 0.48) },
  );
  return pdf.save();
}

const MM_TO_PT = 72 / 25.4;

/** Plots a paper-space layout: each viewport clips to its frame at its plot scale. */
export async function plotLayoutPdf(drawing: DrawingDocument, layout: CadLayout): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const paper = paperSize(layout);
  const page = pdf.addPage([paper.width * MM_TO_PT, paper.height * MM_TO_PT]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const viewport of layout.viewports) {
    const paperClip = viewportPaperRect(layout, viewport);
    if (!paperClip) continue;
    const clipX = paperClip.minX * MM_TO_PT;
    const clipY = paperClip.minY * MM_TO_PT;
    const clipWidth = (paperClip.maxX - paperClip.minX) * MM_TO_PT;
    const clipHeight = (paperClip.maxY - paperClip.minY) * MM_TO_PT;
    const mapX = (x: number) => (viewport.x + viewport.width / 2) * MM_TO_PT + ((x - viewport.centerX) / viewport.scale) * MM_TO_PT;
    const mapY = (y: number) => (viewport.y + viewport.height / 2) * MM_TO_PT + ((y - viewport.centerY) / viewport.scale) * MM_TO_PT;
    const scale = MM_TO_PT / viewport.scale;
    page.pushOperators(pushGraphicsState(), rectangle(clipX, clipY, clipWidth, clipHeight), clip(), endPath());
    for (const entity of drawing.entities) {
      const layer = drawing.layers.find((item) => item.name === entity.layer);
      if (layer?.visible === false) continue;
      if (!viewportShowsLayer(viewport, entity.layer)) continue;
      drawEntity(page, entity, layer?.color ?? 7, mapX, mapY, scale, font, layout.plotGreyscale);
    }
    page.pushOperators(popGraphicsState());
    page.drawRectangle({
      x: clipX,
      y: clipY,
      width: clipWidth,
      height: clipHeight,
      borderWidth: 0.5,
      borderColor: rgb(0.45, 0.48, 0.55),
    });
    page.drawText(`${viewport.width.toFixed(0)} x ${viewport.height.toFixed(0)} mm  -  1:${viewport.scale}`, {
      x: clipX + 4,
      y: clipY + 4,
      size: 6,
      font,
      color: rgb(0.45, 0.48, 0.55),
    });
  }
  page.drawText(`HI layout - ${layout.name} - ${paper.width} x ${paper.height} mm`, {
    x: 14,
    y: 8,
    size: 7,
    font,
    color: rgb(0.35, 0.4, 0.48),
  });
  return pdf.save();
}
