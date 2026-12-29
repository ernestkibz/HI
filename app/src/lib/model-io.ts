/**
 * HI-owned 3D mesh import: OBJ (+MTL), STL (binary and ASCII), PLY (ASCII)
 * and GLB/glTF 2.0 mesh primitives, normalised into triangle meshes.
 */
import type { TriangleMesh, Vec3 } from './solid.ts';

export interface ModelObject {
  name: string;
  mesh: TriangleMesh;
  /** Curve geometry (3DM curves, points) drawn as polylines over the mesh. */
  polylines?: Vec3[][];
  color?: [number, number, number];
  visible?: boolean;
}

export interface ModelScene {
  name: string;
  objects: ModelObject[];
}

export function emptyScene(name = 'model'): ModelScene {
  return { name, objects: [] };
}

const toVec3 = (values: number[]): Vec3 => ({ x: values[0] ?? 0, y: values[1] ?? 0, z: values[2] ?? 0 });

/** Parses an OBJ file into one object per `o`/`g` group, with fan triangulation. */
export function parseObj(text: string, mtlText = ''): ModelScene {
  const materials: Record<string, [number, number, number]> = {};
  let currentMaterial = '';
  for (const raw of mtlText.split(/\r?\n/)) {
    const parts = raw.trim().split(/\s+/);
    if (parts[0] === 'newmtl') currentMaterial = parts[1] ?? '';
    else if (parts[0] === 'Kd' && currentMaterial) {
      materials[currentMaterial] = [Number(parts[1]) || 0, Number(parts[2]) || 0, Number(parts[3]) || 0];
    }
  }
  const scene = emptyScene('obj');
  const vertices: Vec3[] = [];
  let object: ModelObject | null = null;
  const ensureObject = (name: string): ModelObject => {
    if (!object) {
      object = { name: name || `object ${scene.objects.length + 1}`, mesh: { vertices: [], triangles: [] } };
      scene.objects.push(object);
    }
    return object;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === 'v') {
      vertices.push(toVec3([Number(parts[1]) || 0, Number(parts[2]) || 0, Number(parts[3]) || 0]));
    } else if (parts[0] === 'o' || parts[0] === 'g') {
      object = null;
      ensureObject(parts.slice(1).join(' ') || 'object');
    } else if (parts[0] === 'usemtl') {
      const target = ensureObject('object');
      target.color = materials[parts[1] ?? ''] ?? target.color;
    } else if (parts[0] === 'f') {
      const target = ensureObject('object');
      const indices: number[] = [];
      for (const token of parts.slice(1)) {
        const index = Number(token.split('/')[0]);
        if (!Number.isFinite(index) || index === 0) continue;
        indices.push(index > 0 ? index - 1 : vertices.length + index);
      }
      for (let index = 1; index + 1 < indices.length; index += 1) {
        const triangle = [indices[0], indices[index], indices[index + 1]];
        target.mesh.triangles.push([
          target.mesh.vertices.length,
          target.mesh.vertices.length + 1,
          target.mesh.vertices.length + 2,
        ]);
        for (const vertexIndex of triangle) {
          target.mesh.vertices.push(vertices[vertexIndex] ?? { x: 0, y: 0, z: 0 });
        }
      }
    }
  }
  scene.objects = scene.objects.filter((item) => item.mesh.triangles.length > 0);
  return scene;
}

/** Parses an ASCII STL into one object. */
export function parseStlAscii(text: string, name = 'stl'): ModelScene {
  const vertices: Vec3[] = [];
  const triangles: [number, number, number][] = [];
  const pending: Vec3[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('vertex')) {
      const parts = line.split(/\s+/);
      pending.push(toVec3([Number(parts[1]) || 0, Number(parts[2]) || 0, Number(parts[3]) || 0]));
      if (pending.length === 3) {
        const start = vertices.length;
        vertices.push(...pending);
        triangles.push([start, start + 1, start + 2]);
        pending.length = 0;
      }
    }
  }
  return { name, objects: [{ name, mesh: { vertices, triangles } }] };
}

/** Parses a binary STL (80 byte header, count, 50 byte facets). */
export function parseStlBinary(bytes: Uint8Array, name = 'stl'): ModelScene {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = Math.max(0, Math.min(view.getUint32(80, true), Math.floor((bytes.length - 84) / 50)));
  const vertices: Vec3[] = [];
  const triangles: [number, number, number][] = [];
  for (let index = 0; index < count; index += 1) {
    const base = 84 + index * 50;
    const start = vertices.length;
    for (let corner = 0; corner < 3; corner += 1) {
      const offset = base + 12 + corner * 12;
      vertices.push({
        x: view.getFloat32(offset, true),
        y: view.getFloat32(offset + 4, true),
        z: view.getFloat32(offset + 8, true),
      });
    }
    triangles.push([start, start + 1, start + 2]);
  }
  return { name, objects: [{ name, mesh: { vertices, triangles } }] };
}

/** Auto-detects ASCII vs binary STL. */
export function parseStl(bytes: Uint8Array, name = 'stl'): ModelScene {
  const head = new TextDecoder().decode(bytes.slice(0, 80));
  if (/^\s*solid/i.test(head) && head.includes('facet')) return parseStlAscii(new TextDecoder().decode(bytes), name);
  return parseStlBinary(bytes, name);
}

/** Parses an ASCII PLY with vertex positions and polygon faces. */
export function parsePly(text: string, name = 'ply'): ModelScene {
  const lines = text.split(/\r?\n/);
  let vertexCount = 0;
  let faceCount = 0;
  let inVertex = false;
  let inFace = false;
  let bodyStart = lines.length;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (line.startsWith('element vertex')) {
      vertexCount = Number(line.split(/\s+/)[2]) || 0;
      inVertex = true;
      inFace = false;
    } else if (line.startsWith('element face')) {
      faceCount = Number(line.split(/\s+/)[2]) || 0;
      inFace = true;
      inVertex = false;
    } else if (line === 'end_header') {
      bodyStart = index + 1;
      break;
    }
  }
  const vertices: Vec3[] = [];
  for (let index = 0; index < vertexCount; index += 1) {
    const parts = (lines[bodyStart + index] ?? '').trim().split(/\s+/);
    vertices.push(toVec3([Number(parts[0]) || 0, Number(parts[1]) || 0, Number(parts[2]) || 0]));
  }
  const triangles: [number, number, number][] = [];
  for (let index = 0; index < faceCount; index += 1) {
    const parts = (lines[bodyStart + vertexCount + index] ?? '').trim().split(/\s+/);
    const count = Number(parts[0]) || 0;
    const indices = parts.slice(1, 1 + count).map((value) => Number(value));
    for (let corner = 1; corner + 1 < indices.length; corner += 1) {
      triangles.push([indices[0], indices[corner], indices[corner + 1]]);
    }
  }
  return { name, objects: [{ name, mesh: { vertices, triangles } }] };
}

interface GltfAccessor { bufferView?: number; byteOffset?: number; componentType?: number; count?: number; type?: string; normalized?: boolean }
interface GltfBufferView { buffer?: number; byteOffset?: number; byteLength?: number; byteStride?: number }
interface GltfPrimitive { attributes?: Record<string, number>; indices?: number; material?: number }
interface GltfNode { name?: string; mesh?: number; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; children?: number[] }

const COMPONENTS: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

function readAccessor(accessor: GltfAccessor | undefined, views: GltfBufferView[], buffers: Uint8Array[]): number[][] {
  if (!accessor || accessor.bufferView === undefined) return [];
  const view = views[accessor.bufferView];
  if (!view) return [];
  const buffer = buffers[view.buffer ?? 0];
  if (!buffer) return [];
  const stride = view.byteStride ?? COMPONENTS[accessor.componentType ?? 5126] ?? 4;
  const size = accessor.type === 'VEC3' ? 3 : accessor.type === 'VEC4' ? 4 : accessor.type === 'SCALAR' ? 1 : 3;
  const data = new DataView(buffer.buffer, buffer.byteOffset + (view.byteOffset ?? 0), view.byteLength ?? buffer.byteLength);
  const start = accessor.byteOffset ?? 0;
  const count = accessor.count ?? 0;
  const output: number[][] = [];
  for (let index = 0; index < count; index += 1) {
    const row: number[] = [];
    for (let component = 0; component < size; component += 1) {
      const offset = start + index * stride + component * (COMPONENTS[accessor.componentType ?? 5126] ?? 4);
      switch (accessor.componentType) {
        case 5126: row.push(data.getFloat32(offset, true)); break;
        case 5125: row.push(data.getUint32(offset, true)); break;
        case 5123: row.push(data.getUint16(offset, true)); break;
        case 5122: row.push(data.getInt16(offset, true)); break;
        case 5121: row.push(data.getUint8(offset)); break;
        default: row.push(data.getInt8(offset)); break;
      }
    }
    output.push(row);
  }
  return output;
}

/** Parses a GLB container or a glTF JSON document into meshes. */
export function parseGltf(bytes: Uint8Array, name = 'gltf'): ModelScene {
  let json: Record<string, unknown>;
  let binChunk: Uint8Array | null = null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length > 12 && view.getUint32(0, true) === 0x46546c67) {
    const total = Math.min(view.getUint32(8, true), bytes.length);
    let offset = 12;
    let jsonChunk: Uint8Array | null = null;
    while (offset + 8 <= total) {
      const length = view.getUint32(offset, true);
      const type = view.getUint32(offset + 4, true);
      const chunk = bytes.subarray(offset + 8, offset + 8 + length);
      if (type === 0x4e4f534a) jsonChunk = chunk;
      else if (type === 0x004e4942) binChunk = chunk;
      offset += 8 + length + ((4 - (length % 4)) % 4);
    }
    if (!jsonChunk) return emptyScene(name);
    json = JSON.parse(new TextDecoder().decode(jsonChunk)) as Record<string, unknown>;
  } else {
    json = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
  }
  const accessors = (json.accessors ?? []) as GltfAccessor[];
  const views = (json.bufferViews ?? []) as GltfBufferView[];
  const buffers: Uint8Array[] = [];
  const embedded = (json.buffers ?? []) as { uri?: string }[];
  if (binChunk) buffers.push(binChunk);
  for (const buffer of embedded) {
    if (buffer.uri?.startsWith('data:')) {
      const base64 = buffer.uri.split(',')[1] ?? '';
      const binary = atob(base64);
      const list = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) list[index] = binary.charCodeAt(index);
      buffers.push(list);
    }
  }
  const meshes = (json.meshes ?? []) as { name?: string; primitives?: GltfPrimitive[] }[];
  const scene: ModelScene = { name: (json.name as string) || name, objects: [] };
  const addMesh = (meshIndex: number, prefix: string) => {
    const mesh = meshes[meshIndex];
    if (!mesh?.primitives) return;
    for (const primitive of mesh.primitives) {
      const positionAccessor = primitive.attributes?.POSITION;
      if (positionAccessor === undefined) continue;
      const positions = readAccessor(accessors[positionAccessor], views, buffers);
      if (!positions.length) continue;
      const indexData = primitive.indices !== undefined ? readAccessor(accessors[primitive.indices], views, buffers) : [];
      const vertices = positions.map((row) => toVec3(row));
      const triangles: [number, number, number][] = [];
      if (indexData.length) {
        for (let index = 0; index + 2 < indexData.length; index += 3) {
          triangles.push([indexData[index][0], indexData[index + 1][0], indexData[index + 2][0]]);
        }
      } else {
        for (let index = 0; index + 2 < vertices.length; index += 3) triangles.push([index, index + 1, index + 2]);
      }
      scene.objects.push({
        name: `${prefix}${mesh.name ?? `mesh ${meshIndex + 1}`}`,
        mesh: { vertices, triangles },
      });
    }
  };
  const nodes = (json.nodes ?? []) as GltfNode[];
  const visit = (nodeIndex: number, depth: number) => {
    const node = nodes[nodeIndex];
    if (!node || depth > 32) return;
    if (node.mesh !== undefined) addMesh(node.mesh, node.name ? `${node.name} ` : '');
    for (const child of node.children ?? []) visit(child, depth + 1);
  };
  if (nodes.length) {
    const sceneIndex = (json.scene as number | undefined) ?? 0;
    const scenes = (json.scenes ?? []) as { nodes?: number[] }[];
    const roots = scenes[sceneIndex]?.nodes ?? nodes.map((_, index) => index);
    for (const root of roots) visit(root, 0);
  } else {
    for (let index = 0; index < meshes.length; index += 1) addMesh(index, '');
  }
  return scene;
}

/** Chooses the parser from a file extension. */
// ──────────────────────────────────────────────
// 3DM support — imports only; full editing is in model-3dm.ts
// ──────────────────────────────────────────────

import { parse3dm, is3dm } from './model-3dm.ts';

/** Parse a 3DM file buffer into a triangle-based model scene for viewing.
 * Body decoding is not implemented yet; metadata and validation are. */
export function parse3dmView(buffer: Uint8Array, name = '3dm'): ModelScene {
  try {
    return parse3dm(buffer).scene;
  } catch {
    return emptyScene(name);
  }
}

export { is3dm, parse3dm };

export function parseModelFile(path: string, bytes: Uint8Array): ModelScene {
  const extension = path.split('.').pop()?.toLowerCase() ?? '';
  if (extension === 'obj') {
    const text = new TextDecoder().decode(bytes);
    const mtl = text.match(/mtllib\s+(.+)/)?.[1]?.trim() ?? '';
    return parseObj(text, mtl);
  }
  if (extension === 'stl') return parseStl(bytes, path.split('/').pop() ?? 'stl');
  if (extension === 'ply') return parsePly(new TextDecoder().decode(bytes), path.split('/').pop() ?? 'ply');
  if (extension === 'glb' || extension === 'gltf') return parseGltf(bytes, path.split('/').pop() ?? 'gltf');
  if (extension === '3dm') return parse3dmView(bytes, path.split('/').pop() ?? '3dm');
  return emptyScene(path);
}
