/**
 * HI-owned diagram model, renderer and interchange adapters.
 *
 * This module is deliberately independent of DOM APIs so the model, Draw.io
 * import and diagram export can be tested with Node. The editor UI renders the
 * same model as an SVG canvas and uses the same geometry helpers.
 */
import {
  attr,
  descendants,
  escapeXmlAttr,
  escapeXmlText,
  firstChild,
  parseXml,
} from './xml-lite.ts';

export const DIAGRAM_VERSION = 1 as const;

export type DiagramNodeKind =
  | 'rectangle'
  | 'rounded'
  | 'ellipse'
  | 'diamond'
  | 'triangle'
  | 'parallelogram'
  | 'cylinder'
  | 'cloud'
  | 'document'
  | 'manual-input'
  | 'terminator'
  | 'gateway'
  | 'task'
  | 'class'
  | 'actor'
  | 'server'
  | 'router'
  | 'workstation'
  | 'note'
  | 'text';

export type DiagramRouting = 'straight' | 'orthogonal' | 'curved';
export type DiagramArrow = 'none' | 'open' | 'filled' | 'diamond' | 'circle';

export interface DiagramNode {
  id: string;
  kind: DiagramNodeKind;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  stroke: string;
  textColor: string;
  fontSize: number;
}

export interface DiagramEdge {
  id: string;
  from: string;
  to: string;
  label: string;
  routing: DiagramRouting;
  startArrow: DiagramArrow;
  endArrow: DiagramArrow;
  waypoints: { x: number; y: number }[];
}

export interface DiagramPage {
  id: string;
  name: string;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
}

export interface DiagramDocument {
  version: typeof DIAGRAM_VERSION;
  title: string;
  pages: DiagramPage[];
  activePage: number;
}

export interface DiagramPoint {
  x: number;
  y: number;
}

export interface DiagramShapeOption {
  id: string;
  name: string;
  kind: DiagramNodeKind;
  category: string;
}

export const DIAGRAM_SHAPES: DiagramShapeOption[] = [
  { id: 'process', name: 'Process', kind: 'rectangle', category: 'Flowchart' },
  { id: 'decision', name: 'Decision', kind: 'diamond', category: 'Flowchart' },
  { id: 'terminator', name: 'Start / end', kind: 'terminator', category: 'Flowchart' },
  { id: 'data', name: 'Data', kind: 'parallelogram', category: 'Flowchart' },
  { id: 'document', name: 'Document', kind: 'document', category: 'Flowchart' },
  { id: 'manual-input', name: 'Manual input', kind: 'manual-input', category: 'Flowchart' },
  { id: 'database', name: 'Database', kind: 'cylinder', category: 'Flowchart' },
  { id: 'gateway', name: 'Gateway', kind: 'gateway', category: 'BPMN' },
  { id: 'task', name: 'Task', kind: 'task', category: 'BPMN' },
  { id: 'class', name: 'Class', kind: 'class', category: 'UML' },
  { id: 'actor', name: 'Actor', kind: 'actor', category: 'UML' },
  { id: 'use-case', name: 'Use case', kind: 'ellipse', category: 'UML' },
  { id: 'server', name: 'Server', kind: 'server', category: 'Network' },
  { id: 'router', name: 'Router', kind: 'router', category: 'Network' },
  { id: 'workstation', name: 'Workstation', kind: 'workstation', category: 'Network' },
  { id: 'cloud', name: 'Cloud', kind: 'cloud', category: 'Network' },
  { id: 'rectangle', name: 'Rectangle', kind: 'rectangle', category: 'Basic' },
  { id: 'rounded', name: 'Rounded', kind: 'rounded', category: 'Basic' },
  { id: 'ellipse', name: 'Ellipse', kind: 'ellipse', category: 'Basic' },
  { id: 'triangle', name: 'Triangle', kind: 'triangle', category: 'Basic' },
  { id: 'note', name: 'Note', kind: 'note', category: 'Basic' },
  { id: 'text', name: 'Text', kind: 'text', category: 'Basic' },
];

const NODE_KINDS = new Set<DiagramNodeKind>(DIAGRAM_SHAPES.map((shape) => shape.kind));
NODE_KINDS.add('rectangle');

const MAX_PAGES = 50;
const MAX_NODES = 2000;
const MAX_EDGES = 4000;
const HEX = /^#[0-9a-fA-F]{6}$/;

const DEFAULT_FILL = '#e8f1ff';
const DEFAULT_STROKE = '#2c5d91';
const DEFAULT_TEXT = '#17324d';
const DEFAULT_FONT_SIZE = 14;

let idSequence = 0;

export function diagramId(prefix: string): string {
  idSequence += 1;
  return `${prefix}-${Date.now().toString(36)}-${idSequence.toString(36)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function colour(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX.test(value) ? value : fallback;
}

export function defaultNodeSize(kind: DiagramNodeKind): { width: number; height: number } {
  switch (kind) {
    case 'gateway':
      return { width: 96, height: 96 };
    case 'terminator':
      return { width: 148, height: 56 };
    case 'task':
      return { width: 150, height: 72 };
    case 'class':
      return { width: 168, height: 104 };
    case 'actor':
      return { width: 84, height: 118 };
    case 'cylinder':
      return { width: 132, height: 102 };
    case 'cloud':
      return { width: 164, height: 106 };
    case 'server':
    case 'router':
    case 'workstation':
      return { width: 132, height: 96 };
    case 'note':
      return { width: 160, height: 96 };
    case 'text':
      return { width: 160, height: 54 };
    case 'triangle':
    case 'parallelogram':
    case 'document':
    case 'manual-input':
      return { width: 156, height: 92 };
    default:
      return { width: 152, height: 84 };
  }
}

function styleForKind(kind: DiagramNodeKind): { fill: string; stroke: string } {
  switch (kind) {
    case 'gateway':
      return { fill: '#fff4d6', stroke: '#b47815' };
    case 'terminator':
      return { fill: '#e4f7ea', stroke: '#2f7c4d' };
    case 'task':
      return { fill: '#e9f6f8', stroke: '#287485' };
    case 'class':
      return { fill: '#f3eefc', stroke: '#6d4ca8' };
    case 'actor':
      return { fill: 'none', stroke: '#3a4b65' };
    case 'note':
      return { fill: '#fffbea', stroke: '#a68a37' };
    case 'text':
      return { fill: 'none', stroke: 'none' };
    case 'cylinder':
      return { fill: '#e8f1ff', stroke: '#2c5d91' };
    case 'server':
    case 'router':
    case 'workstation':
      return { fill: '#eef3f8', stroke: '#445a73' };
    default:
      return { fill: DEFAULT_FILL, stroke: DEFAULT_STROKE };
  }
}

export function createNode(
  kind: DiagramNodeKind,
  x: number,
  y: number,
  label: string,
): DiagramNode {
  const size = defaultNodeSize(kind);
  const style = styleForKind(kind);
  return {
    id: diagramId('shape'),
    kind,
    label,
    x: Math.round(x),
    y: Math.round(y),
    width: size.width,
    height: size.height,
    fill: style.fill,
    stroke: style.stroke,
    textColor: DEFAULT_TEXT,
    fontSize: DEFAULT_FONT_SIZE,
  };
}

export function createEdge(from: string, to: string, label = ''): DiagramEdge {
  return {
    id: diagramId('edge'),
    from,
    to,
    label,
    routing: 'orthogonal',
    startArrow: 'none',
    endArrow: 'filled',
    waypoints: [],
  };
}

export function createPage(name = 'Page 1'): DiagramPage {
  return { id: diagramId('page'), name, nodes: [], edges: [] };
}

export function createDiagramDocument(title = 'Untitled diagram'): DiagramDocument {
  return {
    version: DIAGRAM_VERSION,
    title,
    pages: [createPage('Page 1')],
    activePage: 0,
  };
}

function normaliseNode(raw: unknown, index: number, usedIds: Set<string>): DiagramNode | null {
  if (!isRecord(raw)) return null;
  const requested = text(raw.id).trim() || diagramId('shape');
  let id = requested;
  let suffix = 1;
  while (usedIds.has(id)) {
    id = `${requested}-${suffix}`;
    suffix += 1;
  }
  usedIds.add(id);
  const rawKind = text(raw.kind, 'rectangle') as DiagramNodeKind;
  const kind = NODE_KINDS.has(rawKind) ? rawKind : 'rectangle';
  const size = defaultNodeSize(kind);
  return {
    id,
    kind,
    label: text(raw.label).slice(0, 4000),
    x: Math.round(numberValue(raw.x, 40 + (index % 5) * 180)),
    y: Math.round(numberValue(raw.y, 40 + Math.floor(index / 5) * 130)),
    width: clamp(Math.round(numberValue(raw.width, size.width)), 16, 5000),
    height: clamp(Math.round(numberValue(raw.height, size.height)), 16, 5000),
    fill: colour(raw.fill, styleForKind(kind).fill),
    stroke: colour(raw.stroke, styleForKind(kind).stroke),
    textColor: colour(raw.textColor, DEFAULT_TEXT),
    fontSize: clamp(Math.round(numberValue(raw.fontSize, DEFAULT_FONT_SIZE)), 8, 96),
  };
}

function normaliseArrow(value: unknown, fallback: DiagramArrow): DiagramArrow {
  return value === 'none' || value === 'open' || value === 'filled' || value === 'diamond' || value === 'circle'
    ? value
    : fallback;
}

function normalisePage(raw: unknown, index: number): DiagramPage {
  const fallback = createPage(`Page ${index + 1}`);
  if (!isRecord(raw)) {
    return { ...fallback, id: diagramId('page') };
  }
  const nodes: DiagramNode[] = [];
  const nodeIds = new Set<string>();
  if (Array.isArray(raw.nodes)) {
    for (const value of raw.nodes.slice(0, MAX_NODES)) {
      const node = normaliseNode(value, nodes.length, nodeIds);
      if (node) nodes.push(node);
    }
  }
  const edges: DiagramEdge[] = [];
  const edgeIds = new Set<string>();
  if (Array.isArray(raw.edges)) {
    for (const value of raw.edges.slice(0, MAX_EDGES)) {
      if (!isRecord(value)) continue;
      const from = text(value.from);
      const to = text(value.to);
      if (!nodeIds.has(from) || !nodeIds.has(to)) continue;
      let id = text(value.id).trim() || diagramId('edge');
      let suffix = 1;
      while (edgeIds.has(id)) {
        id = `${text(value.id).trim() || 'edge'}-${suffix}`;
        suffix += 1;
      }
      edgeIds.add(id);
      const waypoints: DiagramPoint[] = Array.isArray(value.waypoints)
        ? value.waypoints
            .filter(isRecord)
            .slice(0, 100)
            .map((point) => ({
              x: numberValue(point.x, 0),
              y: numberValue(point.y, 0),
            }))
        : [];
      edges.push({
        id,
        from,
        to,
        label: text(value.label).slice(0, 2000),
        routing:
          value.routing === 'straight' || value.routing === 'curved' || value.routing === 'orthogonal'
            ? value.routing
            : 'orthogonal',
        startArrow: normaliseArrow(value.startArrow, 'none'),
        endArrow: normaliseArrow(value.endArrow, 'filled'),
        waypoints,
      });
    }
  }
  const requestedId = text(raw.id).trim();
  const pageId = requestedId || fallback.id;
  return {
    id: pageId,
    name: text(raw.name, fallback.name).slice(0, 200) || fallback.name,
    nodes,
    edges,
  };
}

/** Validate an unknown value as a diagram document and fill missing defaults. */
export function normaliseDiagram(raw: unknown): DiagramDocument {
  if (!isRecord(raw)) {
    throw new Error('This is not a HI diagram document.');
  }
  if (!Array.isArray(raw.pages)) {
    if (Array.isArray(raw.nodes) || Array.isArray(raw.edges)) {
      return normaliseDiagram({
        version: DIAGRAM_VERSION,
        title: text(raw.title, 'Untitled diagram'),
        pages: [{ name: 'Page 1', nodes: raw.nodes, edges: raw.edges }],
        activePage: 0,
      });
    }
    throw new Error('A HI diagram needs at least one page.');
  }
  const pages = raw.pages
    .slice(0, MAX_PAGES)
    .map((page, index) => normalisePage(page, index));
  if (pages.length === 0) {
    pages.push({ ...createPage('Page 1'), id: diagramId('page') });
  }
  const rawActive = numberValue(raw.activePage, 0);
  return {
    version: DIAGRAM_VERSION,
    title: text(raw.title, 'Untitled diagram').slice(0, 300) || 'Untitled diagram',
    pages,
    activePage: clamp(Math.floor(rawActive), 0, pages.length - 1),
  };
}

export function parseDiagramJson(source: string): DiagramDocument {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new Error('The diagram file is not valid JSON.');
  }
  return normaliseDiagram(parsed);
}

export function serializeDiagram(document: DiagramDocument): string {
  return JSON.stringify(normaliseDiagram(document), null, 2);
}

export function pageAt(document: DiagramDocument, index: number): DiagramPage {
  return document.pages[clamp(index, 0, document.pages.length - 1)];
}

export function cloneDiagram(document: DiagramDocument): DiagramDocument {
  return JSON.parse(JSON.stringify(document)) as DiagramDocument;
}

export function removeNode(page: DiagramPage, nodeId: string): DiagramPage {
  return {
    ...page,
    nodes: page.nodes.filter((node) => node.id !== nodeId),
    edges: page.edges.filter((edge) => edge.from !== nodeId && edge.to !== nodeId),
  };
}

export function removeEdge(page: DiagramPage, edgeId: string): DiagramPage {
  return { ...page, edges: page.edges.filter((edge) => edge.id !== edgeId) };
}

function nodeCenter(node: DiagramNode): DiagramPoint {
  return { x: node.x + node.width / 2, y: node.y + node.height / 2 };
}

type Side = 'left' | 'right' | 'top' | 'bottom';

function anchorFor(node: DiagramNode, toward: DiagramNode): { point: DiagramPoint; side: Side } {
  const from = nodeCenter(node);
  const to = nodeCenter(toward);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { point: { x: node.x + node.width, y: from.y }, side: 'right' }
      : { point: { x: node.x, y: from.y }, side: 'left' };
  }
  return dy >= 0
    ? { point: { x: from.x, y: node.y + node.height }, side: 'bottom' }
    : { point: { x: from.x, y: node.y }, side: 'top' };
}

function normalFor(side: Side): DiagramPoint {
  if (side === 'left') return { x: -1, y: 0 };
  if (side === 'right') return { x: 1, y: 0 };
  if (side === 'top') return { x: 0, y: -1 };
  return { x: 0, y: 1 };
}

function dedupePoints(points: DiagramPoint[]): DiagramPoint[] {
  const result: DiagramPoint[] = [];
  for (const point of points) {
    const last = result[result.length - 1];
    if (!last || Math.abs(last.x - point.x) > 0.01 || Math.abs(last.y - point.y) > 0.01) {
      result.push(point);
    }
  }
  return result;
}

function polylinePath(points: DiagramPoint[]): string {
  if (points.length === 0) return '';
  return `M ${points.map((point) => `${point.x} ${point.y}`).join(' L ')}`;
}

function pointAlongPolyline(points: DiagramPoint[]): DiagramPoint {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  const lengths: number[] = [];
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    const dx = points[index].x - points[index - 1].x;
    const dy = points[index].y - points[index - 1].y;
    const length = Math.hypot(dx, dy);
    lengths.push(length);
    total += length;
  }
  let target = total / 2;
  for (let index = 0; index < lengths.length; index += 1) {
    if (target <= lengths[index] || index === lengths.length - 1) {
      const from = points[index];
      const to = points[index + 1];
      const ratio = lengths[index] === 0 ? 0.5 : clamp(target / lengths[index], 0, 1);
      return { x: from.x + (to.x - from.x) * ratio, y: from.y + (to.y - from.y) * ratio };
    }
    target -= lengths[index];
  }
  return points[points.length - 1];
}

export interface DiagramEdgeGeometry {
  d: string;
  points: DiagramPoint[];
  label: DiagramPoint;
}

/** Compute an edge path from current node geometry. Returns null for missing endpoints. */
export function edgeGeometry(
  edge: DiagramEdge,
  nodes: DiagramNode[],
): DiagramEdgeGeometry | null {
  const from = nodes.find((node) => node.id === edge.from);
  const to = nodes.find((node) => node.id === edge.to);
  if (!from || !to) return null;
  const startAnchor = anchorFor(from, to);
  const endAnchor = anchorFor(to, from);
  let points: DiagramPoint[] = [startAnchor.point, endAnchor.point];
  if (edge.waypoints.length > 0) {
    points = [startAnchor.point, ...edge.waypoints, endAnchor.point];
  }
  points = dedupePoints(points);
  let d: string;
  if (points.length > 2 || edge.routing === 'straight') {
    d = polylinePath([startAnchor.point, ...edge.waypoints, endAnchor.point]);
  } else if (edge.routing === 'curved') {
    const distance = Math.hypot(
      endAnchor.point.x - startAnchor.point.x,
      endAnchor.point.y - startAnchor.point.y,
    );
    const offset = Math.max(24, distance * 0.42);
    const startNormal = normalFor(startAnchor.side);
    const endNormal = normalFor(endAnchor.side);
    const c1 = {
      x: startAnchor.point.x + startNormal.x * offset,
      y: startAnchor.point.y + startNormal.y * offset,
    };
    const c2 = {
      x: endAnchor.point.x + endNormal.x * offset,
      y: endAnchor.point.y + endNormal.y * offset,
    };
    d = `M ${startAnchor.point.x} ${startAnchor.point.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${endAnchor.point.x} ${endAnchor.point.y}`;
  } else {
    const startHorizontal = startAnchor.side === 'left' || startAnchor.side === 'right';
    const endHorizontal = endAnchor.side === 'left' || endAnchor.side === 'right';
    let routed: DiagramPoint[];
    if (startHorizontal && endHorizontal) {
      const midX = (startAnchor.point.x + endAnchor.point.x) / 2;
      routed = [
        startAnchor.point,
        { x: midX, y: startAnchor.point.y },
        { x: midX, y: endAnchor.point.y },
        endAnchor.point,
      ];
    } else if (!startHorizontal && !endHorizontal) {
      const midY = (startAnchor.point.y + endAnchor.point.y) / 2;
      routed = [
        startAnchor.point,
        { x: startAnchor.point.x, y: midY },
        { x: endAnchor.point.x, y: midY },
        endAnchor.point,
      ];
    } else if (startHorizontal) {
      routed = [
        startAnchor.point,
        { x: endAnchor.point.x, y: startAnchor.point.y },
        endAnchor.point,
      ];
    } else {
      routed = [
        startAnchor.point,
        { x: startAnchor.point.x, y: endAnchor.point.y },
        endAnchor.point,
      ];
    }
    points = dedupePoints(routed);
    d = polylinePath(points);
  }
  return { d, points, label: pointAlongPolyline(points) };
}

/** SVG path for a node, in node-local coordinates. */
export function shapePath(kind: DiagramNodeKind, width: number, height: number): string {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  switch (kind) {
    case 'ellipse':
    case 'terminator':
      return `M 0 ${h / 2} A ${w / 2} ${h / 2} 0 1 0 ${w} ${h / 2} A ${w / 2} ${h / 2} 0 1 0 0 ${h / 2} Z`;
    case 'diamond':
    case 'gateway':
      return `M ${w / 2} 0 L ${w} ${h / 2} L ${w / 2} ${h} L 0 ${h / 2} Z`;
    case 'triangle':
      return `M ${w / 2} 0 L ${w} ${h} L 0 ${h} Z`;
    case 'parallelogram':
      return `M ${w * 0.2} 0 L ${w} 0 L ${w * 0.8} ${h} L 0 ${h} Z`;
    case 'cylinder':
      return `M 0 14 C 0 6 0 0 12 0 L ${w - 12} 0 C ${w} 0 ${w} 6 ${w} 14 L ${w} ${h - 14} C ${w} ${h} ${w} ${h - 6} ${w - 12} ${h} L 12 ${h} C 0 ${h} 0 ${h - 6} 0 ${h - 14} Z M 0 14 C 0 24 12 28 12 28 C ${w / 2} 40 ${w - 12} 28 ${w - 12} 28 C ${w - 4} 26 ${w} 19 ${w} 14`;
    case 'cloud':
      return `M ${w * 0.18} ${h * 0.85} C ${w * 0.02} ${h * 0.85} 0 ${h * 0.55} ${w * 0.16} ${h * 0.45} C ${w * 0.15} ${h * 0.18} ${w * 0.46} ${h * 0.02} ${w * 0.58} ${h * 0.24} C ${w * 0.76} ${h * 0.08} ${w * 0.98} ${h * 0.2} ${w * 0.9} ${h * 0.45} C ${w} ${h * 0.52} ${w * 0.98} ${h * 0.85} ${w * 0.8} ${h * 0.85} Z`;
    case 'document': {
      const wave = h * 0.16;
      return `M 0 0 L ${w} 0 L ${w} ${h - wave} C ${w * 0.75} ${h + wave * 0.5} ${w * 0.25} ${h - wave * 1.5} 0 ${h - wave} Z`;
    }
    case 'manual-input':
      return `M ${w * 0.2} 0 L ${w} 0 L ${w * 0.8} ${h} L 0 ${h} Z`;
    case 'rounded':
    case 'task': {
      const r = Math.min(18, w * 0.18, h * 0.3);
      return `M ${r} 0 L ${w - r} 0 Q ${w} 0 ${w} ${r} L ${w} ${h - r} Q ${w} ${h} ${w - r} ${h} L ${r} ${h} Q 0 ${h} 0 ${h - r} L 0 ${r} Q 0 0 ${r} 0 Z`;
    }
    case 'class':
      return `M 0 0 L ${w} 0 L ${w} ${h} L 0 ${h} Z M 0 30 L ${w} 30`;
    case 'actor': {
      const cx = w / 2;
      const headR = Math.min(12, w * 0.18, h * 0.14);
      return `M ${cx - headR} ${headR + 4} A ${headR} ${headR} 0 1 1 ${cx + headR} ${headR + 4} A ${headR} ${headR} 0 1 1 ${cx - headR} ${headR + 4} Z M ${cx} ${headR * 2 + 4} L ${cx} ${h * 0.62} M ${cx} ${h * 0.3} L ${cx - w * 0.25} ${h * 0.42} M ${cx} ${h * 0.3} L ${cx + w * 0.25} ${h * 0.42} M ${cx} ${h * 0.62} L ${cx - w * 0.24} ${h * 0.9} M ${cx} ${h * 0.62} L ${cx + w * 0.24} ${h * 0.9}`;
    }
    case 'server':
      return `M 0 0 L ${w} 0 L ${w} ${h} L 0 ${h} Z M 0 ${h / 3} L ${w} ${h / 3} M 0 ${(h * 2) / 3} L ${w} ${(h * 2) / 3} M ${w * 0.12} ${h / 6} L ${w * 0.28} ${h / 6} M ${w * 0.12} ${h / 2} L ${w * 0.28} ${h / 2} M ${w * 0.12} ${(h * 5) / 6} L ${w * 0.28} ${(h * 5) / 6}`;
    case 'router':
      return `M 0 ${h * 0.25} L ${w} ${h * 0.25} L ${w} ${h * 0.85} L 0 ${h * 0.85} Z M ${w * 0.35} ${h * 0.25} L ${w * 0.25} 0 M ${w * 0.65} ${h * 0.25} L ${w * 0.75} 0 M ${w * 0.15} ${h * 0.45} L ${w * 0.3} ${h * 0.45} M ${w * 0.6} ${h * 0.45} L ${w * 0.85} ${h * 0.45}`;
    case 'workstation':
      return `M ${w * 0.08} 0 L ${w * 0.92} 0 L ${w * 0.92} ${h * 0.62} L ${w * 0.08} ${h * 0.62} Z M ${w * 0.5} ${h * 0.62} L ${w * 0.5} ${h * 0.84} M ${w * 0.25} ${h * 0.9} L ${w * 0.75} ${h * 0.9}`;
    case 'note':
      return `M 0 0 L ${w - 18} 0 L ${w} 18 L ${w} ${h} L 0 ${h} Z M ${w - 18} 0 L ${w - 18} 18 L ${w} 18`;
    case 'text':
      return '';
    default:
      return `M 0 0 L ${w} 0 L ${w} ${h} L 0 ${h} Z`;
  }
}

export function nodeCentre(node: DiagramNode): DiagramPoint {
  return nodeCenter(node);
}

function textLines(label: string): string[] {
  return label.split(/\r?\n/).slice(0, 80);
}

function labelStartY(node: DiagramNode, lines: number): number {
  const lineHeight = node.fontSize * 1.25;
  if (node.kind === 'actor') {
    return node.y + node.height - 8 - (lines - 1) * lineHeight;
  }
  return node.y + node.height / 2 - ((lines - 1) * lineHeight) / 2;
}

function escaped(value: string): string {
  return escapeXmlText(value);
}

function markerId(arrow: DiagramArrow): string {
  return `hi-arrow-${arrow}`;
}

export interface DiagramBounds {
  viewX: number;
  viewY: number;
  width: number;
  height: number;
}

/** Pixel bounds used by both the SVG exporter and the canvas viewport. */
export function diagramPageBounds(
  document: DiagramDocument,
  pageIndex = document.activePage,
  includeWorkspace = false,
): DiagramBounds {
  const page = pageAt(document, pageIndex);
  let minX = 0;
  let minY = 0;
  let maxX = 640;
  let maxY = 480;
  if (page.nodes.length > 0) {
    minX = Math.min(...page.nodes.map((node) => node.x));
    minY = Math.min(...page.nodes.map((node) => node.y));
    maxX = Math.max(...page.nodes.map((node) => node.x + node.width));
    maxY = Math.max(...page.nodes.map((node) => node.y + node.height));
  }
  const margin = includeWorkspace ? 80 : 32;
  const workspaceWidth = includeWorkspace ? 1200 : 0;
  const workspaceHeight = includeWorkspace ? 800 : 0;
  const viewX = minX - margin;
  const viewY = minY - margin;
  const width = Math.max(includeWorkspace ? 900 : 320, maxX - minX + margin * 2 + workspaceWidth);
  const height = Math.max(includeWorkspace ? 640 : 240, maxY - minY + margin * 2 + workspaceHeight);
  return { viewX, viewY, width, height };
}

/** Render one page as a standalone SVG. Multi-page export uses the selected page. */
export function exportDiagramSvg(document: DiagramDocument, pageIndex = document.activePage): string {
  const page = pageAt(document, pageIndex);
  const { viewX, viewY, width, height } = diagramPageBounds(document, pageIndex);
  const marker = (label: string, body: string) =>
    `<marker id="${label}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse" markerUnits="strokeWidth">${body}</marker>`;
  const markers = [
    marker(markerId('open'), '<path d="M 1 1 L 9 5 L 1 9" fill="none" stroke="#334155" stroke-width="1.5"/>'),
    marker(markerId('filled'), '<path d="M 0 0 L 10 5 L 0 10 Z" fill="#334155"/>'),
    marker(markerId('diamond'), '<path d="M 0 5 L 5 0 L 10 5 L 5 10 Z" fill="#334155"/>'),
    marker(markerId('circle'), '<circle cx="5" cy="5" r="4" fill="#334155"/>'),
  ].join('');
  const edges = page.edges
    .map((edge) => {
      const geometry = edgeGeometry(edge, page.nodes);
      if (!geometry) return '';
      const startMarker = edge.startArrow === 'none' ? '' : ` marker-start="url(#${markerId(edge.startArrow)})"`;
      const endMarker = edge.endArrow === 'none' ? '' : ` marker-end="url(#${markerId(edge.endArrow)})"`;
      const label = edge.label
        ? `<text x="${geometry.label.x}" y="${geometry.label.y - 6}" text-anchor="middle" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="12" fill="#475569">${escaped(edge.label)}</text>`
        : '';
      return `<g data-edge-id="${escapeXmlAttr(edge.id)}"><path d="${geometry.d}" fill="none" stroke="#64748b" stroke-width="2" stroke-linejoin="round"${startMarker}${endMarker}/>${label}</g>`;
    })
    .join('');
  const nodes = page.nodes
    .map((node) => {
      const lines = textLines(node.label);
      const lineHeight = node.fontSize * 1.25;
      const firstY = labelStartY(node, lines.length);
      const body =
        node.kind === 'text'
          ? ''
          : `<path d="${shapePath(node.kind, node.width, node.height)}" fill="${node.fill}" stroke="${node.stroke}" stroke-width="2" stroke-linejoin="round"/>`;
      const label = lines
        .map(
          (line, index) =>
            `<text x="${node.width / 2}" y="${firstY - node.y + index * lineHeight}" text-anchor="middle" dominant-baseline="middle" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="${node.fontSize}" fill="${node.textColor}">${escaped(line)}</text>`,
        )
        .join('');
      return `<g data-node-id="${escapeXmlAttr(node.id)}" transform="translate(${node.x} ${node.y})">${body}${label}</g>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewX} ${viewY} ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXmlAttr(document.title)}"><defs>${markers}</defs><rect x="${viewX}" y="${viewY}" width="${width}" height="${height}" fill="#ffffff"/>${edges}${nodes}</svg>`;
}

function cleanLabel(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

function drawioKind(style: string): DiagramNodeKind {
  if (style.includes('shape=cloud')) return 'cloud';
  if (style.includes('shape=cylinder') || style.includes('datastore')) return 'cylinder';
  if (style.includes('shape=document')) return 'document';
  if (style.includes('shape=parallelogram')) return 'parallelogram';
  if (style.includes('shape=triangle')) return 'triangle';
  if (style.includes('shape=hexagon')) return 'rounded';
  if (style.includes('shape=actor')) return 'actor';
  if (style.includes('shape=component')) return 'server';
  if (style.includes('shape=umlLifeline')) return 'rectangle';
  if (style.includes('ellipse')) return 'ellipse';
  if (style.includes('rhombus')) return 'diamond';
  if (style.includes('rounded=1')) return 'rounded';
  if (style.includes('text') && !style.includes('shape=')) return 'text';
  return 'rectangle';
}

function drawioArrow(value: string | undefined, fallback: DiagramArrow): DiagramArrow {
  if (!value) return fallback;
  if (value === 'none') return 'none';
  if (value === 'open' || value === 'openThin') return 'open';
  if (value === 'oval' || value === 'circle') return 'circle';
  if (value === 'diamond' || value === 'diamondThin') return 'diamond';
  if (value === 'block' || value === 'classic' || value === 'blockThin') return 'filled';
  return fallback;
}

/** Import a mxGraph/draw.io XML document into the HI diagram model. */
export function importDrawioXml(source: string): DiagramDocument {
  const root = parseXml(source);
  const cells = descendants(root, 'mxCell');
  const nodes: DiagramNode[] = [];
  const idMap = new Map<string, string>();
  for (const cell of cells) {
    if (attr(cell, 'vertex') !== '1') continue;
    const sourceId = attr(cell, 'id');
    if (!sourceId) continue;
    const geometry = firstChild(cell, 'mxGeometry');
    const style = attr(cell, 'style') || '';
    const kind = drawioKind(style);
    const size = defaultNodeSize(kind);
    const width = Math.max(16, Number(attr(geometry, 'width')) || size.width);
    const height = Math.max(16, Number(attr(geometry, 'height')) || size.height);
    const fillMatch = style.match(/(?:^|;)fillColor=([^;]+)/);
    const strokeMatch = style.match(/(?:^|;)strokeColor=([^;]+)/);
    const textMatch = style.match(/(?:^|;)fontColor=([^;]+)/);
    const label = cleanLabel(attr(cell, 'value') || '');
    const node = createNode(kind, Number(attr(geometry, 'x')) || 0, Number(attr(geometry, 'y')) || 0, label || kind);
    node.id = diagramId('shape');
    node.width = Math.round(width);
    node.height = Math.round(height);
    if (fillMatch && fillMatch[1] !== 'none') node.fill = colour(fillMatch[1], node.fill);
    if (strokeMatch && strokeMatch[1] !== 'none') node.stroke = colour(strokeMatch[1], node.stroke);
    if (textMatch) node.textColor = colour(textMatch[1], node.textColor);
    nodes.push(node);
    idMap.set(sourceId, node.id);
    if (nodes.length >= MAX_NODES) break;
  }
  const edges: DiagramEdge[] = [];
  for (const cell of cells) {
    if (attr(cell, 'edge') !== '1') continue;
    const fromId = attr(cell, 'source');
    const toId = attr(cell, 'target');
    if (!fromId || !toId) continue;
    const from = idMap.get(fromId);
    const to = idMap.get(toId);
    if (!from || !to) continue;
    const style = attr(cell, 'style') || '';
    const edge = createEdge(from, to, cleanLabel(attr(cell, 'value') || ''));
    edge.routing = style.includes('edgeStyle=orthogonalEdgeStyle')
      ? 'orthogonal'
      : style.includes('curved=1')
        ? 'curved'
        : 'straight';
    edge.startArrow = drawioArrow(style.match(/(?:^|;)startArrow=([^;]+)/)?.[1], 'none');
    edge.endArrow = drawioArrow(style.match(/(?:^|;)endArrow=([^;]+)/)?.[1], 'filled');
    edges.push(edge);
    if (edges.length >= MAX_EDGES) break;
  }
  return {
    version: DIAGRAM_VERSION,
    title: 'Imported draw.io diagram',
    pages: [{ id: diagramId('page'), name: 'Imported', nodes, edges }],
    activePage: 0,
  };
}

interface ParsedMermaidNode {
  id: string;
  label: string;
  kind: DiagramNodeKind;
}

function parseMermaidNodeToken(token: string): ParsedMermaidNode {
  const value = token.trim().replace(/\s+/g, ' ');
  const idMatch = value.match(/^([A-Za-z0-9_.:-]+)/);
  const id = idMatch?.[1] || value.replace(/[^A-Za-z0-9_.:-]/g, '') || 'node';
  let rest = value.slice(id.length).trim();
  rest = rest.replace(/:::.*$/, '').trim();
  const shapeOpeners: [string, string, DiagramNodeKind][] = [
    ['[[', ']]', 'task'],
    ['((', '))', 'ellipse'],
    ['[/', '/]', 'parallelogram'],
    ['[\\', '\\]', 'parallelogram'],
    ['[', ']', 'rectangle'],
    ['(', ')', 'rounded'],
    ['{', '}', 'diamond'],
    ['>', ']', 'parallelogram'],
  ];
  for (const [open, close, kind] of shapeOpeners) {
    if (rest.startsWith(open) && rest.endsWith(close)) {
      const label = rest.slice(open.length, rest.length - close.length).replace(/^["']|["']$/g, '');
      return { id, label: label || id, kind };
    }
  }
  return { id, label: value || id, kind: 'rectangle' };
}

const MERMAID_ARROW = /(--+>|==+>|-\.+->|-\.->)/;

/**
 * Parse the flowchart subset of Mermaid: nodes, labels and directed edges
 * (`flowchart TD/LR`, `A[Label] --> B{Decision}`, `-->|Yes|`).
 */
export function importMermaidFlowchart(source: string, title = 'Imported Mermaid diagram'): DiagramDocument {
  const lines = source.replace(/\r/g, '').split('\n');
  const order: string[] = [];
  const nodeMap = new Map<string, ParsedMermaidNode>();
  const edgeList: { from: string; to: string; label: string }[] = [];
  const ensureNode = (parsed: ParsedMermaidNode): ParsedMermaidNode => {
    if (!nodeMap.has(parsed.id)) {
      nodeMap.set(parsed.id, parsed);
      order.push(parsed.id);
    }
    return nodeMap.get(parsed.id) as ParsedMermaidNode;
  };
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('%%') || /^(flowchart|graph)\b/i.test(line)) continue;
    if (order.length >= 500) break;
    // Remove common Mermaid decorations that are outside this subset.
    const clean = line.replace(/;.*$/, '').trim();
    if (!MERMAID_ARROW.test(clean)) {
      if (/^[A-Za-z0-9_.:-]+/.test(clean)) ensureNode(parseMermaidNodeToken(clean));
      continue;
    }
    const parts = clean.split(/\s*(--+>|==+>|-\.+->|-\.->)\s*/);
    let previous: ParsedMermaidNode | null = null;
    for (let index = 0; index < parts.length; index += 2) {
      let nodeToken = parts[index];
      if (!nodeToken) continue;
      let edgeLabel = '';
      if (nodeToken.startsWith('|')) {
        const close = nodeToken.indexOf('|', 1);
        if (close > 0) {
          edgeLabel = nodeToken.slice(1, close).trim();
          nodeToken = nodeToken.slice(close + 1);
        }
      }
      // `A -->|label| B`: the label is at the start of the next part.
      const parsed = ensureNode(parseMermaidNodeToken(nodeToken));
      if (previous) edgeList.push({ from: previous.id, to: parsed.id, label: edgeLabel });
      previous = parsed;
    }
  }
  const nodeList: DiagramNode[] = order.map((id) => {
    const parsed = nodeMap.get(id) as ParsedMermaidNode;
    const size = defaultNodeSize(parsed.kind);
    return {
      ...createNode(parsed.kind, 0, 0, parsed.label),
      id: `mermaid-${id}`,
      width: size.width,
      height: size.height,
    };
  });
  const idMap = new Map(order.map((id, index) => [id, nodeList[index].id]));
  const level = new Map<string, number>();
  for (const id of order) level.set(id, 0);
  for (let iteration = 0; iteration < order.length; iteration += 1) {
    let changed = false;
    for (const edge of edgeList) {
      const source = level.get(edge.from) ?? 0;
      const target = level.get(edge.to) ?? 0;
      if (target < source + 1 && target < 16) {
        level.set(edge.to, source + 1);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const rows = new Map<number, number>();
  for (const node of nodeList) {
    const originalId = order[nodeList.indexOf(node)];
    const row = rows.get(level.get(originalId) ?? 0) ?? 0;
    node.x = 70 + (level.get(originalId) ?? 0) * 240;
    node.y = 60 + row * 140;
    rows.set(level.get(originalId) ?? 0, row + 1);
  }
  return {
    version: DIAGRAM_VERSION,
    title,
    pages: [
      {
        id: diagramId('page'),
        name: 'Imported Mermaid',
        nodes: nodeList,
        edges: edgeList.map((edge) =>
          createEdge(idMap.get(edge.from) as string, idMap.get(edge.to) as string, edge.label),
        ),
      },
    ],
    activePage: 0,
  };
}

/** Embed a rasterized SVG/PNG rendering in a single-page PDF. */
export async function createDiagramPdf(
  png: Uint8Array,
  width: number,
  height: number,
  title = 'HI diagram',
): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const image = await pdf.embedPng(png);
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const page = pdf.addPage([safeWidth, safeHeight]);
  page.drawImage(image, { x: 0, y: 0, width: safeWidth, height: safeHeight });
  pdf.setTitle(title);
  pdf.setProducer('HI Office');
  pdf.setCreator('HI diagram engine');
  return pdf.save();
}
