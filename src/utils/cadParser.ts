export type CadEntityType = 'line' | 'circle' | 'rect' | 'polyline' | 'arc' | 'hatch' | 'dim';

export interface CadEntity {
  id: string;
  type: CadEntityType;
  layer: string;
  x1: number;
  y1: number;
  x2?: number;
  y2?: number;
  radius?: number;
  points?: { x: number; y: number }[];
  label?: string;
}

export type CadCommandResult =
  | { kind: 'add'; entity: CadEntity; message: string }
  | { kind: 'toggle'; target: 'grid' | 'snap' | 'ortho' | 'polar' | 'osnap'; message: string }
  | { kind: 'modify'; action: 'offset' | 'trim' | 'fillet' | 'array'; message: string; entity?: CadEntity }
  | { kind: 'clear'; message: string }
  | { kind: 'info'; message: string }
  | { kind: 'error'; message: string };

function parsePoint(raw: string): { x: number; y: number } | null {
  const parts = raw.split(',').map((s) => parseFloat(s.trim()));
  if (parts.length !== 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) {
    return null;
  }
  return { x: parts[0], y: parts[1] };
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

export function parseCadCommand(
  input: string,
  activeLayer: string,
  existingCount: number,
  lastEntity?: CadEntity,
): CadCommandResult {
  const trimmed = input.trim();
  if (!trimmed) return { kind: 'info', message: '' };

  const tokens = trimmed.split(/\s+/);
  const cmd = tokens[0].toUpperCase();

  if (cmd === 'HELP') {
    return {
      kind: 'info',
      message:
        'Commands: LINE | PLINE | ARC | CIRCLE | RECT | HATCH | DIM | OFFSET [dist] | FILLET [r] | TRIM | BLOCK | GRID | SNAP | ORTHO | POLAR | OSNAP | LIST | CLEAR',
    };
  }

  if (cmd === 'GRID') return { kind: 'toggle', target: 'grid', message: 'GRID mode toggled.' };
  if (cmd === 'SNAP') return { kind: 'toggle', target: 'snap', message: 'SNAP mode toggled.' };
  if (cmd === 'ORTHO') return { kind: 'toggle', target: 'ortho', message: 'ORTHO mode toggled.' };
  if (cmd === 'POLAR') return { kind: 'toggle', target: 'polar', message: 'POLAR tracking (45°/90°) toggled.' };
  if (cmd === 'OSNAP') return { kind: 'toggle', target: 'osnap', message: 'OSNAP (END/MID/CEN/PERP) toggled.' };
  if (cmd === 'LIST') return { kind: 'info', message: `${existingCount} entity object(s) in current model space.` };
  if (cmd === 'CLEAR') return { kind: 'clear', message: 'Model space cleared.' };

  if (cmd === 'LINE' || cmd === 'L') {
    const p1 = tokens[1] ? parsePoint(tokens[1]) : { x: 120, y: 120 };
    const p2 = tokens[2] ? parsePoint(tokens[2]) : { x: 360, y: 120 };
    if (!p1 || !p2) return { kind: 'error', message: 'Invalid coordinates. Use: LINE x1,y1 x2,y2' };
    return {
      kind: 'add',
      entity: { id: makeId('ln'), type: 'line', layer: activeLayer, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y },
      message: `LINE added from (${p1.x},${p1.y}) to (${p2.x},${p2.y}) on ${activeLayer}.`,
    };
  }

  if (cmd === 'PLINE' || cmd === 'POLYLINE' || cmd === 'PL') {
    const pts = tokens.slice(1).map(parsePoint).filter((p): p is { x: number; y: number } => Boolean(p));
    const finalPts =
      pts.length >= 2
        ? pts
        : [
            { x: 160, y: 180 },
            { x: 310, y: 180 },
            { x: 360, y: 260 },
            { x: 160, y: 260 },
          ];
    return {
      kind: 'add',
      entity: {
        id: makeId('pl'),
        type: 'polyline',
        layer: activeLayer,
        x1: finalPts[0].x,
        y1: finalPts[0].y,
        points: finalPts,
      },
      message: `POLYLINE (${finalPts.length} vertices) created on ${activeLayer}.`,
    };
  }

  if (cmd === 'ARC' || cmd === 'A') {
    const center = tokens[1] ? parsePoint(tokens[1]) : { x: 320, y: 220 };
    const radius = tokens[2] ? parseFloat(tokens[2]) : 54;
    if (!center || !Number.isFinite(radius) || radius <= 0) {
      return { kind: 'error', message: 'Invalid arc input. Use: ARC x,y radius' };
    }
    return {
      kind: 'add',
      entity: {
        id: makeId('arc'),
        type: 'arc',
        layer: activeLayer,
        x1: center.x,
        y1: center.y,
        radius,
      },
      message: `ARC (90° sweep) added at (${center.x},${center.y}), R=${radius} on ${activeLayer}.`,
    };
  }

  if (cmd === 'CIRCLE' || cmd === 'C') {
    const center = tokens[1] ? parsePoint(tokens[1]) : { x: 340, y: 240 };
    const radius = tokens[2] ? parseFloat(tokens[2]) : 55;
    if (!center || !Number.isFinite(radius) || radius <= 0) {
      return { kind: 'error', message: 'Invalid circle input. Use: CIRCLE x,y radius' };
    }
    return {
      kind: 'add',
      entity: { id: makeId('cir'), type: 'circle', layer: activeLayer, x1: center.x, y1: center.y, radius },
      message: `CIRCLE added at (${center.x},${center.y}), R=${radius} on ${activeLayer}.`,
    };
  }

  if (cmd === 'RECT' || cmd === 'RECTANG' || cmd === 'REC') {
    const p1 = tokens[1] ? parsePoint(tokens[1]) : { x: 200, y: 140 };
    const p2 = tokens[2] ? parsePoint(tokens[2]) : { x: 380, y: 260 };
    if (!p1 || !p2) return { kind: 'error', message: 'Invalid rectangle input. Use: RECT x1,y1 x2,y2' };
    return {
      kind: 'add',
      entity: { id: makeId('rec'), type: 'rect', layer: activeLayer, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y },
      message: `RECT added (${p1.x},${p1.y}) to (${p2.x},${p2.y}) on ${activeLayer}.`,
    };
  }

  if (cmd === 'HATCH' || cmd === 'H') {
    const p1 = tokens[1] ? parsePoint(tokens[1]) : { x: 240, y: 160 };
    const p2 = tokens[2] ? parsePoint(tokens[2]) : { x: 400, y: 250 };
    if (!p1 || !p2) return { kind: 'error', message: 'Invalid hatch bounds. Use: HATCH x1,y1 x2,y2' };
    return {
      kind: 'add',
      entity: {
        id: makeId('ht'),
        type: 'hatch',
        layer: 'A-WALL',
        x1: p1.x,
        y1: p1.y,
        x2: p2.x,
        y2: p2.y,
        label: 'ANSI31',
      },
      message: `HATCH ANSI31 applied across (${p1.x},${p1.y})–(${p2.x},${p2.y}).`,
    };
  }

  if (cmd === 'DIM' || cmd === 'DIMLINEAR') {
    const p1 = tokens[1] ? parsePoint(tokens[1]) : { x: 120, y: 310 };
    const p2 = tokens[2] ? parsePoint(tokens[2]) : { x: 440, y: 310 };
    if (!p1 || !p2) return { kind: 'error', message: 'Invalid dim points. Use: DIM x1,y1 x2,y2' };
    const lenMm = Math.round(Math.hypot(p2.x - p1.x, p2.y - p1.y) * 10);
    return {
      kind: 'add',
      entity: {
        id: makeId('dm'),
        type: 'dim',
        layer: 'A-DIMS',
        x1: p1.x,
        y1: p1.y,
        x2: p2.x,
        y2: p2.y,
        label: `${lenMm.toLocaleString()} mm`,
      },
      message: `DIMLINEAR added (${lenMm.toLocaleString()} mm) on A-DIMS.`,
    };
  }

  if (cmd === 'OFFSET' || cmd === 'O') {
    const dist = tokens[1] ? parseFloat(tokens[1]) : 24;
    if (!Number.isFinite(dist) || dist === 0) {
      return { kind: 'error', message: 'Invalid offset distance. Use: OFFSET 24' };
    }
    const base = lastEntity ?? { id: 'seed', type: 'line', layer: activeLayer, x1: 140, y1: 200, x2: 420, y2: 200 };
    return {
      kind: 'modify',
      action: 'offset',
      entity: {
        id: makeId('off'),
        type: base.type,
        layer: activeLayer,
        x1: base.x1,
        y1: base.y1 - dist,
        x2: base.x2 !== undefined ? base.x2 : undefined,
        y2: base.y2 !== undefined ? base.y2 - dist : undefined,
        radius: base.radius,
      },
      message: `OFFSET applied (${dist * 10} mm perpendicular copy) on ${activeLayer}.`,
    };
  }

  if (cmd === 'TRIM' || cmd === 'TR') {
    return { kind: 'modify', action: 'trim', message: 'TRIM executed against nearest intersecting grid edge.' };
  }

  if (cmd === 'FILLET' || cmd === 'F') {
    const r = tokens[1] ? parseFloat(tokens[1]) : 15;
    return { kind: 'modify', action: 'fillet', message: `FILLET radius set to R=${Number.isFinite(r) ? r * 10 : 150} mm.` };
  }

  if (cmd === 'BLOCK' || cmd === 'B') {
    const name = tokens[1] || 'COLUMN_ Pier_300';
    return { kind: 'info', message: `BLOCK "${name}" saved to active drawing library.` };
  }

  return {
    kind: 'error',
    message: `Unknown command "${cmd}". Type HELP for available commands.`,
  };
}
