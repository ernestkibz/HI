import assert from 'node:assert/strict';
import test from 'node:test';
import {
  blueprintSvg,
  buildPlateMesh,
  createSolidModel,
  glbToStl,
  inspectManifold,
  inspectMesh,
  meshToGlb,
  readBinaryStl,
  sectionBoundary,
} from '../src/lib/solid.ts';

test('corner-cut box section stays inside its bounds', () => {
  const model = createSolidModel();
  const boundary = sectionBoundary(model, 12);
  assert.ok(boundary.length > 20);
  for (const point of boundary) {
    assert.ok(point.x >= -1e-6 && point.x <= model.width + 1e-6);
    assert.ok(point.y >= -1e-6 && point.y <= model.depth + 1e-6);
  }
});

test('corner-cut box mesh is manifold with the expected volume', () => {
  const model = createSolidModel();
  const mesh = buildPlateMesh(model, 12);
  const report = inspectManifold(mesh);
  assert.equal(report.manifold, true);
  assert.equal(report.boundaryEdges, 0);
  assert.equal(report.nonManifoldEdges, 0);
  assert.equal(report.shells, 1);
  const inspection = inspectMesh(mesh, model);
  const expected = (model.width * model.depth - Math.PI * model.cornerRadius ** 2) * model.height;
  assert.ok(Math.abs(inspection.volume - expected) / expected < 0.005);
  assert.equal(inspection.boundingBox.min.x, 0);
  assert.equal(inspection.boundingBox.max.x, model.width);
  assert.equal(inspection.boundingBox.min.z, 0);
  assert.equal(inspection.boundingBox.max.z, model.height);
});

test('GLB and GLB-to-STL preserve triangle count and bounds', () => {
  const model = createSolidModel();
  const mesh = buildPlateMesh(model, 10);
  const glb = meshToGlb(mesh, 'plate');
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  assert.equal(view.getUint32(0, true), 0x46546c67);
  assert.equal(view.getUint32(8, true), glb.length);
  const stl = glbToStl(glb);
  const read = readBinaryStl(stl);
  assert.equal(read.triangleCount, mesh.triangles.length);
  assert.equal(read.bounds.min.x, 0);
  assert.equal(read.bounds.max.x, model.width);
  assert.equal(read.bounds.max.y, model.depth);
  assert.equal(read.bounds.max.z, model.height);
});

test('blueprint SVG has three projections and dimensions', () => {
  const svg = blueprintSvg(createSolidModel());
  assert.match(svg, /TOP/);
  assert.match(svg, /FRONT/);
  assert.match(svg, /SIDE/);
  assert.match(svg, /100 mm/);
  assert.match(svg, /50 mm/);
  assert.match(svg, /20 mm/);
});
