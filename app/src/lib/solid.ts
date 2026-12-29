/**
 * HI-owned solid modelling slice (S10 DS-15). The first model is an extruded
 * box with four subtracted corner cylinders. It generates an indexed mesh,
 * checks edge manifoldness and computes inspection values.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface SolidModel {
  id: string;
  name: string;
  width: number;
  depth: number;
  height: number;
  cornerRadius: number;
  units: 'mm';
}

export interface TriangleMesh {
  vertices: Vec3[];
  triangles: [number, number, number][];
}

export interface ManifoldReport {
  manifold: boolean;
  edgeCount: number;
  boundaryEdges: number;
  nonManifoldEdges: number;
  degenerateTriangles: number;
  shells: number;
}

export interface MeshInspection {
  vertices: number;
  triangles: number;
  edges: number;
  boundingBox: { min: Vec3; max: Vec3 };
  volume: number;
  surfaceArea: number;
  manifold: ManifoldReport;
  wallThicknessRange: { min: number; max: number };
}

let solidId = 0;

export function createSolidModel(): SolidModel {
  solidId += 1;
  return {
    id: `solid-${solidId}`,
    name: 'Corner-hole plate',
    width: 100,
    depth: 50,
    height: 20,
    cornerRadius: 5,
    units: 'mm',
  };
}

interface BoundaryPoint {
  x: number;
  y: number;
}

/** CCW outline of the XY section with inward quarter-circle corner cutouts. */
export function sectionBoundary(model: SolidModel, arcSegments = 10): BoundaryPoint[] {
  const w = model.width;
  const d = model.depth;
  const r = Math.min(model.cornerRadius, w / 2, d / 2);
  if (r <= 0) {
    return [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: d },
      { x: 0, y: d },
    ];
  }
  const points: BoundaryPoint[] = [];
  const corner = (cx: number, cy: number, start: number) => {
    for (let step = 0; step <= arcSegments; step += 1) {
      const angle = start - (Math.PI / 2) * (step / arcSegments);
      points.push({
        x: cx + r * Math.cos(angle),
        y: cy + r * Math.sin(angle),
      });
    }
  };
  points.push({ x: r, y: 0 }, { x: w - r, y: 0 });
  corner(w, 0, Math.PI);
  points.push({ x: w, y: d - r });
  corner(w, d, -Math.PI / 2);
  points.push({ x: r, y: d });
  corner(0, d, 0);
  points.push({ x: 0, y: r });
  corner(0, 0, Math.PI / 2);
  points.push({ x: r, y: 0 });
  // Remove duplicated points created by the corner endpoints.
  const unique = points.filter(
    (point, index) =>
      index === 0 ||
      Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y) > 1e-6,
  );
  const first = unique[0];
  const last = unique[unique.length - 1];
  if (unique.length > 1 && Math.hypot(first.x - last.x, first.y - last.y) < 1e-6) unique.pop();
  return unique;
}

export function buildPlateMesh(model: SolidModel, arcSegments = 10): TriangleMesh {
  const boundary = sectionBoundary(model, arcSegments);
  const n = boundary.length;
  const vertices: Vec3[] = [];
  for (const point of boundary) vertices.push({ x: point.x, y: point.y, z: model.height });
  for (const point of boundary) vertices.push({ x: point.x, y: point.y, z: 0 });
  const topCenter = vertices.length;
  vertices.push({ x: model.width / 2, y: model.depth / 2, z: model.height });
  const bottomCenter = vertices.length;
  vertices.push({ x: model.width / 2, y: model.depth / 2, z: 0 });
  const triangles: [number, number, number][] = [];
  for (let index = 0; index < n; index += 1) {
    const next = (index + 1) % n;
    triangles.push([topCenter, index, next]);
    triangles.push([bottomCenter, n + next, n + index]);
    triangles.push([n + index, n + next, next]);
    triangles.push([n + index, next, index]);
  }
  return { vertices, triangles };
}

export function edgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

export function inspectManifold(mesh: TriangleMesh): ManifoldReport {
  const edgeCounts = new Map<string, number>();
  let degenerateTriangles = 0;
  for (const [a, b, c] of mesh.triangles) {
    if (a === b || b === c || a === c) degenerateTriangles += 1;
    for (const [from, to] of [[a, b], [b, c], [c, a]] as [number, number][]) {
      const key = edgeKey(from, to);
      edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
    }
  }
  let boundaryEdges = 0;
  let nonManifoldEdges = 0;
  for (const count of edgeCounts.values()) {
    if (count === 1) boundaryEdges += 1;
    else if (count > 2) nonManifoldEdges += 1;
  }
  const parent = new Map<number, number>();
  const find = (value: number): number => {
    let current = value;
    while (parent.get(current) !== current) current = parent.get(current) ?? current;
    parent.set(value, current);
    return current;
  };
  const used = new Set<number>();
  for (const triangle of mesh.triangles) triangle.forEach((index) => used.add(index));
  used.forEach((index) => parent.set(index, index));
  for (const [a, b] of mesh.triangles.flatMap(([a, b, c]) => [[a, b], [b, c], [c, a]])) {
    parent.set(find(a), find(b));
  }
  const roots = new Set([...used].map(find));
  return {
    manifold: boundaryEdges === 0 && nonManifoldEdges === 0 && degenerateTriangles === 0,
    edgeCount: edgeCounts.size,
    boundaryEdges,
    nonManifoldEdges,
    degenerateTriangles,
    shells: roots.size,
  };
}

export function meshVolume(mesh: TriangleMesh): number {
  let total = 0;
  for (const [a, b, c] of mesh.triangles) {
    const p = mesh.vertices[a];
    const q = mesh.vertices[b];
    const r = mesh.vertices[c];
    total +=
      p.x * (q.y * r.z - q.z * r.y) -
      p.y * (q.x * r.z - q.z * r.x) +
      p.z * (q.x * r.y - q.y * r.x);
  }
  return total / 6;
}

export function surfaceArea(mesh: TriangleMesh): number {
  let total = 0;
  for (const [a, b, c] of mesh.triangles) {
    const p = mesh.vertices[a];
    const q = mesh.vertices[b];
    const r = mesh.vertices[c];
    const ux = q.x - p.x;
    const uy = q.y - p.y;
    const uz = q.z - p.z;
    const vx = r.x - p.x;
    const vy = r.y - p.y;
    const vz = r.z - p.z;
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    total += Math.hypot(cx, cy, cz) / 2;
  }
  return total;
}

export function bounds(mesh: TriangleMesh): { min: Vec3; max: Vec3 } {
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const vertex of mesh.vertices) {
    min.x = Math.min(min.x, vertex.x);
    min.y = Math.min(min.y, vertex.y);
    min.z = Math.min(min.z, vertex.z);
    max.x = Math.max(max.x, vertex.x);
    max.y = Math.max(max.y, vertex.y);
    max.z = Math.max(max.z, vertex.z);
  }
  return { min, max };
}

export function inspectMesh(mesh: TriangleMesh, model: SolidModel): MeshInspection {
  const report = inspectManifold(mesh);
  return {
    vertices: mesh.vertices.length,
    triangles: mesh.triangles.length,
    edges: report.edgeCount,
    boundingBox: bounds(mesh),
    volume: meshVolume(mesh),
    surfaceArea: surfaceArea(mesh),
    manifold: report,
    wallThicknessRange: { min: model.cornerRadius, max: model.height },
  };
}

/** Minimal GLB 2.0 writer (POSITION + uint32 indices, one material). */
export function meshToGlb(mesh: TriangleMesh, name = 'HI solid'): Uint8Array {
  const positions = new Float32Array(mesh.vertices.length * 3);
  mesh.vertices.forEach((vertex, index) => {
    positions[index * 3] = vertex.x;
    positions[index * 3 + 1] = vertex.y;
    positions[index * 3 + 2] = vertex.z;
  });
  const indices = new Uint32Array(mesh.triangles.length * 3);
  mesh.triangles.forEach((triangle, index) => {
    indices[index * 3] = triangle[0];
    indices[index * 3 + 1] = triangle[1];
    indices[index * 3 + 2] = triangle[2];
  });
  const positionBytes = positions.length * 4;
  const indexBytes = indices.length * 4;
  const binary = new Uint8Array(positionBytes + indexBytes);
  binary.set(new Uint8Array(positions.buffer), 0);
  binary.set(new Uint8Array(indices.buffer), positionBytes);
  const box = bounds(mesh);
  const gltf = {
    asset: { version: '2.0', generator: 'HI Solid Modeller' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0, mode: 4 }] }],
    materials: [{
      name: 'HI default',
      pbrMetallicRoughness: {
        baseColorFactor: [0.38, 0.57, 0.92, 1],
        metallicFactor: 0.15,
        roughnessFactor: 0.55,
      },
      doubleSided: false,
    }],
    buffers: [{ byteLength: binary.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positionBytes, target: 34962 },
      { buffer: 0, byteOffset: positionBytes, byteLength: indexBytes, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: positions.length / 3,
        type: 'VEC3',
        min: [box.min.x, box.min.y, box.min.z],
        max: [box.max.x, box.max.y, box.max.z],
      },
      { bufferView: 1, componentType: 5125, count: indices.length, type: 'SCALAR' },
    ],
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonPadded = (jsonBytes.length + 3) & ~3;
  const binPadded = (binary.length + 3) & ~3;
  const total = 12 + 8 + jsonPadded + 8 + binPadded;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonPadded, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  out.fill(0x20, 20 + jsonBytes.length, 20 + jsonPadded);
  const binHeader = 20 + jsonPadded;
  view.setUint32(binHeader, binPadded, true);
  view.setUint32(binHeader + 4, 0x004e4942, true);
  out.set(binary, binHeader + 8);
  return out;
}

interface GltfAccessor {
  bufferView: number;
  componentType: number;
  count: number;
  type: string;
  byteOffset?: number;
}

interface GltfDocument {
  accessors: GltfAccessor[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[];
  meshes: { primitives: { attributes: { POSITION: number }; indices?: number; mode?: number }[] }[];
}

/** Decode the single mesh written by HI and emit binary STL. */
export function glbToStl(glb: Uint8Array): Uint8Array {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2) {
    throw new Error('Not a GLB 2.0 file');
  }
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(glb.slice(20, 20 + jsonLength))) as GltfDocument;
  const binHeader = 20 + jsonLength;
  const binAbsolute = binHeader + 8;
  const read = (accessorIndex: number): number[] => {
    const accessor = json.accessors[accessorIndex];
    const bufferView = json.bufferViews[accessor.bufferView];
    const offset = binAbsolute + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const values: number[] = [];
    const stride = bufferView.byteStride ?? 0;
    if (accessor.type === 'VEC3') {
      for (let index = 0; index < accessor.count; index += 1) {
        const base = offset + index * (stride || 12);
        values.push(view.getFloat32(base, true), view.getFloat32(base + 4, true), view.getFloat32(base + 8, true));
      }
    } else if (accessor.type === 'SCALAR') {
      for (let index = 0; index < accessor.count; index += 1) {
        const base = offset + index * (stride || (accessor.componentType === 5125 ? 4 : 2));
        values.push(accessor.componentType === 5125 ? view.getUint32(base, true) : view.getUint16(base, true));
      }
    }
    return values;
  };
  const primitive = json.meshes[0]?.primitives[0];
  if (!primitive) throw new Error('GLB has no mesh');
  const positions = read(primitive.attributes.POSITION);
  const indices = primitive.indices === undefined
    ? Array.from({ length: positions.length / 3 }, (_, index) => index)
    : read(primitive.indices);
  const triangleCount = Math.floor(indices.length / 3);
  const out = new Uint8Array(84 + triangleCount * 50);
  const stl = new DataView(out.buffer);
  out.set(new TextEncoder().encode('HI binary STL from GLB'), 0);
  stl.setUint32(80, triangleCount, true);
  for (let tri = 0; tri < triangleCount; tri += 1) {
    const a = indices[tri * 3] * 3;
    const b = indices[tri * 3 + 1] * 3;
    const c = indices[tri * 3 + 2] * 3;
    const ax = positions[a];
    const ay = positions[a + 1];
    const az = positions[a + 2];
    const bx = positions[b];
    const by = positions[b + 1];
    const bz = positions[b + 2];
    const cx = positions[c];
    const cy = positions[c + 1];
    const cz = positions[c + 2];
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz) || 1;
    nx /= length;
    ny /= length;
    nz /= length;
    const base = 84 + tri * 50;
    [nx, ny, nz, ax, ay, az, bx, by, bz, cx, cy, cz].forEach((value, index) => {
      stl.setFloat32(base + index * 4, value, true);
    });
  }
  return out;
}

export function readBinaryStl(stl: Uint8Array): { triangleCount: number; bounds: { min: Vec3; max: Vec3 } } {
  const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  const triangleCount = view.getUint32(80, true);
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (let tri = 0; tri < triangleCount; tri += 1) {
    for (let vertex = 0; vertex < 3; vertex += 1) {
      const base = 84 + tri * 50 + 12 + vertex * 12;
      const x = view.getFloat32(base, true);
      const y = view.getFloat32(base + 4, true);
      const z = view.getFloat32(base + 8, true);
      min.x = Math.min(min.x, x);
      min.y = Math.min(min.y, y);
      min.z = Math.min(min.z, z);
      max.x = Math.max(max.x, x);
      max.y = Math.max(max.y, y);
      max.z = Math.max(max.z, z);
    }
  }
  return { triangleCount, bounds: { min, max } };
}

export function blueprintSvg(model: SolidModel): string {
  const scale = 2.6;
  const boundary = sectionBoundary(model, 12);
  const topWidth = model.width * scale;
  const topDepth = model.depth * scale;
  const frontHeight = Math.max(32, model.height * scale);
  const topX = 50;
  const topY = 68;
  const frontY = 310;
  const sideX = 405;
  const topPath = `${boundary
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${(point.x * scale).toFixed(2)} ${(point.y * scale).toFixed(2)}`)
    .join(' ')} Z`;
  const dimension = (x1: number, y1: number, x2: number, y2: number, label: string, flip = false) => {
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#334" marker-start="url(#arrow)" marker-end="url(#arrow)"/>` +
      `<text x="${midX}" y="${midY - 5}" text-anchor="middle" font-size="11" fill="#123">${label}</text>`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="660" height="450" viewBox="0 0 660 450">
  <defs><marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#334"/></marker></defs>
  <rect width="660" height="450" fill="#fff"/>
  <g transform="translate(${topX} ${topY})"><path d="${topPath}" fill="#e8eef8" stroke="#12263f" stroke-width="1.5"/></g>
  <text x="${topX}" y="${topY - 30}" font-size="14" font-weight="bold">TOP</text>
  ${dimension(topX, topY - 16, topX + topWidth, topY - 16, `${model.width} mm`)}
  ${dimension(topX - 16, topY, topX - 16, topY + topDepth, `${model.depth} mm`)}
  <g transform="translate(${topX} ${frontY})"><rect width="${topWidth}" height="${frontHeight}" fill="#eef2f8" stroke="#12263f" stroke-width="1.5"/></g>
  <text x="${topX}" y="${frontY - 12}" font-size="14" font-weight="bold">FRONT</text>
  ${dimension(topX, frontY - 4, topX + topWidth, frontY - 4, `${model.width} mm`)}
  ${dimension(topX - 16, frontY, topX - 16, frontY + frontHeight, `${model.height} mm`)}
  <g transform="translate(${sideX} ${frontY})"><rect width="${topDepth}" height="${frontHeight}" fill="#eef2f8" stroke="#12263f" stroke-width="1.5"/></g>
  <text x="${sideX}" y="${frontY - 12}" font-size="14" font-weight="bold">SIDE</text>
  ${dimension(sideX, frontY - 4, sideX + topDepth, frontY - 4, `${model.depth} mm`)}
  ${dimension(sideX + topDepth + 16, frontY, sideX + topDepth + 16, frontY + frontHeight, `${model.height} mm`)}
  <text x="50" y="425" font-size="12" fill="#334">HI solid · units mm · corner cylinder r=${model.cornerRadius} mm · dimensions in mm</text>
</svg>`;
}
