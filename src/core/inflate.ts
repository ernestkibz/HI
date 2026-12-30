/**
 * Raw DEFLATE decompressor (M1, original HI-authored code, no third-party library).
 *
 * Implements RFC 1951: stored, fixed-Huffman and dynamic-Huffman blocks. It is
 * used to read deflate-compressed ZIP members such as .xlsx parts written by
 * other applications. It never compresses and never allocates more than the
 * declared output size.
 */

const MAX_BITS = 15;

const LENGTH_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
  163, 195, 227, 258,
];
const LENGTH_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049,
  3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
];
const CODE_LENGTH_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

export class InflateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InflateError';
  }
}

interface Huffman {
  counts: number[];
  symbols: number[];
}

/** Build a canonical Huffman decoding table from code lengths. */
function buildTree(lengths: number[]): Huffman {
  const counts = new Array<number>(MAX_BITS + 1).fill(0);
  for (const length of lengths) {
    if (length < 0 || length > MAX_BITS) throw new InflateError('Invalid code length');
    counts[length] += 1;
  }
  if (counts[0] === lengths.length) return { counts, symbols: [] };
  counts[0] = 0;

  let left = 1;
  for (let length = 1; length <= MAX_BITS; length += 1) {
    left <<= 1;
    left -= counts[length];
    if (left < 0) throw new InflateError('Over-subscribed Huffman tree');
  }

  const offsets = new Array<number>(MAX_BITS + 1).fill(0);
  for (let length = 1; length < MAX_BITS; length += 1) {
    offsets[length + 1] = offsets[length] + counts[length];
  }
  const symbols = new Array<number>(lengths.length).fill(0);
  for (let symbol = 0; symbol < lengths.length; symbol += 1) {
    const length = lengths[symbol];
    if (length !== 0) {
      symbols[offsets[length]] = symbol;
      offsets[length] += 1;
    }
  }
  return { counts, symbols };
}

const FIXED_LITERAL = buildTree([
  ...new Array<number>(144).fill(8),
  ...new Array<number>(112).fill(9),
  ...new Array<number>(24).fill(7),
  ...new Array<number>(8).fill(8),
]);
const FIXED_DISTANCE = buildTree(new Array<number>(30).fill(5));

/** Raw DEFLATE decoder. Returns the decompressed bytes. */
export function inflateRaw(input: Uint8Array, sizeHint?: number): Uint8Array {
  let bytePos = 0;
  let bitBuffer = 0;
  let bitCount = 0;

  const readBit = (): number => {
    if (bitCount === 0) {
      if (bytePos >= input.length) throw new InflateError('Unexpected end of compressed data');
      bitBuffer = input[bytePos++];
      bitCount = 8;
    }
    const bit = bitBuffer & 1;
    bitBuffer >>>= 1;
    bitCount -= 1;
    return bit;
  };

  const readBits = (count: number): number => {
    let value = 0;
    for (let index = 0; index < count; index += 1) value |= readBit() << index;
    return value;
  };

  const decodeSymbol = (tree: Huffman): number => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let length = 1; length <= MAX_BITS; length += 1) {
      code |= readBit();
      const count = tree.counts[length];
      if (code - count < first) return tree.symbols[index + (code - first)];
      index += count;
      first += count;
      first <<= 1;
      code <<= 1;
    }
    throw new InflateError('Invalid Huffman code');
  };

  let out = new Uint8Array(sizeHint && sizeHint > 0 ? sizeHint : 1024);
  let outLength = 0;

  const ensure = (extra: number): void => {
    if (outLength + extra <= out.length) return;
    let size = out.length * 2;
    while (size < outLength + extra) size *= 2;
    const next = new Uint8Array(size);
    next.set(out.subarray(0, outLength));
    out = next;
  };

  let finalBlock = false;
  while (!finalBlock) {
    finalBlock = readBit() === 1;
    const type = readBits(2);

    if (type === 0) {
      // Stored block: byte-align, then LEN, NLEN and raw bytes.
      bitBuffer = 0;
      bitCount = 0;
      if (bytePos + 4 > input.length) throw new InflateError('Truncated stored block');
      const length = input[bytePos] | (input[bytePos + 1] << 8);
      const inverse = input[bytePos + 2] | (input[bytePos + 3] << 8);
      bytePos += 4;
      if ((length ^ 0xffff) !== inverse) throw new InflateError('Stored block length mismatch');
      if (bytePos + length > input.length) throw new InflateError('Truncated stored block data');
      ensure(length);
      out.set(input.subarray(bytePos, bytePos + length), outLength);
      outLength += length;
      bytePos += length;
      continue;
    }

    let literalTree: Huffman;
    let distanceTree: Huffman;

    if (type === 1) {
      literalTree = FIXED_LITERAL;
      distanceTree = FIXED_DISTANCE;
    } else if (type === 2) {
      const literalCount = readBits(5) + 257;
      const distanceCount = readBits(5) + 1;
      const codeLengthCount = readBits(4) + 4;

      const codeLengths = new Array<number>(19).fill(0);
      for (let index = 0; index < codeLengthCount; index += 1) {
        codeLengths[CODE_LENGTH_ORDER[index]] = readBits(3);
      }
      const codeLengthTree = buildTree(codeLengths);

      const lengths: number[] = [];
      while (lengths.length < literalCount + distanceCount) {
        const symbol = decodeSymbol(codeLengthTree);
        if (symbol < 16) {
          lengths.push(symbol);
        } else if (symbol === 16) {
          if (lengths.length === 0) throw new InflateError('Repeat with no previous length');
          const repeat = 3 + readBits(2);
          const previous = lengths[lengths.length - 1];
          for (let index = 0; index < repeat; index += 1) lengths.push(previous);
        } else if (symbol === 17) {
          const repeat = 3 + readBits(3);
          for (let index = 0; index < repeat; index += 1) lengths.push(0);
        } else {
          const repeat = 11 + readBits(7);
          for (let index = 0; index < repeat; index += 1) lengths.push(0);
        }
      }
      if (lengths.length > literalCount + distanceCount) {
        throw new InflateError('Code lengths exceed the declared tables');
      }

      literalTree = buildTree(lengths.slice(0, literalCount));
      distanceTree = buildTree(lengths.slice(literalCount));
    } else {
      throw new InflateError('Invalid block type');
    }

    for (;;) {
      const symbol = decodeSymbol(literalTree);
      if (symbol < 256) {
        ensure(1);
        out[outLength++] = symbol;
      } else if (symbol === 256) {
        break;
      } else {
        const lengthIndex = symbol - 257;
        if (lengthIndex >= LENGTH_BASE.length) throw new InflateError('Invalid length symbol');
        const length = LENGTH_BASE[lengthIndex] + readBits(LENGTH_EXTRA[lengthIndex]);

        const distanceIndex = decodeSymbol(distanceTree);
        if (distanceIndex >= DIST_BASE.length) throw new InflateError('Invalid distance symbol');
        const distance = DIST_BASE[distanceIndex] + readBits(DIST_EXTRA[distanceIndex]);
        if (distance > outLength) throw new InflateError('Distance beyond the start of the data');

        ensure(length);
        for (let index = 0; index < length; index += 1) {
          out[outLength] = out[outLength - distance];
          outLength += 1;
        }
      }
    }
  }

  return out.slice(0, outLength);
}
