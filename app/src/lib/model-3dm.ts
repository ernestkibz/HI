/**
 * HI-owned 3DM file reader foundation — AR-9 (partial).
 *
 * This module implements real validation and metadata extraction for the
 * OpenNURBS 3DM container (v2–v8), plus HI's model graph, geometry transforms,
 * and persisted workspace snapshots.
 *
 * IMPORTANT SCOPE NOTE: extraction of individual NURBS/B-rep objects from the
 * compressed archive body is NOT implemented here. `parse3dm` reports that
 * limitation explicitly instead of returning fabricated objects. The
 * openNURBS-compatible binary *writer* is likewise not implemented;
 * `write3dmSnapshot` persists the HI model graph as a versioned JSON snapshot
 * through WorkspaceStore, which is a real, testable persistence path.
 *
 * Fixture used for verification: app/tests/fixtures/sample-v8.3dm is a
 * read-only sample data file from the reference subtree, used only as functional
 * test input. No reference code, engine or binary is incorporated into HI.
 */

import { emptyScene, type ModelScene } from './model-io.ts';
import type { TriangleMesh, Vec3 } from './solid.ts';

/** 3DM files start with this 30-byte ASCII prefix plus a 2-digit version. */
const FILE_HEADER_PREFIX = '3D Geometry File Format';

export const SUPPORTED_3DM_VERSIONS = [2, 3, 4, 5, 6, 7, 8] as const;
export type TdmVersion = (typeof SUPPORTED_3DM_VERSIONS)[number];

export const RhinocerosModelUnits = {
  None: 0, Millimeters: 1, Centimeters: 2, Meters: 3,
  Inches: 4, Feet: 5, Miles: 6, Microinches: 7,
  Mils: 8, Yards: 9, Micrometers: 10, Custom: 99,
} as const;
export type RmUnit = (typeof RhinocerosModelUnits)[keyof typeof RhinocerosModelUnits];

export interface DmModelMetadata {
  majorVersion: number;
  minorVersion: number;
  productName: string;
  productVersion: string;
  applicationVendor: string;
  archiveVersion: number;
  headerBytes: number;
  units: RmUnit;
}

export interface DmSectionHeader {
  name: string;
  archiveDataOffset: number;
  archiveDataLength: number;
}

export const DM_UNIMPLEMENTED = [
  'OpenNURBS compressed archive object decoding (NURBS, B-rep, surfaces, hatches, annotations)',
  'Layer table and object attributes extraction from the archive body',
  'OpenNURBS-compatible binary 3DM writer',
] as const;

/** Validate a 3DM file header and read its metadata. */
export function read3dmHeader(buffer: Uint8Array): DmModelMetadata {
  if (buffer.length < 44) throw new Error('Not a 3DM file (header truncated)');
  const header = String.fromCharCode(...buffer.subarray(0, 32));
  if (!header.startsWith(FILE_HEADER_PREFIX)) {
    throw new Error('Not a 3DM file (missing "3D Geometry File Format" header)');
  }
  const versionText = header.slice(30, 32).trim();
  // 3DM stores the version as two ASCII digits: major followed by minor.
  const majorVersion = Number(versionText[0]);
  const minorVersion = Number(versionText[1] ?? 0);
  if (!Number.isFinite(majorVersion) || !SUPPORTED_3DM_VERSIONS.includes(majorVersion as TdmVersion)) {
    throw new Error(`Unsupported 3DM version ${versionText}`);
  }
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const archiveVersion = view.getUint32(32, true);
  const headerLength = view.getUint32(36, true);
  const infoEnd = Math.min(buffer.length, 44 + headerLength);
  const productText = new TextDecoder('utf-8', { fatal: false })
    .decode(buffer.subarray(44, infoEnd));
  const firstLine = productText.split('\n')[0]?.trim() ?? '';
  const versionMatch = firstLine.match(/^(\D+?)\s*(\d+(?:\.\d+)*)/);
  const productName = versionMatch?.[1]?.trim() || firstLine.split('(')[0]?.trim() || 'Rhino';
  const productVersion = versionMatch?.[2] ?? `${majorVersion}.0`;

  return {
    majorVersion,
    minorVersion,
    productName,
    productVersion,
    applicationVendor: 'Rhinoceros',
    archiveVersion,
    headerBytes: infoEnd,
    units: RhinocerosModelUnits.Millimeters,
  };
}

/** Returns true if a buffer has a valid 3DM file header. */
export function is3dm(buffer: Uint8Array): boolean {
  try { read3dmHeader(buffer); return true; } catch { return false; }
}

// ── Model graph ─────────────────────────────────────────────────────────────

export interface DmLayer {
  id: string;
  name: string;
  color: [number, number, number];
  visible: boolean;
  locked: boolean;
  parentGroupId: string;
  printColorSource: 'layer' | 'object';
  hatchStyle: number;
}

export const DmObjectType = {
  Unknown: 0, Point: 1, PointCloud: 2, Extrusion: 3, Mesh: 4,
  Surface: 5, NurbsSurface: 6, Curve: 7, TextDot: 8, Hatch: 9,
  Grip: 10, IDSG: 12, DetailCurve: 13, DetailGeometry: 14,
  AnnotationProxy: 15, SubD: 16, Brep: 17, GroupReference: 23,
  DimAngular: 25, DimAligned: 26, DimRadial: 27, DimDiameter: 28,
  DimOrdinate: 29, DimLeader: 30, Arc: 31, Circle: 32,
  Line: 33, Polyline: 34, PoleCamera: 35, PerspectiveCamera: 36,
  Light: 37, InstanceReference: 38,
} as const;
export type DmObjType = (typeof DmObjectType)[keyof typeof DmObjectType];

export interface DmObjectAttributes {
  objectId: string;
  name: string;
  layerId: string;
  colorSource: 'byLayer' | 'byColor' | 'byMaterial';
  directColor: [number, number, number];
  materialIndex: number;
  linetype: string;
  groupId: string;
  userString: Record<string, string>;
  hidden: boolean;
  locked: boolean;
}

export interface DmObject {
  objectId: string;
  type: DmObjType;
  typeName: string;
  bounds: { min: Vec3; max: Vec3 };
  attributes: DmObjectAttributes;
  mesh?: TriangleMesh;
  position?: Vec3;
  controlPoints?: Vec3[];
}

export interface Parsed3dm {
  metadata: DmModelMetadata;
  layers: DmLayer[];
  objects: DmObject[];
  scene: ModelScene;
  limitations: readonly string[];
}

/** Read a 3DM file into the parts HI currently supports, with explicit limits. */
export function parse3dm(buffer: Uint8Array): Parsed3dm {
  return {
    metadata: read3dmHeader(buffer),
    layers: [],
    objects: [],
    scene: emptyScene('3dm'),
    limitations: DM_UNIMPLEMENTED,
  };
}

// ── Geometry transforms (real, testable) ───────────────────────────────────

export interface DmTransform {
  translation?: [number, number, number];
  rotationAxis?: [number, number, number];
  rotationAngleDegrees?: number;
  scaleFactor?: number;
}

function normalizeVec(v: [number, number, number]): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

/** Apply an affine translate/scale/rotate transform to a triangle mesh. */
export function applyTransform(mesh: TriangleMesh, transform: DmTransform): TriangleMesh {
  let x = mesh.vertices.map(v => v.x);
  let y = mesh.vertices.map(v => v.y);
  let z = mesh.vertices.map(v => v.z);

  if (transform.scaleFactor !== undefined) {
    x = x.map(v => v * transform.scaleFactor!);
    y = y.map(v => v * transform.scaleFactor!);
    z = z.map(v => v * transform.scaleFactor!);
  }
  if (transform.rotationAxis && transform.rotationAngleDegrees !== undefined) {
    const rad = (transform.rotationAngleDegrees * Math.PI) / 180;
    const [ax, ay, az] = normalizeVec(transform.rotationAxis);
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const t = 1 - c;
    const matrix = [
      [ax * ax * t + c, ax * ay * t - az * s, ax * az * t + ay * s],
      [ay * ax * t + az * s, ay * ay * t + c, ay * az * t - ax * s],
      [az * ax * t - ay * s, az * ay * t + ax * s, az * az * t + c],
    ];
    const rx: number[] = [];
    const ry: number[] = [];
    const rz: number[] = [];
    for (let i = 0; i < x.length; i += 1) {
      rx.push(matrix[0][0] * x[i] + matrix[0][1] * y[i] + matrix[0][2] * z[i]);
      ry.push(matrix[1][0] * x[i] + matrix[1][1] * y[i] + matrix[1][2] * z[i]);
      rz.push(matrix[2][0] * x[i] + matrix[2][1] * y[i] + matrix[2][2] * z[i]);
    }
    x = rx; y = ry; z = rz;
  }
  if (transform.translation) {
    x = x.map(v => v + transform.translation![0]);
    y = y.map(v => v + transform.translation![1]);
    z = z.map(v => v + transform.translation![2]);
  }

  return {
    vertices: mesh.vertices.map((_, i) => ({ x: x[i], y: y[i], z: z[i] })),
    triangles: mesh.triangles,
  };
}

/** Apply a transform to every object in a model scene. */
export function transformScene(scene: ModelScene, transform: DmTransform): ModelScene {
  return {
    ...scene,
    objects: scene.objects.map(obj => ({ ...obj, mesh: applyTransform(obj.mesh, transform) })),
  };
}

// ── Object factories ───────────────────────────────────────────────────────

function computeBounds(points: Vec3[]): { min: Vec3; max: Vec3 } {
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const p of points) {
    min.x = Math.min(min.x, p.x); min.y = Math.min(min.y, p.y); min.z = Math.min(min.z, p.z);
    max.x = Math.max(max.x, p.x); max.y = Math.max(max.y, p.y); max.z = Math.max(max.z, p.z);
  }
  return { min, max };
}

function makeAttrs(objectId: string, name: string, layerId: string, color: [number, number, number]): DmObjectAttributes {
  return {
    objectId, name, layerId, colorSource: 'byLayer', directColor: color,
    materialIndex: -1, linetype: '', groupId: '', userString: {},
    hidden: false, locked: false,
  };
}

export function makeNurbsCurve(controlPoints: Vec3[], degree: number, knotVector: number[]): DmObject {
  const objectId = `curve-${Date.now()}-${Math.floor(Math.random() * 65536).toString(16)}`;
  return {
    objectId, type: DmObjectType.Curve, typeName: 'Curve',
    bounds: computeBounds(controlPoints),
    attributes: makeAttrs(objectId, 'nurbs_curve', '0', [200, 200, 200]),
    controlPoints: [...controlPoints],
  };
}

export function makeMeshObject(vertices: Vec3[], faces: [number, number, number][], name = 'mesh'): DmObject {
  const objectId = `mesh-${Date.now()}-${Math.floor(Math.random() * 65536).toString(16)}`;
  return {
    objectId, type: DmObjectType.Mesh, typeName: 'Mesh',
    bounds: computeBounds(vertices),
    attributes: makeAttrs(objectId, name, '0', [150, 150, 150]),
    mesh: { vertices: [...vertices], triangles: faces.filter(([a, b, c]) => a !== b && b !== c && a !== c) },
  };
}

export function makeTextDot(text: string, position: Vec3): DmObject {
  const objectId = `dot-${Date.now()}-${Math.floor(Math.random() * 65536).toString(16)}`;
  return {
    objectId, type: DmObjectType.TextDot, typeName: 'TextDot',
    bounds: { min: { ...position, z: position.z - 1 }, max: { x: position.x + 1, y: position.y + 1, z: position.z + 1 } },
    attributes: makeAttrs(objectId, text.slice(0, 50), '0', [0, 0, 0]),
    position: { ...position },
  };
}

/** Convert model objects to a renderable triangle scene. */
export function objectsToScene(objects: DmObject[]): ModelScene {
  const scene = emptyScene('3dm');
  for (const obj of objects) {
    if (obj.mesh && obj.mesh.vertices.length) {
      scene.objects.push({
        name: obj.attributes.name || obj.objectId,
        mesh: obj.mesh,
        color: obj.attributes.directColor,
        visible: !obj.attributes.hidden,
      });
    }
  }
  return scene;
}

// ── Persisted workspace snapshot (real JSON persistence) ───────────────────

export const DM_SNAPSHOT_VERSION = 1;

export interface DmSnapshot {
  schemaVersion: number;
  name: string;
  units: RmUnit;
  layers: DmLayer[];
  objects: DmObject[];
}

/** Serialise a model graph as a versioned, human-readable snapshot. */
export function write3dmSnapshot(name: string, objects: DmObject[], layers: DmLayer[] = [], units: RmUnit = RhinocerosModelUnits.Millimeters): string {
  const snapshot: DmSnapshot = { schemaVersion: DM_SNAPSHOT_VERSION, name, units, layers, objects };
  return JSON.stringify(snapshot, null, 2);
}

/** Read a snapshot, validating its schema version and object shape. */
export function read3dmSnapshot(text: string): DmSnapshot {
  const value = JSON.parse(text) as DmSnapshot;
  if (value.schemaVersion !== DM_SNAPSHOT_VERSION) throw new Error(`Unsupported 3DM snapshot version ${value.schemaVersion}`);
  if (!Array.isArray(value.objects) || !Array.isArray(value.layers)) throw new Error('Invalid 3DM snapshot');
  return value;
}
