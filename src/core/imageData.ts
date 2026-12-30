/**
 * Small image helpers for HI documents (original code, no third-party library).
 *
 * Images are kept as base64 text inside the document JSON so the project stays
 * self-contained and portable. Only PNG, JPEG and GIF are recognized.
 */

export type ImageMime = 'image/png' | 'image/jpeg' | 'image/gif';

export const IMAGE_MIMES: readonly ImageMime[] = ['image/png', 'image/jpeg', 'image/gif'];

export function isImageMime(value: unknown): value is ImageMime {
  return typeof value === 'string' && (IMAGE_MIMES as readonly string[]).includes(value);
}

/** File extension and content type for a supported image mime. */
export function imageFormat(mime: ImageMime): { extension: string; contentType: string } {
  if (mime === 'image/jpeg') return { extension: 'jpeg', contentType: 'image/jpeg' };
  if (mime === 'image/gif') return { extension: 'gif', contentType: 'image/gif' };
  return { extension: 'png', contentType: 'image/png' };
}

/** Mime type for a media file name, or null when unsupported. */
export function mimeFromFileName(name: string): ImageMime | null {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  return null;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Encode bytes as base64 without Node or browser APIs. */
export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index];
    const b = index + 1 < bytes.length ? bytes[index + 1] : 0;
    const c = index + 2 < bytes.length ? bytes[index + 2] : 0;
    out += B64[a >> 2];
    out += B64[((a & 3) << 4) | (b >> 4)];
    out += index + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : '=';
    out += index + 2 < bytes.length ? B64[c & 63] : '=';
  }
  return out;
}

/** Decode base64 text into bytes; throws on text that is not base64. */
export function base64ToBytes(text: string): Uint8Array {
  const clean = text.replace(/\s+/g, '');
  if (clean.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(clean)) {
    throw new Error('Image data is not valid base64');
  }
  const out: number[] = [];
  for (let index = 0; index < clean.length; index += 4) {
    const chunk = clean.slice(index, index + 4);
    const values = [...chunk].map((char) => (char === '=' ? 64 : B64.indexOf(char)));
    out.push((values[0] << 2) | (values[1] >> 4));
    if (values[2] !== 64) out.push(((values[1] & 15) << 4) | (values[2] >> 2));
    if (values[3] !== 64) out.push(((values[2] & 3) << 6) | values[3]);
  }
  return new Uint8Array(out);
}

/** Read pixel dimensions from PNG, JPEG or GIF bytes when the headers are intact. */
export function imageDimensions(
  bytes: Uint8Array,
): { width: number; height: number; mime: ImageMime } | null {
  // PNG: signature + IHDR width/height (big-endian).
  if (
    bytes.length > 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: view.getUint32(16), height: view.getUint32(20), mime: 'image/png' };
  }
  // GIF: signature + logical screen width/height (little-endian).
  if (bytes.length > 10 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    const width = bytes[6] | (bytes[7] << 8);
    const height = bytes[8] | (bytes[9] << 8);
    return { width, height, mime: 'image/gif' };
  }
  // JPEG: walk segments until a Start Of Frame marker carries the dimensions.
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = bytes[offset + 1];
      const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
      const isFrame =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isFrame) {
        const height = (bytes[offset + 5] << 8) | bytes[offset + 6];
        const width = (bytes[offset + 7] << 8) | bytes[offset + 8];
        return { width, height, mime: 'image/jpeg' };
      }
      if (length < 2) break;
      offset += 2 + length;
    }
    return null;
  }
  return null;
}
