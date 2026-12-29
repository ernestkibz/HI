/**
 * HI-owned, dependency-free zlib (RFC 1950) / DEFLATE (RFC 1951) decoder.
 *
 * 3DM files written by Rhino 6 and later store mesh vertex arrays and other
 * buffers as zlib streams. HI decodes these itself so the desktop app and the
 * Node test runner share one implementation with no platform requirement and
 * no third-party code.
 */

const MAX_OUTPUT_DEFAULT = 256 * 1024 * 1024;

let crcTable: Uint32Array | null = null;

function getCrcTable(): Uint32Array {
  if (crcTable) return crcTable;
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  crcTable = table;
  return table;
}

/** CRC-32 (zlib/GZIP polynomial). */
export function crc32(data: Uint8Array, seed = 0): number {
  const table = getCrcTable();
  let c = (seed ^ 0xffffffff) >>> 0;
  for (let i = 0; i < data.length; i += 1) {
    c = table[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** Adler-32 checksum used by the zlib trailer. */
export function adler32(data: Uint8Array, seed = 1): number {
  let a = seed & 0xffff;
  let b = (seed >>> 16) & 0xffff;
  for (let i = 0; i < data.length; i += 1) {
    a = (a + data[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

class BitReader {
  private buf = 0;
  private bits = 0;
  private pos: number;
  private readonly data: Uint8Array;
  constructor(data: Uint8Array, start = 0) {
    this.data = data;
    this.pos = start;
  }

  readBits(count: number): number {
    if (count === 0) return 0;
    while (this.bits < count) {
      if (this.pos >= this.data.length) throw new Error('inflate: unexpected end of stream');
      this.buf |= this.data[this.pos++] << this.bits;
      this.bits += 8;
    }
    const value = this.buf & ((1 << count) - 1);
    this.buf >>>= count;
    this.bits -= count;
    return value;
  }

  /** Drop the remaining bits of the current byte. */
  alignToByte(): void {
    this.buf = 0;
    this.bits = 0;
  }

  get position(): number {
    return this.pos - (this.bits >> 3);
  }
}

interface Huffman {
  map: Map<number, number>;
  maxBits: number;
}

function buildHuffman(lengths: number[]): Huffman {
  let maxBits = 0;
  const counts = new Array<number>(16).fill(0);
  for (const len of lengths) {
    if (len > 15) throw new Error('inflate: invalid code length');
    if (len > 0) {
      counts[len] += 1;
      if (len > maxBits) maxBits = len;
    }
  }
  const nextCode = new Array<number>(16).fill(0);
  let code = 0;
  for (let bits = 1; bits <= 15; bits += 1) {
    code = (code + counts[bits - 1]) << 1;
    nextCode[bits] = code;
  }
  const map = new Map<number, number>();
  for (let symbol = 0; symbol < lengths.length; symbol += 1) {
    const len = lengths[symbol];
    if (len === 0) continue;
    map.set((len << 16) | nextCode[len], symbol);
    nextCode[len] += 1;
  }
  return { map, maxBits };
}

function decodeSymbol(reader: BitReader, huffman: Huffman): number {
  let code = 0;
  for (let len = 1; len <= huffman.maxBits; len += 1) {
    code = (code << 1) | reader.readBits(1);
    const symbol = huffman.map.get((len << 16) | code);
    if (symbol !== undefined) return symbol;
  }
  throw new Error('inflate: invalid Huffman code');
}

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DISTANCE_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DISTANCE_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CODE_LENGTH_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

let fixedLiteral: Huffman | null = null;
let fixedDistance: Huffman | null = null;

function fixedTables(): [Huffman, Huffman] {
  if (!fixedLiteral || !fixedDistance) {
    const literal = new Array<number>(288).fill(0);
    for (let i = 0; i < 144; i += 1) literal[i] = 8;
    for (let i = 144; i < 256; i += 1) literal[i] = 9;
    for (let i = 256; i < 280; i += 1) literal[i] = 7;
    for (let i = 280; i < 288; i += 1) literal[i] = 8;
    fixedLiteral = buildHuffman(literal);
    fixedDistance = buildHuffman(new Array<number>(30).fill(5));
  }
  return [fixedLiteral, fixedDistance];
}

/** Inflate a raw DEFLATE stream starting at `start` inside `data`. */
function inflateRaw(data: Uint8Array, start: number, maxOutput: number): { output: Uint8Array; end: number } {
  const reader = new BitReader(data, start);
  let out = new Uint8Array(Math.min(Math.max(data.length * 2, 1024), maxOutput));
  let outLen = 0;

  const ensure = (extra: number) => {
    if (outLen + extra <= out.length) return;
    if (outLen + extra > maxOutput) throw new Error('inflate: output exceeds the allowed size');
    let next = out.length;
    while (next < outLen + extra) next *= 2;
    const grown = new Uint8Array(Math.min(next, maxOutput));
    grown.set(out.subarray(0, outLen));
    out = grown;
  };

  const copyMatch = (length: number, distance: number) => {
    if (distance <= 0 || distance > outLen) throw new Error('inflate: invalid back-reference');
    ensure(length);
    for (let i = 0; i < length; i += 1) {
      out[outLen] = out[outLen - distance];
      outLen += 1;
    }
  };

  for (;;) {
    const final = reader.readBits(1) === 1;
    const type = reader.readBits(2);
    if (type === 0) {
      reader.alignToByte();
      const len = reader.readBits(16);
      const nlen = reader.readBits(16);
      if ((len ^ 0xffff) !== nlen) throw new Error('inflate: stored block length mismatch');
      ensure(len);
      // readBits consumed exactly len + nlen bytes from the byte-aligned stream.
      for (let i = 0; i < len; i += 1) {
        out[outLen++] = reader.readBits(8);
      }
    } else if (type === 1 || type === 2) {
      let literalTable: Huffman;
      let distanceTable: Huffman;
      if (type === 1) {
        [literalTable, distanceTable] = fixedTables();
      } else {
        const hlit = reader.readBits(5) + 257;
        const hdist = reader.readBits(5) + 1;
        const hclen = reader.readBits(4) + 4;
        if (hlit > 286 || hdist > 30) throw new Error('inflate: too many Huffman codes');
        const codeLengths = new Array<number>(19).fill(0);
        for (let i = 0; i < hclen; i += 1) {
          codeLengths[CODE_LENGTH_ORDER[i]] = reader.readBits(3);
        }
        const codeLengthTable = buildHuffman(codeLengths);
        const lengths: number[] = [];
        while (lengths.length < hlit + hdist) {
          const symbol = decodeSymbol(reader, codeLengthTable);
          if (symbol < 16) {
            lengths.push(symbol);
          } else if (symbol === 16) {
            if (lengths.length === 0) throw new Error('inflate: repeat with no previous length');
            const repeat = reader.readBits(2) + 3;
            const previous = lengths[lengths.length - 1];
            for (let i = 0; i < repeat; i += 1) lengths.push(previous);
          } else if (symbol === 17) {
            const repeat = reader.readBits(3) + 3;
            for (let i = 0; i < repeat; i += 1) lengths.push(0);
          } else {
            const repeat = reader.readBits(7) + 11;
            for (let i = 0; i < repeat; i += 1) lengths.push(0);
          }
          if (lengths.length > hlit + hdist) throw new Error('inflate: code length overflow');
        }
        literalTable = buildHuffman(lengths.slice(0, hlit));
        distanceTable = buildHuffman(lengths.slice(hlit, hlit + hdist));
      }

      for (;;) {
        const symbol = decodeSymbol(reader, literalTable);
        if (symbol < 256) {
          ensure(1);
          out[outLen++] = symbol;
        } else if (symbol === 256) {
          break;
        } else {
          const lengthIndex = symbol - 257;
          if (lengthIndex >= LENGTH_BASE.length) throw new Error('inflate: invalid length symbol');
          const length = LENGTH_BASE[lengthIndex] + reader.readBits(LENGTH_EXTRA[lengthIndex]);
          const distanceSymbol = decodeSymbol(reader, distanceTable);
          if (distanceSymbol >= DISTANCE_BASE.length) throw new Error('inflate: invalid distance symbol');
          const distance = DISTANCE_BASE[distanceSymbol] + reader.readBits(DISTANCE_EXTRA[distanceSymbol]);
          copyMatch(length, distance);
        }
      }
    } else {
      throw new Error('inflate: reserved block type');
    }
    if (final) break;
  }

  return { output: out.slice(0, outLen), end: reader.position };
}

/**
 * Inflate a zlib stream (2-byte header, DEFLATE body, Adler-32 trailer).
 * Validates the header, the trailer and the uncompressed size limit.
 */
export function inflateZlib(input: Uint8Array, maxOutput = MAX_OUTPUT_DEFAULT): Uint8Array {
  if (input.length < 6) throw new Error('inflate: zlib stream too short');
  const cmf = input[0];
  const flg = input[1];
  if ((cmf & 0x0f) !== 8) throw new Error('inflate: unsupported compression method');
  if (((cmf << 8) | flg) % 31 !== 0) throw new Error('inflate: invalid zlib header check');
  if (flg & 0x20) throw new Error('inflate: preset dictionaries are not supported');
  const { output, end } = inflateRaw(input, 2, maxOutput);
  if (end + 4 > input.length) throw new Error('inflate: missing zlib trailer');
  const expected = ((input[end] << 24) | (input[end + 1] << 16) | (input[end + 2] << 8) | input[end + 3]) >>> 0;
  if (adler32(output) !== expected) throw new Error('inflate: Adler-32 checksum mismatch');
  return output;
}
