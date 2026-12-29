import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  read3dmHeader, is3dm, parse3dm,
  applyTransform, transformScene, makeNurbsCurve, makeMeshObject, makeTextDot,
  objectsToScene, write3dmSnapshot, read3dmSnapshot,
  RhinocerosModelUnits, DM_UNIMPLEMENTED, type DmLayer,
} from '../src/lib/model-3dm.ts';

/** Read-only reference data, used only as functional test input. */
const sample3dm = readFileSync(new URL('./fixtures/sample-v8.3dm', import.meta.url));
const bytes = new Uint8Array(sample3dm.buffer, sample3dm.byteOffset, sample3dm.byteLength);

function near(actual: number, expected: number, tolerance = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${expected}, got ${actual}`);
}

test('read3dmHeader parses a real 8.0 3DM file', () => {
  const meta = read3dmHeader(bytes);
  assert.equal(meta.majorVersion, 8);
  assert.equal(meta.minorVersion, 0);
  assert.ok(meta.productName.includes('Rhinoceros'));
  assert.ok(meta.headerBytes > 44);
  assert.equal(meta.units, RhinocerosModelUnits.Millimeters);
});

test('read3dmHeader rejects non-3DM and unsupported versions', () => {
  assert.throws(() => read3dmHeader(new Uint8Array(64)), /missing "3D Geometry File Format"/);
  const badVersion = new Uint8Array(bytes);
  badVersion.set(new TextEncoder().encode('99'), 30);
  assert.throws(() => read3dmHeader(badVersion), /Unsupported 3DM version/);
  assert.throws(() => read3dmHeader(new Uint8Array(4)), /truncated/);
  assert.equal(is3dm(bytes), true);
  assert.equal(is3dm(new Uint8Array(64)), false);
});

test('parse3dm decodes the layer table and mesh geometry from a real v8 archive', () => {
  const model = parse3dm(bytes);
  assert.equal(model.metadata.majorVersion, 8);
  assert.equal(model.metadata.archiveVersion, 80);
  assert.equal(model.metadata.headerBytes, 417);
  assert.equal(model.metadata.units, RhinocerosModelUnits.Millimeters);
  assert.equal(model.layers.length, 1);
  assert.equal(model.layers[0].name, 'Default');
  assert.equal(model.layers[0].visible, true);
  assert.equal(model.layers[0].locked, false);
  assert.equal(model.objects.length, 1);
  assert.equal(model.objects[0].attributes.layerId, model.layers[0].id);
  assert.equal(model.objects[0].attributes.hidden, false);
  assert.equal(model.objects[0].attributes.locked, false);
  assert.equal(model.objects[0].attributes.colorSource, 'byLayer');
  const mesh = model.objects[0].mesh;
  assert.ok(mesh, 'the archive mesh should be decoded');
  assert.equal(mesh.vertices.length, 420);
  assert.equal(mesh.triangles.length, 276);
  near(mesh.vertices[0].x, 0);
  near(mesh.vertices[0].y, 9.100631713867188);
  near(mesh.vertices[0].z, 23.825761795043945);
  assert.equal(model.scene.objects.length, 1);
  assert.ok(model.limitations.length >= DM_UNIMPLEMENTED.length, 'remaining limits stay explicit');
});

test('parse3dm records explicit limitations for a truncated archive body', () => {
  const model = parse3dm(bytes.subarray(0, 500));
  assert.equal(model.objects.length, 0);
  assert.ok(model.limitations.some(item => /exceeds its container|truncated/i.test(item)));
});

test('applyTransform translates vertices without mutating input', () => {
  const mesh = {
    vertices: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }],
    triangles: [[0, 1, 2]] as [number, number, number][],
  };
  const out = applyTransform(mesh, { translation: [10, 20, 30] });
  near(out.vertices[0].x, 10); near(out.vertices[0].y, 20); near(out.vertices[0].z, 30);
  near(out.vertices[1].x, 11);
  near(mesh.vertices[0].x, 0, 0);
  assert.deepEqual(out.triangles, mesh.triangles);
});

test('applyTransform scales vertices about the origin', () => {
  const mesh = { vertices: [{ x: 1, y: 2, z: 3 }], triangles: [] as [number, number, number][] };
  const out = applyTransform(mesh, { scaleFactor: 2.5 });
  near(out.vertices[0].x, 2.5); near(out.vertices[0].y, 5); near(out.vertices[0].z, 7.5);
});

test('applyTransform rotates around Z and X axes', () => {
  const point = (x: number, y: number, z: number) => ({ vertices: [{ x, y, z }], triangles: [] as [number, number, number][] });
  const z = applyTransform(point(1, 0, 0), { rotationAxis: [0, 0, 1], rotationAngleDegrees: 90 });
  near(z.vertices[0].x, 0); near(z.vertices[0].y, 1); near(z.vertices[0].z, 0);
  const x = applyTransform(point(0, 1, 0), { rotationAxis: [1, 0, 0], rotationAngleDegrees: 90 });
  near(x.vertices[0].y, 0); near(x.vertices[0].z, 1);
});

test('applyTransform combines scale, rotation and translation', () => {
  const out = applyTransform({ vertices: [{ x: 1, y: 0, z: 0 }], triangles: [] }, {
    scaleFactor: 2, rotationAxis: [0, 0, 1], rotationAngleDegrees: 90, translation: [5, 0, 0],
  });
  near(out.vertices[0].x, 5); near(out.vertices[0].y, 2);
});

test('transformScene transforms every object', () => {
  const scene = {
    name: 's', objects: [
      { name: 'a', mesh: { vertices: [{ x: 0, y: 0, z: 0 }], triangles: [] as [number, number, number][] } },
      { name: 'b', mesh: { vertices: [{ x: 5, y: 5, z: 5 }], triangles: [] as [number, number, number][] } },
    ],
  };
  const result = transformScene(scene, { translation: [1, 2, 3] });
  near(result.objects[0].mesh.vertices[0].x, 1);
  near(result.objects[1].mesh.vertices[0].z, 8);
});

test('object factories and objectsToScene produce renderable meshes', () => {
  const curve = makeNurbsCurve([{ x: 0, y: 0, z: 0 }, { x: 2, y: 1, z: 0 }], 1, [0, 0, 1, 1]);
  assert.equal(curve.type, 7);
  assert.equal(curve.controlPoints?.length, 2);
  const mesh = makeMeshObject([{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }], [[0, 1, 2]], 'tri');
  assert.equal(mesh.type, 4);
  assert.equal(mesh.mesh?.triangles.length, 1);
  const dot = makeTextDot('label', { x: 3, y: 4, z: 5 });
  assert.equal(dot.type, 8);
  assert.deepEqual(dot.position, { x: 3, y: 4, z: 5 });

  const scene = objectsToScene([mesh, curve, dot]);
  assert.equal(scene.objects.length, 1, 'only objects with mesh geometry are renderable');
  assert.equal(scene.objects[0].name, 'tri');
});

test('snapshot write/read round-trips objects, layers and units', () => {
  const mesh = makeMeshObject([{ x: 0, y: 0, z: 0 }], [], 'roundtrip');
  const layers: DmLayer[] = [{
    id: 'layer-1', name: 'TEMP', color: [255, 0, 0], visible: true, locked: false,
    parentGroupId: '', printColorSource: 'layer', hatchStyle: 0,
  }];
  const json = write3dmSnapshot('model', [mesh], layers, RhinocerosModelUnits.Millimeters);
  const parsed = read3dmSnapshot(json);
  assert.equal(parsed.name, 'model');
  assert.equal(parsed.layers[0].name, 'TEMP');
  assert.equal(parsed.objects[0].attributes.name, 'roundtrip');
  assert.equal(parsed.units, 1);
});

test('snapshot reader rejects unsupported schema and malformed data', () => {
  assert.throws(() => read3dmSnapshot('{"schemaVersion":99,"objects":[],"layers":[]}'), /Unsupported 3DM snapshot version/);
  assert.throws(() => read3dmSnapshot('{"schemaVersion":1,"objects":{}}'), /Invalid 3DM snapshot/);
});

// ── Synthetic archives for the curve, point and surface classes ────────────

function chunk3dm(type: number, body: Buffer): Buffer {
  const header = Buffer.alloc(12);
  header.writeUInt32LE(type, 0);
  header.writeBigInt64LE(BigInt(body.length), 4);
  return Buffer.concat([header, body]);
}

function short3dm(type: number, value: number): Buffer {
  const header = Buffer.alloc(12);
  header.writeUInt32LE(type, 0);
  header.writeBigInt64LE(BigInt(value), 4);
  return header;
}

function uuid3dm(id: string): Buffer {
  const hex = id.replace(/-/g, '');
  const byte = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return Buffer.from([
    byte(6), byte(4), byte(2), byte(0),
    byte(10), byte(8),
    byte(14), byte(12),
    byte(16), byte(18), byte(20), byte(22), byte(24), byte(26), byte(28), byte(30),
  ]);
}

function class3dm(id: string, data: Buffer): Buffer {
  return chunk3dm(0x00027ffa, Buffer.concat([
    chunk3dm(0x0002fffb, uuid3dm(id)),
    chunk3dm(0x0002fffc, data),
  ]));
}

function archive3dm(classes: Buffer[]): Uint8Array {
  const header = Buffer.alloc(32, 0x20);
  header.write('3D Geometry File Format', 0);
  header.write('      80', 24);
  const comment = chunk3dm(0x00000001, Buffer.from('HI Test (8.0)', 'ascii'));
  const records = classes.map((cls) => chunk3dm(0x20008070, Buffer.concat([
    short3dm(0x82000071, 32),
    cls,
    short3dm(0x8200007f, 0),
  ])));
  return new Uint8Array(Buffer.concat([header, comment, chunk3dm(0x10000013, Buffer.concat(records))]));
}

function doubles(values: number[]): Buffer {
  const out = Buffer.alloc(values.length * 8);
  values.forEach((value, index) => out.writeDoubleLE(value, index * 8));
  return out;
}

const LINE_CURVE_ID = '4ed7d4db-e947-11d3-bfe5-0010830122f0';
const POLYLINE_CURVE_ID = '4ed7d4e6-e947-11d3-bfe5-0010830122f0';
const POINT_ID = 'c3101a1d-f157-11d3-bfe7-0010830122f0';
const PLANE_SURFACE_ID = '4ed7d4df-e947-11d3-bfe5-0010830122f0';

function lineCurveData(): Buffer {
  return Buffer.concat([
    Buffer.from([0x10]),
    doubles([0, 0, 0, 1, 2, 3]),
    doubles([0, 1]),
    Buffer.from([3, 0, 0, 0]),
  ]);
}

function polylineCurveData(): Buffer {
  const head = Buffer.alloc(5);
  head.writeUInt8(0x10, 0);
  head.writeInt32LE(3, 1);
  return Buffer.concat([
    head,
    doubles([0, 0, 0, 1, 0, 0, 1, 1, 0]),
    Buffer.from([3, 0, 0, 0]),
    doubles([0, 1, 2]),
    Buffer.from([3, 0, 0, 0]),
  ]);
}

function pointData(): Buffer {
  return Buffer.concat([Buffer.from([0x10]), doubles([3, 4, 5])]);
}

function planeSurfaceData(): Buffer {
  return Buffer.concat([
    Buffer.from([0x11]),
    doubles([0, 0, 0]),
    doubles([1, 0, 0]),
    doubles([0, 1, 0]),
    doubles([0, 0, 1]),
    doubles([0, 0, 0, 0]),
    doubles([0, 4]),
    doubles([0, 2]),
    doubles([0, 4]),
    doubles([0, 2]),
  ]);
}

test('parse3dm decodes line, polyline and point classes into scene polylines', () => {
  const model = parse3dm(archive3dm([
    class3dm(LINE_CURVE_ID, lineCurveData()),
    class3dm(POLYLINE_CURVE_ID, polylineCurveData()),
    class3dm(POINT_ID, pointData()),
  ]));
  assert.equal(model.objects.length, 3);
  assert.equal(model.objects[0].typeName, 'Line curve');
  assert.deepEqual(model.objects[0].polyline?.[1], { x: 1, y: 2, z: 3 });
  assert.equal(model.objects[1].typeName, 'Polyline curve');
  assert.equal(model.objects[1].polyline?.length, 3);
  assert.equal(model.objects[2].typeName, 'Point');
  assert.deepEqual(model.objects[2].polyline?.[0], { x: 3, y: 4, z: 5 });
  const scene = objectsToScene(model.objects);
  assert.equal(scene.objects.length, 3);
  assert.equal(scene.objects[0].polylines?.[0].length, 2);
});

test('parse3dm tessellates a plane surface class into a mesh', () => {
  const model = parse3dm(archive3dm([class3dm(PLANE_SURFACE_ID, planeSurfaceData())]));
  assert.equal(model.objects.length, 1);
  assert.equal(model.objects[0].typeName, 'Plane surface');
  assert.equal(model.objects[0].mesh?.triangles.length, 16 * 16 * 2);
  assert.ok(model.objects[0].mesh?.vertices.some((vertex) => vertex.x === 4 && vertex.y === 2 && vertex.z === 0));
});
