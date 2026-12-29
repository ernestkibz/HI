import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { dxfColor } from './dxf.ts';
import type { DrawingDocument, DrawingEntity } from './drawing.ts';

function rgbFromIndex(index: number) {
  const hex = dxfColor(index);
  if (/^#[0-9a-f]{6}$/i.test(hex)) {
    return rgb(
      parseInt(hex.slice(1, 3), 16) / 255,
      parseInt(hex.slice(3, 5), 16) / 255,
      parseInt(hex.slice(5, 7), 16) / 255,
    );
  }
  return rgb(0.15, 0.19, 0.25);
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
): void {
  const color = rgbFromIndex(layerColor);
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
