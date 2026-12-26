/**
 * Minimal XML reader/writer used by the HI-owned DOCX and ODT adapters.
 * It is intentionally small: it parses the well-formed XML produced by
 * office packages without relying on DOM APIs, so the codecs also run in
 * Node-based tests and workers.
 */

export interface XmlElement {
  type: 'element';
  name: string;
  attrs: Record<string, string>;
  children: XmlContent[];
}

export interface XmlText {
  type: 'text';
  text: string;
}

export type XmlContent = XmlElement | XmlText;

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

export function decodeXmlText(value: string): string {
  return value.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      // Reject surrogates and non-characters that would create invalid Unicode.
      if (!Number.isFinite(code) || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
        return whole;
      }
      return String.fromCodePoint(code);
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      if (!Number.isFinite(code) || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
        return whole;
      }
      return String.fromCodePoint(code);
    }
    return ENTITIES[entity] ?? whole;
  });
}

export function escapeXmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeXmlAttr(value: string): string {
  return escapeXmlText(value)
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function element(name: string, attrs: Record<string, string> = {}, children: XmlContent[] = []): XmlElement {
  return { type: 'element', name, attrs, children };
}

function parseAttrs(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const pattern = /([^\s=/>]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source))) {
    attrs[match[1]] = decodeXmlText(match[3] ?? match[4] ?? '');
  }
  return attrs;
}

/** Parse an XML document and return its root element. Throws on malformed input. */
export function parseXml(source: string): XmlElement {
  // Security guards — applied before any parsing.
  if (source.length > 50 * 1024 * 1024) {
    throw new Error('XML document exceeds maximum allowed size (50 MB)');
  }
  if (source.includes('\0')) {
    throw new Error('XML document must not contain null bytes');
  }
  if (/<!DOCTYPE\s/i.test(source)) {
    throw new Error('DOCTYPE declarations are not allowed (XXE prevention)');
  }

  let pos = 0;
  const length = source.length;
  const stack: XmlElement[] = [];
  let root: XmlElement | null = null;
  let depth = 0;
  const MAX_DEPTH = 100;

  const pushText = (text: string) => {
    if (!text || !stack.length) return;
    stack[stack.length - 1].children.push({ type: 'text', text: decodeXmlText(text) });
  };

  while (pos < length) {
    const lt = source.indexOf('<', pos);
    if (lt === -1) {
      pushText(source.slice(pos));
      break;
    }
    if (lt > pos) pushText(source.slice(pos, lt));

    if (source.startsWith('<!--', lt)) {
      const end = source.indexOf('-->', lt + 4);
      if (end === -1) throw new Error('Unterminated XML comment');
      pos = end + 3;
      continue;
    }
    if (source.startsWith('<![CDATA[', lt)) {
      const end = source.indexOf(']]>', lt + 9);
      if (end === -1) throw new Error('Unterminated CDATA section');
      if (stack.length) {
        stack[stack.length - 1].children.push({ type: 'text', text: source.slice(lt + 9, end) });
      }
      pos = end + 3;
      continue;
    }
    if (source.startsWith('<?', lt)) {
      const end = source.indexOf('?>', lt + 2);
      if (end === -1) throw new Error('Unterminated processing instruction');
      pos = end + 2;
      continue;
    }
    if (source.startsWith('<!', lt)) {
      const end = source.indexOf('>', lt + 2);
      if (end === -1) throw new Error('Unterminated declaration');
      pos = end + 1;
      continue;
    }

    const gt = source.indexOf('>', lt);
    if (gt === -1) throw new Error('Unterminated XML tag');
    const raw = source.slice(lt + 1, gt).trim();
    pos = gt + 1;

    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim();
      const expected = stack.pop();
      if (!expected) throw new Error(`Unexpected closing tag </${name}>`);
      if (expected.name !== name) {
        throw new Error(`Mismatched closing tag </${name}> for <${expected.name}>`);
      }
      depth--;
      continue;
    }

    const selfClosing = raw.endsWith('/');
    const body = selfClosing ? raw.slice(0, -1).trim() : raw;
    const space = body.search(/\s/);
    const name = space === -1 ? body : body.slice(0, space);
    const attrs = space === -1 ? {} : parseAttrs(body.slice(space + 1));
    if (!name) throw new Error('Empty XML tag');
    const node = element(name, attrs);
    if (stack.length) stack[stack.length - 1].children.push(node);
    else if (root) throw new Error('Multiple root elements');
    else root = node;
    if (!selfClosing) {
      depth++;
      if (depth > MAX_DEPTH) {
        throw new Error(`XML nesting exceeds maximum allowed depth (${MAX_DEPTH})`);
      }
      stack.push(node);
    }
  }

  if (stack.length) throw new Error(`Unclosed XML element <${stack[stack.length - 1].name}>`);
  if (!root) throw new Error('Empty XML document');
  return root;
}

export function localName(name: string): string {
  const colon = name.indexOf(':');
  return colon === -1 ? name : name.slice(colon + 1);
}

export function childElements(node: XmlElement, name?: string): XmlElement[] {
  const out: XmlElement[] = [];
  for (const child of node.children) {
    if (child.type !== 'element') continue;
    if (name === undefined) out.push(child);
    else if (child.name === name || localName(child.name) === name) out.push(child);
  }
  return out;
}

export function firstChild(node: XmlElement | undefined, name: string): XmlElement | undefined {
  if (!node) return undefined;
  return childElements(node, name)[0];
}

export function descendants(node: XmlElement, name: string): XmlElement[] {
  const out: XmlElement[] = [];
  const walk = (current: XmlElement) => {
    for (const child of current.children) {
      if (child.type !== 'element') continue;
      if (child.name === name || localName(child.name) === name) out.push(child);
      walk(child);
    }
  };
  walk(node);
  return out;
}

export function textOf(node: XmlElement | undefined): string {
  if (!node) return '';
  let out = '';
  for (const child of node.children) {
    if (child.type === 'text') out += child.text;
    else out += textOf(child);
  }
  return out;
}

export function attr(node: XmlElement | undefined, name: string): string | undefined {
  if (!node) return undefined;
  if (name in node.attrs) return node.attrs[name];
  const wanted = localName(name);
  for (const [key, value] of Object.entries(node.attrs)) {
    if (key === name || localName(key) === wanted) return value;
  }
  return undefined;
}

/** Serialise an XML element tree (used by tests and small fragments). */
export function serializeXml(node: XmlElement | XmlContent, includeDeclaration = false): string {
  const write = (content: XmlContent): string => {
    if (content.type === 'text') return escapeXmlText(content.text);
    const attrs = Object.entries(content.attrs)
      .map(([key, value]) => ` ${key}="${escapeXmlAttr(value)}"`)
      .join('');
    if (!content.children.length) return `<${content.name}${attrs}/>`;
    return `<${content.name}${attrs}>${content.children.map(write).join('')}</${content.name}>`;
  };
  const body = write(node);
  return includeDeclaration ? `<?xml version="1.0" encoding="UTF-8"?>\n${body}` : body;
}

export function makeElement(
  name: string,
  attrs: Record<string, string> = {},
  children: Array<XmlElement | string> = [],
): XmlElement {
  return element(
    name,
    attrs,
    children.map((child) => (typeof child === 'string' ? { type: 'text', text: child } : child)),
  );
}
