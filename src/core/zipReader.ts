/**
 * Minimal ZIP reader (M1, original HI-authored code, no third-party library).
 *
 * Reads a ZIP package through its central directory and returns each member's
 * bytes, inflating deflate-compressed (method 8) members with the original
 * inflateRaw. Stored (method 0) members are returned as-is. ZIP64, encryption
 * and multi-disk archives are refused.
 */

import { InflateError, inflateRaw } from './inflate';

export class ZipReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ZipReadError';
  }
}

export interface ZipMember {
  name: string;
  data: Uint8Array;
}

function readU16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function findEndOfCentralDirectory(bytes: Uint8Array): number {
  // The record is 22 bytes plus a comment of up to 65535 bytes.
  const earliest = Math.max(0, bytes.length - 22 - 0xffff);
  for (let offset = bytes.length - 22; offset >= earliest; offset -= 1) {
    if (readU32(bytes, offset) === 0x06054b50) return offset;
  }
  throw new ZipReadError('Not a ZIP archive (no end-of-central-directory record)');
}

const decoder = new TextDecoder('utf-8');

/** Read every member of a ZIP package into memory. */
export function readZip(bytes: Uint8Array): Map<string, Uint8Array> {
  if (bytes.length < 22) throw new ZipReadError('File is too small to be a ZIP archive');

  const endOffset = findEndOfCentralDirectory(bytes);
  const entryCount = readU16(bytes, endOffset + 10);
  const centralSize = readU32(bytes, endOffset + 12);
  const centralOffset = readU32(bytes, endOffset + 16);

  if (centralOffset + centralSize > bytes.length) {
    throw new ZipReadError('ZIP central directory is outside the file');
  }
  if (entryCount === 0xffff || centralOffset === 0xffffffff) {
    throw new ZipReadError('ZIP64 archives are not supported');
  }

  const members = new Map<string, Uint8Array>();
  let cursor = centralOffset;

  for (let index = 0; index < entryCount; index += 1) {
    if (readU32(bytes, cursor) !== 0x02014b50) {
      throw new ZipReadError('Damaged ZIP central directory');
    }

    const method = readU16(bytes, cursor + 10);
    const compressedSize = readU32(bytes, cursor + 20);
    const uncompressedSize = readU32(bytes, cursor + 24);
    const nameLength = readU16(bytes, cursor + 28);
    const extraLength = readU16(bytes, cursor + 30);
    const commentLength = readU16(bytes, cursor + 32);
    const localOffset = readU32(bytes, cursor + 42);

    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    cursor += 46 + nameLength + extraLength + commentLength;

    if (name.endsWith('/')) continue; // directory entry

    if (localOffset + 30 > bytes.length || readU32(bytes, localOffset) !== 0x04034b50) {
      throw new ZipReadError(`Damaged local header for ${name}`);
    }
    const localNameLength = readU16(bytes, localOffset + 26);
    const localExtraLength = readU16(bytes, localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    if (dataStart + compressedSize > bytes.length) {
      throw new ZipReadError(`Truncated data for ${name}`);
    }

    const raw = bytes.subarray(dataStart, dataStart + compressedSize);
    let data: Uint8Array;
    if (method === 0) {
      data = raw.slice();
    } else if (method === 8) {
      try {
        data = inflateRaw(raw, uncompressedSize);
      } catch (error) {
        const detail = error instanceof InflateError ? error.message : 'unknown error';
        throw new ZipReadError(`Could not inflate ${name}: ${detail}`);
      }
    } else {
      throw new ZipReadError(`Unsupported ZIP compression method ${method} for ${name}`);
    }

    if (uncompressedSize !== 0xffffffff && data.length !== uncompressedSize) {
      throw new ZipReadError(
        `Size mismatch for ${name}: expected ${uncompressedSize}, got ${data.length}`,
      );
    }
    members.set(name, data);
  }

  return members;
}
