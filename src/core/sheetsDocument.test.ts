import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DocumentHost, type Actor } from './documentHost';
import { ProjectSession } from './projectSession';
import { loadDocument } from './projectStore';
import { sheetCommands, sheetDocumentSpec, type SheetDocumentState } from './sheetsDocument';

const human: Actor = { id: 'human-1', kind: 'human', label: 'You' };
const now = () => '2026-01-01T00:00:00.000Z';

function host(): DocumentHost<SheetDocumentState> {
  return new DocumentHost('sheet-1', { title: 'Untitled sheet', grid: {} }, sheetCommands, { now });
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
  assert.equal(document.state.grid.B2, '=1+2');

  assert.throws(() =>
    document.execute({ command: 'sheet.setCell', args: { cell: '0', value: 'x' }, actor: human }),
  );
  const clear = document.execute({ command: 'sheet.clearCell', args: { cell: 'B2' }, actor: human });
  assert.equal(document.state.grid.B2, undefined);

  document.undo(clear.id, human);
  assert.equal(document.state.grid.B2, '=1+2');
  document.undo(set.id, human);
  assert.equal(document.state.grid.B2, undefined);
});

test('chart commands add, update and remove charts as reversible edits', () => {
  const document = host();
  document.execute({
    command: 'sheet.addChart',
    args: { id: 'chart-1', kind: 'bar', title: ' Sales ', range: 'a1:b3' },
    actor: human,
  });
  assert.deepEqual(document.state.charts, [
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
  assert.deepEqual(document.state.charts, [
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
  assert.deepEqual(document.state.charts, []);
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
    grid: { A1: 'Item', B1: 'Value', A2: 'Tea', B2: '4' },
    charts: [{ id: 'chart-1', kind: 'pie', title: 'Share', range: 'A1:B2' }],
  });

  document.undo(replace.id, human);
  assert.equal(document.state.title, 'Untitled sheet');
  assert.deepEqual(document.state.charts, [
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

test('charts are saved with the sheet and restored when the project is reopened', async () => {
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
    await first.flush();

    const saved = await loadDocument<SheetDocumentState>(root, 'sheet-1');
    assert.equal(saved?.state.charts?.[0].kind, 'line');

    const second = await ProjectSession.open(root, { now });
    const reopened = await second.attachDocument(sheetDocumentSpec);
    assert.deepEqual(reopened.state.charts, [
      { id: 'chart-1', kind: 'line', title: 'Trend', range: 'A1:B3' },
    ]);
    assert.equal(reopened.state.grid.A1, 'Month');
    await second.flush();
  });
});
