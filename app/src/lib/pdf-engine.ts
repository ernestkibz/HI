/**
 * HI-owned PDF document model.
 *
 * Uses pdf-lib as the low-level PDF object parser and implements HI's own
 * content-stream tokeniser, text layer, outline walk and search on top of it.
 * No PDF.js / pdfjs-dist code is used.
 */
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRawStream, PDFRef, PDFString, PDFHexString, decodePDFRawStream } from 'pdf-lib';

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export interface PdfPageText {
  index: number;
  width: number;
  height: number;
  rotation: number;
  text: string;
  hasText: boolean;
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
  const pages: PdfPageText[] = doc.getPages().map((page, index) => {
    const { width, height } = page.getSize();
    const text = extractPdfPageText(doc, index);
    return {
      index: index + 1,
      width,
      height,
      rotation: page.getRotation().angle,
      text,
      hasText: text.trim().length > 0,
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

export function searchPdfDocument(pages: PdfPageText[], query: string): PdfSearchHit[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const hits: PdfSearchHit[] = [];
  for (const page of pages) {
    const haystack = page.text.toLowerCase();
    let from = 0;
    let count = 0;
    const snippets: string[] = [];
    while (count < 500) {
      const index = haystack.indexOf(needle, from);
      if (index < 0) break;
      count += 1;
      if (snippets.length < 3) {
        const start = Math.max(0, index - 40);
        const end = Math.min(page.text.length, index + needle.length + 60);
        snippets.push(`${start > 0 ? '…' : ''}${page.text.slice(start, end).replace(/\s+/g, ' ')}${end < page.text.length ? '…' : ''}`);
      }
      from = index + Math.max(1, needle.length);
    }
    if (count > 0) hits.push({ page: page.index, count, snippets });
  }
  return hits;
}
