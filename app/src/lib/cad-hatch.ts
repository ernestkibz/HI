/**
 * HI-owned hatch pattern generation: a boundary polygon is filled with
 * parallel line families clipped to the boundary (even-odd rule).
 */

export type HatchPatternName = 'SOLID' | 'ANSI31' | 'ANSI37' | 'GRID' | 'DOTS';

export const HATCH_PATTERNS: HatchPatternName[] = ['SOLID', 'ANSI31', 'ANSI37', 'GRID', 'DOTS'];

export const DEFAULT_HATCH_SCALE = 1;
export const DEFAULT_HATCH_ANGLE = 0;

const BASE_SPACING = 3.175;

interface Family {
  angle: number;
  spacing: number;
}

function families(pattern: HatchPatternName, angle: number, spacing: number): Family[] {
  if (pattern === 'ANSI31') return [{ angle: angle + 45, spacing: spacing * BASE_SPACING }];
  if (pattern === 'ANSI37') {
    return [
      { angle: angle + 45, spacing: spacing * BASE_SPACING },
      { angle: angle + 135, spacing: spacing * BASE_SPACING },
    ];
  }
  if (pattern === 'GRID') {
    return [
      { angle, spacing: spacing * BASE_SPACING },
      { angle: angle + 90, spacing: spacing * BASE_SPACING },
    ];
  }
  if (pattern === 'DOTS') return [{ angle: angle + 45, spacing: spacing * BASE_SPACING * 2 }];
  return [];
}

const rotatePoint = ([x, y]: [number, number], degrees: number): [number, number] => {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return [x * cos - y * sin, x * sin + y * cos];
};

/** Segments of one parallel family, clipped to the polygon by the even-odd rule. */
function clipFamily(points: [number, number][], angle: number, spacing: number): { from: [number, number]; to: [number, number] }[] {
  const local = points.map((point) => rotatePoint(point, -angle));
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of local) {
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  if (!Number.isFinite(minY) || spacing <= 0) return [];
  const segments: { from: [number, number]; to: [number, number] }[] = [];
  const first = Math.ceil(minY / spacing) * spacing;
  for (let level = first; level <= maxY; level += spacing) {
    const crossings: number[] = [];
    for (let index = 0; index < local.length; index += 1) {
      const [ax, ay] = local[index];
      const [bx, by] = local[(index + 1) % local.length];
      if ((ay <= level && by > level) || (by <= level && ay > level)) {
        crossings.push(ax + ((level - ay) * (bx - ax)) / (by - ay));
      }
    }
    crossings.sort((a, b) => a - b);
    for (let index = 0; index + 1 < crossings.length; index += 2) {
      const from = rotatePoint([crossings[index], level], angle);
      const to = rotatePoint([crossings[index + 1], level], angle);
      segments.push({ from, to });
    }
  }
  return segments;
}

/** Pattern fill lines for a boundary polygon. SOLID returns no lines. */
export function hatchPatternLines(
  points: [number, number][],
  pattern: HatchPatternName,
  options: { scale?: number; angle?: number } = {},
): { from: [number, number]; to: [number, number] }[] {
  if (points.length < 3 || pattern === 'SOLID') return [];
  const spacing = Math.max(0.05, options.scale ?? DEFAULT_HATCH_SCALE);
  const angle = options.angle ?? DEFAULT_HATCH_ANGLE;
  const lines: { from: [number, number]; to: [number, number] }[] = [];
  for (const family of families(pattern, angle, spacing)) {
    lines.push(...clipFamily(points, family.angle, family.spacing));
  }
  if (pattern === 'DOTS') {
    return lines.map((line) => {
      const length = Math.hypot(line.to[0] - line.from[0], line.to[1] - line.from[1]);
      const dot = Math.min(length, 0.35 * spacing);
      const ux = length ? (line.to[0] - line.from[0]) / length : 1;
      const uy = length ? (line.to[1] - line.from[1]) / length : 0;
      return {
        from: [line.from[0], line.from[1]] as [number, number],
        to: [line.from[0] + ux * dot, line.from[1] + uy * dot] as [number, number],
      };
    });
  }
  return lines;
}
