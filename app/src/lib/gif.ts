/** HI-owned GIF89a writer and LZW compression for S9 animation export. */

export interface GifFrame {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

class BitWriter {
  private bytes: number[] = [];
  private current = 0;
  private bits = 0;

  write(code: number, size: number): void {
    this.current |= code << this.bits;
    this.bits += size;
    while (this.bits >= 8) {
      this.bytes.push(this.current & 0xff);
      this.current >>>= 8;
      this.bits -= 8;
    }
  }

  finish(): Uint8Array {
    if (this.bits > 0) {
      this.bytes.push(this.current & 0xff);
      this.current = 0;
      this.bits = 0;
    }
    return Uint8Array.from(this.bytes);
  }
}

/** LZW-compress palette indices using GIF's LSB-first code packing. */
export function gifLzwEncode(indices: Uint8Array): Uint8Array {
  const writer = new BitWriter();
  const clear = 256;
  const end = 257;
  let codeSize = 9;
  let nextCode = 258;
  const dictionary = new Map<number, number>();
  writer.write(clear, codeSize);
  if (indices.length === 0) {
    writer.write(end, codeSize);
    return writer.finish();
  }
  let prefix = indices[0];
  for (let index = 1; index < indices.length; index += 1) {
    const suffix = indices[index];
    const key = (prefix << 8) | suffix;
    const found = dictionary.get(key);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    writer.write(prefix, codeSize);
    if (nextCode < 4096) {
      dictionary.set(key, nextCode);
      nextCode += 1;
      if (nextCode === 1 << codeSize && codeSize < 12) codeSize += 1;
    } else {
      writer.write(clear, codeSize);
      dictionary.clear();
      nextCode = 258;
      codeSize = 9;
    }
    prefix = suffix;
  }
  writer.write(prefix, codeSize);
  writer.write(end, codeSize);
  return writer.finish();
}

function webPalette(): Uint8Array {
  const levels = [0, 51, 102, 153, 204, 255];
  const palette = new Uint8Array(256 * 3);
  let index = 0;
  for (const r of levels) {
    for (const g of levels) {
      for (const b of levels) {
        palette[index * 3] = r;
        palette[index * 3 + 1] = g;
        palette[index * 3 + 2] = b;
        index += 1;
      }
    }
  }
  return palette;
}

function colorIndex(data: Uint8ClampedArray, offset: number): number {
  if (data[offset + 3] < 128) return 255;
  const r = Math.min(5, Math.max(0, Math.round(data[offset] / 51)));
  const g = Math.min(5, Math.max(0, Math.round(data[offset + 1] / 51)));
  const b = Math.min(5, Math.max(0, Math.round(data[offset + 2] / 51)));
  return r * 36 + g * 6 + b;
}

function subBlocks(data: Uint8Array): number[] {
  const blocks: number[] = [];
  for (let offset = 0; offset < data.length; offset += 255) {
    const size = Math.min(255, data.length - offset);
    blocks.push(size);
    for (let index = 0; index < size; index += 1) blocks.push(data[offset + index]);
  }
  blocks.push(0);
  return blocks;
}

/** Full-frame GIF89a with a 216-colour web palette and optional infinite loop. */
export function encodeGif(frames: GifFrame[], delayMs: number, loop = 0): Uint8Array {
  if (frames.length === 0) throw new Error('A GIF needs at least one frame.');
  const { width, height } = frames[0];
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error('GIF dimensions must be positive integers.');
  }
  if (frames.some((frame) => frame.width !== width || frame.height !== height)) {
    throw new Error('All GIF frames must have the same dimensions.');
  }
  const delay = Math.max(1, Math.min(65535, Math.round(delayMs / 10)));
  const bytes: number[] = [];
  const push = (...values: number[]) => bytes.push(...values);
  push(...Array.from('GIF89a').map((character) => character.charCodeAt(0)));
  push(width & 0xff, (width >> 8) & 0xff, height & 0xff, (height >> 8) & 0xff);
  push(0xf7, 0, 0);
  push(...Array.from(webPalette()));

  // Netscape looping extension: 0 means forever.
  push(0x21, 0xff, 0x0b);
  push(...Array.from('NETSCAPE2.0').map((character) => character.charCodeAt(0)));
  push(0x03, 0x01, loop & 0xff, (loop >> 8) & 0xff, 0x00);

  for (const frame of frames) {
    // Disposal 2 (restore) + transparency index 255 for partially transparent art.
    push(0x21, 0xf9, 0x04, 0x09);
    push(delay & 0xff, (delay >> 8) & 0xff, 0xff, 0x00);
    push(0x2c, 0, 0, 0, 0, width & 0xff, (width >> 8) & 0xff, height & 0xff, (height >> 8) & 0xff, 0);
    const indices = new Uint8Array(width * height);
    for (let pixel = 0; pixel < indices.length; pixel += 1) {
      indices[pixel] = colorIndex(frame.data, pixel * 4);
    }
    push(0x08);
    push(...subBlocks(gifLzwEncode(indices)));
  }
  push(0x3b);
  return Uint8Array.from(bytes);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk));
  }
  return btoa(binary);
}
