import assert from 'node:assert/strict';
import test from 'node:test';
import { parseDxf, renderDxfSvg } from '../src/lib/dxf.ts';

const FIXTURE = `0
SECTION
2
HEADER
9
$ACADVER
1
AC1021
9
$INSUNITS
70
4
0
ENDSEC
0
SECTION
2
TABLES
0
TABLE
2
LAYER
0
LAYER
2
A-WALLS
70
0
62
7
6
Continuous
0
LAYER
2
A-DOORS
70
0
62
1
6
Continuous
0
LAYER
2
A-ANNOT
70
0
62
3
6
DASHED
0
ENDTAB
0
ENDSEC
0
SECTION
2
ENTITIES
0
LINE
8
A-WALLS
10
0
20
0
11
10
21
0
0
LINE
8
A-WALLS
10
10
20
0
11
10
21
4
0
ARC
8
A-DOORS
10
10
20
4
40
2
50
0
51
90
0
TEXT
8
A-ANNOT
10
1
20
1
40
2
1
Room A
0
LWPOLYLINE
8
A-WALLS
70
1
10
0
20
0
10
2
20
0
10
2
20
2
10
0
20
2
0
ENDSEC
0
EOF
`;

test('DXF R2007 fixture reports version, units, layers, counts and extents', () => {
  const document = parseDxf(FIXTURE);
  assert.equal(document.version, 'AC1021');
  assert.equal(document.insUnits, 4);
  assert.equal(document.unitLabel, 'Millimetres');
  assert.deepEqual(
    document.layers.map((layer) => [layer.name, layer.color, layer.visible, layer.linetype]),
    [
      ['0', 7, true, 'Continuous'],
      ['A-WALLS', 7, true, 'Continuous'],
      ['A-DOORS', 1, true, 'Continuous'],
      ['A-ANNOT', 3, true, 'DASHED'],
    ],
  );
  assert.equal(document.counts.LINE, 2);
  assert.equal(document.counts.ARC, 1);
  assert.equal(document.counts.TEXT, 1);
  assert.equal(document.counts.LWPOLYLINE, 1);
  assert.deepEqual(document.extents, { minX: 0, minY: -1, maxX: 12, maxY: 6 });
});

test('DXF SVG renderer honours hidden layers and escapes text', () => {
  const document = parseDxf(FIXTURE);
  const all = renderDxfSvg(document);
  assert.match(all, /Room A/);
  assert.equal((all.match(/<path /g) ?? []).length, 4);
  const withoutWalls = renderDxfSvg(document, ['A-WALLS']);
  assert.match(withoutWalls, /Room A/);
  assert.equal((withoutWalls.match(/<path /g) ?? []).length, 1);
  const unsafe = parseDxf(FIXTURE.replace('Room A', '<script>alert(1)</script>'));
  assert.doesNotMatch(renderDxfSvg(unsafe), /<script>/);
  assert.match(renderDxfSvg(unsafe), /&lt;script&gt;/);
});

test('INSERT references expand with block scale, rotation and translation', () => {
  const text = [
    '0','SECTION','2','BLOCKS',
    '0','BLOCK','2','MARK','10','0','20','0',
    '0','LINE','8','0','10','0','20','0','11','10','21','0',
    '0','CIRCLE','8','0','10','0','20','0','40','1',
    '0','ENDBLK',
    '0','ENDSEC',
    '0','SECTION','2','ENTITIES',
    '0','INSERT','8','0','2','MARK','10','100','20','50','41','2','42','2','50','90',
    '0','ENDSEC','0','EOF',
  ].join('\n');
  const parsed = parseDxf(text);
  assert.equal(parsed.counts.INSERT, 1);
  assert.equal(parsed.blocks.MARK.entities.length, 2);
  const expanded = parsed.extents;
  assert.equal(expanded.maxY, 70);
  assert.equal(expanded.minX, 98);
});

test('malformed DXF group pairs and empty input are rejected', () => {
  assert.throws(() => parseDxf('   '), /empty/);
  assert.throws(() => parseDxf('0\nSECTION\n2'), /incomplete group-code pair/);
  assert.throws(() => parseDxf('abc\nSECTION'), /Invalid DXF group code/);
});
