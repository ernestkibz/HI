/**
 * HI-owned vector model (S10 DS-9..DS-11). It stores editable Bezier nodes and
 * emits regular SVG; no third-party vector editor or rendering engine is used.
 */

export interface VectorNode {
  x: number;
  y: number;
  inX: number;
  inY: number;
  outX: number;
  outY: number;
}

export interface VectorStyle {
  fill: string;
  stroke: string;
  strokeWidth: number;
  opacity: number;
  /** Optional linear gradient over the fill, built from two colour stops. */
  gradient?: VectorGradient;
}

export interface VectorGradient {
  from: string;
  to: string;
  /** Degrees clockwise from left-to-right (0) to top-to-bottom (90). */
  angle: number;
}

export interface VectorPath extends VectorStyle {
  id: string;
  kind: 'path';
  nodes: VectorNode[];
  closed: boolean;
}

export interface VectorRect extends VectorStyle {
  id: string;
  kind: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

export interface VectorEllipse extends VectorStyle {
  id: string;
  kind: 'ellipse';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface VectorText extends VectorStyle {
  id: string;
  kind: 'text';
  x: number;
  y: number;
  text: string;
  fontSize: number;
  fontFamily: string;
  fontWeight: number;
  letterSpacing: number;
}

/** A boolean result is one object with rectangular contours (even-odd). */
export interface VectorCompound extends VectorStyle {
  id: string;
  kind: 'compound';
  rects: { x: number; y: number; width: number; height: number }[];
}

export type VectorObject = VectorPath | VectorRect | VectorEllipse | VectorText | VectorCompound;

export interface VectorDocument {
  width: number;
  height: number;
  objects: VectorObject[];
}

export type BooleanOperation = 'union' | 'difference' | 'intersection' | 'exclusion';

export const DEFAULT_VECTOR_STYLE: VectorStyle = {
  fill: '#4f8cff',
  stroke: '#1b2540',
  strokeWidth: 1,
  opacity: 1,
};

let idCounter = 0;

export function vectorId(prefix = 'object'): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

export function makeNode(x: number, y: number): VectorNode {
  return { x, y, inX: x, inY: y, outX: x, outY: y };
}

export function emptyVectorDocument(width = 800, height = 600): VectorDocument {
  return { width, height, objects: [] };
}

function isStraight(from: VectorNode, to: VectorNode): boolean {
  return (
    from.outX === from.x &&
    from.outY === from.y &&
    to.inX === to.x &&
    to.inY === to.y
  );
}

function segment(out: string[], from: VectorNode, to: VectorNode): void {
  if (isStraight(from, to)) {
    out.push(`L ${round(to.x)} ${round(to.y)}`);
  } else {
    out.push(
      `C ${round(from.outX)} ${round(from.outY)} ${round(to.inX)} ${round(to.inY)} ${round(to.x)} ${round(to.y)}`,
    );
  }
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Serialise one editable path's nodes as an SVG path `d` value. */
export function pathD(path: VectorPath): string {
  if (path.nodes.length === 0) return '';
  const out = [`M ${round(path.nodes[0].x)} ${round(path.nodes[0].y)}`];
  for (let index = 1; index < path.nodes.length; index += 1) {
    segment(out, path.nodes[index - 1], path.nodes[index]);
  }
  if (path.closed && path.nodes.length > 1) {
    const last = path.nodes[path.nodes.length - 1];
    const first = path.nodes[0];
    segment(out, last, first);
    out.push('Z');
  }
  return out.join(' ');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function styleAttrs(object: VectorStyle, extra = '', id = ''): string {
  const fillValue = object.gradient && object.fill !== 'none' ? `url(#hi-gradient-${id})` : object.fill;
  const fill = fillValue === 'none' ? 'fill="none"' : `fill="${escapeXml(fillValue)}"`;
  const stroke = object.stroke === 'none' ? 'stroke="none"' : `stroke="${escapeXml(object.stroke)}"`;
  return `${fill} ${stroke} stroke-width="${object.strokeWidth}" opacity="${object.opacity}"${extra}`;
}

/** A two-stop linear gradient definition for an object whose fill uses it. */
function gradientDef(object: VectorObject): string {
  const gradient = object.gradient;
  if (!gradient || object.fill === 'none') return '';
  const radians = (gradient.angle * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const x1 = 0.5 - 0.5 * cos;
  const y1 = 0.5 - 0.5 * sin;
  const x2 = 0.5 + 0.5 * cos;
  const y2 = 0.5 + 0.5 * sin;
  return `<defs><linearGradient id="hi-gradient-${escapeXml(object.id)}" x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}"><stop offset="0" stop-color="${escapeXml(gradient.from)}"/><stop offset="1" stop-color="${escapeXml(gradient.to)}"/></linearGradient></defs>`;
}

function compoundD(rects: VectorCompound['rects']): string {
  return rects
    .map(
      (rect) =>
        `M ${round(rect.x)} ${round(rect.y)} L ${round(rect.x + rect.width)} ${round(rect.y)} L ${round(rect.x + rect.width)} ${round(rect.y + rect.height)} L ${round(rect.x)} ${round(rect.y + rect.height)} Z`,
    )
    .join(' ');
}

/** Serialise one vector object as an SVG element. */
export function objectToSvg(object: VectorObject): string {
  const defs = gradientDef(object);
  switch (object.kind) {
    case 'rect':
      return `${defs}<rect id="${escapeXml(object.id)}" x="${object.x}" y="${object.y}" width="${object.width}" height="${object.height}" rx="${object.radius}" ${styleAttrs(object, '', object.id)}/>`;
    case 'ellipse':
      return `${defs}<ellipse id="${escapeXml(object.id)}" cx="${object.x + object.width / 2}" cy="${object.y + object.height / 2}" rx="${object.width / 2}" ry="${object.height / 2}" ${styleAttrs(object, '', object.id)}/>`;
    case 'path':
      return `${defs}<path id="${escapeXml(object.id)}" d="${pathD(object)}" ${styleAttrs(object, ` fill-rule="evenodd"`, object.id)}/>`;
    case 'compound':
      return `${defs}<path id="${escapeXml(object.id)}" d="${compoundD(object.rects)}" ${styleAttrs(object, ` fill-rule="evenodd"`, object.id)}/>`;
    case 'text': {
      const anchor = `font-family="${escapeXml(object.fontFamily)}" font-size="${object.fontSize}" font-weight="${object.fontWeight}" letter-spacing="${object.letterSpacing}"`;
      return `${defs}<text id="${escapeXml(object.id)}" x="${object.x}" y="${object.y}" ${styleAttrs(object, '', object.id)} ${anchor}>${escapeXml(object.text)}</text>`;
    }
  }
}

/** Emit a standalone SVG document that other Design consumers can read. */
export function documentToSvg(document: VectorDocument): string {
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${document.width}" height="${document.height}" viewBox="0 0 ${document.width} ${document.height}">`,
    ...document.objects.map(objectToSvg),
    '</svg>',
  ].join('\n');
}

/** Inner markup used by the in-app canvas preview. */
export function objectsToSvg(document: VectorDocument): string {
  return document.objects.map(objectToSvg).join('\n');
}

type AttrMap = Record<string, string>;

function readAttrs(source: string): AttrMap {
  const attrs: AttrMap = {};
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)="([^"]*)"/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source))) attrs[match[1]] = match[2];
  return attrs;
}

function num(value: string | undefined, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function unescapeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseStyle(attrs: AttrMap): VectorStyle {
  return {
    fill: attrs.fill ?? DEFAULT_VECTOR_STYLE.fill,
    stroke: attrs.stroke ?? DEFAULT_VECTOR_STYLE.stroke,
    strokeWidth: num(attrs['stroke-width'], DEFAULT_VECTOR_STYLE.strokeWidth),
    opacity: num(attrs.opacity, DEFAULT_VECTOR_STYLE.opacity),
  };
}

function parsePathD(d: string, style: VectorStyle, id: string): VectorPath | null {
  const tokens = d.match(/[MLCZmlcz]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g);
  if (!tokens) return null;
  const nodes: VectorNode[] = [];
  let closed = false;
  let index = 0;
  let command = '';
  while (index < tokens.length) {
    const token = tokens[index];
    if (/^[MLCZmlcz]$/.test(token)) {
      command = token.toUpperCase();
      index += 1;
      if (command === 'Z') {
        closed = true;
        continue;
      }
    }
    if (command === 'M' && index + 1 < tokens.length) {
      const x = num(tokens[index++]);
      const y = num(tokens[index++]);
      nodes.push(makeNode(x, y));
      command = 'L';
    } else if (command === 'L' && index + 1 < tokens.length) {
      const x = num(tokens[index++]);
      const y = num(tokens[index++]);
      nodes.push(makeNode(x, y));
    } else if (command === 'C' && index + 5 < tokens.length) {
      const outX = num(tokens[index++]);
      const outY = num(tokens[index++]);
      const inX = num(tokens[index++]);
      const inY = num(tokens[index++]);
      const x = num(tokens[index++]);
      const y = num(tokens[index++]);
      if (nodes.length > 0) {
        const previous = nodes[nodes.length - 1];
        previous.outX = outX;
        previous.outY = outY;
      }
      const node = makeNode(x, y);
      node.inX = inX;
      node.inY = inY;
      nodes.push(node);
    } else {
      index += 1;
    }
  }
  if (nodes.length === 0) return null;
  return { id, kind: 'path', nodes, closed, ...style };
}

/**
 * Import the SVG subset HI itself emits (rect, ellipse, path, text).
 * Unknown SVG constructs are ignored rather than executed or dereferenced.
 */
export function svgToDocument(source: string): VectorDocument {
  const svgTag = source.match(/<svg\b[^>]*>/i)?.[0] ?? '';
  const svgAttrs = readAttrs(svgTag);
  const viewBox = (svgAttrs.viewBox ?? '').split(/\s+/).map(Number);
  const width = num(svgAttrs.width, viewBox.length === 4 ? viewBox[2] : 800);
  const height = num(svgAttrs.height, viewBox.length === 4 ? viewBox[3] : 600);
  const objects: VectorObject[] = [];
  const gradients: Record<string, VectorGradient> = {};
  const gradientTags = source.match(/<linearGradient\b[^>]*>[\s\S]*?<\/linearGradient>/gi) ?? [];
  for (const tag of gradientTags) {
    const open = tag.match(/^<linearGradient\b[^>]*>/i)?.[0] ?? '';
    const gradientAttrs = readAttrs(open);
    if (!gradientAttrs.id) continue;
    const stops = (tag.match(/<stop\b[^>]*\/?>/gi) ?? [])
      .map((stop) => readAttrs(stop)['stop-color'])
      .filter((color): color is string => Boolean(color));
    if (stops.length < 2) continue;
    const dx = num(gradientAttrs.x2, 1) - num(gradientAttrs.x1, 0);
    const dy = num(gradientAttrs.y2, 0) - num(gradientAttrs.y1, 0);
    gradients[gradientAttrs.id] = {
      from: stops[0],
      to: stops[stops.length - 1],
      angle: Math.round((Math.atan2(dy, dx) * 180) / Math.PI),
    };
  }
  const elements = source.match(/<(rect|ellipse|path|text)\b[^>]*?(?:\/>|>[\s\S]*?<\/text>)/gi) ?? [];
  elements.forEach((element, index) => {
    const tagMatch = element.match(/^<([a-z]+)/i);
    const tag = tagMatch?.[1].toLowerCase() ?? '';
    const openTag = element.match(/^<[^>]*>/)?.[0] ?? element;
    const attrs = readAttrs(openTag);
    const id = attrs.id || vectorId(`import-${index}`);
    const style = parseStyle(attrs);
    const gradientRef = /^url\(#(.+?)\)$/.exec(style.fill);
    if (gradientRef && gradients[gradientRef[1]]) {
      style.gradient = gradients[gradientRef[1]];
      style.fill = gradients[gradientRef[1]].from;
    }
    if (tag === 'rect') {
      objects.push({
        id,
        kind: 'rect',
        x: num(attrs.x),
        y: num(attrs.y),
        width: num(attrs.width),
        height: num(attrs.height),
        radius: num(attrs.rx),
        ...style,
      });
    } else if (tag === 'ellipse') {
      const rx = num(attrs.rx);
      const ry = num(attrs.ry);
      objects.push({
        id,
        kind: 'ellipse',
        x: num(attrs.cx) - rx,
        y: num(attrs.cy) - ry,
        width: rx * 2,
        height: ry * 2,
        ...style,
      });
    } else if (tag === 'path') {
      const path = parsePathD(attrs.d ?? '', style, id);
      if (path) objects.push(path);
    } else if (tag === 'text') {
      const content = element.replace(/^<text\b[^>]*>/i, '').replace(/<\/text>$/i, '');
      objects.push({
        id,
        kind: 'text',
        x: num(attrs.x),
        y: num(attrs.y),
        text: unescapeXml(content),
        fontSize: num(attrs['font-size'], 24),
        fontFamily: attrs['font-family'] ?? 'sans-serif',
        fontWeight: num(attrs['font-weight'], 400),
        letterSpacing: num(attrs['letter-spacing']),
        ...style,
      });
    }
  });
  return { width, height, objects };
}

function pointAt(p0: VectorNode, p1: number[], p2: number[], p3: VectorNode, t: number) {
  const lerp = (a: number, b: number) => a + (b - a) * t;
  const a = [lerp(p0.x, p1[0]), lerp(p0.y, p1[1])];
  const b = [lerp(p1[0], p2[0]), lerp(p1[1], p2[1])];
  const c = [lerp(p2[0], p3.x), lerp(p2[1], p3.y)];
  const d = [lerp(a[0], b[0]), lerp(a[1], b[1])];
  const e = [lerp(b[0], c[0]), lerp(b[1], c[1])];
  return { a, c, d, e, f: [lerp(d[0], e[0]), lerp(d[1], e[1])] };
}

/**
 * Insert a node at parameter t on the segment leaving `segmentIndex`.
 * The curve is split with de Casteljau so its shape does not change.
 */
export function insertNode(path: VectorPath, segmentIndex: number, t = 0.5): VectorPath {
  const nodes = path.nodes.map((node) => ({ ...node }));
  if (nodes.length < 2) return path;
  const lastIndex = path.closed ? nodes.length - 1 : nodes.length - 2;
  const index = Math.max(0, Math.min(lastIndex, segmentIndex));
  const nextIndex = (index + 1) % nodes.length;
  const from = nodes[index];
  const to = nodes[nextIndex];
  const split = pointAt(from, [from.outX, from.outY], [to.inX, to.inY], to, Math.max(0.001, Math.min(0.999, t)));
  const inserted: VectorNode = {
    x: split.f[0],
    y: split.f[1],
    inX: split.d[0],
    inY: split.d[1],
    outX: split.e[0],
    outY: split.e[1],
  };
  from.outX = split.a[0];
  from.outY = split.a[1];
  to.inX = split.c[0];
  to.inY = split.c[1];
  nodes.splice(index + 1, 0, inserted);
  return { ...path, nodes };
}

export function deleteNode(path: VectorPath, index: number): VectorPath {
  if (path.nodes.length <= 1) return path;
  const nodes = path.nodes.filter((_, nodeIndex) => nodeIndex !== index).map((node) => ({ ...node }));
  return { ...path, nodes };
}

export function makeNodeCusp(path: VectorPath, index: number): VectorPath {
  return updateNode(path, index, (node) => ({ ...node, inX: node.x, inY: node.y, outX: node.x, outY: node.y }));
}

export function makeNodeSymmetric(path: VectorPath, index: number): VectorPath {
  return updateNode(path, index, (node) => ({
    ...node,
    inX: node.x * 2 - node.outX,
    inY: node.y * 2 - node.outY,
  }));
}

export function updateNode(
  path: VectorPath,
  index: number,
  change: (node: VectorNode) => VectorNode,
): VectorPath {
  if (index < 0 || index >= path.nodes.length) return path;
  return {
    ...path,
    nodes: path.nodes.map((node, nodeIndex) => (nodeIndex === index ? change({ ...node }) : { ...node })),
  };
}

export function reversePath(path: VectorPath): VectorPath {
  return {
    ...path,
    nodes: path.nodes
      .slice()
      .reverse()
      .map((node) => ({
        ...node,
        inX: node.outX,
        inY: node.outY,
        outX: node.inX,
        outY: node.inY,
      })),
  };
}

/** Bounding box of all path nodes and control handles; useful for hit-testing. */
export function vectorBounds(object: VectorObject): { x: number; y: number; width: number; height: number } {
  if (object.kind === 'rect') return { x: object.x, y: object.y, width: object.width, height: object.height };
  if (object.kind === 'ellipse') return { x: object.x, y: object.y, width: object.width, height: object.height };
  if (object.kind === 'text') {
    const width = Math.max(object.fontSize, object.text.length * object.fontSize * 0.55);
    return { x: object.x, y: object.y - object.fontSize, width, height: object.fontSize * 1.25 };
  }
  if (object.kind === 'compound') {
    const x = Math.min(...object.rects.map((rect) => rect.x), 0);
    const y = Math.min(...object.rects.map((rect) => rect.y), 0);
    const right = Math.max(...object.rects.map((rect) => rect.x + rect.width), 0);
    const bottom = Math.max(...object.rects.map((rect) => rect.y + rect.height), 0);
    return { x, y, width: right - x, height: bottom - y };
  }
  const xs = object.nodes.flatMap((node) => [node.x, node.inX, node.outX]);
  const ys = object.nodes.flatMap((node) => [node.y, node.inY, node.outY]);
  const x = Math.min(...xs, 0);
  const y = Math.min(...ys, 0);
  return { x, y, width: Math.max(...xs, 0) - x, height: Math.max(...ys, 0) - y };
}

/**
 * Boolean operations are exact for axis-aligned rectangle pairs using a grid
 * decomposition. The result is one compound object whose subpaths cover the
 * result; general curved-path booleans are not claimed here.
 */
export function booleanRectangles(
  first: VectorRect,
  second: VectorRect,
  operation: BooleanOperation,
): VectorCompound | null {
  const xs = [first.x, first.x + first.width, second.x, second.x + second.width].sort((a, b) => a - b);
  const ys = [first.y, first.y + first.height, second.y, second.y + second.height].sort((a, b) => a - b);
  const columns: boolean[][] = [];
  for (let row = 0; row < ys.length - 1; row += 1) {
    columns[row] = [];
    for (let column = 0; column < xs.length - 1; column += 1) {
      const cx = (xs[column] + xs[column + 1]) / 2;
      const cy = (ys[row] + ys[row + 1]) / 2;
      const inFirst = cx > first.x && cx < first.x + first.width && cy > first.y && cy < first.y + first.height;
      const inSecond = cx > second.x && cx < second.x + second.width && cy > second.y && cy < second.y + second.height;
      columns[row][column] =
        operation === 'union'
          ? inFirst || inSecond
          : operation === 'difference'
            ? inFirst && !inSecond
            : operation === 'intersection'
              ? inFirst && inSecond
              : inFirst !== inSecond;
    }
  }
  const rects: VectorCompound['rects'] = [];
  const visited = columns.map((row) => row.map(() => false));
  for (let row = 0; row < columns.length; row += 1) {
    for (let column = 0; column < columns[row].length; column += 1) {
      if (!columns[row][column] || visited[row][column]) continue;
      let width = 0;
      while (column + width < columns[row].length && columns[row][column + width] && !visited[row][column + width]) {
        width += 1;
      }
      let height = 1;
      while (
        row + height < columns.length &&
        columns[row + height].slice(column, column + width).every((cell) => cell) &&
        visited[row + height].slice(column, column + width).every((value) => !value)
      ) {
        height += 1;
      }
      for (let dy = 0; dy < height; dy += 1) {
        for (let dx = 0; dx < width; dx += 1) visited[row + dy][column + dx] = true;
      }
      rects.push({
        x: xs[column],
        y: ys[row],
        width: xs[column + width] - xs[column],
        height: ys[row + height] - ys[row],
      });
    }
  }
  if (rects.length === 0) return null;
  return {
    id: vectorId('boolean'),
    kind: 'compound',
    rects,
    fill: first.fill,
    stroke: first.stroke,
    strokeWidth: first.strokeWidth,
    opacity: first.opacity,
    ...(first.gradient ? { gradient: first.gradient } : {}),
  };
}
