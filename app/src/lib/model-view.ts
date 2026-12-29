/**
 * HI-owned 3D model viewer: orthographic projector and painter's-algorithm SVG
 * renderer for triangle meshes (shaded, wireframe and overlay modes) with
 * optional bounding box and section plane.
 */
import type { ModelObject, ModelScene } from './model-io.ts';
import type { Vec3 } from './solid.ts';

export type RenderMode = 'shaded' | 'wireframe' | 'overlay';
export type SectionAxis = 'x' | 'y' | 'z';

export interface ModelView {
  /** Rotation around the vertical (Z) axis, degrees. */
  yaw: number;
  /** Elevation, degrees. */
  pitch: number;
  /** Screen pixels per model unit; 0 fits the model to the viewport. */
  zoom: number;
  panX: number;
  panY: number;
  mode: RenderMode;
  showBoundingBox: boolean;
  background: string;
  width: number;
  height: number;
  section?: { axis: SectionAxis; offset: number } | null;
}

export interface ModelBounds {
  min: Vec3;
  max: Vec3;
  center: Vec3;
  size: Vec3;
  maxExtent: number;
}

export const DEFAULT_MODEL_VIEW: ModelView = {
  yaw: -35,
  pitch: 25,
  zoom: 0,
  panX: 0,
  panY: 0,
  mode: 'shaded',
  showBoundingBox: true,
  background: '#0f172a',
  width: 640,
  height: 420,
  section: null,
};

export function emptyBounds(): ModelBounds {
  return { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 }, center: { x: 0, y: 0, z: 0 }, size: { x: 0, y: 0, z: 0 }, maxExtent: 0 };
}

export function sceneBounds(scene: ModelScene): ModelBounds {
  let min: Vec3 = { x: Infinity, y: Infinity, z: Infinity };
  let max: Vec3 = { x: -Infinity, y: -Infinity, z: -Infinity };
  let found = false;
  const include = (vertex: Vec3) => {
    found = true;
    min = { x: Math.min(min.x, vertex.x), y: Math.min(min.y, vertex.y), z: Math.min(min.z, vertex.z) };
    max = { x: Math.max(max.x, vertex.x), y: Math.max(max.y, vertex.y), z: Math.max(max.z, vertex.z) };
  };
  for (const object of scene.objects) {
    if (object.visible === false) continue;
    for (const vertex of object.mesh.vertices) include(vertex);
    for (const polyline of object.polylines ?? []) for (const vertex of polyline) include(vertex);
  }
  if (!found) return emptyBounds();
  const size = { x: max.x - min.x, y: max.y - min.y, z: max.z - min.z };
  return {
    min, max, size,
    center: { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 },
    maxExtent: Math.max(size.x, size.y, size.z, 1e-6),
  };
}

export interface ProjectedPoint {
  x: number;
  y: number;
  depth: number;
}

/** Rotates a world point into camera space (Z up, yaw about Z, pitch about X). */
export function projectPoint(point: Vec3, view: ModelView, bounds: ModelBounds): ProjectedPoint {
  const yaw = (view.yaw * Math.PI) / 180;
  const pitch = (view.pitch * Math.PI) / 180;
  const x = point.x - bounds.center.x;
  const y = point.y - bounds.center.y;
  const z = point.z - bounds.center.z;
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const rx = x * cosYaw - y * sinYaw;
  const ry = x * sinYaw + y * cosYaw;
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const up = ry * sinPitch + z * cosPitch;
  const depth = ry * cosPitch - z * sinPitch;
  const scale = view.zoom > 0
    ? view.zoom
    : (Math.min(view.width, view.height) * 0.42) / Math.max(bounds.maxExtent, 1e-6);
  return {
    x: view.width / 2 + rx * scale + view.panX,
    y: view.height / 2 - up * scale + view.panY,
    depth,
  };
}

interface Face {
  points: ProjectedPoint[];
  depth: number;
  fill: string;
  stroke: string;
  lineWidth: number;
}

const DEFAULT_COLOR: [number, number, number] = [0.52, 0.63, 0.78];

function shadeColor(base: [number, number, number], brightness: number): string {
  const channel = (value: number) => Math.max(0, Math.min(255, Math.round(value * brightness * 255)));
  return `rgb(${channel(base[0])},${channel(base[1])},${channel(base[2])})`;
}

const LIGHT: Vec3 = { x: 0.35, y: -0.55, z: 0.76 };
const LIGHT_LENGTH = Math.hypot(LIGHT.x, LIGHT.y, LIGHT.z) || 1;

function faceNormal(a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
  const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const length = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / length, y: ny / length, z: nz / length };
}

function axisValue(point: Vec3, axis: SectionAxis): number {
  return point[axis];
}

/** Collects visible, projected, depth-sorted faces for the scene. */
export function buildFaces(scene: ModelScene, view: ModelView): { faces: Face[]; bounds: ModelBounds } {
  const bounds = sceneBounds(scene);
  const faces: Face[] = [];
  const section = view.section;
  const shaded = view.mode !== 'wireframe';
  const stroked = view.mode !== 'shaded';
  scene.objects.forEach((object: ModelObject, objectIndex: number) => {
    if (object.visible === false) return;
    const base = object.color ?? DEFAULT_COLOR.map((value) => value + (objectIndex % 3) * 0.06) as [number, number, number];
    for (const triangle of object.mesh.triangles) {
      const a = object.mesh.vertices[triangle[0]];
      const b = object.mesh.vertices[triangle[1]];
      const c = object.mesh.vertices[triangle[2]];
      if (!a || !b || !c) continue;
      if (section) {
        const centroidValue = (axisValue(a, section.axis) + axisValue(b, section.axis) + axisValue(c, section.axis)) / 3;
        const behind = section.offset >= 0 ? centroidValue > section.offset : centroidValue < section.offset;
        if (behind) continue;
      }
      const normal = faceNormal(a, b, c);
      const brightness = 0.32 + 0.68 * Math.abs(
        (normal.x * LIGHT.x + normal.y * LIGHT.y + normal.z * LIGHT.z) / LIGHT_LENGTH,
      );
      const projected = [a, b, c].map((point) => projectPoint(point, view, bounds));
      faces.push({
        points: projected,
        depth: (projected[0].depth + projected[1].depth + projected[2].depth) / 3,
        fill: shaded ? shadeColor(base, brightness) : 'none',
        stroke: stroked ? shadeColor(base, brightness * 0.55) : shadeColor(base, brightness * 0.45),
        lineWidth: stroked ? 0.6 : 0.4,
      });
    }
  });
  faces.sort((left, right) => left.depth - right.depth);
  return { faces, bounds };
}

function boundsLines(bounds: ModelBounds, view: ModelView): string {
  if (bounds.maxExtent <= 0) return '';
  const { min, max } = bounds;
  const corners: Vec3[] = [
    { x: min.x, y: min.y, z: min.z }, { x: max.x, y: min.y, z: min.z },
    { x: max.x, y: max.y, z: min.z }, { x: min.x, y: max.y, z: min.z },
    { x: min.x, y: min.y, z: max.z }, { x: max.x, y: min.y, z: max.z },
    { x: max.x, y: max.y, z: max.z }, { x: min.x, y: max.y, z: max.z },
  ];
  const projected = corners.map((corner) => projectPoint(corner, view, bounds));
  const edges: [number, number][] = [
    [0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  return edges.map(([start, end]) =>
    `<line x1="${projected[start].x.toFixed(2)}" y1="${projected[start].y.toFixed(2)}" x2="${projected[end].x.toFixed(2)}" y2="${projected[end].y.toFixed(2)}" stroke="#64748b" stroke-width="0.8" stroke-dasharray="4 3" />`,
  ).join('');
}

/** Renders the scene to a standalone SVG string. */
export function renderSceneSvg(scene: ModelScene, view: ModelView = DEFAULT_MODEL_VIEW): string {
  const { faces, bounds } = buildFaces(scene, view);
  const body = faces.map((face) => {
    const pointText = face.points.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' ');
    return `<polygon points="${pointText}" fill="${face.fill}" stroke="${face.stroke}" stroke-width="${face.lineWidth}" stroke-linejoin="round" />`;
  }).join('');
  const curves = scene.objects.flatMap((object) => {
    if (object.visible === false) return [];
    const stroke = shadeColor(object.color ?? DEFAULT_COLOR, 1.15);
    return (object.polylines ?? []).map((polyline) => {
      if (polyline.length === 0) return '';
      if (polyline.length === 1) {
        const point = projectPoint(polyline[0], view, bounds);
        return `<circle cx="${point.x.toFixed(2)}" cy="${point.y.toFixed(2)}" r="3" fill="${stroke}" />`;
      }
      const points = polyline.map((point) => projectPoint(point, view, bounds));
      const text = points.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' ');
      return `<polyline points="${text}" fill="none" stroke="${stroke}" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" />`;
    }).join('');
  }).join('');
  const box = view.showBoundingBox ? boundsLines(bounds, view) : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${view.width}" height="${view.height}" viewBox="0 0 ${view.width} ${view.height}">` +
    `<rect width="${view.width}" height="${view.height}" fill="${view.background}" />${box}${body}${curves}</svg>`;
}

/** Triangle and vertex counts for the status bar. */
export function sceneStats(scene: ModelScene): { objects: number; vertices: number; triangles: number } {
  let vertices = 0;
  let triangles = 0;
  for (const object of scene.objects) {
    vertices += object.mesh.vertices.length;
    triangles += object.mesh.triangles.length;
    for (const polyline of object.polylines ?? []) vertices += polyline.length;
  }
  return { objects: scene.objects.length, vertices, triangles };
}
