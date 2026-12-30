/**
 * Hi CAD 3D solid kernel (original HI-authored code, no CAD library).
 *
 * Parametric primitives — box, cylinder and polygon extrusion — are kept as
 * editable parameters, tessellated to an original triangle/face mesh for the
 * viewport, mass properties and OBJ export, and validated on every edit.
 * Units are millimetres, Z is up.
 */

import {
  cross as cross2,
  polygonArea,
  segmentIntersection,
  type Point2,
} from './cadGeometry';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type CadSolidKind = 'box' | 'cylinder' | 'extrude';
export const CAD_SOLID_KINDS: readonly CadSolidKind[] = ['box', 'cylinder', 'extrude'];

export interface CadSolidBase {
  id: string;
  name: string;
  /** Hex fill color used by the viewport. */
  color: string;
}

export interface CadBoxSolid extends CadSolidBase {
  kind: 'box';
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
}

export interface CadCylinderSolid extends CadSolidBase {
  kind: 'cylinder';
  cx: number;
  cy: number;
  z: number;
  radius: number;
  height: number;
  /** Number of sides of the tessellated cylinder (8-128, default 48). */
  segments?: number;
}

export interface CadExtrudeSolid extends CadSolidBase {
  kind: 'extrude';
  /** Base origin added to every profile point. */
  x: number;
  y: number;
  z: number;
  /** Simple CCW-or-CW polygon profile in local XY, extruded along +Z. */
  points: Point2[];
  height: number;
}

export type CadSolid = CadBoxSolid | CadCylinderSolid | CadExtrudeSolid;

const HEX = /^#[0-9a-fA-F]{6}$/;
const EPS = 1e-9;
export const DEFAULT_CYLINDER_SEGMENTS = 48;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** True when two non-adjacent polygon edges cross. */
function polygonSelfIntersects(points: Point2[]): boolean {
  const count = points.length;
  for (let i = 0; i < count; i += 1) {
    const a1 = points[i];
    const a2 = points[(i + 1) % count];
    for (let j = i + 1; j < count; j += 1) {
      // Skip the same edge and edges that share a vertex.
      if (j === i || (j + 1) % count === i || (i + 1) % count === j) continue;
      const b1 = points[j];
      const b2 = points[(j + 1) % count];
      if (segmentIntersection(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

export function validateSolid(solid: unknown): asserts solid is CadSolid {
  if (!solid || typeof solid !== 'object') throw new Error('A solid object is required');
  const value = solid as Partial<CadSolid>;
  if (typeof value.id !== 'string' || !value.id.trim()) throw new Error('A solid needs an id');
  if (typeof value.name !== 'string') throw new Error('Solid name must be text');
  if (typeof value.color !== 'string' || !HEX.test(value.color)) {
    throw new Error(`Solid color must be a hex color like #93c5fd: ${String(value.color)}`);
  }
  if (!CAD_SOLID_KINDS.includes(value.kind as CadSolidKind)) {
    throw new Error(`Unsupported solid kind: ${String(value.kind)}`);
  }
  if (value.kind === 'box') {
    const box = value as CadBoxSolid;
    for (const key of ['x', 'y', 'z', 'w', 'd', 'h'] as const) {
      if (!isFiniteNumber(box[key])) throw new Error(`Box ${key} must be a number`);
    }
    if (box.w <= 0 || box.d <= 0 || box.h <= 0) {
      throw new Error('Box width, depth and height must be greater than 0');
    }
    return;
  }
  if (value.kind === 'cylinder') {
    const cylinder = value as CadCylinderSolid;
    for (const key of ['cx', 'cy', 'z', 'radius', 'height'] as const) {
      if (!isFiniteNumber(cylinder[key])) throw new Error(`Cylinder ${key} must be a number`);
    }
    if (cylinder.radius <= 0 || cylinder.height <= 0) {
      throw new Error('Cylinder radius and height must be greater than 0');
    }
    if (cylinder.segments !== undefined) {
      if (!Number.isInteger(cylinder.segments) || cylinder.segments < 8 || cylinder.segments > 128) {
        throw new Error('Cylinder segments must be a whole number from 8 to 128');
      }
    }
    return;
  }
  const extrude = value as CadExtrudeSolid;
  for (const key of ['x', 'y', 'z', 'height'] as const) {
    if (!isFiniteNumber(extrude[key])) throw new Error(`Extrusion ${key} must be a number`);
  }
  if (extrude.height <= 0) throw new Error('Extrusion height must be greater than 0');
  if (!Array.isArray(extrude.points) || extrude.points.length < 3) {
    throw new Error('An extrusion profile needs at least 3 points');
  }
  if (extrude.points.length > 64) throw new Error('An extrusion profile supports at most 64 points');
  for (const point of extrude.points) {
    if (!point || !isFiniteNumber(point.x) || !isFiniteNumber(point.y)) {
      throw new Error('Every profile point needs numeric x and y');
    }
  }
  for (let index = 0; index < extrude.points.length; index += 1) {
    const a = extrude.points[index];
    const b = extrude.points[(index + 1) % extrude.points.length];
    if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-6) {
      throw new Error('Profile points must be distinct from their neighbours');
    }
  }
  if (Math.abs(polygonArea(extrude.points)) < 1e-6) {
    throw new Error('Profile polygon must have a non-zero area');
  }
  if (polygonSelfIntersects(extrude.points)) {
    throw new Error('Profile polygon must not intersect itself');
  }
}

/** Fill optional defaults so stored solids have a stable shape. */
export function normalizeSolid(solid: CadSolid): CadSolid {
  const base = { id: solid.id.trim(), name: solid.name.trim() || solid.kind, color: solid.color.toLowerCase() };
  if (solid.kind === 'cylinder') {
    return { ...solid, ...base, segments: solid.segments ?? DEFAULT_CYLINDER_SEGMENTS };
  }
  if (solid.kind === 'extrude') {
    return { ...solid, ...base, points: solid.points.map((point) => ({ x: point.x, y: point.y })) };
  }
  return { ...solid, ...base };
}

export function makeCadSolid(kind: CadSolidKind, id: string, index: number): CadSolid {
  const ox = (index % 3) * 500;
  const oy = Math.floor(index / 3) * 400;
  if (kind === 'cylinder') {
    return {
      id,
      kind,
      name: 'Cylinder',
      color: '#fbbf24',
      cx: ox + 150,
      cy: oy + 150,
      z: 0,
      radius: 120,
      height: 300,
      segments: DEFAULT_CYLINDER_SEGMENTS,
    };
  }
  if (kind === 'extrude') {
    return {
      id,
      kind,
      name: 'Extrusion',
      color: '#34d399',
      x: ox,
      y: oy,
      z: 0,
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
  }
  return {
    id,
    kind: 'box',
    name: 'Box',
    color: '#93c5fd',
    x: ox,
    y: oy,
    z: 0,
    w: 300,
    d: 220,
    h: 240,
  };
}

export interface MeshFace {
  vertices: Vec3[];
  normal: Vec3;
}

export interface SolidMesh {
  faces: MeshFace[];
  triangles: [Vec3, Vec3, Vec3][];
  triangleCount: number;
}

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross3 = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const len3 = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
function normalize3(a: Vec3): Vec3 {
  const length = len3(a);
  return length < EPS ? { x: 0, y: 0, z: 1 } : { x: a.x / length, y: a.y / length, z: a.z / length };
}
/** Normal of a polygon face from its first non-collinear corner. */
function faceNormal(vertices: Vec3[]): Vec3 {
  for (let index = 1; index < vertices.length - 1; index += 1) {
    const normal = cross3(sub(vertices[index], vertices[0]), sub(vertices[index + 1], vertices[0]));
    if (len3(normal) > EPS) return normalize3(normal);
  }
  return { x: 0, y: 0, z: 1 };
}

/** Ear clipping triangulation of a simple polygon given in CCW order. */
export function triangulatePolygon(points: Point2[]): [Point2, Point2, Point2][] {
  if (points.length < 3) return [];
  const ring = polygonArea(points) < 0 ? [...points].reverse() : [...points];
  const indices = ring.map((_, index) => index);
  const triangles: [Point2, Point2, Point2][] = [];
  const pointInTriangle = (p: Point2, a: Point2, b: Point2, c: Point2): boolean => {
    const d1 = cross2({ x: b.x - a.x, y: b.y - a.y }, { x: p.x - a.x, y: p.y - a.y });
    const d2 = cross2({ x: c.x - b.x, y: c.y - b.y }, { x: p.x - b.x, y: p.y - b.y });
    const d3 = cross2({ x: a.x - c.x, y: a.y - c.y }, { x: p.x - c.x, y: p.y - c.y });
    const hasNegative = d1 < -EPS || d2 < -EPS || d3 < -EPS;
    const hasPositive = d1 > EPS || d2 > EPS || d3 > EPS;
    return !(hasNegative && hasPositive);
  };
  let guard = ring.length * ring.length;
  while (indices.length > 3 && guard > 0) {
    guard -= 1;
    let clipped = false;
    for (let i = 0; i < indices.length; i += 1) {
      const ia = indices[(i + indices.length - 1) % indices.length];
      const ib = indices[i];
      const ic = indices[(i + 1) % indices.length];
      const a = ring[ia];
      const b = ring[ib];
      const c = ring[ic];
      const turn = cross2({ x: b.x - a.x, y: b.y - a.y }, { x: c.x - b.x, y: c.y - b.y });
      if (turn <= EPS) continue; // reflex or collinear corner is not an ear
      const containsOther = indices.some((index) => {
        if (index === ia || index === ib || index === ic) return false;
        return pointInTriangle(ring[index], a, b, c);
      });
      if (containsOther) continue;
      triangles.push([a, b, c]);
      indices.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (indices.length === 3) {
    triangles.push([ring[indices[0]], ring[indices[1]], ring[indices[2]]]);
  }
  return triangles;
}

function quadFace(a: Vec3, b: Vec3, c: Vec3, d: Vec3, faces: MeshFace[], triangles: [Vec3, Vec3, Vec3][]): void {
  faces.push({ vertices: [a, b, c, d], normal: faceNormal([a, b, c, d]) });
  triangles.push([a, b, c], [a, c, d]);
}

/** Tessellate a parametric solid into outward-oriented faces and triangles. */
export function tessellateSolid(solid: CadSolid): SolidMesh {
  const faces: MeshFace[] = [];
  const triangles: [Vec3, Vec3, Vec3][] = [];
  if (solid.kind === 'box') {
    const { x, y, z, w, d, h } = solid;
    const v = (dx: number, dy: number, dz: number): Vec3 => ({ x: x + dx, y: y + dy, z: z + dz });
    const v000 = v(0, 0, 0);
    const v100 = v(w, 0, 0);
    const v110 = v(w, d, 0);
    const v010 = v(0, d, 0);
    const v001 = v(0, 0, h);
    const v101 = v(w, 0, h);
    const v111 = v(w, d, h);
    const v011 = v(0, d, h);
    quadFace(v000, v010, v110, v100, faces, triangles); // bottom (-z)
    quadFace(v001, v101, v111, v011, faces, triangles); // top (+z)
    quadFace(v000, v100, v101, v001, faces, triangles); // front (-y)
    quadFace(v010, v011, v111, v110, faces, triangles); // back (+y)
    quadFace(v000, v001, v011, v010, faces, triangles); // left (-x)
    quadFace(v100, v110, v111, v101, faces, triangles); // right (+x)
  } else if (solid.kind === 'cylinder') {
    const n = solid.segments ?? DEFAULT_CYLINDER_SEGMENTS;
    const bottom: Vec3[] = [];
    const top: Vec3[] = [];
    for (let i = 0; i < n; i += 1) {
      const angle = (i / n) * Math.PI * 2;
      const px = solid.cx + solid.radius * Math.cos(angle);
      const py = solid.cy + solid.radius * Math.sin(angle);
      bottom.push({ x: px, y: py, z: solid.z });
      top.push({ x: px, y: py, z: solid.z + solid.height });
    }
    for (let i = 0; i < n; i += 1) {
      const next = (i + 1) % n;
      quadFace(bottom[i], bottom[next], top[next], top[i], faces, triangles);
    }
    // Caps: bottom reversed (normal -z), top forward (normal +z).
    const bottomCap = [...bottom].reverse();
    faces.push({ vertices: bottomCap, normal: faceNormal(bottomCap) });
    for (let i = 1; i < n - 1; i += 1) triangles.push([bottomCap[0], bottomCap[i], bottomCap[i + 1]]);
    faces.push({ vertices: top, normal: faceNormal(top) });
    for (let i = 1; i < n - 1; i += 1) triangles.push([top[0], top[i], top[i + 1]]);
  } else {
    const ring = polygonArea(solid.points) < 0 ? [...solid.points].reverse() : [...solid.points];
    const bottom: Vec3[] = ring.map((point) => ({ x: solid.x + point.x, y: solid.y + point.y, z: solid.z }));
    const top: Vec3[] = ring.map((point) => ({
      x: solid.x + point.x,
      y: solid.y + point.y,
      z: solid.z + solid.height,
    }));
    for (let i = 0; i < ring.length; i += 1) {
      const next = (i + 1) % ring.length;
      quadFace(bottom[i], bottom[next], top[next], top[i], faces, triangles);
    }
    const bottomCap = [...bottom].reverse();
    faces.push({ vertices: bottomCap, normal: faceNormal(bottomCap) });
    // Triangulate the CCW profile, then swap winding so the bottom faces -z.
    for (const [a, b, c] of triangulatePolygon(ring)) {
      triangles.push([
        { x: solid.x + a.x, y: solid.y + a.y, z: solid.z },
        { x: solid.x + c.x, y: solid.y + c.y, z: solid.z },
        { x: solid.x + b.x, y: solid.y + b.y, z: solid.z },
      ]);
    }
    faces.push({ vertices: top, normal: faceNormal(top) });
    for (const [a, b, c] of triangulatePolygon(ring)) {
      triangles.push([
        { x: solid.x + a.x, y: solid.y + a.y, z: solid.z + solid.height },
        { x: solid.x + b.x, y: solid.y + b.y, z: solid.z + solid.height },
        { x: solid.x + c.x, y: solid.y + c.y, z: solid.z + solid.height },
      ]);
    }
  }
  const valid = triangles.filter(
    ([a, b, c]) => len3(cross3(sub(b, a), sub(c, a))) > EPS * EPS,
  );
  return { faces, triangles: valid, triangleCount: valid.length };
}

export interface MassProperties {
  volume: number;
  surfaceArea: number;
  centroid: Vec3;
  min: Vec3;
  max: Vec3;
  size: Vec3;
  triangleCount: number;
}

/** Volume, surface area, centroid and bounding box of the tessellated solid. */
export function solidMassProperties(solid: CadSolid): MassProperties {
  const mesh = tessellateSolid(solid);
  let volume = 0;
  let surfaceArea = 0;
  const centroidSum = { x: 0, y: 0, z: 0 };
  const min: Vec3 = { x: Infinity, y: Infinity, z: Infinity };
  const max: Vec3 = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const [a, b, c] of mesh.triangles) {
    const v6 = dot3(a, cross3(b, c));
    volume += v6 / 6;
    centroidSum.x += (v6 / 24) * (a.x + b.x + c.x);
    centroidSum.y += (v6 / 24) * (a.y + b.y + c.y);
    centroidSum.z += (v6 / 24) * (a.z + b.z + c.z);
    surfaceArea += len3(cross3(sub(b, a), sub(c, a))) / 2;
    for (const point of [a, b, c]) {
      min.x = Math.min(min.x, point.x);
      min.y = Math.min(min.y, point.y);
      min.z = Math.min(min.z, point.z);
      max.x = Math.max(max.x, point.x);
      max.y = Math.max(max.y, point.y);
      max.z = Math.max(max.z, point.z);
    }
  }
  const flip = volume < 0 ? -1 : 1;
  const safeVolume = Math.abs(volume);
  const centroid: Vec3 = {
    x: safeVolume > EPS ? (centroidSum.x * flip) / safeVolume : (min.x + max.x) / 2,
    y: safeVolume > EPS ? (centroidSum.y * flip) / safeVolume : (min.y + max.y) / 2,
    z: safeVolume > EPS ? (centroidSum.z * flip) / safeVolume : (min.z + max.z) / 2,
  };
  if (!Number.isFinite(min.x)) {
    return {
      volume: 0,
      surfaceArea: 0,
      centroid,
      min: { x: 0, y: 0, z: 0 },
      max: { x: 0, y: 0, z: 0 },
      size: { x: 0, y: 0, z: 0 },
      triangleCount: mesh.triangleCount,
    };
  }
  return {
    volume: safeVolume,
    surfaceArea,
    centroid,
    min,
    max,
    size: { x: max.x - min.x, y: max.y - min.y, z: max.z - min.z },
    triangleCount: mesh.triangleCount,
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const match = /^#?([0-9a-fA-F]{6})$/.exec(hex);
  if (!match) return [147, 197, 253];
  const value = parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

const COS30 = Math.cos(Math.PI / 6);
const SIN30 = Math.sin(Math.PI / 6);
const VIEW_DIR: Vec3 = normalize3({ x: 1, y: 1, z: 1 });
const LIGHT_DIR: Vec3 = normalize3({ x: 0.4, y: 0.7, z: 1 });

/**
 * Isometric SVG viewport over all solids: back-face culling, painter depth
 * sort and flat directional shading. Original HI renderer (no WebGL/library).
 */
export function cadSolidsToSvg(
  solids: CadSolid[],
  width = 720,
  height = 460,
  background = '#f8fafc',
): string {
  interface ProjectedFace {
    points: { u: number; v: number }[];
    depth: number;
    fill: string;
  }
  const projected: ProjectedFace[] = [];
  const project = (point: Vec3) => ({
    u: (point.x - point.y) * COS30,
    v: (point.x + point.y) * SIN30 - point.z,
  });
  for (const solid of solids) {
    const mesh = tessellateSolid(solid);
    const [r, g, b] = hexToRgb(solid.color);
    for (const face of mesh.faces) {
      if (dot3(face.normal, VIEW_DIR) <= 1e-6) continue; // back face
      const intensity = 0.45 + 0.55 * Math.max(0, dot3(face.normal, LIGHT_DIR));
      const fill = `rgb(${Math.round(Math.min(255, r * intensity))},${Math.round(
        Math.min(255, g * intensity),
      )},${Math.round(Math.min(255, b * intensity))})`;
      let depth = 0;
      for (const vertex of face.vertices) depth += dot3(vertex, VIEW_DIR);
      projected.push({
        points: face.vertices.map(project),
        depth: depth / face.vertices.length,
        fill,
      });
    }
  }
  if (projected.length === 0) {
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
      `<rect width="${width}" height="${height}" fill="${background}"/>` +
      `<text x="${width / 2}" y="${height / 2}" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" fill="#64748b">No 3D solids</text></svg>`
    );
  }
  // Fit all projected faces into the viewport with padding.
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const face of projected) {
    for (const point of face.points) {
      minU = Math.min(minU, point.u);
      maxU = Math.max(maxU, point.u);
      minV = Math.min(minV, point.v);
      maxV = Math.max(maxV, point.v);
    }
  }
  const pad = 28;
  const spanU = Math.max(maxU - minU, 1e-6);
  const spanV = Math.max(maxV - minV, 1e-6);
  const scale = Math.min((width - pad * 2) / spanU, (height - pad * 2) / spanV);
  const offsetU = (width - spanU * scale) / 2;
  const offsetV = (height - spanV * scale) / 2;
  const screen = (point: { u: number; v: number }) => ({
    x: offsetU + (point.u - minU) * scale,
    y: offsetV + (point.v - minV) * scale,
  });

  projected.sort((a, b) => a.depth - b.depth);
  const polygons = projected
    .map((face) => {
      const points = face.points
        .map((point) => {
          const p = screen(point);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        })
        .join(' ');
      return `<polygon points="${points}" fill="${face.fill}" stroke="#1e293b" stroke-width="0.7" stroke-linejoin="round"/>`;
    })
    .join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<rect width="${width}" height="${height}" fill="${background}"/>${polygons}</svg>`
  );
}

/** Export all solids as a Wavefront OBJ text (triangulated, original writer). */
export function cadSolidsToObj(solids: CadSolid[]): string {
  const lines: string[] = ['# HI CAD 3D export (original writer, units mm)'];
  let vertexBase = 1;
  for (const solid of solids) {
    const mesh = tessellateSolid(solid);
    const key = (point: Vec3) => `${point.x},${point.y},${point.z}`;
    const index = new Map<string, number>();
    lines.push(`o ${solid.id}`);
    for (const triangle of mesh.triangles) {
      for (const point of triangle) {
        const k = key(point);
        if (!index.has(k)) {
          index.set(k, vertexBase + index.size);
          lines.push(`v ${point.x} ${point.y} ${point.z}`);
        }
      }
    }
    for (const [a, b, c] of mesh.triangles) {
      lines.push(`f ${index.get(key(a))} ${index.get(key(b))} ${index.get(key(c))}`);
    }
    vertexBase += index.size;
  }
  return lines.join('\n') + '\n';
}
