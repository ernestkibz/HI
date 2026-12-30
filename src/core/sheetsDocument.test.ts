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
  type SheetDocumentState,
} from './sheetsDocument';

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

test('a workbook saved before multi-sheet support opens as one sheet named Sheet1', async () => {
  assert.deepEqual(normalizeSheetState({ title: 'Old', grid: { A1: 'x' } }), {
    title: 'Old',
    sheets: [{ id: 'sheet-1', name: 'Sheet1', grid: { A1: 'x' }, charts: [] }],
  });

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
