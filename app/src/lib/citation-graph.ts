/** HI-owned citation graph: direct citations from BibTeX crossrefs and co-citation clusters. */
import type { Reference } from './bibtex.ts';
import type { LibraryMeta } from './library-meta.ts';

export interface CitationNode {
  key: string;
  title: string;
  collections: string[];
}

export interface CitationEdge {
  source: string;
  target: string;
  kind: 'cites' | 'co-citation';
}

export interface CitationGraph {
  nodes: CitationNode[];
  edges: CitationEdge[];
}

/** Builds a graph of library references. Edges are direct `crossref` citations and
 * co-citation pairs inside a collection (bounded to avoid quadratic blow-up). */
export function buildCitationGraph(refs: Reference[], meta: LibraryMeta): CitationGraph {
  const keys = new Set(refs.map((ref) => ref.key));
  const nodes: CitationNode[] = refs.map((ref) => ({
    key: ref.key,
    title: ref.title,
    collections: meta.collections.filter((item) => item.keys.includes(ref.key)).map((item) => item.name),
  }));
  const edges: CitationEdge[] = [];
  const seen = new Set<string>();
  const pushEdge = (source: string, target: string, kind: CitationEdge['kind']) => {
    if (source === target || !keys.has(source) || !keys.has(target)) return;
    const id = kind === 'cites' ? `c:${source}\u0000${target}` : `k:${[source, target].sort().join('\u0000')}`;
    if (seen.has(id)) return;
    seen.add(id);
    edges.push({ source, target, kind });
  };

  for (const ref of refs) {
    if (ref.crossref && keys.has(ref.crossref)) pushEdge(ref.key, ref.crossref, 'cites');
  }

  const CO_CITATION_LIMIT = 40;
  for (const collection of meta.collections) {
    const members = collection.keys.filter((key) => keys.has(key)).slice(0, CO_CITATION_LIMIT);
    for (let i = 0; i < members.length; i += 1) {
      for (let j = i + 1; j < members.length; j += 1) {
        pushEdge(members[i], members[j], 'co-citation');
      }
    }
  }
  return { nodes, edges };
}

export interface PositionedNode extends CitationNode {
  x: number;
  y: number;
}

/** Deterministic Fruchterman-Reingold layout constrained to the given size. */
export function layoutCitationGraph(
  graph: CitationGraph,
  width: number,
  height: number,
  iterations = 60,
): PositionedNode[] {
  const count = graph.nodes.length;
  if (!count) return [];
  const padding = 28;
  const areaWidth = Math.max(1, width - padding * 2);
  const areaHeight = Math.max(1, height - padding * 2);
  const index = new Map(graph.nodes.map((node, i) => [node.key, i]));
  const positions = graph.nodes.map((_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const radius = Math.min(areaWidth, areaHeight) * 0.35;
    return { x: areaWidth / 2 + Math.cos(angle) * radius, y: areaHeight / 2 + Math.sin(angle) * radius };
  });
  if (count === 1) return graph.nodes.map((node) => ({ ...node, x: areaWidth / 2, y: areaHeight / 2 }));

  const ideal = Math.sqrt((areaWidth * areaHeight) / count) * 0.9;
  const temperature = Math.max(areaWidth, areaHeight) / 8;
  const edges = graph.edges
    .map((edge) => ({ source: index.get(edge.source), target: index.get(edge.target) }))
    .filter((edge): edge is { source: number; target: number } => edge.source !== undefined && edge.target !== undefined);

  for (let step = 0; step < iterations; step += 1) {
    const displacement = positions.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < count; i += 1) {
      for (let j = i + 1; j < count; j += 1) {
        let dx = positions[i].x - positions[j].x;
        let dy = positions[i].y - positions[j].y;
        let distance = Math.hypot(dx, dy);
        if (distance < 0.01) {
          dx = 0.01 * (i + 1);
          dy = 0.01 * (j + 1);
          distance = Math.hypot(dx, dy);
        }
        const force = (ideal * ideal) / distance;
        displacement[i].x += (dx / distance) * force;
        displacement[i].y += (dy / distance) * force;
        displacement[j].x -= (dx / distance) * force;
        displacement[j].y -= (dy / distance) * force;
      }
    }
    for (const edge of edges) {
      const dx = positions[edge.source].x - positions[edge.target].x;
      const dy = positions[edge.source].y - positions[edge.target].y;
      const distance = Math.max(0.01, Math.hypot(dx, dy));
      const force = (distance * distance) / ideal;
      const fx = (dx / distance) * force;
      const fy = (dy / distance) * force;
      displacement[edge.source].x -= fx;
      displacement[edge.source].y -= fy;
      displacement[edge.target].x += fx;
      displacement[edge.target].y += fy;
    }
    const heat = temperature * (1 - step / iterations);
    for (let i = 0; i < count; i += 1) {
      const length = Math.hypot(displacement[i].x, displacement[i].y);
      if (!length) continue;
      const limit = Math.min(length, heat);
      positions[i].x += (displacement[i].x / length) * limit;
      positions[i].y += (displacement[i].y / length) * limit;
      positions[i].x = Math.min(areaWidth - padding, Math.max(padding, positions[i].x));
      positions[i].y = Math.min(areaHeight - padding, Math.max(padding, positions[i].y));
    }
  }
  return graph.nodes.map((node, i) => ({ ...node, x: positions[i].x, y: positions[i].y }));
}
