import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FormulaEngine,
  FUNCTION_NAMES,
  FUNCTION_SIGNATURES,
  formulaAutocomplete,
  listFormulaReferences,
} from '../src/lib/spreadsheet/formula.ts';
import type { WorkbookData } from '../src/lib/spreadsheet/model.ts';
import { createTableFromRange } from '../src/lib/spreadsheet/model.ts';
import { FormulaError } from '../src/lib/spreadsheet/formula-types.ts';

function makeEngine(
  sheets: { name: string; rows: string[][] }[],
  options: { definedNames?: { name: string; refersTo: string; sheet?: string }[]; iterative?: boolean; maxIterations?: number; tolerance?: number } = {},
) {
  const wb: WorkbookData = {
    sheets,
    format: 'xlsx',
    definedNames: options.definedNames || [],
    activeSheet: 0,
  };
  const engine = new FormulaEngine(wb, {
    now: new Date(Date.UTC(2026, 0, 15, 12, 0, 0)),
    iterative: options.iterative,
    maxIterations: options.maxIterations,
    tolerance: options.tolerance,
  });
  engine.recalc();
  return { wb, engine };
}

function evalOne(formula: string, extraSheets: { name: string; rows: string[][] }[] = []): string {
  const { engine } = makeEngine([{ name: 'Sheet1', rows: [[formula]] }, ...extraSheets]);
  return engine.getDisplay(0, 0, 0);
}

test('OF-12: formula library exposes 150+ HI-owned functions with signatures', () => {
  assert.ok(FUNCTION_NAMES.length >= 150, `expected 150+ functions, got ${FUNCTION_NAMES.length}`);
  const required = [
    'CONCAT', 'TEXTJOIN', 'PROPER', 'SUBSTITUTE', 'TEXT', 'VALUE', 'CHAR', 'CODE', 'EXACT',
    'TODAY', 'NOW', 'DATE', 'NETWORKDAYS.INTL', 'WORKDAY', 'EDATE', 'EOMONTH', 'DATEDIF', 'ISOWEEKNUM',
    'IF', 'IFS', 'IFERROR', 'IFNA', 'SWITCH', 'XOR', 'CHOOSE',
    'SUMIFS', 'SUMPRODUCT', 'AVERAGEIF', 'MROUND', 'FLOOR', 'CEILING', 'RANDBETWEEN', 'ATAN2',
    'VLOOKUP', 'HLOOKUP', 'XLOOKUP', 'XMATCH', 'INDEX', 'MATCH', 'OFFSET', 'INDIRECT', 'ADDRESS',
    'TRANSPOSE', 'UNIQUE', 'SORT', 'SORTBY', 'FILTER', 'SEQUENCE', 'TAKE', 'DROP', 'HSTACK', 'VSTACK',
    'STDEV', 'STDEVA', 'VAR', 'PERCENTILE', 'QUARTILE', 'RANK', 'LARGE', 'SMALL', 'GEOMEAN', 'HARMEAN',
    'CORREL', 'COVARIANCE.P', 'PEARSON', 'SLOPE', 'INTERCEPT', 'RSQ', 'FORECAST', 'TREND', 'LINEST',
    'NORM.DIST', 'T.DIST', 'CHISQ.DIST',
    'PMT', 'PPMT', 'IPMT', 'PV', 'FV', 'NPV', 'IRR', 'XIRR', 'XNPV', 'NPER', 'RATE', 'SLN', 'SYD', 'DB',
    'ISBLANK', 'ISERROR', 'ISNA', 'ISNUMBER', 'ISTEXT', 'ISFORMULA', 'TYPE', 'N', 'NA', 'ERROR.TYPE',
  ];
  for (const name of required) assert.ok(FUNCTION_NAMES.includes(name), `missing function ${name}`);
  assert.ok(FUNCTION_SIGNATURES.SUM.includes('SUM('));
  const suggestions = formulaAutocomplete('=XLO');
  assert.ok(suggestions.some((s) => s.name === 'XLOOKUP'));
  assert.deepEqual(formulaAutocomplete('=SUM('), []);
});

test('OF-12: arithmetic, comparisons, text and logical functions', () => {
  assert.equal(evalOne('=1+2*3'), '7');
  assert.equal(evalOne('=(1+2)*3'), '9');
  assert.equal(evalOne('=2^3^2'), '64', 'Excel-style left-associative exponentiation');
  assert.equal(evalOne('=10/4'), '2.5');
  assert.equal(evalOne('=10%'), '0.1');
  assert.equal(evalOne('="a"&"b"&1'), 'ab1');
  assert.equal(evalOne('=3>2'), 'TRUE');
  assert.equal(evalOne('="abc"="ABC"'), 'TRUE');
  assert.equal(evalOne('=IF(2>1,"yes","no")'), 'yes');
  assert.equal(evalOne('=IF(FALSE,1/0,42)'), '42', 'IF is lazy');
  assert.equal(evalOne('=IFERROR(1/0,99)'), '99');
  assert.equal(evalOne('=IFNA(NA(),"missing")'), 'missing');
  assert.equal(evalOne('=IFS(FALSE,1,TRUE,2,TRUE,3)'), '2');
  assert.equal(evalOne('=SWITCH(2,1,"one",2,"two","other")'), 'two');
  assert.equal(evalOne('=CHOOSE(2,"a","b","c")'), 'b');
  assert.equal(evalOne('=AND(TRUE,1,2>1)'), 'TRUE');
  assert.equal(evalOne('=OR(FALSE,0,TRUE)'), 'TRUE');
  assert.equal(evalOne('=XOR(TRUE,FALSE)'), 'TRUE');
  assert.equal(evalOne('=NOT(FALSE)'), 'TRUE');
  assert.equal(evalOne('=CONCAT("a",1,TRUE)'), 'a1TRUE');
  assert.equal(evalOne('=TEXTJOIN("-",TRUE,"a","","b")'), 'a-b');
  assert.equal(evalOne('=LEFT("hello",2)'), 'he');
  assert.equal(evalOne('=RIGHT("hello",2)'), 'lo');
  assert.equal(evalOne('=MID("hello",2,3)'), 'ell');
  assert.equal(evalOne('=LEN("hello")'), '5');
  assert.equal(evalOne('=UPPER("hi")'), 'HI');
  assert.equal(evalOne('=LOWER("HI")'), 'hi');
  assert.equal(evalOne('=PROPER("hello world")'), 'Hello World');
  assert.equal(evalOne('=SUBSTITUTE("a-b-a","a","x",2)'), 'a-b-x');
  assert.equal(evalOne('=FIND("l","hello")'), '3');
  assert.equal(evalOne('=SEARCH("L","hello")'), '3');
  assert.equal(evalOne('=REPLACE("hello",2,3,"X")'), 'hXo');
  assert.equal(evalOne('=REPT("ab",3)'), 'ababab');
  assert.equal(evalOne('=VALUE("$1,234.50")'), '1234.5');
  assert.equal(evalOne('=CHAR(65)'), 'A');
  assert.equal(evalOne('=CODE("A")'), '65');
  assert.equal(evalOne('=EXACT("a","A")'), 'FALSE');
  assert.equal(evalOne('=T(123)'), '');
  assert.equal(evalOne('=TEXT(1234.5,"#,##0.00")'), '1,234.50');
  assert.equal(evalOne('=FIXED(1234.5,1)'), '1,234.5');
  assert.equal(evalOne('=TRIM("  a   b  ")'), 'a b');
  assert.equal(evalOne('=CLEAN("a"&CHAR(7)&"b")'), 'ab');
  assert.equal(evalOne('=TEXTBEFORE("a-b-c","-",2)'), 'a-b');
  assert.equal(evalOne('=TEXTAFTER("a-b-c","-",2)'), 'c');
});

test('OF-12: date and time functions (deterministic clock)', () => {
  assert.equal(evalOne('=YEAR(DATE(2026,3,15))'), '2026');
  assert.equal(evalOne('=MONTH(DATE(2026,3,15))'), '3');
  assert.equal(evalOne('=DAY(DATE(2026,3,15))'), '15');
  assert.equal(evalOne('=DATE(2026,13,1)'), '46388', 'month overflow rolls to Jan 2027');
  assert.equal(evalOne('=DATE(2026,2,0)'), '46053', 'day overflow rolls back');
  assert.equal(evalOne('=TODAY()'), '46037', '2026-01-15 serial');
  assert.equal(evalOne('=NOW()'), '46037.5');
  assert.equal(evalOne('=WEEKDAY(DATE(2026,1,15))'), '5', 'Thursday');
  assert.equal(evalOne('=WEEKDAY(DATE(2026,1,15),2)'), '4', 'Monday=1');
  assert.equal(evalOne('=ISOWEEKNUM(DATE(2026,1,1))'), '1');
  assert.equal(evalOne('=WEEKNUM(DATE(2026,1,15))'), '3');
  assert.equal(evalOne('=EDATE(DATE(2026,1,31),1)'), String(Date.UTC(2026, 1, 28) / 86400000 + 25569), 'clamps to Feb 28');
  assert.equal(evalOne('=EOMONTH(DATE(2026,1,15),1)'), String(Date.UTC(2026, 1, 28) / 86400000 + 25569));
  assert.equal(evalOne('=DAYS(DATE(2026,1,15),DATE(2026,1,1))'), '14');
  assert.equal(evalOne('=DATEDIF(DATE(2020,1,15),DATE(2026,3,10),"Y")'), '6');
  assert.equal(evalOne('=DATEDIF(DATE(2020,1,15),DATE(2026,3,10),"M")'), '73');
  assert.equal(evalOne('=HOUR(TIME(14,30,0))'), '14');
  assert.equal(evalOne('=MINUTE(TIME(14,30,0))'), '30');
  assert.equal(evalOne('=SECOND(TIME(14,30,45))'), '45');
  assert.ok(Math.abs(Number(evalOne('=TIMEVALUE("2:30 PM")')) - 0.6041666666666666) < 1e-9);
  assert.equal(evalOne('=DATEVALUE("2026-01-15")'), '46037');
  // 2026-01-01 (Thu) .. 2026-01-15 (Thu) = 11 weekdays.
  assert.equal(evalOne('=NETWORKDAYS(DATE(2026,1,1),DATE(2026,1,15))'), '11');
  // Custom weekend: Friday/Saturday (weekend code 7) -> Sundays are workdays.
  assert.equal(evalOne('=NETWORKDAYS.INTL(DATE(2026,1,1),DATE(2026,1,15),7)'), '11');
  // Custom weekend string: Saturday=0 Sunday=1? String is Mon..Sun; "0000011" = Sat/Sun.
  assert.equal(evalOne('=NETWORKDAYS.INTL(DATE(2026,1,1),DATE(2026,1,15),"0000011")'), '11');
  // Holidays excluded.
  assert.equal(evalOne('=NETWORKDAYS(DATE(2026,1,1),DATE(2026,1,15),DATE(2026,1,2))'), '10');
  assert.equal(evalOne('=WORKDAY(DATE(2026,1,1),1)'), String(46023 + 1), 'next weekday after Thu Jan 1 is Fri Jan 2');
  assert.equal(evalOne('=WORKDAY(DATE(2026,1,2),1)'), String(46023 + 4), 'skips weekend to Mon Jan 5');
  assert.equal(evalOne('=WORKDAY.INTL(DATE(2026,1,1),1,7)'), String(46023 + 3), 'Sunday is the next workday for Fri/Sat weekend');
});

test('OF-12: math and statistics functions', () => {
  const data = [
    ['10', '20'],
    ['30', '40'],
    ['50', '60'],
  ];
  const { engine } = makeEngine([
    { name: 'Sheet1', rows: data },
    {
      name: 'Stats',
      rows: [[
        '=SUM(Sheet1!A1:B3)',
        '=AVERAGE(Sheet1!A1:B3)',
        '=MIN(Sheet1!A1:B3)',
        '=MAX(Sheet1!A1:B3)',
        '=COUNT(Sheet1!A1:B3)',
        '=PRODUCT(Sheet1!A1:A2)',
        '=ROUND(2.345,2)',
        '=ROUNDUP(2.341,2)',
        '=ROUNDDOWN(2.349,2)',
        '=INT(-2.1)',
        '=TRUNC(2.9)',
        '=ABS(-5)',
        '=MOD(10,3)',
        '=POWER(2,10)',
        '=SQRT(81)',
        '=FLOOR(7,2)',
        '=CEILING(7,2)',
        '=MROUND(10,3)',
        '=SIGN(-3)',
        '=SUMPRODUCT(Sheet1!A1:A3,Sheet1!B1:B3)',
      ]],
    },
    {
      name: 'Stats2',
      rows: [[
        '=PERCENTILE(Sheet1!A1:A3,0.5)',
        '=QUARTILE(Sheet1!A1:A3,1)',
        '=STDEV(Sheet1!A1:A3)',
        '=STDEVP(Sheet1!A1:A3)',
        '=VAR(Sheet1!A1:A3)',
        '=MEDIAN(Sheet1!A1:B3)',
        '=LARGE(Sheet1!A1:A3,2)',
        '=SMALL(Sheet1!A1:A3,2)',
        '=RANK(30,Sheet1!A1:A3)',
        '=GEOMEAN(Sheet1!A1:A3)',
        '=HARMEAN(Sheet1!A1:A3)',
        '=COUNTIF(Sheet1!A1:A3,">15")',
        '=SUMIF(Sheet1!A1:A3,">15")',
        '=COUNTBLANK(Sheet1!Z1:Z5)',
        '=COUNTA(Sheet1!A1:B3)',
        '=AVERAGEIF(Sheet1!A1:A3,">15")',
        '=NORM.DIST(0,0,1,TRUE)',
        '=NORM.S.INV(0.975)',
        '=CHISQ.DIST(3.84,1,TRUE)',
      ]],
    },
  ]);
  const row1 = Array.from({ length: 20 }, (_, c) => engine.getDisplay(1, 0, c));
  assert.deepEqual(row1, [
    '210', '35', '10', '60', '6', '300', '2.35', '2.35', '2.34', '-3', '2', '5', '1', '1024', '9', '6', '8', '9', '-1', '4400',
  ]);
  const row2 = Array.from({ length: 19 }, (_, c) => engine.getDisplay(2, 0, c));
  assert.equal(row2[0], '30');
  assert.equal(row2[1], '20');
  assert.ok(Math.abs(Number(row2[2]) - 20) < 1e-9);
  assert.ok(Math.abs(Number(row2[3]) - Math.sqrt(800 / 3)) < 1e-9);
  assert.equal(Number(row2[4]), 400);
  assert.equal(row2[5], '35');
  assert.equal(row2[6], '30');
  assert.equal(row2[7], '30');
  assert.equal(row2[8], '2');
  assert.ok(Math.abs(Number(row2[9]) - Math.cbrt(15000)) < 1e-6);
  assert.ok(Math.abs(Number(row2[10]) - 3 / (1 / 10 + 1 / 30 + 1 / 50)) < 1e-6);
  assert.equal(row2[11], '2');
  assert.equal(row2[12], '80');
  assert.equal(row2[13], '5');
  assert.equal(row2[14], '6');
  assert.equal(row2[15], '40');
  assert.ok(Math.abs(Number(row2[16]) - 0.5) < 1e-6);
  assert.ok(Math.abs(Number(row2[17]) - 1.959963984) < 1e-4);
  assert.ok(Math.abs(Number(row2[18]) - 0.95) < 0.01);
});

test('OF-12: lookup and reference functions including cross-sheet XLOOKUP', () => {
  const data = [
    ['Name', 'Score', 'Grade'],
    ['Alice', '90', 'A'],
    ['Bob', '75', 'B'],
    ['Cara', '60', 'C'],
  ];
  const { engine } = makeEngine([
    { name: 'Data', rows: data },
    {
      name: 'Lookup',
      rows: [[
        '=XLOOKUP("Bob",Data!A2:A4,Data!B2:B4)',
        '=XLOOKUP("Zed",Data!A2:A4,Data!B2:B4,"N/A")',
        '=XLOOKUP(78,Data!B2:B4,Data!A2:A4,"none",-1)',
        '=VLOOKUP("Cara",Data!A2:C4,2,FALSE)',
        '=VLOOKUP("Bob",Data!A2:C4,2,FALSE)',
        '=INDEX(Data!A2:C4,2,3)',
        '=MATCH("Cara",Data!A2:A4,0)',
        '=XMATCH(75,Data!B2:B4)',
        '=HLOOKUP("Score",Data!A1:C4,3,FALSE)',
        '=LOOKUP(75,Data!B2:B4,Data!A2:A4)',
        '=OFFSET(Data!A1,1,1)',
        '=ROWS(Data!A1:C4)',
        '=COLUMNS(Data!A1:C4)',
        '=ROW(Data!B3)',
        '=COLUMN(Data!C1)',
        '=ADDRESS(3,2)',
        '=INDIRECT("Data!B3")',
      ]],
    },
  ]);
  const actual = Array.from({ length: 17 }, (_, c) => engine.getDisplay(1, 0, c));
  assert.deepEqual(actual, ['75', 'N/A', 'Bob', '60', '75', 'B', '3', '2', '75', 'Bob', '90', '4', '3', '3', '3', '$B$3', '75']);
});

test('OF-12: dynamic arrays spill, SORT/FILTER/UNIQUE/SEQUENCE/SORTBY and spill blocking', () => {
  const { engine } = makeEngine([
    {
      name: 'Data',
      rows: [
        ['Item', 'Category', 'Amount'],
        ['Pen', 'Office', '10'],
        ['Lamp', 'Home', '40'],
        ['Ink', 'Office', '25'],
        ['Chair', 'Home', '80'],
        ['Notebook', 'Office', '15'],
      ],
    },
    {
      name: 'Dynamic',
      rows: [
        ['=FILTER(Data!A2:A6,Data!B2:B6="Office")', '', '', '=SORT(Data!C2:C6)', '', '', '=UNIQUE(Data!B2:B6)', '', '', '=SEQUENCE(2,3,1,1)', '', '', '=TRANSPOSE(Data!A2:C2)', '', '', '=SORTBY(Data!A2:A6,Data!C2:C6,-1)', '', '', '=FILTER(Data!A2:A6,Data!C2:C6>100,"none")'],
        ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
      ],
    },
  ]);
  // FILTER spills 3 office items into A1:A3.
  assert.deepEqual([engine.getDisplay(1, 0, 0), engine.getDisplay(1, 1, 0), engine.getDisplay(1, 2, 0)], ['Pen', 'Ink', 'Notebook']);
  // SORT spills ascending values into D1:D5.
  assert.deepEqual([0, 1, 2, 3, 4].map((r) => engine.getDisplay(1, r, 3)), ['10', '15', '25', '40', '80']);
  // UNIQUE categories spill into G1:G2.
  assert.equal(engine.getDisplay(1, 0, 6), 'Office');
  assert.equal(engine.getDisplay(1, 1, 6), 'Home');
  // SEQUENCE 2x3 spills at J1:L2.
  assert.deepEqual([engine.getDisplay(1, 0, 9), engine.getDisplay(1, 0, 10), engine.getDisplay(1, 0, 11), engine.getDisplay(1, 1, 9), engine.getDisplay(1, 1, 10), engine.getDisplay(1, 1, 11)], ['1', '2', '3', '4', '5', '6']);
  // TRANSPOSE spills down column M (3 rows, 1 col).
  assert.deepEqual([0, 1, 2].map((r) => engine.getDisplay(1, r, 12)), ['Pen', 'Office', '10']);
  // SORTBY descending by amount at P1.
  assert.equal(engine.getDisplay(1, 0, 15), 'Chair');
  assert.equal(engine.getDisplay(1, 4, 15), 'Pen');
  // IF_EMPTY fallback when no rows match at S1.
  assert.equal(engine.getDisplay(1, 0, 18), 'none');
  assert.equal(engine.getSpillCells(1)['1:0'], 'A1');
  assert.equal(engine.getSpillCells(1)['4:3'], 'D1');

  // Spill blocking: a value in the target cell turns the anchor into #SPILL!.
  const { engine: blocked } = makeEngine([
    {
      name: 'Sheet1',
      rows: [
        ['=SEQUENCE(3)', ''],
        ['blocker', ''],
      ],
    },
  ]);
  assert.equal(blocked.getDisplay(0, 0, 0), '#SPILL!');
  assert.equal(blocked.getDisplay(0, 1, 0), 'blocker');
  assert.deepEqual(blocked.getSpillCells(0), {}, 'blocked spill writes nothing');
});

test('OF-12: circular reference detection, reporting and iterative calculation cap', () => {
  const { engine } = makeEngine([
    {
      name: 'Sheet1',
      rows: [
        ['=B1+1', '=A1+1', '=A1*2'],
        ['=C3', '=SUM(A1:B1)', '=B2'],
        ['', '', '=B2'],
      ],
    },
  ]);
  assert.equal(engine.getDisplay(0, 0, 0), '#CYCLE!');
  assert.equal(engine.getDisplay(0, 1, 0), '#CYCLE!');
  assert.equal(engine.getDisplay(0, 0, 2), '#CYCLE!');
  const cycles = engine.findCircularReferences();
  assert.ok(cycles.length >= 1);
  assert.ok(cycles.some((cycle) => cycle.references.includes('Sheet1!A1') && cycle.references.includes('Sheet1!B1')));
  assert.ok(cycles.some((cycle) => cycle.cells.every((ref) => ref.startsWith('Sheet1!'))));
  // Error message on standalone evaluation includes the cell reference.
  const direct = engine.evaluateFormula('=A1+1', 0, 0, 0);
  assert.ok(direct instanceof FormulaError);

  // Iterative calculation converges for A1 = (A1 + 10) / 2.
  const iterative = makeEngine(
    [{ name: 'Sheet1', rows: [['=(A1+10)/2']] }],
    { iterative: true, maxIterations: 50, tolerance: 1e-9 },
  );
  assert.ok(Math.abs(Number(iterative.engine.getDisplay(0, 0, 0)) - 10) < 1e-6);
  assert.ok(iterative.engine.iterationsUsed <= 50);
  assert.ok(iterative.engine.iterationsUsed > 1);
});

test('OF-12: dependency-aware recalculation and dependency queries', () => {
  const { engine } = makeEngine([
    {
      name: 'Sheet1',
      rows: [
        ['1', '=A1*2', '=B1+1', '5', '=D1+10'],
      ],
    },
  ]);
  assert.equal(engine.getDisplay(0, 0, 1), '2');
  assert.equal(engine.getDisplay(0, 0, 2), '3');
  assert.equal(engine.getDisplay(0, 0, 4), '15');
  const depsB1 = engine.getDependencies(0, 0, 1);
  assert.deepEqual(depsB1, [{ sheet: 0, r: 0, c: 0 }]);
  const dependents = engine.getDependents(0, 0, 0).map((d) => `${d.r}:${d.c}`);
  assert.ok(dependents.includes('0:1'));
  const order = engine.getEvaluationOrder();
  assert.ok(order.indexOf('0:0:1') < order.indexOf('0:0:2'), 'topological order puts precedents first');
  assert.ok(order.indexOf('0:0:0') < order.indexOf('0:0:2'), 'transitive order');

  // Change A1 and recalculate only affected cells.
  engine.getCellRaw; // ensure method exists
  const wb = engine.workbook;
  wb.sheets[0].rows[0][0] = '5';
  const recomputed = engine.recalcFrom([{ sheet: 0, r: 0, c: 0 }]);
  assert.ok(recomputed.includes('0:0:1'));
  assert.ok(recomputed.includes('0:0:2'));
  assert.equal(engine.getDisplay(0, 0, 1), '10');
  assert.equal(engine.getDisplay(0, 0, 2), '11');
  assert.equal(engine.getDisplay(0, 0, 4), '15', 'unrelated cell is not affected');
});

test('OF-12: named ranges, structured table references and sheet-qualified refs', () => {
  const wb: WorkbookData = {
    sheets: [
      {
        name: 'Sales',
        rows: [
          ['Item', 'Amount', 'Qty'],
          ['Pen', '10', '2'],
          ['Lamp', '40', '1'],
          ['Ink', '25', '3'],
          ['', '=SUM(Sales[Amount])', '=SUM(Sales[[#Data],[Amount]])', '=Sales[@Amount]'],
        ],
      },
      { name: 'Summary', rows: [['=SUM(DataRange)', '=NamedTotal*2', '=Sales!B5']] },
    ],
    format: 'xlsx',
    definedNames: [
      { name: 'DataRange', refersTo: 'Sales!B2:B4', sheet: 'Sales' },
      { name: 'NamedTotal', refersTo: '=SUM(~DataRange~)'.replace(/~/g, '') },
    ],
    activeSheet: 0,
  };
  // Simplify the second name to a plain reference expression.
  wb.definedNames![1].refersTo = '=SUM(Sales!B2:B4)';
  createTableFromRange(wb, 0, 'A1:C4', 'Sales');
  const engine = new FormulaEngine(wb);
  engine.recalc();
  assert.equal(engine.getDisplay(0, 4, 1), '75');
  assert.equal(engine.getDisplay(0, 4, 2), '75');
  assert.equal(engine.getDisplay(0, 4, 3), '#VALUE!', 'current-row ref outside table is rejected');
  assert.equal(engine.getDisplay(1, 0, 0), '75');
  assert.equal(engine.getDisplay(1, 0, 1), '150');
  assert.equal(engine.getDisplay(1, 0, 2), '75');
  assert.ok(listFormulaReferences('=SUM(A1:B2)+Sheet2!C3').length === 2);
  const refs = listFormulaReferences('=SUM(A1:B2)');
  assert.equal(refs[0].range, 'A1:B2');
});

test('OF-12: error codes and standalone evaluation', () => {
  const { engine } = makeEngine([{ name: 'Sheet1', rows: [['=NOSUCH(1)', '=1/0', '=SQRT(-1)', '=VLOOKUP("x",A1:A2,1,FALSE)', '=A1+1', '=MISSINGNAME']] }]);
  const values = Array.from({ length: 6 }, (_, c) => engine.getDisplay(0, 0, c));
  assert.deepEqual(values, ['#NAME?', '#DIV/0!', '#NUM!', '#N/A', '#NAME?', '#NAME?']);
  const result = engine.evaluateFormula('=SUM(1,2,3)');
  assert.equal(result, 6);
  const array = engine.evaluateFormula('=SEQUENCE(1,3)');
  assert.ok(typeof array === 'object' && 'rows' in array);
  const err = engine.evaluateFormula('=1/0');
  assert.ok(err instanceof FormulaError);
  assert.equal(err.code, '#DIV/0!');
});
