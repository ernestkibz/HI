/**
 * HI-owned PDF document model.
 *
 * Uses pdf-lib as the low-level PDF object parser and implements HI's own
 * content-stream tokeniser, text layer, outline walk and search on top of it.
 * No PDF.js / pdfjs-dist code is used.
 */
import { PDFDocument, PDFName, PDFNumber, PDFDict, PDFArray, PDFRawStream, PDFRef, PDFString, PDFHexString, decodePDFRawStream } from 'pdf-lib';

// Page labels are resolved from the catalog's /PageLabels number tree for the reader navigation.

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export interface PdfGraphicShape {
  d: string;
  fill: string | null;
  stroke: string | null;
  lineWidth: number;
  fillRule: 'nonzero' | 'evenodd';
}

export interface PdfGraphicText {
  x: number;
  y: number;
  size: number;
  text: string;
  fill: string;
}

export interface PdfPageGraphics {
  shapes: PdfGraphicShape[];
  texts: PdfGraphicText[];
}

export interface PdfPageText {
  index: number;
  label: string;
  width: number;
  height: number;
  rotation: number;
  text: string;
  hasText: boolean;
  graphics: PdfPageGraphics;
}

export interface PdfOutlineEntry {
  title: string;
  depth: number;
  page: number | null;
}

export interface PdfDocumentModel {
  pageCount: number;
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  pages: PdfPageText[];
  outline: PdfOutlineEntry[];
}

export interface PdfSearchHit {
  page: number;
  count: number;
  snippets: string[];
  starts: number[];
}

export interface PdfSearchOptions {
  caseSensitive?: boolean;
  wholeWord?: boolean;
}

/* ------------------------------- tokeniser ------------------------------- */

export type PdfToken =
  | { type: 'number'; value: number }
  | { type: 'string'; bytes: Uint8Array }
  | { type: 'name'; value: string }
  | { type: 'array'; items: PdfToken[] }
  | { type: 'dict' }
  | { type: 'operator'; value: string };

function isWhite(code: number): boolean {
  return code === 0 || code === 9 || code === 10 || code === 12 || code === 13 || code === 32;
}

function isDelimiter(code: number): boolean {
  return (
    code === 40 ||
    code === 41 ||
    code === 60 ||
    code === 62 ||
    code === 91 ||
    code === 93 ||
    code === 123 ||
    code === 125 ||
    code === 47 ||
    code === 37
  );
}

function hexNibble(code: number): number {
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 65 && code <= 70) return code - 55;
  if (code >= 97 && code <= 102) return code - 87;
  return -1;
}

function bytesToLatin1(bytes: Uint8Array): string {
  let out = '';
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return out;
}

/** Tokenise a PDF content stream (given as latin-1 text). */
export function tokenisePdfContent(source: string): PdfToken[] {
  const tokens: PdfToken[] = [];
  let i = 0;
  const n = source.length;

  const skipSpace = () => {
    while (i < n) {
      const code = source.charCodeAt(i);
      if (isWhite(code)) {
        i += 1;
      } else if (code === 37) {
        while (i < n && source.charCodeAt(i) !== 10 && source.charCodeAt(i) !== 13) i += 1;
      } else {
        break;
      }
    }
  };

  const readLiteral = (): Uint8Array => {
    i += 1; // opening (
    const bytes: number[] = [];
    let depth = 1;
    while (i < n && depth > 0) {
      const code = source.charCodeAt(i);
      if (code === 92) {
        i += 1;
        if (i >= n) break;
        const esc = source.charCodeAt(i);
        if (esc === 110) { bytes.push(10); i += 1; }
        else if (esc === 114) { bytes.push(13); i += 1; }
        else if (esc === 116) { bytes.push(9); i += 1; }
        else if (esc === 98) { bytes.push(8); i += 1; }
        else if (esc === 102) { bytes.push(12); i += 1; }
        else if (esc === 13) { i += 1; if (source.charCodeAt(i) === 10) i += 1; }
        else if (esc === 10) { i += 1; }
        else if (esc >= 48 && esc <= 55) {
          let value = 0;
          let digits = 0;
          while (digits < 3 && i < n) {
            const d = source.charCodeAt(i);
            if (d < 48 || d > 55) break;
            value = value * 8 + (d - 48);
            i += 1;
            digits += 1;
          }
          bytes.push(value & 0xff);
        } else {
          bytes.push(esc);
          i += 1;
        }
      } else if (code === 40) {
        depth += 1;
        bytes.push(40);
        i += 1;
      } else if (code === 41) {
        depth -= 1;
        if (depth > 0) bytes.push(41);
        i += 1;
      } else {
        bytes.push(code);
        i += 1;
      }
    }
    return Uint8Array.from(bytes);
  };

  const readHex = (): Uint8Array => {
    i += 1; // <
    const digits: number[] = [];
    while (i < n) {
      const code = source.charCodeAt(i);
      if (code === 62) { i += 1; break; }
      const value = hexNibble(code);
      if (value >= 0) digits.push(value);
      i += 1;
    }
    const bytes: number[] = [];
    for (let j = 0; j < digits.length; j += 2) {
      bytes.push((digits[j] << 4) | (digits[j + 1] ?? 0));
    }
    return Uint8Array.from(bytes);
  };

  const readToken = (stopAtArrayEnd: boolean): void => {
    skipSpace();
    if (i >= n) return;
    const code = source.charCodeAt(i);
    if (stopAtArrayEnd && code === 93) {
      i += 1;
      tokens.push({ type: 'operator', value: ']' });
      return;
    }
    if (code === 40) {
      tokens.push({ type: 'string', bytes: readLiteral() });
      return;
    }
    if (code === 60) {
      if (source.charCodeAt(i + 1) === 60) {
        // Dictionary: skip nested << >> while collecting nothing.
        let depth = 0;
        while (i < n) {
          const c = source.charCodeAt(i);
          if (c === 60 && source.charCodeAt(i + 1) === 60) { depth += 1; i += 2; continue; }
          if (c === 62 && source.charCodeAt(i + 1) === 62) { depth -= 1; i += 2; if (depth <= 0) break; continue; }
          i += 1;
        }
        tokens.push({ type: 'dict' });
      } else {
        tokens.push({ type: 'string', bytes: readHex() });
      }
      return;
    }
    if (code === 91) {
      i += 1;
      const items: PdfToken[] = [];
      const startLength = tokens.length;
      while (i < n) {
        const before = tokens.length;
        readToken(true);
        if (tokens.length === before) break;
        if (tokens.length > before && isArrayEnd(tokens)) break;
        items.push(tokens.pop() as PdfToken);
      }
      if (tokens.length > startLength) tokens.length = startLength;
      tokens.push({ type: 'array', items });
      return;
    }
    if (code === 47) {
      i += 1;
      let name = '';
      while (i < n) {
        const c = source.charCodeAt(i);
        if (isWhite(c) || isDelimiter(c)) break;
        if (c === 35 && i + 2 < n) {
          const hi = hexNibble(source.charCodeAt(i + 1));
          const lo = hexNibble(source.charCodeAt(i + 2));
          if (hi >= 0 && lo >= 0) { name += String.fromCharCode((hi << 4) | lo); i += 3; continue; }
        }
        name += source[i];
        i += 1;
      }
      tokens.push({ type: 'name', value: name });
      return;
    }
    if ((code >= 48 && code <= 57) || code === 43 || code === 45 || code === 46) {
      let text = '';
      while (i < n) {
        const c = source.charCodeAt(i);
        if ((c >= 48 && c <= 57) || c === 43 || c === 45 || c === 46 || c === 101 || c === 69) {
          text += source[i];
          i += 1;
        } else {
          break;
        }
      }
      const value = Number(text);
      if (Number.isFinite(value)) tokens.push({ type: 'number', value });
      return;
    }
    // operator / keyword
    let word = '';
    while (i < n) {
      const c = source.charCodeAt(i);
      if (isWhite(c) || isDelimiter(c)) break;
      word += source[i];
      i += 1;
    }
    if (word) tokens.push({ type: 'operator', value: word });
  };

  const isArrayEnd = (list: PdfToken[]): boolean => {
    const last = list[list.length - 1];
    if (!last || last.type !== 'operator' || last.value !== ']') return false;
    list.pop();
    return true;
  };

  while (i < n) {
    const before = tokens.length;
    readToken(false);
    if (tokens.length === before) break;
  }
  return tokens;
}

/* --------------------------- ToUnicode handling -------------------------- */

interface FontDecoder {
  map: Map<number, string>;
  multiByte: boolean;
}

function hexToUnicode(hex: string): string {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  let out = '';
  for (let i = 0; i + 3 < clean.length + 1; i += 4) {
    const chunk = clean.slice(i, i + 4);
    if (chunk.length < 2) break;
    out += String.fromCharCode(parseInt(chunk, 16));
  }
  return out;
}

function parseToUnicodeCMap(text: string): FontDecoder {
  const map = new Map<number, string>();
  let multiByte = false;

  const charSection = /beginbfchar([\s\S]*?)endbfchar/g;
  let match: RegExpExecArray | null;
  while ((match = charSection.exec(text))) {
    const pairRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
    let pair: RegExpExecArray | null;
    while ((pair = pairRe.exec(match[1]))) {
      const code = parseInt(pair[1], 16);
      if (pair[1].length > 2) multiByte = true;
      map.set(code, hexToUnicode(pair[2]));
    }
  }

  const rangeSection = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((match = rangeSection.exec(text))) {
    const rangeRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([^\]]*)\])/g;
    let range: RegExpExecArray | null;
    while ((range = rangeRe.exec(match[1]))) {
      const lo = parseInt(range[1], 16);
      const hi = parseInt(range[2], 16);
      if (range[1].length > 2) multiByte = true;
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo || hi - lo > 0xffff) continue;
      if (range[3]) {
        const base = parseInt(range[3], 16);
        for (let code = lo; code <= hi && code - lo < 0xffff; code += 1) {
          map.set(code, String.fromCodePoint(base + (code - lo)));
        }
      } else if (range[4]) {
        const items = range[4].match(/<[0-9a-fA-F]+>/g) || [];
        items.forEach((item, offset) => {
          map.set(lo + offset, hexToUnicode(item.slice(1, -1)));
        });
      }
    }
  }

  return { map, multiByte };
}

function decodeFontBytes(bytes: Uint8Array, decoder: FontDecoder | undefined): string {
  if (!decoder || decoder.map.size === 0) {
    let text = '';
    for (const byte of bytes) {
      if (byte === 0) continue;
      if (byte < 32 && byte !== 9 && byte !== 10 && byte !== 13) continue;
      text += String.fromCharCode(byte);
    }
    return text;
  }
  let text = '';
  if (decoder.multiByte) {
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      const code = (bytes[i] << 8) | bytes[i + 1];
      text += decoder.map.get(code) ?? '';
    }
  } else {
    for (const byte of bytes) {
      text += decoder.map.get(byte) ?? String.fromCharCode(byte);
    }
  }
  return text;
}

/* --------------------------- content extraction -------------------------- */

function resolveObject(doc: PDFDocument, value: unknown): unknown {
  return value instanceof PDFRef ? doc.context.lookup(value) : value;
}

function streamBytes(doc: PDFDocument, value: unknown): Uint8Array | null {
  const resolved = resolveObject(doc, value);
  if (resolved instanceof PDFRawStream) {
    try {
      return decodePDFRawStream(resolved).decode();
    } catch {
      return resolved.getContents();
    }
  }
  if (resolved && typeof (resolved as { getContents?: () => Uint8Array }).getContents === 'function') {
    try {
      return (resolved as { getContents: () => Uint8Array }).getContents();
    } catch {
      return null;
    }
  }
  return null;
}

function contentBytes(doc: PDFDocument, page: { node: { Contents: () => unknown } }): Uint8Array[] {
  const contents = page.node.Contents();
  const objects: unknown[] = [];
  if (contents instanceof PDFArray) {
    for (let i = 0; i < contents.size(); i += 1) objects.push(contents.get(i));
  } else if (contents) {
    objects.push(contents);
  }
  const chunks: Uint8Array[] = [];
  for (const object of objects) {
    const bytes = streamBytes(doc, object);
    if (bytes) chunks.push(bytes);
  }
  return chunks;
}

function pdfNameText(name: PDFName): string {
  return String(name).replace(/^\//, '');
}

function fontDecoders(doc: PDFDocument, resources: PDFDict | undefined): Map<string, FontDecoder> {
  const result = new Map<string, FontDecoder>();
  if (!resources) return result;
  const fonts = resources.lookupMaybe(PDFName.of('Font'), PDFDict);
  if (!fonts) return result;
  for (const [nameObj, fontObj] of fonts.entries()) {
    const name = pdfNameText(nameObj);
    const font = resolveObject(doc, fontObj);
    if (!(font instanceof PDFDict)) continue;
    const toUnicodeBytes = streamBytes(doc, font.get(PDFName.of('ToUnicode')));
    if (!toUnicodeBytes) continue;
    const decoder = parseToUnicodeCMap(bytesToLatin1(toUnicodeBytes));
    if (decoder.map.size) result.set(name, decoder);
  }
  return result;
}

interface TextChunk {
  x: number;
  y: number;
  size: number;
  text: string;
}

function numbersOf(tokens: PdfToken[]): number[] {
  return tokens.filter((token): token is { type: 'number'; value: number } => token.type === 'number').map((token) => token.value);
}

function stringOf(tokens: PdfToken[]): Uint8Array | null {
  const token = tokens.find((item) => item.type === 'string');
  return token && token.type === 'string' ? token.bytes : null;
}

function extractTextChunks(doc: PDFDocument, contentsSource: string, resources: PDFDict | undefined): TextChunk[] {
  const decoders = fontDecoders(doc, resources);
  const tokens = tokenisePdfContent(contentsSource);
  const chunks: TextChunk[] = [];
  let operands: PdfToken[] = [];
  let fontKey = '';
  let fontSize = 12;
  let leading = 0;
  let x = 0;
  let y = 0;

  const showText = (bytes: Uint8Array | null, extra?: string) => {
    if (!bytes) return;
    const text = (extra || '') + decodeFontBytes(bytes, decoders.get(fontKey));
    if (!text) return;
    chunks.push({ x, y, size: fontSize, text });
    x += text.length * fontSize * 0.5;
  };

  for (const token of tokens) {
    if (token.type !== 'operator') {
      operands.push(token);
      continue;
    }
    const op = token.value;
    const nums = numbersOf(operands);
    if (op === 'Tf') {
      const name = operands.find((item) => item.type === 'name');
      if (name && name.type === 'name') fontKey = name.value;
      if (nums.length) fontSize = nums[nums.length - 1];
    } else if (op === 'Td') {
      x += nums[0] ?? 0;
      y += nums[1] ?? 0;
    } else if (op === 'TD') {
      x += nums[0] ?? 0;
      y += nums[1] ?? 0;
      leading = -(nums[1] ?? 0);
    } else if (op === 'Tm') {
      if (nums.length >= 6) {
        x = nums[4];
        y = nums[5];
      }
    } else if (op === 'TL') {
      leading = nums[0] ?? 0;
    } else if (op === 'T*') {
      y -= leading;
    } else if (op === 'Tj') {
      showText(stringOf(operands));
    } else if (op === 'TJ') {
      const array = operands.find((item) => item.type === 'array');
      if (array && array.type === 'array') {
        let text = '';
        for (const item of array.items) {
          if (item.type === 'string') {
            text += decodeFontBytes(item.bytes, decoders.get(fontKey));
          } else if (item.type === 'number' && item.value <= -120) {
            text += ' ';
          }
        }
        chunks.push({ x, y, size: fontSize, text });
        x += text.length * fontSize * 0.5;
      }
    } else if (op === "'") {
      y -= leading;
      x = 0;
      showText(stringOf(operands));
    } else if (op === '"') {
      y -= leading;
      x = 0;
      const strings = operands.filter((item) => item.type === 'string');
      const last = strings[strings.length - 1];
      if (last && last.type === 'string') showText(last.bytes);
    } else if (op === 'BT') {
      x = 0;
      y = 0;
    }
    operands = [];
  }
  return chunks;
}

/* ----------------------------- visual graphics --------------------------- */

type Matrix = [number, number, number, number, number, number];

function multiplyMatrix(left: Matrix, right: Matrix): Matrix {
  const [a, b, c, d, e, f] = left;
  const [a2, b2, c2, d2, e2, f2] = right;
  return [
    a * a2 + c * b2,
    b * a2 + d * b2,
    a * c2 + c * d2,
    b * c2 + d * d2,
    a * e2 + c * f2 + e,
    b * e2 + d * f2 + f,
  ];
}

function applyMatrix(matrix: Matrix, x: number, y: number): [number, number] {
  return [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]];
}

function matrixScale(matrix: Matrix): number {
  const determinant = Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]);
  return Math.sqrt(determinant) || 1;
}

function clampChannel(value: number): string {
  return Math.round(Math.max(0, Math.min(1, value)) * 255)
    .toString(16)
    .padStart(2, '0');
}

function colourFromOperands(nums: number[], op: string): string {
  if (op === 'g' || op === 'G') {
    const grey = clampChannel(nums[0] ?? 0);
    return `#${grey}${grey}${grey}`;
  }
  if (op === 'k' || op === 'K') {
    const [c = 0, m = 0, y = 0, k = 0] = nums;
    return `#${clampChannel((1 - c) * (1 - k))}${clampChannel((1 - m) * (1 - k))}${clampChannel((1 - y) * (1 - k))}`;
  }
  const [r = 0, g = 0, b = 0] = nums;
  return `#${clampChannel(r)}${clampChannel(g)}${clampChannel(b)}`;
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function extractPageGraphics(doc: PDFDocument, contentsSource: string, resources: PDFDict | undefined): PdfPageGraphics {
  const decoders = fontDecoders(doc, resources);
  const tokens = tokenisePdfContent(contentsSource);
  const shapes: PdfGraphicShape[] = [];
  const texts: PdfGraphicText[] = [];

  interface GraphicsState {
    fill: string | null;
    stroke: string | null;
    lineWidth: number;
    ctm: Matrix;
  }
  let state: GraphicsState = { fill: '#000000', stroke: '#000000', lineWidth: 1, ctm: [1, 0, 0, 1, 0, 0] };
  const stack: GraphicsState[] = [];

  let pathParts: string[] = [];
  let currentX = 0;
  let currentY = 0;
  let startX = 0;
  let startY = 0;

  let fontKey = '';
  let fontSize = 12;
  let leading = 0;
  let textX = 0;
  let textY = 0;

  let operands: PdfToken[] = [];

  const pushText = (text: string) => {
    if (!text) return;
    const [x, y] = applyMatrix(state.ctm, textX, textY);
    texts.push({ x, y, size: fontSize * matrixScale(state.ctm), text, fill: state.fill ?? '#000000' });
    textX += text.length * fontSize * 0.5;
  };

  const addPoint = (x: number, y: number): string => {
    const [px, py] = applyMatrix(state.ctm, x, y);
    return `${formatNumber(px)} ${formatNumber(py)}`;
  };

  const paint = (fill: boolean, stroke: boolean, evenOdd = false) => {
    if (pathParts.length && (fill || stroke)) {
      shapes.push({
        d: pathParts.join(' '),
        fill: fill ? state.fill : null,
        stroke: stroke ? state.stroke : null,
        lineWidth: state.lineWidth * matrixScale(state.ctm),
        fillRule: evenOdd ? 'evenodd' : 'nonzero',
      });
    }
    pathParts = [];
  };

  for (const token of tokens) {
    if (token.type !== 'operator') {
      operands.push(token);
      continue;
    }
    const op = token.value;
    const nums = numbersOf(operands);

    if (op === 'q') {
      stack.push({ ...state });
    } else if (op === 'Q') {
      state = stack.pop() ?? state;
    } else if (op === 'cm' && nums.length >= 6) {
      state.ctm = multiplyMatrix(
        [nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]],
        state.ctm,
      );
    } else if (op === 'rg' || op === 'RG' || op === 'g' || op === 'G' || op === 'k' || op === 'K') {
      const colour = colourFromOperands(nums, op);
      if (op === 'RG' || op === 'G' || op === 'K') state.stroke = colour;
      else state.fill = colour;
    } else if (op === 'w') {
      state.lineWidth = nums[0] ?? 1;
    } else if (op === 'm') {
      currentX = nums[0] ?? 0;
      currentY = nums[1] ?? 0;
      startX = currentX;
      startY = currentY;
      pathParts.push(`M ${addPoint(currentX, currentY)}`);
    } else if (op === 'l') {
      currentX = nums[0] ?? 0;
      currentY = nums[1] ?? 0;
      pathParts.push(`L ${addPoint(currentX, currentY)}`);
    } else if (op === 'c') {
      const [x1 = 0, y1 = 0, x2 = 0, y2 = 0, x3 = 0, y3 = 0] = nums;
      pathParts.push(`C ${addPoint(x1, y1)} ${addPoint(x2, y2)} ${addPoint(x3, y3)}`);
      currentX = x3;
      currentY = y3;
    } else if (op === 'v') {
      const [x2 = 0, y2 = 0, x3 = 0, y3 = 0] = nums;
      pathParts.push(`C ${addPoint(currentX, currentY)} ${addPoint(x2, y2)} ${addPoint(x3, y3)}`);
      currentX = x3;
      currentY = y3;
    } else if (op === 'y') {
      const [x1 = 0, y1 = 0, x3 = 0, y3 = 0] = nums;
      pathParts.push(`C ${addPoint(x1, y1)} ${addPoint(x3, y3)} ${addPoint(x3, y3)}`);
      currentX = x3;
      currentY = y3;
    } else if (op === 'h') {
      pathParts.push('Z');
      currentX = startX;
      currentY = startY;
    } else if (op === 're') {
      const [x = 0, y = 0, w = 0, h = 0] = nums;
      pathParts.push(
        `M ${addPoint(x, y)} L ${addPoint(x + w, y)} L ${addPoint(x + w, y + h)} L ${addPoint(x, y + h)} Z`,
      );
      currentX = x;
      currentY = y;
      startX = x;
      startY = y;
    } else if (op === 'S') {
      paint(false, true);
    } else if (op === 's') {
      pathParts.push('Z');
      paint(false, true);
    } else if (op === 'f' || op === 'F') {
      paint(true, false);
    } else if (op === 'f*') {
      paint(true, false, true);
    } else if (op === 'B') {
      paint(true, true);
    } else if (op === 'B*') {
      paint(true, true, true);
    } else if (op === 'b') {
      pathParts.push('Z');
      paint(true, true);
    } else if (op === 'b*') {
      pathParts.push('Z');
      paint(true, true, true);
    } else if (op === 'n') {
      pathParts = [];
    } else if (op === 'Tf') {
      const name = operands.find((item) => item.type === 'name');
      if (name && name.type === 'name') fontKey = name.value;
      if (nums.length) fontSize = nums[nums.length - 1];
    } else if (op === 'Td') {
      textX += nums[0] ?? 0;
      textY += nums[1] ?? 0;
    } else if (op === 'TD') {
      textX += nums[0] ?? 0;
      textY += nums[1] ?? 0;
      leading = -(nums[1] ?? 0);
    } else if (op === 'Tm') {
      if (nums.length >= 6) {
        textX = nums[4];
        textY = nums[5];
      }
    } else if (op === 'TL') {
      leading = nums[0] ?? 0;
    } else if (op === 'T*') {
      textY -= leading;
    } else if (op === 'Tj') {
      const bytes = stringOf(operands);
      if (bytes) pushText(decodeFontBytes(bytes, decoders.get(fontKey)));
    } else if (op === 'TJ') {
      const array = operands.find((item) => item.type === 'array');
      if (array && array.type === 'array') {
        let text = '';
        for (const item of array.items) {
          if (item.type === 'string') text += decodeFontBytes(item.bytes, decoders.get(fontKey));
          else if (item.type === 'number' && item.value <= -120) text += ' ';
        }
        pushText(text);
      }
    } else if (op === "'") {
      textY -= leading;
      textX = 0;
      const bytes = stringOf(operands);
      if (bytes) pushText(decodeFontBytes(bytes, decoders.get(fontKey)));
    } else if (op === '"') {
      textY -= leading;
      textX = 0;
      const strings = operands.filter((item) => item.type === 'string');
      const last = strings[strings.length - 1];
      if (last && last.type === 'string') pushText(decodeFontBytes(last.bytes, decoders.get(fontKey)));
    } else if (op === 'BT') {
      textX = 0;
      textY = 0;
    }

    operands = [];
  }

  return { shapes, texts };
}

function chunksToText(chunks: TextChunk[]): string {
  if (!chunks.length) return '';
  const lines: { y: number; parts: TextChunk[] }[] = [];
  for (const chunk of chunks) {
    const line = lines.find((candidate) => Math.abs(candidate.y - chunk.y) <= 3);
    if (line) line.parts.push(chunk);
    else lines.push({ y: chunk.y, parts: [chunk] });
  }
  lines.sort((a, b) => b.y - a.y);
  const output: string[] = [];
  for (const line of lines) {
    line.parts.sort((a, b) => a.x - b.x);
    let text = '';
    let previous: TextChunk | null = null;
    for (const part of line.parts) {
      if (previous) {
        const previousEnd = previous.x + previous.text.length * previous.size * 0.5;
        if (part.x - previousEnd > Math.max(1, previous.size * 0.25)) text += ' ';
      }
      text += part.text;
      previous = part;
    }
    output.push(text);
  }
  return output.join('\n').replace(/[ \t]+\n/g, '\n').trim();
}

export function extractPdfPageText(doc: PDFDocument, pageIndex: number): string {
  const page = doc.getPage(pageIndex);
  const bytes = contentBytes(doc, page);
  if (!bytes.length) return '';
  const source = bytes.map(bytesToLatin1).join('\n');
  return chunksToText(extractTextChunks(doc, source, page.node.Resources()));
}

/* ------------------------------ metadata/outline ------------------------- */

function safeString(getter: () => string | undefined): string {
  try {
    return getter() ?? '';
  } catch {
    return '';
  }
}

function readableTitle(value: unknown): string {
  if (value instanceof PDFString || value instanceof PDFHexString) {
    try {
      return value.decodeText();
    } catch {
      return value.asString();
    }
  }
  return '';
}

function pageIndexFromDestination(doc: PDFDocument, destination: unknown, pageRefs: string[]): number | null {
  const resolved = resolveObject(doc, destination);
  if (resolved instanceof PDFArray) {
    const target = resolved.get(0);
    const index = pageRefs.indexOf(String(target));
    return index >= 0 ? index : null;
  }
  return null;
}

type PdfPageLabelStyle = '' | 'D' | 'R' | 'r' | 'A' | 'a';

interface PdfPageLabelDefinition {
  style: PdfPageLabelStyle;
  prefix: string;
  start: number;
}

function romanLabel(value: number, upper: boolean): string {
  const numerals: [number, string][] = [
    [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'],
    [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
  ];
  let remaining = Math.max(1, Math.floor(value));
  let result = '';
  for (const [amount, numeral] of numerals) {
    while (remaining >= amount) {
      result += numeral;
      remaining -= amount;
    }
  }
  return upper ? result.toUpperCase() : result;
}

function alphabeticLabel(value: number, upper: boolean): string {
  let remaining = Math.max(1, Math.floor(value));
  let result = '';
  while (remaining > 0) {
    remaining -= 1;
    result = String.fromCharCode(97 + (remaining % 26)) + result;
    remaining = Math.floor(remaining / 26);
  }
  return upper ? result.toUpperCase() : result;
}

function readPageLabelDefinitions(doc: PDFDocument): Map<number, PdfPageLabelDefinition> {
  const definitions = new Map<number, PdfPageLabelDefinition>();
  const root = doc.catalog.lookupMaybe(PDFName.of('PageLabels'), PDFDict);
  if (!root) return definitions;
  let guard = 0;

  const visit = (node: unknown): void => {
    if (guard >= 200) return;
    guard += 1;
    const dict = resolveObject(doc, node);
    if (!(dict instanceof PDFDict)) return;
    const nums = resolveObject(doc, dict.get(PDFName.of('Nums')));
    if (nums instanceof PDFArray) {
      for (let i = 0; i + 1 < nums.size(); i += 2) {
        const key = resolveObject(doc, nums.get(i));
        const value = resolveObject(doc, nums.get(i + 1));
        if (!(key instanceof PDFNumber) || !(value instanceof PDFDict)) continue;
        const styleValue = resolveObject(doc, value.get(PDFName.of('S')));
        const prefixValue = resolveObject(doc, value.get(PDFName.of('P')));
        const startValue = resolveObject(doc, value.get(PDFName.of('St')));
        let style: PdfPageLabelStyle = '';
        if (styleValue instanceof PDFName) {
          const name = styleValue.decodeText();
          if (name === 'D' || name === 'R' || name === 'r' || name === 'A' || name === 'a') style = name;
        }
        definitions.set(Math.max(0, Math.floor(key.asNumber())), {
          style,
          prefix: readableTitle(prefixValue),
          start: startValue instanceof PDFNumber ? Math.max(0, Math.floor(startValue.asNumber())) : 1,
        });
      }
    }
    const kids = resolveObject(doc, dict.get(PDFName.of('Kids')));
    if (kids instanceof PDFArray) kids.asArray().forEach((kid) => visit(kid));
  };

  visit(root);
  return definitions;
}

function buildPageLabels(definitions: Map<number, PdfPageLabelDefinition>, pageCount: number): string[] {
  const labels: string[] = [];
  let current: PdfPageLabelDefinition = { style: 'D', prefix: '', start: 1 };
  let runStart = 0;
  for (let index = 0; index < pageCount; index += 1) {
    const override = definitions.get(index);
    if (override) {
      current = override;
      runStart = index;
    }
    const value = Math.max(0, current.start + (index - runStart));
    let numeric = '';
    if (current.style === 'D') numeric = String(value);
    else if (current.style === 'R') numeric = romanLabel(value, true);
    else if (current.style === 'r') numeric = romanLabel(value, false);
    else if (current.style === 'A') numeric = alphabeticLabel(value, true);
    else if (current.style === 'a') numeric = alphabeticLabel(value, false);
    labels.push(`${current.prefix}${numeric}`);
  }
  return labels;
}

function readPageLabels(doc: PDFDocument, pageCount: number): string[] {
  return buildPageLabels(readPageLabelDefinitions(doc), pageCount);
}

function readOutline(doc: PDFDocument, pageRefs: string[]): PdfOutlineEntry[] {
  const entries: PdfOutlineEntry[] = [];
  const outlines = doc.catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict);
  if (!outlines) return entries;
  let guard = 0;

  const walk = (parent: PDFDict, depth: number): void => {
    let current = resolveObject(doc, parent.get(PDFName.of('First')));
    while (current instanceof PDFDict && guard < 1000) {
      guard += 1;
      const title = readableTitle(resolveObject(doc, current.get(PDFName.of('Title'))));
      let page = pageIndexFromDestination(doc, current.get(PDFName.of('Dest')), pageRefs);
      if (page === null) {
        const action = resolveObject(doc, current.get(PDFName.of('A')));
        if (action instanceof PDFDict) {
          page = pageIndexFromDestination(doc, action.get(PDFName.of('D')), pageRefs);
        }
      }
      entries.push({ title: title || '(untitled)', depth, page });
      if (depth < 12) walk(current, depth + 1);
      current = resolveObject(doc, current.get(PDFName.of('Next')));
    }
  };
  walk(outlines, 0);
  return entries;
}

export async function readPdfDocument(base64: string): Promise<PdfDocumentModel> {
  const bytes = base64ToBytes(base64);
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const pageRefs = doc.getPages().map((page) => String(page.ref));
  const pageLabels = readPageLabels(doc, doc.getPageCount());
  const pages: PdfPageText[] = doc.getPages().map((page, index) => {
    const { width, height } = page.getSize();
    const resources = page.node.Resources();
    const pageStreams = contentBytes(doc, page);
    const source = pageStreams.length ? pageStreams.map(bytesToLatin1).join('\n') : '';
    const text = source ? chunksToText(extractTextChunks(doc, source, resources)) : '';
    const graphics: PdfPageGraphics = source
      ? extractPageGraphics(doc, source, resources)
      : { shapes: [], texts: [] };
    return {
      index: index + 1,
      label: pageLabels[index] ?? String(index + 1),
      width,
      height,
      rotation: page.getRotation().angle,
      text,
      hasText: text.trim().length > 0,
      graphics,
    };
  });
  return {
    pageCount: pages.length,
    title: safeString(() => doc.getTitle()),
    author: safeString(() => doc.getAuthor()),
    subject: safeString(() => doc.getSubject()),
    keywords: safeString(() => doc.getKeywords()),
    creator: safeString(() => doc.getCreator()),
    producer: safeString(() => doc.getProducer()),
    pages,
    outline: readOutline(doc, pageRefs),
  };
}

/* --------------------------------- search -------------------------------- */

function isPdfWordCharacter(value: string | undefined): boolean {
  return value !== undefined && /[\p{L}\p{N}_]/u.test(value);
}

export function findPdfMatches(text: string, query: string, options: PdfSearchOptions = {}): number[] {
  const needle = query.trim();
  if (!needle) return [];
  const haystack = options.caseSensitive ? text : text.toLowerCase();
  const search = options.caseSensitive ? needle : needle.toLowerCase();
  const starts: number[] = [];
  let from = 0;
  while (starts.length < 500) {
    const index = haystack.indexOf(search, from);
    if (index < 0) break;
    const accepted =
      !options.wholeWord ||
      (!isPdfWordCharacter(text[index - 1]) && !isPdfWordCharacter(text[index + needle.length]));
    if (accepted) starts.push(index);
    from = index + Math.max(1, needle.length);
  }
  return starts;
}

export function searchPdfDocument(
  pages: PdfPageText[],
  query: string,
  options: PdfSearchOptions = {},
): PdfSearchHit[] {
  const needle = query.trim();
  if (!needle) return [];
  const hits: PdfSearchHit[] = [];
  for (const page of pages) {
    const starts = findPdfMatches(page.text, needle, options);
    if (starts.length === 0) continue;
    const snippets = starts.slice(0, 3).map((index) => {
      const start = Math.max(0, index - 40);
      const end = Math.min(page.text.length, index + needle.length + 60);
      return `${start > 0 ? '…' : ''}${page.text.slice(start, end).replace(/\s+/g, ' ')}${end < page.text.length ? '…' : ''}`;
    });
    hits.push({ page: page.index, count: starts.length, snippets, starts });
  }
  return hits;
}
