import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cadSolidsToObj,
  cadSolidsToSvg,
  makeCadSolid,
  normalizeSolid,
  solidMassProperties,
  tessellateSolid,
  triangulatePolygon,
  validateSolid,
  type CadBoxSolid,
  type CadExtrudeSolid,
} from './cadSolid';

const box: CadBoxSolid = {
  id: 'box-1',
  kind: 'box',
  name: 'Box',
  color: '#93c5fd',
  x: 0,
  y: 0,
  z: 0,
  w: 300,
  d: 220,
  h: 240,
};

test('a box tessellates to 6 faces and 12 triangles with exact mass properties', () => {
  const mesh = tessellateSolid(box);
  assert.equal(mesh.faces.length, 6);
  assert.equal(mesh.triangleCount, 12);
  const mass = solidMassProperties(box);
  assert.ok(Math.abs(mass.volume - 300 * 220 * 240) < 1e-6);
  assert.ok(Math.abs(mass.surfaceArea - 2 * (300 * 220 + 300 * 240 + 220 * 240)) < 1e-6);
  assert.deepEqual(mass.centroid, { x: 150, y: 110, z: 120 });
  assert.deepEqual(mass.size, { x: 300, y: 220, z: 240 });
});

test('a cylinder tessellates to n sides plus two caps and approximates pi', () => {
  const cylinder = normalizeSolid({
    id: 'cyl-1',
    kind: 'cylinder',
    name: 'Cylinder',
    color: '#fbbf24',
    cx: 10,
    cy: 20,
    z: 5,
    radius: 50,
    height: 100,
    segments: 96,
  });
  assert.equal(cylinder.kind, 'cylinder');
  const mesh = tessellateSolid(cylinder);
  assert.equal(mesh.faces.length, 96 + 2);
  assert.equal(mesh.triangleCount, 96 * 2 + 94 * 2);
  const mass = solidMassProperties(cylinder);
  const exactVolume = Math.PI * 50 * 50 * 100;
  const exactArea = 2 * Math.PI * 50 * 50 + 2 * Math.PI * 50 * 100;
  assert.ok(Math.abs(mass.volume - exactVolume) / exactVolume < 0.01);
  assert.ok(Math.abs(mass.surfaceArea - exactArea) / exactArea < 0.02);
  assert.ok(Math.abs(mass.centroid.x - 10) < 1e-6);
  assert.ok(Math.abs(mass.centroid.y - 20) < 1e-6);
  assert.ok(Math.abs(mass.centroid.z - 55) < 1e-6);
});

test('a concave extrusion profile triangulates and keeps exact prism volume', () => {
  const extrude: CadExtrudeSolid = {
    id: 'ext-1',
    kind: 'extrude',
    name: 'L bracket',
    color: '#34d399',
    x: 100,
    y: 50,
    z: 10,
    points: [
      { x: 0, y: 0 },
      { x: 320, y: 0 },
      { x: 320, y: 120 },
      { x: 140, y: 120 },
      { x: 140, y: 300 },
      { x: 0, y: 300 },
    ],
    height: 180,
  };
  const triangles = triangulatePolygon(extrude.points);
  assert.equal(triangles.length, 4);
  const mass = solidMassProperties(extrude);
  const area = 320 * 120 + 140 * 180;
  assert.ok(Math.abs(mass.volume - area * 180) < 1e-6);
  assert.ok(Math.abs(mass.surfaceArea - (area * 2 + 1240 * 180)) < 1e-6);
  assert.ok(Math.abs(mass.centroid.z - 100) < 1e-6);
  assert.equal(mass.size.x, 320);
  assert.equal(mass.size.y, 300);
  assert.equal(mass.size.z, 180);
});

test('solid validation rejects bad geometry and accepts maker defaults', () => {
  assert.throws(() => validateSolid({ ...box, w: 0 }));
  assert.throws(() => validateSolid({ ...box, color: 'blue' }));
  assert.throws(() => validateSolid({ ...box, id: '' }));
  assert.throws(() =>
    validateSolid({
      id: 'e',
      kind: 'extrude',
      name: 'Bow tie',
      color: '#000000',
      x: 0,
      y: 0,
      z: 0,
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 10 },
        { x: 10, y: 0 },
        { x: 0, y: 10 },
      ],
      height: 5,
    }),
  );
  for (const kind of ['box', 'cylinder', 'extrude'] as const) {
    const solid = makeCadSolid(kind, `${kind}-1`, 0);
    validateSolid(solid);
  }
});

test('the viewport culls hidden faces and the OBJ writer lists vertices and faces', () => {
  const svg = cadSolidsToSvg([box]);
  assert.match(svg, /^<svg /);
  assert.equal(svg.includes('NaN'), false);
  // Isometric view from (1,1,1) sees exactly three box faces.
  assert.equal((svg.match(/<polygon /g) ?? []).length, 3);
  assert.ok(cadSolidsToSvg([]).includes('No 3D solids'));

  const obj = cadSolidsToObj([box]);
  assert.match(obj, /^# HI CAD 3D export/m);
  assert.match(obj, /^o box-1$/m);
  assert.equal((obj.match(/^v /gm) ?? []).length, 8);
  assert.equal((obj.match(/^f /gm) ?? []).length, 12);
});
