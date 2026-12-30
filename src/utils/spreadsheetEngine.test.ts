import test from 'node:test';
import assert from 'node:assert/strict';
import {
  colIndexToLetter,
  evaluateCell,
  expandRange,
  formatCellValue,
  gridToCsv,
  renameSheetRefsInFormula,
  shiftFormulaReferences,
  shiftRangeBounds,
  type GridAxis,
  type GridDelta,
  type SheetResolver,
} from './spreadsheetEngine';

test('converts column indices to Excel letters', () => {
  assert.equal(colIndexToLetter(0), 'A');
  assert.equal(colIndexToLetter(25), 'Z');
  assert.equal(colIndexToLetter(26), 'AA');
});

test('expands cell ranges accurately', () => {
  assert.deepEqual(expandRange('A1', 'B2'), ['A1', 'B1', 'A2', 'B2']);
});

test('evaluates SUM, AVERAGE, MIN, MAX, COUNT, and arithmetic', () => {
  const grid = {
    B2: '10',
    B3: '20',
    B4: '30',
    B5: '40',
    C2: '=SUM(B2:B5)',
    C3: '=AVERAGE(B2:B5)',
    C4: '=MIN(B2:B5)',
    C5: '=MAX(B2:B5)',
    C6: '=COUNT(B2:B5)',
    C7: '=(B2+B3)*2',
  };
  assert.equal(evaluateCell('C2', grid), 100);
  assert.equal(evaluateCell('C3', grid), 25);
  assert.equal(evaluateCell('C4', grid), 10);
  assert.equal(evaluateCell('C5', grid), 40);
  assert.equal(evaluateCell('C6', grid), 4);
  assert.equal(evaluateCell('C7', grid), 60);
});

test('guards against division by zero and circular references', () => {
  assert.equal(evaluateCell('A1', { A1: '=10/0' }), '#DIV/0!');
  assert.equal(evaluateCell('A1', { A1: '=B1', B1: '=A1' }), '#CYCLE!');
});

test('formats currency and exports CSV', () => {
  assert.equal(formatCellValue(1250.5, 'currency'), '$1,250.50');
  const csv = gridToCsv({ A1: 'Item', B1: 'Cost', A2: 'Steel', B2: '=10*5' }, 2, 2);
  assert.equal(csv, 'Item,Cost\nSteel,50');
});

test('evaluates cross-sheet references, ranges and quoted sheet names', () => {
  const grids: Record<string, Record<string, string>> = {
    sales: { A1: '10', A2: '20' },
    'my sheet': { B1: '7' },
    summary: {
      A1: '=Sales!A1+5',
      A2: '=SUM(Sales!A1:A2)',
      A3: "=SUM('My Sheet'!B1:B1)*2",
      A4: "='MY SHEET'!B1",
      A5: '=sales!a2',
    },
  };
  const resolver: SheetResolver = (name) => grids[name.toLowerCase()] ?? null;
  const summary = grids.summary;
  assert.equal(evaluateCell('A1', summary, new Set(), resolver), 15);
  assert.equal(evaluateCell('A2', summary, new Set(), resolver), 30);
  assert.equal(evaluateCell('A3', summary, new Set(), resolver), 14);
  assert.equal(evaluateCell('A4', summary, new Set(), resolver), 7);
  assert.equal(evaluateCell('A5', summary, new Set(), resolver), 20);
  assert.equal(gridToCsv({ A1: '=Sales!A1+1' }, 1, 1, resolver), '11');
});

test('missing sheets and cross-sheet cycles return error values', () => {
  const resolver: SheetResolver = (name) => {
    if (name.toLowerCase() === 'one') return { A1: '=Two!A1' };
    if (name.toLowerCase() === 'two') return { A1: '=One!A1' };
    return null;
  };
  assert.equal(evaluateCell('A1', { A1: '=Missing!A1' }, new Set(), resolver), '#REF!');
  assert.equal(evaluateCell('A1', { A1: '=SUM(Missing!A1:A2)' }, new Set(), resolver), '#REF!');
  assert.equal(evaluateCell('A1', { A1: '=One!A1' }, new Set(), resolver), '#CYCLE!');
});

test('renameSheetRefsInFormula rewrites quoted and unquoted sheet references', () => {
  assert.equal(renameSheetRefsInFormula('=Data!A1+Data!B2', 'Data', 'Raw'), '=Raw!A1+Raw!B2');
  assert.equal(renameSheetRefsInFormula('=data!A1', 'Data', 'Raw'), '=Raw!A1');
  assert.equal(renameSheetRefsInFormula('=Data!A1', 'Data', 'Raw Data'), "='Raw Data'!A1");
  assert.equal(renameSheetRefsInFormula("='Raw Data'!A1", 'Raw Data', 'Raw'), '=Raw!A1');
  assert.equal(renameSheetRefsInFormula('=SUM(Data!A1:A3)*2', 'Data', 'Other'), '=SUM(Other!A1:A3)*2');
  assert.equal(renameSheetRefsInFormula('=MyData!A1', 'Data', 'Raw'), '=MyData!A1');
  assert.equal(renameSheetRefsInFormula('plain Data!A1', 'Data', 'Raw'), 'plain Data!A1');
});

function shiftOptions(
  axis: GridAxis,
  at: number,
  delta: GridDelta,
  appliesTo: (sheetName: string | null) => boolean,
) {
  return { axis, at, delta, maxRows: 60, maxCols: 12, appliesTo };
}

test('shiftFormulaReferences shifts local cell refs and ranges on row insert', () => {
  const insert = shiftOptions('row', 2, 1, (name) => name === null);
  assert.equal(shiftFormulaReferences('=A1+A2', insert), '=A1+A3');
  assert.equal(shiftFormulaReferences('=SUM(A1:B3)', insert), '=SUM(A1:B4)');
  assert.equal(shiftFormulaReferences('=$A$2+B1', insert), '=$A$3+B1');
  assert.equal(shiftFormulaReferences('=Sheet2!A2+A2', insert), '=Sheet2!A2+A3');
  assert.equal(shiftFormulaReferences('=A1&"A2"', insert), '=A1&"A2"');
  assert.equal(shiftFormulaReferences('plain A2', insert), 'plain A2');
});

test('shiftFormulaReferences only shifts references that target the edited sheet', () => {
  const data = shiftOptions('row', 2, 1, (name) => name !== null && name.toLowerCase() === 'data');
  assert.equal(
    shiftFormulaReferences("=Data!A2+'Data'!B1+Other!A2", data),
    "=Data!A3+'Data'!B1+Other!A2",
  );
  const col = shiftOptions('column', 2, 1, () => true);
  assert.equal(shiftFormulaReferences('=A1+B1+SUM(A1:C1)', col), '=A1+C1+SUM(A1:D1)');
});

test('shiftFormulaReferences updates deleted refs to #REF! and shrinks ranges', () => {
  const del = shiftOptions('row', 2, -1, () => true);
  assert.equal(shiftFormulaReferences('=A2+1', del), '=#REF!+1');
  assert.equal(shiftFormulaReferences('=A3+B1', del), '=A2+B1');
  assert.equal(shiftFormulaReferences('=SUM(A1:A3)', del), '=SUM(A1:A2)');
  assert.equal(shiftFormulaReferences('=SUM(A3:A5)', del), '=SUM(A2:A4)');
  assert.equal(shiftFormulaReferences('=SUM(A2:A2)', del), '=SUM(#REF!)');
  assert.equal(shiftFormulaReferences('=Data!A2*10', del), '=#REF!*10');
  assert.equal(shiftFormulaReferences("='Raw Data'!A2", del), '=#REF!');
  assert.equal(evaluateCell('A1', { A1: shiftFormulaReferences('=A2+1', del) }), '#REF!');
  assert.equal(evaluateCell('A1', { A1: shiftFormulaReferences('=SUM(A2:A2)', del) }), '#REF!');
  const colDel = shiftOptions('column', 2, -1, () => true);
  assert.equal(shiftFormulaReferences('=B1+C1', colDel), '=#REF!+B1');
  assert.equal(shiftFormulaReferences('=SUM(A1:C1)', colDel), '=SUM(A1:B1)');
});

test('shiftRangeBounds inserts, expands, shrinks and reports deleted ranges', () => {
  const bounds = { c0: 0, c1: 1, r0: 0, r1: 2 };
  assert.deepEqual(shiftRangeBounds(bounds, 'row', 2, 1, 60, 12), { c0: 0, c1: 1, r0: 0, r1: 3 });
  assert.deepEqual(shiftRangeBounds(bounds, 'row', 4, 1, 60, 12), bounds);
  assert.deepEqual(shiftRangeBounds(bounds, 'row', 2, -1, 60, 12), { c0: 0, c1: 1, r0: 0, r1: 1 });
  assert.deepEqual(shiftRangeBounds(bounds, 'row', 4, -1, 60, 12), bounds);
  assert.equal(shiftRangeBounds({ c0: 0, c1: 0, r0: 1, r1: 1 }, 'row', 2, -1, 60, 12), null);
  assert.deepEqual(shiftRangeBounds(bounds, 'column', 2, -1, 60, 12), { c0: 0, c1: 0, r0: 0, r1: 2 });
});
