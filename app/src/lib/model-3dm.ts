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
import { crc32, inflateZlib } from './zlib-inflate.ts';

/** 3DM files start with this 24-byte ASCII signature, then an 8-byte version. */
const FILE_HEADER_SIGNATURE = '3D Geometry File Format';

// OpenNURBS chunk typecodes used by this reader (see the 3DM chunk spec).
const TCODE_COMMENTBLOCK = 0x00000001;
const TCODE_LAYER_TABLE = 0x10000011;
const TCODE_OBJECT_TABLE = 0x10000013;
const TCODE_SETTINGS_TABLE = 0x10000015;
const TCODE_SETTINGS_UNITSANDTOLS = 0x20008031;
const TCODE_LAYER_RECORD = 0x20008050;
const TCODE_OBJECT_RECORD = 0x20008070;
const TCODE_OBJECT_RECORD_TYPE = 0x82000071;
const TCODE_OBJECT_RECORD_ATTRIBUTES = 0x02008072;
const TCODE_OPENNURBS_CLASS = 0x00027ffa;
const TCODE_OPENNURBS_CLASS_UUID = 0x0002fffb;
const TCODE_OPENNURBS_CLASS_DATA = 0x0002fffc;
const TCODE_ANONYMOUS_CHUNK = 0x40008000;
const TCODE_ENDOFFILE = 0x00007fff;
const TCODE_ENDOFTABLE = 0xffffffff;
const TCODE_SHORT = 0x80000000;

const ON_MESH_CLASS_ID = '4ed7d4e4-e947-11d3-bfe5-0010830122f0';
const ON_LAYER_CLASS_ID = '95809813-e985-11d3-bfe5-0010830122f0';

/** ON::LengthUnitSystem (the 3DM settings value) → HI model units. */
const UNIT_FROM_ON: Readonly<Record<number, RmUnit>> = {
  0: 0, // none
  1: 10, // microns → micrometers
  2: 1, // millimetres
  3: 2, // centimetres
  4: 3, // metres
  5: 99, // kilometres (no dedicated HI unit → custom)
  6: 7, // microinches
  7: 8, // mils
  8: 4, // inches
  9: 5, // feet
  10: 6, // miles
  11: 99, // custom
};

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
  'Geometry classes other than triangle meshes (NURBS, B-rep, surfaces, SubD, hatches, annotations, point clouds)',
  'Object attribute fields outside name, layer, colour, visibility, lock, material/linetype index and group indices',
  'OpenNURBS-compatible binary 3DM writer',
] as const;

interface RawChunk {
  typecode: number;
  value: number;
  short: boolean;
  start: number;
  bodyStart: number;
  bodyEnd: number;
}

/** Read one chunk header at `start`, validating that its body stays inside `limit`. */
function readChunk(view: DataView, start: number, limit: number, valueBytes: 4 | 8): RawChunk {
  if (start < 0 || start + 4 + valueBytes > limit) throw new Error('3DM chunk header is truncated');
  const typecode = view.getUint32(start, true);
  let value: number;
  if (valueBytes === 8) {
    const lo = view.getUint32(start + 4, true);
    const hi = view.getUint32(start + 8, true);
    value = lo + hi * 0x100000000;
  } else {
    value = view.getInt32(start + 4, true);
  }
  const short = (typecode & TCODE_SHORT) !== 0;
  const bodyStart = start + 4 + valueBytes;
  if (short) return { typecode, value, short, start, bodyStart, bodyEnd: bodyStart };
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('3DM chunk has an invalid length');
  const bodyEnd = bodyStart + value;
  if (bodyEnd > limit) throw new Error('3DM chunk body exceeds its container');
  return { typecode, value, short, start, bodyStart, bodyEnd };
}

/** Iterate the chunks in a range, stopping at an end-of-table/end-of-file marker. */
function* iterateChunks(view: DataView, start: number, end: number, valueBytes: 4 | 8): Generator<RawChunk> {
  let offset = start;
  while (offset + 4 + valueBytes <= end) {
    const chunk = readChunk(view, offset, end, valueBytes);
    yield chunk;
    if (chunk.typecode === TCODE_ENDOFFILE || chunk.typecode === TCODE_ENDOFTABLE) return;
    offset = chunk.bodyEnd;
  }
}

class Cursor {
  private readonly view: DataView;
  private readonly valueBytes: 4 | 8;
  position: number;
  readonly end: number;
  constructor(view: DataView, start: number, end: number, valueBytes: 4 | 8) {
    this.view = view;
    this.position = start;
    this.end = end;
    this.valueBytes = valueBytes;
  }
  get remaining(): number {
    return this.end - this.position;
  }
  private need(count: number): void {
    if (count < 0 || this.position + count > this.end) throw new Error('3DM record data is truncated');
  }
  u8(): number {
    this.need(1);
    const value = this.view.getUint8(this.position);
    this.position += 1;
    return value;
  }
  i16(): number {
    this.need(2);
    const value = this.view.getInt16(this.position, true);
    this.position += 2;
    return value;
  }
  i32(): number {
    this.need(4);
    const value = this.view.getInt32(this.position, true);
    this.position += 4;
    return value;
  }
  u32(): number {
    this.need(4);
    const value = this.view.getUint32(this.position, true);
    this.position += 4;
    return value;
  }
  f64(): number {
    this.need(8);
    const value = this.view.getFloat64(this.position, true);
    this.position += 8;
    return value;
  }
  skip(count: number): void {
    this.need(count);
    this.position += count;
  }
  bytes(count: number): Uint8Array {
    this.need(count);
    const slice = new Uint8Array(this.view.buffer, this.view.byteOffset + this.position, count);
    this.position += count;
    return slice;
  }
  /** A UTF-16 string: a count (code units including the trailing zero) then units. */
  utf16String(): string {
    const count = this.i32();
    if (count <= 0) return '';
    if (count > 1_000_000) throw new Error('3DM string is implausibly long');
    const bytes = this.bytes(count * 2);
    let out = '';
    for (let i = 0; i < count; i += 1) {
      const unit = bytes[i * 2] | (bytes[i * 2 + 1] << 8);
      if (unit !== 0) out += String.fromCharCode(unit);
    }
    return out;
  }
  /** Read a nested chunk header and move past its body. */
  chunk(): RawChunk {
    const chunk = readChunk(this.view, this.position, this.end, this.valueBytes);
    this.position = chunk.bodyEnd;
    return chunk;
  }
  /** Raw bytes of the chunk body (already validated). */
  chunkBody(chunk: RawChunk): Uint8Array {
    return new Uint8Array(this.view.buffer, this.view.byteOffset + chunk.bodyStart, chunk.bodyEnd - chunk.bodyStart);
  }
}

function readUuid(bytes: Uint8Array): string {
  const h = (i: number) => bytes[i].toString(16).padStart(2, '0');
  return `${h(3)}${h(2)}${h(1)}${h(0)}-${h(5)}${h(4)}-${h(7)}${h(6)}-${h(8)}${h(9)}-${h(10)}${h(11)}${h(12)}${h(13)}${h(14)}${h(15)}`;
}

const NIL_UUID = '00000000-0000-0000-0000-000000000000';

/** Validate a 3DM file header and read its metadata. */
export function read3dmHeader(buffer: Uint8Array): DmModelMetadata {
  if (buffer.length < 32) throw new Error('Not a 3DM file (header truncated)');
  const signature = String.fromCharCode(...buffer.subarray(0, 24));
  if (!signature.startsWith(FILE_HEADER_SIGNATURE)) {
    throw new Error('Not a 3DM file (missing "3D Geometry File Format" header)');
  }
  const versionText = String.fromCharCode(...buffer.subarray(24, 32)).trim();
  if (!/^\d+$/.test(versionText)) throw new Error(`3DM archive version "${versionText}" is not numeric`);
  const archiveVersion = Number(versionText);
  const majorVersion = archiveVersion >= 50 ? Math.floor(archiveVersion / 10) : archiveVersion;
  const minorVersion = 0;
  if (!SUPPORTED_3DM_VERSIONS.includes(majorVersion as TdmVersion)) {
    throw new Error(`Unsupported 3DM version ${versionText}`);
  }
  const valueBytes: 4 | 8 = archiveVersion >= 50 ? 8 : 4;
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  // The info block is the first chunk: TCODE_COMMENTBLOCK, body starts after the value.
  const comment = readChunk(view, 32, buffer.length, valueBytes);
  if (comment.typecode !== TCODE_COMMENTBLOCK) {
    throw new Error('Not a 3DM file (missing the archive comment block)');
  }
  const productText = new TextDecoder('utf-8', { fatal: false })
    .decode(buffer.subarray(comment.bodyStart, comment.bodyEnd));
  const firstLine = productText.split('\n')[0]?.replace(/\u001a/g, '').trim() ?? '';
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
    headerBytes: comment.bodyEnd,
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

function findClassChunk(view: DataView, start: number, end: number, valueBytes: 4 | 8): RawChunk {
  for (const chunk of iterateChunks(view, start, end, valueBytes)) {
    if (chunk.typecode === TCODE_OPENNURBS_CLASS) return chunk;
  }
  throw new Error('3DM record has no OpenNURBS class chunk');
}

interface ClassParts {
  classId: string;
  data: RawChunk;
}

function classParts(view: DataView, classChunk: RawChunk, valueBytes: 4 | 8): ClassParts {
  let classId = '';
  let data: RawChunk | null = null;
  for (const chunk of iterateChunks(view, classChunk.bodyStart, classChunk.bodyEnd, valueBytes)) {
    if (chunk.typecode === TCODE_OPENNURBS_CLASS_UUID && chunk.value >= 16) {
      classId = readUuid(new Uint8Array(view.buffer, view.byteOffset + chunk.bodyStart, 16));
    } else if (chunk.typecode === TCODE_OPENNURBS_CLASS_DATA) {
      data = chunk;
    }
  }
  if (!data) throw new Error('3DM class chunk has no class data');
  return { classId: classId.toLowerCase(), data };
}

function parseLayerRecord(view: DataView, record: RawChunk, valueBytes: 4 | 8, fallbackIndex: number): DmLayer {
  const classChunk = findClassChunk(view, record.bodyStart, record.bodyEnd, valueBytes);
  const { classId, data } = classParts(view, classChunk, valueBytes);
  if (classId !== ON_LAYER_CLASS_ID) throw new Error(`Unexpected layer class ${classId}`);
  const cursor = new Cursor(view, data.bodyStart, data.bodyEnd, valueBytes);
  const version = cursor.u8();
  const minor = version & 0x0f;
  const mode = cursor.i32();
  cursor.i32(); // layer index
  cursor.i32(); // IGES level
  cursor.i32(); // render material index
  cursor.i32(); // reserved
  const color = cursor.bytes(4);
  cursor.i16(); // line style mode
  cursor.i16(); // line pattern index
  cursor.f64(); // line pattern scale
  cursor.f64(); // line pattern width
  const name = cursor.utf16String();

  let visible = mode !== 2;
  if (minor >= 1) visible = cursor.u8() !== 0 && mode !== 2;
  if (minor >= 2) cursor.i32(); // line type index
  if (minor >= 3) {
    cursor.bytes(4); // plot colour
    cursor.f64(); // plot weight
  }
  let locked = mode === 2;
  if (minor >= 4) locked = cursor.u8() !== 0;
  let id = '';
  if (minor >= 5) id = readUuid(cursor.bytes(16));
  let parent = '';
  if (minor >= 6) parent = readUuid(cursor.bytes(16));

  return {
    id: id && id !== NIL_UUID ? id : `layer-${fallbackIndex}`,
    name: name || `Layer ${fallbackIndex + 1}`,
    color: [color[0], color[1], color[2]],
    visible,
    locked,
    parentGroupId: parent === NIL_UUID ? '' : parent,
    printColorSource: 'layer',
    hatchStyle: 0,
  };
}

function readCompressedBuffer(cursor: Cursor): Uint8Array {
  const size = cursor.i32();
  if (size === 0) return new Uint8Array(0);
  if (size < 0 || size > 256 * 1024 * 1024) throw new Error('3DM compressed buffer has an invalid size');
  const expectedCrc = cursor.u32();
  const method = cursor.u8();
  if (method === 0) return cursor.bytes(size);
  if (method !== 1) throw new Error(`Unsupported 3DM compressed buffer method ${method}`);
  const chunk = cursor.chunk();
  if (chunk.typecode !== TCODE_ANONYMOUS_CHUNK) throw new Error('3DM compressed buffer is not an anonymous chunk');
  const stream = cursor.chunkBody(chunk);
  const out = inflateZlib(stream, size);
  if (out.length !== size) throw new Error('3DM compressed buffer size mismatch');
  if (crc32(out) !== expectedCrc) throw new Error('3DM compressed buffer CRC mismatch');
  return out;
}

function readFaceIndex(cursor: Cursor, size: number): number {
  if (size === 1) return cursor.u8();
  if (size === 2) {
    const bytes = cursor.bytes(2);
    return bytes[0] | (bytes[1] << 8);
  }
  return cursor.u32();
}

function parseOnMeshClassData(view: DataView, data: RawChunk, valueBytes: 4 | 8): TriangleMesh {
  const cursor = new Cursor(view, data.bodyStart, data.bodyEnd, valueBytes);
  cursor.u8(); // class chunk version (3.8 for v6+ meshes)
  const vertexCount = cursor.i32();
  const faceCount = cursor.i32();
  if (vertexCount < 0 || faceCount < 0 || vertexCount > 50_000_000 || faceCount > 50_000_000) {
    throw new Error('3DM mesh has an implausible size');
  }
  // Packed texture domain (2 intervals), surface domain (2 intervals), surface scale (2 doubles),
  // bounding boxes (vertices, normals, uv) and the closed flag.
  cursor.skip(32 + 32 + 16 + 64 + 4);
  if (cursor.u8() !== 0) cursor.chunk(); // mesh parameters
  for (let i = 0; i < 4; i += 1) {
    if (cursor.u8() !== 0) cursor.chunk(); // vertex/normal/uv/color refined flags
  }
  const faceSize = cursor.i32();
  if (faceSize !== 1 && faceSize !== 2 && faceSize !== 4) throw new Error('3DM mesh face size is invalid');
  const triangles: [number, number, number][] = [];
  for (let i = 0; i < faceCount; i += 1) {
    const a = readFaceIndex(cursor, faceSize);
    const b = readFaceIndex(cursor, faceSize);
    const c = readFaceIndex(cursor, faceSize);
    const d = readFaceIndex(cursor, faceSize);
    if (a >= vertexCount || b >= vertexCount || c >= vertexCount || d >= vertexCount) {
      throw new Error('3DM mesh face refer to a vertex outside the buffer');
    }
    if (a === b || b === c || a === c) continue;
    if (d === c) triangles.push([a, b, c]);
    else {
      triangles.push([a, b, c]);
      triangles.push([a, c, d]);
    }
  }
  const vertexData = readCompressedBuffer(cursor);
  if (vertexData.length !== vertexCount * 12) throw new Error('3DM mesh vertex buffer has an unexpected length');
  const floatView = new DataView(vertexData.buffer, vertexData.byteOffset, vertexData.byteLength);
  const vertices: Vec3[] = [];
  for (let i = 0; i < vertexCount; i += 1) {
    const base = i * 12;
    vertices.push({
      x: floatView.getFloat32(base, true),
      y: floatView.getFloat32(base + 4, true),
      z: floatView.getFloat32(base + 8, true),
    });
  }
  return { vertices, triangles };
}

function parseUnitsFromSettings(view: DataView, settings: RawChunk, valueBytes: 4 | 8): RmUnit | null {
  for (const chunk of iterateChunks(view, settings.bodyStart, settings.bodyEnd, valueBytes)) {
    if (chunk.typecode !== TCODE_SETTINGS_UNITSANDTOLS || chunk.value < 8) continue;
    const cursor = new Cursor(view, chunk.bodyStart, chunk.bodyEnd, valueBytes);
    const first = cursor.i32();
    // Modern writers prefix the record with a version int (e.g. 102 ≈ 1.02), then the unit system.
    const onUnits = first >= 0 && first <= 11 ? first : cursor.i32();
    return UNIT_FROM_ON[onUnits] ?? null;
  }
  return null;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface OnObjectAttributes {
  name: string;
  layerIndex: number;
  colorSource: 'byLayer' | 'byColor' | 'byMaterial';
  directColor: [number, number, number] | null;
  visible: boolean;
  mode: number;
  linetypeIndex: number;
  materialIndex: number;
  groupIndices: number[];
}

function colorSourceName(source: number): OnObjectAttributes['colorSource'] {
  if (source === 1) return 'byColor';
  if (source === 2 || source === 3) return 'byMaterial';
  return 'byLayer';
}

function readColor(cursor: Cursor): [number, number, number] {
  const bytes = cursor.bytes(4);
  return [bytes[0], bytes[1], bytes[2]];
}

/**
 * Parse the ON_3dmObjectAttributes record (chunk version 2.x) that precedes an
 * object's class chunk: id, layer index and tagged items. Items with a known
 * layout are read; an item HI cannot size stops the parse and the values read
 * so far are kept.
 */
function parseObjectAttributes(view: DataView, attributeChunk: RawChunk, valueBytes: 4 | 8): OnObjectAttributes {
  const cursor = new Cursor(view, attributeChunk.bodyStart, attributeChunk.bodyEnd, valueBytes);
  const version = cursor.u8();
  if (version >> 4 !== 2) throw new Error(`Unsupported object attribute version ${version >> 4}.${version & 0x0f}`);
  cursor.bytes(16); // object id
  const attributes: OnObjectAttributes = {
    name: '',
    layerIndex: cursor.i32(),
    colorSource: 'byLayer',
    directColor: null,
    visible: true,
    mode: 0,
    linetypeIndex: -1,
    materialIndex: -1,
    groupIndices: [],
  };
  for (;;) {
    if (cursor.remaining <= 4) break; // only the trailing CRC remains
    const item = cursor.u8();
    if (item === 0) break;
    try {
      switch (item) {
        case 1: attributes.name = cursor.utf16String(); break;
        case 2: cursor.utf16String(); break; // url
        case 3: attributes.linetypeIndex = cursor.i32(); break;
        case 4: attributes.materialIndex = cursor.i32(); break;
        case 6: attributes.directColor = readColor(cursor); break;
        case 7: readColor(cursor); break; // plot colour
        case 8: cursor.f64(); break; // plot weight
        case 9: cursor.u8(); break; // decoration
        case 10: cursor.i32(); break; // wire density
        case 11: attributes.visible = cursor.u8() !== 0; break;
        case 12: attributes.mode = cursor.u8(); break;
        case 13: attributes.colorSource = colorSourceName(cursor.u8()); break;
        case 14: case 15: case 16: case 17: case 19: cursor.u8(); break;
        case 18: {
          const count = cursor.i32();
          if (count < 0 || count > 1_000_000) throw new Error('invalid group count');
          for (let i = 0; i < count; i += 1) attributes.groupIndices.push(cursor.i32());
          break;
        }
        case 20: cursor.bytes(16); break; // viewport id
        case 21: {
          const count = cursor.i32();
          if (count < 0 || count > 1_000_000) throw new Error('invalid display material count');
          cursor.skip(count * 32);
          break;
        }
        case 22: cursor.i32(); break; // display order
        default:
          // An item HI cannot size: stop and keep the attributes read so far.
          return attributes;
      }
    } catch {
      return attributes;
    }
  }
  return attributes;
}

/** Read a 3DM file into the parts HI currently supports, with explicit limits. */
export function parse3dm(buffer: Uint8Array): Parsed3dm {
  const metadata = read3dmHeader(buffer);
  const limitations: string[] = [...DM_UNIMPLEMENTED];
  const layers: DmLayer[] = [];
  const objects: DmObject[] = [];
  if (metadata.archiveVersion < 50) {
    limitations.push('3DM archive versions before 50 are not decoded');
    return { metadata, layers, objects, scene: emptyScene('3dm'), limitations };
  }
  const valueBytes: 4 | 8 = 8;
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);

  let settingsTable: RawChunk | null = null;
  let layerTable: RawChunk | null = null;
  let objectTable: RawChunk | null = null;
  try {
    for (const chunk of iterateChunks(view, metadata.headerBytes, buffer.length, valueBytes)) {
      if (chunk.typecode === TCODE_SETTINGS_TABLE) settingsTable = chunk;
      else if (chunk.typecode === TCODE_LAYER_TABLE) layerTable = chunk;
      else if (chunk.typecode === TCODE_OBJECT_TABLE) objectTable = chunk;
      if (chunk.typecode === TCODE_ENDOFFILE) break;
    }
  } catch (error) {
    limitations.push(`3DM body structure is invalid after the header: ${messageOf(error)}`);
  }

  if (settingsTable) {
    try {
      const units = parseUnitsFromSettings(view, settingsTable, valueBytes);
      if (units !== null) metadata.units = units;
    } catch (error) {
      limitations.push(`Model units could not be read: ${messageOf(error)}`);
    }
  }

  if (layerTable) {
    let layerIndex = 0;
    try {
      for (const chunk of iterateChunks(view, layerTable.bodyStart, layerTable.bodyEnd, valueBytes)) {
        if (chunk.typecode !== TCODE_LAYER_RECORD) continue;
        try {
          layers.push(parseLayerRecord(view, chunk, valueBytes, layerIndex));
          layerIndex += 1;
        } catch (error) {
          limitations.push(`Skipped a layer record that could not be decoded: ${messageOf(error)}`);
        }
      }
    } catch (error) {
      limitations.push(`The layer table could not be read: ${messageOf(error)}`);
    }
  }

  let objectCounter = 0;
  if (objectTable) {
    try {
      for (const chunk of iterateChunks(view, objectTable.bodyStart, objectTable.bodyEnd, valueBytes)) {
        if (chunk.typecode !== TCODE_OBJECT_RECORD) continue;
        try {
          const classChunk = findClassChunk(view, chunk.bodyStart, chunk.bodyEnd, valueBytes);
          const { classId, data } = classParts(view, classChunk, valueBytes);
          if (classId !== ON_MESH_CLASS_ID) {
            limitations.push(`Object geometry with class id ${classId} is not a mesh and was not imported`);
            continue;
          }
          let onAttributes: OnObjectAttributes | null = null;
          for (const part of iterateChunks(view, chunk.bodyStart, chunk.bodyEnd, valueBytes)) {
            if (part.typecode === TCODE_OBJECT_RECORD_ATTRIBUTES) {
              try {
                onAttributes = parseObjectAttributes(view, part, valueBytes);
              } catch (error) {
                limitations.push(`Object attributes could not be read: ${messageOf(error)}`);
              }
              break;
            }
          }
          const mesh = parseOnMeshClassData(view, data, valueBytes);
          const objectId = `3dm-mesh-${objectCounter}`;
          objectCounter += 1;
          const layer = (onAttributes && layers[onAttributes.layerIndex]) || layers[0];
          objects.push({
            objectId,
            type: DmObjectType.Mesh,
            typeName: 'Mesh',
            bounds: computeBounds(mesh.vertices),
            attributes: {
              objectId,
              name: onAttributes?.name || `Mesh ${objectCounter}`,
              layerId: layer?.id ?? '',
              colorSource: onAttributes?.colorSource ?? 'byLayer',
              directColor: onAttributes?.directColor ?? layer?.color ?? [150, 150, 150],
              materialIndex: onAttributes?.materialIndex ?? -1,
              linetype: '',
              groupId: '',
              userString: {},
              hidden: onAttributes ? onAttributes.mode === 1 || !onAttributes.visible : false,
              locked: onAttributes ? onAttributes.mode === 2 : false,
            },
            mesh,
          });
        } catch (error) {
          limitations.push(`Skipped an object record that could not be decoded: ${messageOf(error)}`);
        }
      }
    } catch (error) {
      limitations.push(`The object table could not be read: ${messageOf(error)}`);
    }
  }

  return { metadata, layers, objects, scene: objectsToScene(objects), limitations };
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
