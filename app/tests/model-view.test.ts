import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGltf, parseModelFile, parseObj, parsePly, parseStl, parseStlAscii, parseStlBinary } from '../src/lib/model-io.ts';
import {
  DEFAULT_MODEL_VIEW, buildFaces, projectPoint, renderSceneSvg, sceneBounds, sceneStats,
} from '../src/lib/model-view.ts';
import { meshToGlb, type TriangleMesh } from '../src/lib/solid.ts';

const cube = {
  vertices: [
    { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 1, z: 0 }, { x: 0, y: 1, z: 0 },
    { x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 1 }, { x: 1, y: 1, z: 1 }, { x: 0, y: 1, z: 1 },
  ],
  triangles: [
    [0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 4, 5], [0, 5, 1],
    [1, 5, 6], [1, 6, 2], [2, 6, 7], [2, 7, 3], [3, 7, 4], [3, 4, 0],
  ] as [number, number, number][],
};

test('OBJ imports faces, groups and material colours', () => {
  const obj = `# cube\nmtllib part.mtl\no Front\nusemtl steel\nv 0 0 0\nv 2 0 0\nv 2 2 0\nv 0 2 0\nf 1 2 3 4\n`;
  const mtl = `newmtl steel\nKd 0.2 0.4 0.6\n`;
  const scene = parseObj(obj, mtl);
  assert.equal(scene.objects.length, 1);
  assert.equal(scene.objects[0].name, 'Front');
  assert.equal(scene.objects[0].mesh.triangles.length, 2);
  assert.deepEqual(scene.objects[0].color?.map((value) => Math.round(value * 10) / 10), [0.2, 0.4, 0.6]);
});

test('STL ASCII and binary decode to the same triangle', () => {
  const text = `solid t\n facet normal 0 0 1\n  outer loop\n   vertex 0 0 0\n   vertex 1 0 0\n   vertex 0 1 0\n  endloop\n endfacet\nendsolid t\n`;
  const ascii = parseModelFile('tri.stl', new TextEncoder().encode(text));
  assert.equal(ascii.objects[0].mesh.triangles.length, 1);
  assert.equal(parseStlAscii(text).objects[0].mesh.vertices.length, 3);

  const bytes = new Uint8Array(84 + 50);
  const view = new DataView(bytes.buffer);
  view.setUint32(80, 1, true);
  const coords = [0, 0, 1, 1, 0, 0, 0, 1, 0];
  coords.forEach((value, index) => view.setFloat32(84 + 12 + index * 4, value, true));
  const binary = parseStlBinary(bytes);
  assert.equal(binary.objects[0].mesh.triangles.length, 1);
  assert.equal(binary.objects[0].mesh.vertices[1].x, 1);
  assert.equal(parseStl(bytes).objects[0].mesh.triangles.length, 1);
});

test('PLY ASCII imports vertices and polygon faces', () => {
  const ply = `ply\nformat ascii 1.0\nelement vertex 4\nproperty float x\nproperty float y\nproperty float z\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n0 0 0\n1 0 0\n1 1 0\n0 1 0\n4 0 1 2 3\n`;
  const scene = parsePly(ply);
  assert.equal(scene.objects[0].mesh.vertices.length, 4);
  assert.deepEqual(scene.objects[0].mesh.triangles, [[0, 1, 2], [0, 2, 3]]);
});

test('glTF and GLB parse mesh primitives', () => {
  const mesh: TriangleMesh = {
    vertices: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }],
    triangles: [[0, 1, 2]],
  };
  const glb = parseGltf(meshToGlb(mesh, 'tri'));
  assert.equal(glb.objects.length, 1);
  assert.equal(glb.objects[0].mesh.triangles.length, 1);
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const indices = new Uint32Array([0, 1, 2]);
  const buffer = new Uint8Array(48);
  buffer.set(new Uint8Array(positions.buffer), 0);
  buffer.set(new Uint8Array(indices.buffer), 36);
  const base64 = Buffer.from(buffer).toString('base64');
  const gltf = JSON.stringify({
    asset: { version: '2.0' },
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'node' }],
    meshes: [{ name: 'tri', primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5125, count: 3, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 12 },
    ],
    buffers: [{ byteLength: 48, uri: `data:application/octet-stream;base64,${base64}` }],
  });
  const scene = parseGltf(new TextEncoder().encode(gltf));
  assert.equal(scene.objects.length, 1);
  assert.match(scene.objects[0].name, /node/);
});

test('renderer projects, sorts, hides and sections the model', () => {
  const scene = { name: 'cube', objects: [{ name: 'cube', mesh: cube }] };
  const bounds = sceneBounds(scene);
  assert.deepEqual([bounds.size.x, bounds.size.y, bounds.size.z], [1, 1, 1]);
  const stats = sceneStats(scene);
  assert.equal(stats.triangles, 12);

  const view = { ...DEFAULT_MODEL_VIEW };
  const { faces } = buildFaces(scene, view);
  assert.equal(faces.length, 12);
  for (let index = 1; index < faces.length; index += 1) {
    assert.ok(faces[index - 1].depth <= faces[index].depth);
  }
  for (const face of faces) {
    for (const point of face.points) {
      assert.ok(point.x > 0 && point.x < view.width && point.y > 0 && point.y < view.height);
    }
  }

  const fitted = projectPoint({ x: 0.5, y: 0.5, z: 0.5 }, view, bounds);
  assert.ok(Math.abs(fitted.x - view.width / 2) < 1e-6);
  assert.ok(Math.abs(fitted.y - view.height / 2) < 1e-6);

  const svg = renderSceneSvg(scene, view);
  assert.equal((svg.match(/<polygon/g) ?? []).length, 12);
  assert.match(svg, /stroke-dasharray/);
  const wire = renderSceneSvg(scene, { ...view, mode: 'wireframe' });
  assert.match(wire, /fill="none"/);
  const noBox = renderSceneSvg(scene, { ...view, showBoundingBox: false });
  assert.doesNotMatch(noBox, /stroke-dasharray/);

  const hidden = renderSceneSvg({ ...scene, objects: [{ ...scene.objects[0], visible: false }] }, view);
  assert.equal((hidden.match(/<polygon/g) ?? []).length, 0);

  const sectioned = buildFaces(scene, { ...view, section: { axis: 'z', offset: 0.5 } });
  assert.ok(sectioned.faces.length > 0 && sectioned.faces.length < 12);
});
