import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PDFDocument, PDFName } from 'pdf-lib';
import {
  demoLayout,
  flowText,
  layoutPreviewSvg,
  preflightLayout,
} from '../src/lib/layout.ts';
import { exportLayoutPdf } from '../src/lib/layout-pdf.ts';

const fontBytes = readFileSync(new URL('../src/assets/fonts/DejaVuSans.ttf', import.meta.url));
const iccBytes = readFileSync(new URL('../src/assets/profiles/sRGB.icc', import.meta.url));

test('demo story flows through all three linked frames across two A3 pages', () => {
  const document = demoLayout();
  const flow = flowText(document);
  const frames = new Set(flow.lines.map((line) => line.frameId));
  const pages = new Set(flow.lines.map((line) => line.pageIndex));
  assert.equal(document.pages.length, 2);
  assert.equal(document.pages.flatMap((page) => page.frames).length, 3);
  assert.equal(frames.size, 3);
  assert.deepEqual([...pages].sort(), [0, 1]);
  assert.equal(flow.overflow, false);
});

test('preflight reports linked overflow and font embedding', () => {
  const document = demoLayout();
  const checks = preflightLayout(document, true);
  assert.equal(checks.find((check) => check.id === 'font-embedding')?.status, 'pass');
  assert.equal(checks.find((check) => check.id === 'text-overflow')?.status, 'pass');
  document.pages.forEach((page) => page.frames.forEach((frame) => { frame.height = 20; }));
  assert.equal(preflightLayout(document, false).find((check) => check.id === 'text-overflow')?.status, 'fail');
  assert.equal(preflightLayout(document, false).find((check) => check.id === 'font-embedding')?.status, 'fail');
});

test('layout preview SVG includes the page, frames and placed text', () => {
  const preview = layoutPreviewSvg(demoLayout(), 0);
  assert.match(preview, /viewBox="0 0 1190.55 841.89"/);
  assert.match(preview, /<rect/);
  assert.match(preview, /<text/);
});

test('PDF export embeds fonts, PDF/X metadata, OutputIntent and matching TrimBox', async () => {
  const bytes = await exportLayoutPdf(demoLayout(), {
    fontBytes: new Uint8Array(fontBytes),
    iccBytes: new Uint8Array(iccBytes),
    pdfx: true,
  });
  const loaded = await PDFDocument.load(bytes);
  assert.equal(loaded.getPageCount(), 2);
  assert.equal(loaded.getTitle(), 'HI Layout export');
  assert.ok(loaded.catalog.get(PDFName.of('OutputIntents')));
  assert.ok(loaded.catalog.get(PDFName.of('Metadata')));
  const page = loaded.getPage(0);
  const trim = page.getTrimBox();
  assert.equal(trim.width, 1190.55);
  assert.equal(trim.height, 841.89);
  const raw = Buffer.from(bytes).toString('latin1');
  assert.match(raw, /\/FontFile2/);
  assert.match(raw, /PDF\/X-3:2002/);
  assert.match(raw, /\/GTS_PDFX/);
});
