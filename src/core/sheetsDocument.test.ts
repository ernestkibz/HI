import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DocumentHost, type Actor } from './documentHost';
import { ProjectSession } from './projectSession';
import { loadDocument } from './projectStore';
import { fsProjectStorage } from './fsProjectStorage';
import {
  defaultSheet,
  normalizeSheetState,
  sheetCommands,
  sheetDocumentSpec,
  sheetResolver,
  type SheetDocumentState,
} from './sheetsDocument';
import { evaluateCell } from '../utils/spreadsheetEngine';

const human: Actor = { id: 'human-1', kind: 'human', label: 'You' };
const now = () => '2026-01-01T00:00:00.000Z';

function host(): DocumentHost<SheetDocumentState> {
  return new DocumentHost(
    'sheet-1',
    { title: 'Untitled sheet', sheets: [defaultSheet()] },
    sheetCommands,
    { now },
  );
}

function sheetById(document: DocumentHost<SheetDocumentState>, id: string) {
  const sheet = document.state.sheets.find((item) => item.id === id);
  assert.ok(sheet, `sheet ${id} exists`);
  return sheet;
}

async function withRoot(run: (root: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(path.join(tmpdir(), 'hi-sheets-'));
  try {
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }).catch(() => {});
  }
}

test('sheet.setCell and clearCell are validated and reversible', () => {
  const document = host();
  const set = document.execute({
    command: 'sheet.setCell',
    args: { cell: 'b2', value: '=1+2' },
    actor: human,
  });
  assert.equal(sheetById(document, 'sheet-1').grid.B2, '=1+2');

  assert.throws(() =>
    document.execute({ command: 'sheet.setCell', args: { cell: '0', value: 'x' }, actor: human }),
  );
  const clear = document.execute({ command: 'sheet.clearCell', args: { cell: 'B2' }, actor: human });
  assert.equal(sheetById(document, 'sheet-1').grid.B2, undefined);

  document.undo(clear.id, human);
  assert.equal(sheetById(document, 'sheet-1').grid.B2, '=1+2');
  document.undo(set.id, human);
  assert.equal(sheetById(document, 'sheet-1').grid.B2, undefined);
});

test('cell commands can target a named sheet and refuse unknown sheets', () => {
  const document = host();
  document.execute({
    command: 'sheet.addSheet',
    args: { id: 'sheet-2', name: 'Data' },
    actor: human,
  });
  document.execute({
    command: 'sheet.setCell',
    args: { sheet: 'Data', cell: 'A1', value: '42' },
    actor: human,
  });
  assert.equal(sheetById(document, 'sheet-2').grid.A1, '42');
  assert.deepEqual(sheetById(document, 'sheet-1').grid, {});
  assert.throws(() =>
    document.execute({
      command: 'sheet.setCell',
      args: { sheet: 'Missing', cell: 'A1', value: '1' },
      actor: human,
    }),
  );
});

test('sheet tabs: add, rename, move, duplicate and remove are validated and reversible', () => {
  const document = host();
  const added = document.execute({
    command: 'sheet.addSheet',
    args: { id: 'sheet-2', name: 'Summary' },
    actor: human,
  });
  assert.deepEqual(
    document.state.sheets.map((sheet) => sheet.name),
    ['Sheet1', 'Summary'],
  );

  // Duplicate names (case-insensitive) and illegal characters are refused.
  assert.throws(() =>
    document.execute({ command: 'sheet.addSheet', args: { name: 'summary' }, actor: human }),
  );
  assert.throws(() =>
    document.execute({ command: 'sheet.addSheet', args: { name: 'a/b' }, actor: human }),
  );
  assert.throws(() =>
    document.execute({ command: 'sheet.addSheet', args: { name: '' }, actor: human }),
  );
  assert.throws(() =>
    document.execute({ command: 'sheet.addSheet', args: { id: 'sheet-2' }, actor: human }),
  );

  // Rename.
  document.execute({
    command: 'sheet.renameSheet',
    args: { sheetId: 'sheet-2', name: 'Totals' },
    actor: human,
  });
  assert.equal(sheetById(document, 'sheet-2').name, 'Totals');
  assert.throws(() =>
    document.execute({
      command: 'sheet.renameSheet',
      args: { sheetId: 'sheet-2', name: 'sheet1' },
      actor: human,
    }),
  );

  // Move.
  document.execute({
    command: 'sheet.moveSheet',
    args: { sheetId: 'sheet-2', toIndex: 0 },
    actor: human,
  });
  assert.deepEqual(
    document.state.sheets.map((sheet) => sheet.id),
    ['sheet-2', 'sheet-1'],
  );
  assert.throws(() =>
    document.execute({
      command: 'sheet.moveSheet',
      args: { sheetId: 'sheet-2', toIndex: 5 },
      actor: human,
    }),
  );

  // Duplicate copies grid and charts after the source.
  document.execute({
    command: 'sheet.setCell',
    args: { sheet: 'sheet-1', cell: 'A1', value: 'Source' },
    actor: human,
  });
  document.execute({
    command: 'sheet.duplicateSheet',
    args: { sheetId: 'sheet-1', id: 'sheet-3' },
    actor: human,
  });
  assert.deepEqual(
    document.state.sheets.map((sheet) => sheet.name),
    ['Totals', 'Sheet1', 'Sheet1 (2)'],
  );
  assert.equal(sheetById(document, 'sheet-3').grid.A1, 'Source');

  // Remove, then undo restores the removed sheet.
  const removed = document.execute({
    command: 'sheet.removeSheet',
    args: { sheetId: 'sheet-3' },
    actor: human,
  });
  assert.equal(document.state.sheets.length, 2);
  document.undo(removed.id, human);
  assert.equal(sheetById(document, 'sheet-3').name, 'Sheet1 (2)');

  // Remove back to one sheet, then the last sheet cannot be removed.
  assert.ok(added.id);
  document.execute({ command: 'sheet.removeSheet', args: { sheetId: 'sheet-2' }, actor: human });
  document.execute({ command: 'sheet.removeSheet', args: { sheetId: 'sheet-3' }, actor: human });
  assert.throws(() =>
    document.execute({ command: 'sheet.removeSheet', args: { sheetId: 'sheet-1' }, actor: human }),
  );
});

test('renaming a sheet rewrites formulas that name it in every sheet', () => {
  const document = host();
  document.execute({ command: 'sheet.addSheet', args: { id: 'sheet-2', name: 'Data' } , actor: human });
  document.execute({
    command: 'sheet.setCell',
    args: { sheet: 'sheet-2', cell: 'A1', value: '7' },
    actor: human,
  });
  document.execute({
    command: 'sheet.setCell',
    args: { sheet: 'sheet-1', cell: 'A1', value: '=Data!A1+1' },
    actor: human,
  });
  document.execute({
    command: 'sheet.setCell',
    args: { sheet: 'sheet-2', cell: 'B1', value: '=SUM(Data!A1:A1)*2' },
    actor: human,
  });
  document.execute({
    command: 'sheet.renameSheet',
    args: { sheetId: 'sheet-2', name: 'Raw Data' },
    actor: human,
  });
  assert.equal(sheetById(document, 'sheet-1').grid.A1, "='Raw Data'!A1+1");
  assert.equal(sheetById(document, 'sheet-2').grid.B1, "=SUM('Raw Data'!A1:A1)*2");

  // Renaming to a plain identifier removes the quotes again.
  const renamed = document.execute({
    command: 'sheet.renameSheet',
    args: { sheetId: 'sheet-2', name: 'Raw' },
    actor: human,
  });
  assert.equal(sheetById(document, 'sheet-1').grid.A1, '=Raw!A1+1');
  document.undo(renamed.id, human);
  assert.equal(sheetById(document, 'sheet-1').grid.A1, "='Raw Data'!A1+1");
  assert.equal(sheetById(document, 'sheet-2').name, 'Raw Data');
});

test('chart commands add, update and remove charts as reversible edits', () => {
  const document = host();
  document.execute({
    command: 'sheet.addChart',
    args: { id: 'chart-1', kind: 'bar', title: ' Sales ', range: 'a1:b3' },
    actor: human,
  });
  assert.deepEqual(sheetById(document, 'sheet-1').charts, [
    { id: 'chart-1', kind: 'bar', title: 'Sales', range: 'A1:B3' },
  ]);

  assert.throws(() =>
    document.execute({
      command: 'sheet.addChart',
      args: { id: 'chart-1', kind: 'bar', title: 'Duplicate', range: 'A1:B3' },
      actor: human,
    }),
  );
  assert.throws(() =>
    document.execute({
      command: 'sheet.addChart',
      args: { id: 'chart-2', kind: 'scatter', title: 'Bad kind', range: 'A1:B3' },
      actor: human,
    }),
  );
  assert.throws(() =>
    document.execute({
      command: 'sheet.addChart',
      args: { id: 'chart-2', kind: 'line', title: 'Outside', range: 'A1:Z9' },
      actor: human,
    }),
  );

  document.execute({
    command: 'sheet.updateChart',
    args: { chartId: 'chart-1', kind: 'line', title: 'Trend', range: 'A1:C4' },
    actor: human,
  });
  assert.deepEqual(sheetById(document, 'sheet-1').charts, [
    { id: 'chart-1', kind: 'line', title: 'Trend', range: 'A1:C4' },
  ]);

  assert.throws(() =>
    document.execute({
      command: 'sheet.updateChart',
      args: { chartId: 'missing', title: 'No chart' },
      actor: human,
    }),
  );

  document.execute({
    command: 'sheet.removeChart',
    args: { chartId: 'chart-1' },
    actor: human,
  });
  assert.deepEqual(sheetById(document, 'sheet-1').charts, []);
});

test('charts are scoped to the sheet they are added to', () => {
  const document = host();
  document.execute({ command: 'sheet.addSheet', args: { id: 'sheet-2', name: 'Data' }, actor: human });
  document.execute({
    command: 'sheet.addChart',
    args: { sheet: 'sheet-2', id: 'chart-1', kind: 'pie', title: 'Share', range: 'A1:B2' },
    actor: human,
  });
  assert.deepEqual(sheetById(document, 'sheet-1').charts, []);
  assert.deepEqual(sheetById(document, 'sheet-2').charts, [
    { id: 'chart-1', kind: 'pie', title: 'Share', range: 'A1:B2' },
  ]);
  assert.throws(() =>
    document.execute({
      command: 'sheet.removeChart',
      args: { sheet: 'sheet-1', chartId: 'chart-1' },
      actor: human,
    }),
  );
});

test('replaceContent validates and replaces grid, title and charts atomically', () => {
  const document = host();
  document.execute({
    command: 'sheet.addChart',
    args: { id: 'old', kind: 'bar', title: 'Old', range: 'A1:B2' },
    actor: human,
  });

  const replace = document.execute({
    command: 'sheet.replaceContent',
    args: {
      title: 'Imported',
      grid: { A1: 'Item', B1: 'Value', A2: 'Tea', B2: '4' },
      charts: [{ id: 'chart-1', kind: 'pie', title: 'Share', range: 'A1:B2' }],
    },
    actor: human,
  });
  assert.deepEqual(document.state, {
    title: 'Imported',
    sheets: [
      {
        id: 'sheet-1',
        name: 'Sheet1',
        grid: { A1: 'Item', B1: 'Value', A2: 'Tea', B2: '4' },
        charts: [{ id: 'chart-1', kind: 'pie', title: 'Share', range: 'A1:B2' }],
      },
    ],
  });

  document.undo(replace.id, human);
  assert.equal(document.state.title, 'Untitled sheet');
  assert.deepEqual(sheetById(document, 'sheet-1').charts, [
    { id: 'old', kind: 'bar', title: 'Old', range: 'A1:B2' },
  ]);

  assert.throws(() =>
    document.execute({
      command: 'sheet.replaceContent',
      args: {
        grid: {},
        charts: [
          { id: 'same', kind: 'bar', title: 'A', range: 'A1:B2' },
          { id: 'same', kind: 'line', title: 'B', range: 'A1:B2' },
        ],
      },
      actor: human,
    }),
  );
});

test('replaceContent accepts a full multi-sheet workbook and validates sheet names', () => {
  const document = host();
  document.execute({
    command: 'sheet.replaceContent',
    args: {
      title: 'Annual',
      sheets: [
        { name: 'Q1', grid: { A1: '1' } },
        { id: 'detail', name: 'Detail', grid: { A1: '=Q1!A1*2' } },
      ],
    },
    actor: human,
  });
  assert.deepEqual(
    document.state.sheets.map((sheet) => ({ id: sheet.id, name: sheet.name })),
    [
      { id: 'sheet-1', name: 'Q1' },
      { id: 'detail', name: 'Detail' },
    ],
  );
  assert.equal(document.state.title, 'Annual');

  assert.throws(() =>
    document.execute({
      command: 'sheet.replaceContent',
      args: { sheets: [{ name: 'Same', grid: {} }, { name: 'same', grid: {} }] },
      actor: human,
    }),
  );
  assert.throws(() =>
    document.execute({
      command: 'sheet.replaceContent',
      args: { sheets: [] },
      actor: human,
    }),
  );
  assert.throws(() =>
    document.execute({
      command: 'sheet.replaceContent',
      args: { sheets: [{ name: 'A', grid: {} }, { id: 'dup', name: 'B', grid: {} }, { id: 'dup', name: 'C', grid: {} }] },
      actor: human,
    }),
  );
});

test('charts are saved with the workbook and restored when the project is reopened', async () => {
  await withRoot(async (root) => {
    const first = await ProjectSession.create(root, 'Charts', { id: 'p-1', now });
    await first.attachDocument(sheetDocumentSpec);
    await first.execute('sheet-1', {
      command: 'sheet.setCell',
      args: { cell: 'A1', value: 'Month' },
      actor: human,
    });
    await first.execute('sheet-1', {
      command: 'sheet.addChart',
      args: { id: 'chart-1', kind: 'line', title: 'Trend', range: 'A1:B3' },
      actor: human,
    });
    await first.execute('sheet-1', {
      command: 'sheet.addSheet',
      args: { id: 'sheet-2', name: 'Data' },
      actor: human,
    });
    await first.execute('sheet-1', {
      command: 'sheet.setCell',
      args: { sheet: 'sheet-2', cell: 'A1', value: '42' },
      actor: human,
    });
    await first.flush();

    const saved = await loadDocument<SheetDocumentState>(root, 'sheet-1');
    assert.equal(saved?.state.sheets[0].charts[0].kind, 'line');

    const second = await ProjectSession.open(root, { now });
    const reopened = await second.attachDocument(sheetDocumentSpec);
    assert.deepEqual(sheetById(reopened, 'sheet-1').charts, [
      { id: 'chart-1', kind: 'line', title: 'Trend', range: 'A1:B3' },
    ]);
    assert.equal(reopened.state.sheets[0].grid.A1, 'Month');
    assert.equal(sheetById(reopened, 'sheet-2').grid.A1, '42');
    assert.equal(sheetById(reopened, 'sheet-2').name, 'Data');
    await second.flush();
  });
});

test('sheet.formatCells merges formats over a range, validates input and is reversible', () => {
  const document = host();
  document.execute({
    command: 'sheet.formatCells',
    args: { range: 'a1:b2', patch: { bold: true } },
    actor: human,
  });
  assert.deepEqual(sheetById(document, 'sheet-1').formats, {
    A1: { bold: true },
    B1: { bold: true },
    A2: { bold: true },
    B2: { bold: true },
  });

  document.execute({
    command: 'sheet.formatCells',
    args: { range: 'A1', patch: { italic: true, format: 'currency' } },
    actor: human,
  });
  assert.deepEqual(sheetById(document, 'sheet-1').formats?.A1, {
    bold: true,
    italic: true,
    format: 'currency',
  });

  // Turning bold off removes the key; general resets the number format.
  document.execute({
    command: 'sheet.formatCells',
    args: { range: 'A1', patch: { bold: false, format: 'general' } },
    actor: human,
  });
  assert.deepEqual(sheetById(document, 'sheet-1').formats?.A1, { italic: true });

  assert.throws(() =>
    document.execute({
      command: 'sheet.formatCells',
      args: { range: 'A1:Z9', patch: { bold: true } },
      actor: human,
    }),
  );
  assert.throws(() =>
    document.execute({
      command: 'sheet.formatCells',
      args: { range: 'nope', patch: { bold: true } },
      actor: human,
    }),
  );
  assert.throws(() =>
    document.execute({
      command: 'sheet.formatCells',
      args: { range: 'A1', patch: { format: 'scientific' } },
      actor: human,
    }),
  );
  assert.throws(() =>
    document.execute({
      command: 'sheet.formatCells',
      args: { range: 'A1', patch: { colour: 'red' } },
      actor: human,
    }),
  );

  const cleared = document.execute({
    command: 'sheet.clearCellFormat',
    args: { range: 'A1:B2' },
    actor: human,
  });
  assert.equal(sheetById(document, 'sheet-1').formats, undefined);
  document.undo(cleared.id, human);
  assert.deepEqual(sheetById(document, 'sheet-1').formats?.A1, { italic: true });
  assert.deepEqual(sheetById(document, 'sheet-1').formats?.B2, { bold: true });
  document.undoLast(human); // undo the bold-off change
  assert.deepEqual(sheetById(document, 'sheet-1').formats?.A1, {
    bold: true,
    italic: true,
    format: 'currency',
  });
  document.undoLast(human); // undo the italic/currency change
  assert.deepEqual(sheetById(document, 'sheet-1').formats?.A1, { bold: true });
  document.undoLast(human); // undo the initial bold change
  assert.equal(sheetById(document, 'sheet-1').formats, undefined);
});

test('formats are per sheet, copied on duplicate and saved with the workbook', async () => {
  const document = host();
  document.execute({ command: 'sheet.addSheet', args: { id: 'sheet-2', name: 'Data' }, actor: human });
  document.execute({
    command: 'sheet.formatCells',
    args: { sheet: 'sheet-2', range: 'A1', patch: { bold: true, format: 'percent' } },
    actor: human,
  });
  assert.equal(sheetById(document, 'sheet-1').formats, undefined);
  assert.deepEqual(sheetById(document, 'sheet-2').formats?.A1, { bold: true, format: 'percent' });
  document.execute({
    command: 'sheet.duplicateSheet',
    args: { sheetId: 'sheet-2', id: 'sheet-3' },
    actor: human,
  });
  assert.deepEqual(sheetById(document, 'sheet-3').formats?.A1, { bold: true, format: 'percent' });

  document.execute({
    command: 'sheet.replaceContent',
    args: {
      sheets: [
        { name: 'One', grid: { A1: '10' }, formats: { A1: { bold: true, format: 'currency' } } },
        { name: 'Two', grid: { A1: '2' } },
      ],
    },
    actor: human,
  });
  assert.deepEqual(document.state.sheets[0].formats, { A1: { bold: true, format: 'currency' } });
  assert.equal(document.state.sheets[1].formats, undefined);
  assert.throws(() =>
    document.execute({
      command: 'sheet.replaceContent',
      args: { sheets: [{ name: 'Bad', grid: {}, formats: { A1: { format: 'scientific' } } }] },
      actor: human,
    }),
  );
});

test('formats are restored when the workbook is reopened', async () => {
  await withRoot(async (root) => {
    const first = await ProjectSession.create(root, 'Formats', { id: 'p-3', now });
    await first.attachDocument(sheetDocumentSpec);
    await first.execute('sheet-1', {
      command: 'sheet.setCell',
      args: { cell: 'A1', value: '1234.5' },
      actor: human,
    });
    await first.execute('sheet-1', {
      command: 'sheet.formatCells',
      args: { range: 'A1', patch: { bold: true, italic: true, format: 'currency' } },
      actor: human,
    });
    await first.flush();
    const reopened = await ProjectSession.open(root, { now }).then((session) =>
      session.attachDocument(sheetDocumentSpec),
    );
    assert.deepEqual(reopened.state.sheets[0].formats, {
      A1: { bold: true, italic: true, format: 'currency' },
    });
    assert.equal(reopened.state.sheets[0].grid.A1, '1234.5');
  });
});

test('sheet.insertRow shifts cells, formats and chart ranges and rewrites formulas', () => {
  const document = host();
  document.execute({ command: 'sheet.setCell', args: { cell: 'A1', value: 'Top' }, actor: human });
  document.execute({ command: 'sheet.setCell', args: { cell: 'A2', value: '10' }, actor: human });
  document.execute({ command: 'sheet.setCell', args: { cell: 'B2', value: '=A2*2' }, actor: human });
  document.execute({
    command: 'sheet.formatCells',
    args: { range: 'A2', patch: { bold: true } },
    actor: human,
  });
  document.execute({
    command: 'sheet.addChart',
    args: { id: 'chart-1', kind: 'bar', title: 'T', range: 'A1:B2' },
    actor: human,
  });
  const inserted = document.execute({
    command: 'sheet.insertRow',
    args: { row: 2 },
    actor: human,
  });
  const sheet = sheetById(document, 'sheet-1');
  assert.equal(sheet.grid.A1, 'Top');
  assert.equal(sheet.grid.A2, undefined);
  assert.equal(sheet.grid.A3, '10');
  assert.equal(sheet.grid.B3, '=A3*2');
  assert.equal(sheet.grid.B2, undefined);
  assert.equal(sheet.formats?.A3?.bold, true);
  assert.equal(sheet.formats?.A2, undefined);
  assert.equal(sheet.charts[0].range, 'A1:B3');
  assert.equal(evaluateCell('B3', sheet.grid), 20);

  document.undo(inserted.id, human);
  const restored = sheetById(document, 'sheet-1');
  assert.equal(restored.grid.A2, '10');
  assert.equal(restored.grid.B2, '=A2*2');
  assert.equal(restored.grid.A3, undefined);
  assert.equal(restored.formats?.A2?.bold, true);
  assert.equal(restored.charts[0].range, 'A1:B2');
});

test('row and column edits update other sheets and deleted refs become #REF!', () => {
  const document = host();
  document.execute({
    command: 'sheet.setCell',
    args: { cell: 'A1', value: '=Data!A2*10' },
    actor: human,
  });
  document.execute({ command: 'sheet.addSheet', args: { id: 'sheet-2', name: 'Data' }, actor: human });
  document.execute({
    command: 'sheet.setCell',
    args: { sheet: 'sheet-2', cell: 'A2', value: '2' },
    actor: human,
  });
  const inserted = document.execute({
    command: 'sheet.insertRow',
    args: { sheet: 'sheet-2', row: 1 },
    actor: human,
  });
  assert.equal(sheetById(document, 'sheet-1').grid.A1, '=Data!A3*10');
  assert.equal(sheetById(document, 'sheet-2').grid.A3, '2');
  document.undo(inserted.id, human);

  document.execute({ command: 'sheet.deleteRow', args: { sheet: 'sheet-2', row: 2 }, actor: human });
  assert.equal(sheetById(document, 'sheet-2').grid.A2, undefined);
  const summary = sheetById(document, 'sheet-1');
  assert.equal(summary.grid.A1, '=#REF!*10');
  assert.equal(
    evaluateCell('A1', summary.grid, new Set(), sheetResolver(document.state)),
    '#REF!',
  );
});

test('column insert and delete shift cells and formulas and invalid indices are rejected', () => {
  const document = host();
  document.execute({ command: 'sheet.setCell', args: { cell: 'A1', value: '1' }, actor: human });
  document.execute({ command: 'sheet.setCell', args: { cell: 'B1', value: '=A1+1' }, actor: human });
  document.execute({
    command: 'sheet.setCell',
    args: { cell: 'B2', value: '=SUM(A1:B1)' },
    actor: human,
  });
  const inserted = document.execute({
    command: 'sheet.insertColumn',
    args: { column: 1 },
    actor: human,
  });
  let sheet = sheetById(document, 'sheet-1');
  assert.equal(sheet.grid.B1, '1');
  assert.equal(sheet.grid.C1, '=B1+1');
  assert.equal(sheet.grid.C2, '=SUM(B1:C1)');
  assert.equal(evaluateCell('C1', sheet.grid), 2);

  document.undo(inserted.id, human);
  document.execute({ command: 'sheet.deleteColumn', args: { column: 1 }, actor: human });
  sheet = sheetById(document, 'sheet-1');
  assert.equal(sheet.grid.A1, '=#REF!+1');
  assert.equal(sheet.grid.A2, '=SUM(A1:A1)');
  assert.equal(evaluateCell('A1', sheet.grid), '#REF!');

  assert.throws(() =>
    document.execute({ command: 'sheet.insertRow', args: { row: 0 }, actor: human }),
  );
  assert.throws(() =>
    document.execute({ command: 'sheet.insertRow', args: { row: 61 }, actor: human }),
  );
  assert.throws(() =>
    document.execute({ command: 'sheet.deleteRow', args: { row: 1.5 }, actor: human }),
  );
  assert.throws(() =>
    document.execute({ command: 'sheet.insertColumn', args: { column: 13 }, actor: human }),
  );
  assert.throws(() =>
    document.execute({ command: 'sheet.deleteColumn', args: { column: 0 }, actor: human }),
  );
});

test('a workbook saved before multi-sheet support opens as one sheet named Sheet1', async () => {
  assert.deepEqual(normalizeSheetState({ title: 'Old', grid: { A1: 'x' } }), {
    title: 'Old',
    sheets: [{ id: 'sheet-1', name: 'Sheet1', grid: { A1: 'x' }, charts: [] }],
  });
  assert.deepEqual(
    normalizeSheetState({ title: 'Old', grid: { A1: 'x' }, formats: { a1: { bold: true } } }),
    {
      title: 'Old',
      sheets: [
        { id: 'sheet-1', name: 'Sheet1', grid: { A1: 'x' }, charts: [], formats: { A1: { bold: true } } },
      ],
    },
  );

  await withRoot(async (root) => {
    const session = await ProjectSession.create(root, 'Legacy', { id: 'p-2', now });
    await fsProjectStorage.saveDocument(root, {
      formatVersion: 1,
      id: 'sheet-1',
      app: 'sheets',
      title: 'sheet',
      revision: 3,
      savedAt: now(),
      state: {
        title: 'Legacy budget',
        grid: { A1: 'Item', B1: '10' },
        charts: [{ id: 'chart-1', kind: 'bar', title: 'Old chart', range: 'A1:B1' }],
      } as unknown as SheetDocumentState,
    });
    const reopened = await session.attachDocument(sheetDocumentSpec);
    assert.equal(reopened.revision, 3);
    assert.equal(reopened.state.title, 'Legacy budget');
    assert.deepEqual(reopened.state.sheets, [
      {
        id: 'sheet-1',
        name: 'Sheet1',
        grid: { A1: 'Item', B1: '10' },
        charts: [{ id: 'chart-1', kind: 'bar', title: 'Old chart', range: 'A1:B1' }],
      },
    ]);
    await session.flush();
  });
});
