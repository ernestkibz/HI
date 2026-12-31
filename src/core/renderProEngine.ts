import type { RenderDocumentState, RenderSphere } from './renderDocument';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface RenderCamera {
  yaw: number;
  pitch: number;
  distance: number;
  fov: number;
  target: Vec3;
}

export interface CameraBasis {
  eye: Vec3;
  forward: Vec3;
  right: Vec3;
  up: Vec3;
}

export interface Material {
  color: string;
  roughness: number;
  metalness: number;
}

export type LightingMood = 'Day' | 'Golden Hour' | 'Blue Hour' | 'Studio';

export interface SceneLighting {
  azimuth: number;
  elevation: number;
  mood: LightingMood;
}

export const DEFAULT_CAMERA: RenderCamera = {
  yaw: 32,
  pitch: 18,
  distance: 7.2,
  fov: 42,
  target: { x: 0, y: 0.55, z: 0 },
};

export const CAMERA_PRESETS: Array<{ id: string; label: string; camera: RenderCamera }> = [
  { id: 'three-quarter', label: 'Three-quarter', camera: DEFAULT_CAMERA },
  { id: 'front', label: 'Front', camera: { ...DEFAULT_CAMERA, yaw: 0, pitch: 4 } },
  { id: 'side', label: 'Side', camera: { ...DEFAULT_CAMERA, yaw: 90, pitch: 8 } },
  { id: 'top', label: 'Top', camera: { ...DEFAULT_CAMERA, yaw: 0, pitch: 78, distance: 8.4 } },
  { id: 'low', label: 'Low angle', camera: { ...DEFAULT_CAMERA, yaw: 38, pitch: -8, distance: 6.2 } },
];

export const LIGHTING_MOODS: Record<LightingMood, { azimuth: number; elevation: number; tint: [number, number, number]; ambient: number; key: number }> = {
  Day: { azimuth: 315, elevation: 48, tint: [1, 1, 1], ambient: 0.24, key: 1 },
  'Golden Hour': { azimuth: 250, elevation: 12, tint: [1, 0.78, 0.52], ambient: 0.16, key: 1.25 },
  'Blue Hour': { azimuth: 205, elevation: 7, tint: [0.58, 0.72, 1], ambient: 0.22, key: 0.8 },
  Studio: { azimuth: 300, elevation: 38, tint: [1, 0.97, 0.92], ambient: 0.32, key: 1.05 },
};

export function clampCamera(camera: RenderCamera): RenderCamera {
  const clamp = (value: number, min: number, max: number, fallback: number): number =>
    Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
  return {
    yaw: ((camera.yaw % 360) + 360) % 360,
    pitch: clamp(camera.pitch, -75, 82, DEFAULT_CAMERA.pitch),
    distance: clamp(camera.distance, 2.2, 28, DEFAULT_CAMERA.distance),
    fov: clamp(camera.fov, 18, 80, DEFAULT_CAMERA.fov),
    target: {
      x: Number.isFinite(camera.target.x) ? camera.target.x : 0,
      y: Number.isFinite(camera.target.y) ? camera.target.y : 0.55,
      z: Number.isFinite(camera.target.z) ? camera.target.z : 0,
    },
  };
}

export function orbitCamera(
  camera: RenderCamera,
  deltaYaw: number,
  deltaPitch: number,
  zoomFactor = 1,
): RenderCamera {
  return clampCamera({
    ...camera,
    yaw: camera.yaw + deltaYaw,
    pitch: camera.pitch + deltaPitch,
    distance: camera.distance * zoomFactor,
  });
}

export function cameraBasis(camera: RenderCamera): CameraBasis {
  const safe = clampCamera(camera);
  const yaw = (safe.yaw * Math.PI) / 180;
  const pitch = (safe.pitch * Math.PI) / 180;
  const target = safe.target;
  const eye: Vec3 = {
    x: target.x + Math.sin(yaw) * Math.cos(pitch) * safe.distance,
    y: target.y + Math.sin(pitch) * safe.distance,
    z: target.z + Math.cos(yaw) * Math.cos(pitch) * safe.distance,
  };
  const forward = normalize({
    x: target.x - eye.x,
    y: target.y - eye.y,
    z: target.z - eye.z,
  });
  const right = normalize(cross(forward, { x: 0, y: 1, z: 0 }));
  const up = normalize(cross(right, forward));
  return { eye, forward, right, up };
}

export interface ProjectedPoint {
  x: number;
  y: number;
  depth: number;
  visible: boolean;
}

export function projectPoint(point: Vec3, camera: RenderCamera, width: number, height: number): ProjectedPoint {
  const basis = cameraBasis(camera);
  const relative = {
    x: point.x - basis.eye.x,
    y: point.y - basis.eye.y,
    z: point.z - basis.eye.z,
  };
  const depth = dot(relative, basis.forward);
  const focal = 1 / Math.tan((clampCamera(camera).fov * Math.PI) / 360);
  const aspect = width / Math.max(1, height);
  return {
    x: width / 2 + (dot(relative, basis.right) / Math.max(0.001, depth)) * focal * (height / 2),
    y: height / 2 - (dot(relative, basis.up) / Math.max(0.001, depth)) * focal * (height / 2),
    depth,
    visible: depth > 0.05 && Math.abs(dot(relative, basis.right) / Math.max(0.001, depth)) < aspect * 8,
  };
}

export function projectSphere(sphere: RenderSphere, camera: RenderCamera, width: number, height: number): ProjectedPoint & { radius: number } {
  const projected = projectPoint(sphere, camera, width, height);
  const focal = 1 / Math.tan((clampCamera(camera).fov * Math.PI) / 360);
  return {
    ...projected,
    radius: sphere.r * (focal * (height / 2)) / Math.max(0.01, projected.depth),
  };
}

export function sunVector(azimuth: number, elevation: number): Vec3 {
  const az = (azimuth * Math.PI) / 180;
  const el = (Math.max(-10, Math.min(90, elevation)) * Math.PI) / 180;
  return normalize({
    x: Math.sin(az) * Math.cos(el),
    y: Math.sin(el),
    z: Math.cos(az) * Math.cos(el),
  });
}

export function sanitizeMaterial(color: string, roughness: number, metalness: number): Material {
  return {
    color: /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#8b95a5',
    roughness: Number.isFinite(roughness) ? Math.max(0, Math.min(1, roughness)) : 0.45,
    metalness: Number.isFinite(metalness) ? Math.max(0, Math.min(1, metalness)) : 0.05,
  };
}

export function hexToRgb(hex: string): [number, number, number] {
  const value = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : '8b95a5';
  const parsed = Number.parseInt(value, 16);
  return [(parsed >> 16) & 255, (parsed >> 8) & 255, parsed & 255];
}

export function shadeMaterial(
  baseColor: string,
  normal: Vec3,
  light: Vec3,
  lighting: SceneLighting,
  material: Material,
): string {
  const mood = LIGHTING_MOODS[lighting.mood] ?? LIGHTING_MOODS.Day;
  const sun = sunVector(lighting.azimuth, lighting.elevation);
  const diffuse = Math.max(0, dot(normal, sun));
  const half = normalize({ x: sun.x + 0, y: sun.y + 0.25, z: sun.z + 1 });
  const specular = Math.pow(Math.max(0, dot(normal, half)), Math.max(2, 90 * (1 - material.roughness)))
    * (0.25 + material.metalness * 0.85);
  const base = hexToRgb(material.color || baseColor);
  const shade = mood.ambient + mood.key * diffuse * (1 - material.metalness * 0.25);
  const channel = (index: number): number =>
    Math.max(0, Math.min(255, Math.round(base[index] * shade * mood.tint[index] + specular * 255 * mood.tint[index])));
  return `rgb(${channel(0)} ${channel(1)} ${channel(2)})`;
}

export function tintColor(lighting: SceneLighting): [number, number, number] {
  return (LIGHTING_MOODS[lighting.mood] ?? LIGHTING_MOODS.Day).tint;
}

export function sceneSnapshot(state: RenderDocumentState, camera: RenderCamera, lighting: SceneLighting): string {
  return JSON.stringify(
    {
      title: state.title,
      camera: clampCamera(camera),
      lighting,
      spheres: state.spheres.map((sphere) => ({
        ...sphere,
        material: sanitizeMaterial(sphere.color, sphere.roughness ?? 0.45, sphere.metalness ?? 0.05),
      })),
    },
    null,
    2,
  );
}

export function normalize(v: Vec3): Vec3 {
  const length = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}
