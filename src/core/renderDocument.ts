/**
 * Hi Render document (M1 vertical slice).
 *
 * Original HI-authored ray tracer for a small scene: spheres lit by one point
 * light, rendered in software into an RGBA buffer. The same buffer drives the
 * on-screen preview and the PNG export.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';

export interface RenderSphere {
  id: string;
  x: number;
  y: number;
  z: number;
  r: number;
  color: string;
  /** Optional look-dev controls; absent means the default matte finish. */
  roughness?: number;
  metalness?: number;
}

export interface RenderDocumentState {
  title: string;
  spheres: RenderSphere[];
  light: { x: number; y: number; z: number };
  background: string;
}

export const initialRenderState: RenderDocumentState = {
  title: 'Untitled render',
  spheres: [
    { id: 'sphere-1', x: -1.1, y: 0.6, z: 0, r: 0.7, color: '#38bdf8' },
    { id: 'sphere-2', x: 0.9, y: 0.5, z: -0.4, r: 0.55, color: '#f97316' },
  ],
  light: { x: 3, y: 5, z: 4 },
  background: '#0b1a33',
};

export function makeRenderSphere(id: string, index: number): RenderSphere {
  return {
    id,
    x: index % 2 === 0 ? -0.8 : 0.8,
    y: 0.6,
    z: 0,
    r: 0.5,
    color: index % 2 === 0 ? '#38bdf8' : '#f97316',
  };
}

function findSphere(state: RenderDocumentState, id: string): RenderSphere {
  const sphere = state.spheres.find((item) => item.id === id);
  if (!sphere) throw new Error(`Unknown sphere: ${id}`);
  return sphere;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const renderCommands: CommandDefinition<RenderDocumentState, any>[] = [
  {
    name: 'render.addSphere',
    risk: 'write',
    reversible: true,
    validate: (state, args: { sphere: RenderSphere }) => {
      if (!args.sphere?.id) throw new Error('A sphere id is required');
      if (state.spheres.some((sphere) => sphere.id === args.sphere.id)) {
        throw new Error(`Duplicate sphere id: ${args.sphere.id}`);
      }
      if (!(args.sphere.r > 0)) throw new Error('Radius must be greater than 0');
    },
    apply: (state, args: { sphere: RenderSphere }) => ({
      ...state,
      spheres: [...state.spheres, args.sphere],
    }),
  },
  {
    name: 'render.removeSphere',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string }) => {
      findSphere(state, args.id);
    },
    apply: (state, args: { id: string }) => ({
      ...state,
      spheres: state.spheres.filter((sphere) => sphere.id !== args.id),
    }),
  },
  {
    name: 'render.updateSphere',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string; patch: Partial<RenderSphere> }) => {
      const sphere = findSphere(state, args.id);
      const next = { ...sphere, ...args.patch };
      for (const key of ['x', 'y', 'z', 'r'] as const) {
        if (typeof next[key] !== 'number' || !Number.isFinite(next[key])) {
          throw new Error(`${key} must be a finite number`);
        }
      }
      if (!(next.r > 0)) throw new Error('Radius must be greater than 0');
      for (const key of ['roughness', 'metalness'] as const) {
        const value = next[key];
        if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1)) {
          throw new Error(`${key} must be between 0 and 1`);
        }
      }
    },
    apply: (state, args: { id: string; patch: Partial<RenderSphere> }) => ({
      ...state,
      spheres: state.spheres.map((sphere) =>
        sphere.id === args.id ? { ...sphere, ...args.patch, id: sphere.id } : sphere,
      ),
    }),
  },
  {
    name: 'render.setLight',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { x: number; y: number; z: number }) => {
      for (const value of [args.x, args.y, args.z]) {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          throw new Error('Light position must be finite');
        }
      }
    },
    apply: (state, args: { x: number; y: number; z: number }) => ({
      ...state,
      light: { x: args.x, y: args.y, z: args.z },
    }),
  },
  {
    name: 'render.rename',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { title: string }) => {
      if (!args.title.trim()) throw new Error('Title cannot be empty');
    },
    apply: (state, args: { title: string }) => ({ ...state, title: args.title.trim() }),
  },
];

export const renderDocumentSpec: DocumentSpec<RenderDocumentState> = {
  id: 'render-1',
  app: 'render',
  title: 'Untitled render',
  initialState: initialRenderState,
  commands: renderCommands,
};

// --- software renderer ------------------------------------------------------

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function normalize(v: Vec3): Vec3 {
  const length = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  if (value.length !== 6) return [128, 128, 128];
  const parsed = Number.parseInt(value, 16);
  if (!Number.isFinite(parsed)) return [128, 128, 128];
  return [(parsed >> 16) & 255, (parsed >> 8) & 255, parsed & 255];
}

/** Render the scene to an RGBA buffer (row-major, width * height * 4). */
export function renderScene(
  state: RenderDocumentState,
  width: number,
  height: number,
): Uint8ClampedArray<ArrayBuffer> {
  const eye: Vec3 = { x: 0, y: 1.2, z: 6 };
  const target: Vec3 = { x: 0, y: 0.6, z: 0 };
  const forward = normalize(sub(target, eye));
  const right = normalize(cross(forward, { x: 0, y: 1, z: 0 }));
  const up = cross(right, forward);
  const fov = Math.tan((45 * Math.PI) / 360);
  const aspect = width / height;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const background = hexToRgb(state.background);
  const light: Vec3 = state.light;

  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const u = ((px + 0.5) / width) * 2 * aspect * fov - aspect * fov;
      const v = fov - ((py + 0.5) / height) * 2 * fov;
      const direction = normalize({
        x: forward.x + right.x * u + up.x * v,
        y: forward.y + right.y * u + up.y * v,
        z: forward.z + right.z * u + up.z * v,
      });

      let nearest = Number.POSITIVE_INFINITY;
      let hitSphere: RenderSphere | null = null;
      for (const sphere of state.spheres) {
        const oc = sub(eye, { x: sphere.x, y: sphere.y, z: sphere.z });
        const b = dot(oc, direction);
        const c = dot(oc, oc) - sphere.r * sphere.r;
        const discriminant = b * b - c;
        if (discriminant < 0) continue;
        const t = -b - Math.sqrt(discriminant);
        if (t > 0 && t < nearest) {
          nearest = t;
          hitSphere = sphere;
        }
      }

      const index = (py * width + px) * 4;
      if (!hitSphere) {
        pixels[index] = background[0];
        pixels[index + 1] = background[1];
        pixels[index + 2] = background[2];
        pixels[index + 3] = 255;
        continue;
      }

      const hit = {
        x: eye.x + direction.x * nearest,
        y: eye.y + direction.y * nearest,
        z: eye.z + direction.z * nearest,
      };
      const normal = normalize(sub(hit, { x: hitSphere.x, y: hitSphere.y, z: hitSphere.z }));
      const toLight = normalize(sub(light, hit));
      const diffuse = Math.max(0, dot(normal, toLight));
      const roughness = Math.max(0, Math.min(1, hitSphere.roughness ?? 0.45));
      const metalness = Math.max(0, Math.min(1, hitSphere.metalness ?? 0.05));
      const highlight = Math.pow(diffuse, Math.max(2, 32 * (1 - roughness))) * metalness * 0.65;
      const shade = Math.min(1, 0.18 + 0.85 * diffuse * (1 - metalness * 0.2) + highlight);
      const base = hexToRgb(hitSphere.color);
      pixels[index] = base[0] * shade;
      pixels[index + 1] = base[1] * shade;
      pixels[index + 2] = base[2] * shade;
      pixels[index + 3] = 255;
    }
  }

  return pixels;
}
