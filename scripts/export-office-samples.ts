/**
 * Writes one sample Writer, Sheets and Slides file from HI's own writers into
 * validate/ so independent tools (python-docx, openpyxl, python-pptx, LibreOffice)
 * can check the packages HI produces. Run: npx tsx scripts/export-office-samples.ts
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { writerToDocx } from '../src/core/docxWriter';
import { writerToPdf } from '../src/core/pdfWriter';
import { sheetToXlsx } from '../src/core/xlsxWriter';
import { slidesToPptx } from '../src/core/pptxWriter';
import { slidesToPdf } from '../src/core/slidesPdf';

const out = 'validate';

await mkdir(out, { recursive: true });

await writeFile(
  `${out}/hi-writer-sample.docx`,
  writerToDocx({
    title: 'HI validation sample',
    page: { size: 'letter', orientation: 'landscape', marginMm: 12 },
    header: 'HI validation header',
    footer: 'HI validation footer',
    blocks: [
      { id: 'b1', style: 'title', text: 'HI validation sample' },
      { id: 'b2', style: 'h1', text: 'A heading' },
      { id: 'b3', style: 'normal', text: 'A normal paragraph with two\nlines and a <tag> & quote "x".' },
      { id: 'b4', style: 'quote', text: 'A quoted line.' },
      {
        id: 'b5',
        style: 'normal',
        text: '',
        table: { rows: [['Metric', 'Value'], ['Latency', '42']] },
      },
      {
        id: 'b6',
        style: 'normal',
        text: '',
        image: {
          mime: 'image/png',
          data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
          alt: 'one pixel',
          widthPx: 1,
          heightPx: 1,
        },
      },
    ],
    comments: [
      {
        id: 'c1',
        blockId: 'b3',
        author: 'HI Reviewer',
        text: 'Check this paragraph.',
        createdAt: '2026-12-30T10:00:00.000Z',
        resolved: true,
      },
      {
        id: 'c2',
        blockId: 'b5',
        author: 'HI Reviewer',
        text: 'Check the table numbers.',
        createdAt: '2026-12-30T10:05:00.000Z',
      },
      {
        id: 'c3',
        blockId: 'b6',
        author: 'HI Reviewer',
        text: 'Replace the placeholder image.',
        createdAt: '2026-12-30T10:10:00.000Z',
      },
    ],
  }),
);

await writeFile(
  `${out}/hi-writer-sample.pdf`,
  writerToPdf({
    title: 'HI validation sample',
    blocks: [
      { id: 'b1', style: 'title', text: 'HI validation sample' },
      { id: 'b2', style: 'h1', text: 'A heading' },
      { id: 'b3', style: 'normal', text: 'A normal paragraph with text (and parentheses).' },
      {
        id: 'b4',
        style: 'normal',
        text: '',
        table: { rows: [['Metric', 'Value'], ['Latency', '42']] },
      },
    ],
    comments: [
      {
        id: 'c1',
        blockId: 'b3',
        author: 'HI Reviewer',
        text: 'PDF review note.',
        createdAt: '2026-12-30T10:00:00.000Z',
        resolved: false,
      },
      {
        id: 'c2',
        blockId: 'b4',
        author: 'HI Reviewer',
        text: 'Table note.',
        createdAt: '2026-12-30T10:05:00.000Z',
        resolved: true,
      },
    ],
  }).bytes,
);

await writeFile(
  `${out}/hi-sheets-sample.xlsx`,
  sheetToXlsx({
    title: 'HI validation sample',
    sheets: [
      {
        id: 'sheet-1',
        name: 'Sheet1',
        grid: {
          A1: 'Item',
          B1: 'Cost',
          A2: 'Tea',
          B2: '2',
          A3: 'Sum',
          B3: '=SUM(B2:B2)*3',
          B4: '=B2&"x"',
          B5: '=Detail!B2*2',
        },
        charts: [{ id: 'chart-1', kind: 'bar', title: 'Cost by item', range: 'A1:B3' }],
        formats: {
          A1: { bold: true },
          B1: { bold: true, italic: true },
          B2: { format: 'currency' },
          B3: { bold: true, format: 'number' },
          C1: { format: 'percent' },
        },
      },
      {
        id: 'sheet-2',
        name: 'Detail',
        grid: { A1: 'Tax', B1: '3', A2: 'Total', B2: '=Sheet1!B2+3' },
        charts: [{ id: 'chart-1', kind: 'line', title: 'Detail trend', range: 'A1:B2' }],
        formats: { B2: { italic: true, format: 'number' } },
      },
    ],
  }),
);

const slidesSample = {
  title: 'HI validation sample',
  slides: [
    {
      id: 's1',
      title: 'First slide',
      body: 'First point\nSecond point',
      layout: 'title-body' as const,
      background: '#eef4fd',
      shapes: [
        { id: 'box', kind: 'rect' as const, x: 10, y: 60, w: 30, h: 20, fill: '#1d4ed8', text: '' },
      ],
    },
    { id: 's2', title: 'Second slide', body: 'Only line', layout: 'title-body' as const },
  ],
};

await writeFile(`${out}/hi-slides-sample.pptx`, slidesToPptx(slidesSample));
await writeFile(`${out}/hi-slides-sample.pdf`, slidesToPdf(slidesSample).bytes);

console.log(`wrote office samples to ${out}/`);
