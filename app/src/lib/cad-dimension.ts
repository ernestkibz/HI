/**
 * HI-owned CAD dimension styles: measurement formatting for decimal,
 * architectural, engineering, scientific and fractional unit formats plus
 * tolerance and alternate-unit presentation.
 */

export type DimensionUnitFormat = 'decimal' | 'architectural' | 'engineering' | 'scientific' | 'fractional';
export type DimensionTolerance = 'none' | 'symmetrical';
/** Linear/aligned lengths, radial and diameter sizes, angular sweeps and ordinate offsets. */
export type DimensionKind = 'linear' | 'aligned' | 'radius' | 'diameter' | 'angular' | 'ordinate';
export type DimensionAxis = 'x' | 'y';

export interface DimensionStyle {
  name: string;
  /** Text height in drawing units; 0 keeps the automatic proportional height. */
  textHeight: number;
  arrowSize: number;
  /** Decimal places, 0-8. */
  precision: number;
  unitFormat: DimensionUnitFormat;
  tolerance: DimensionTolerance;
  toleranceValue: number;
  alternateUnits: boolean;
  /** Multiplier from drawing units to the alternate unit (mm to inches). */
  alternateFactor: number;
  alternateSuffix: string;
}

export const DIMENSION_UNIT_FORMATS: DimensionUnitFormat[] = [
  'decimal', 'architectural', 'engineering', 'scientific', 'fractional',
];

export const DEFAULT_DIMENSION_STYLE: DimensionStyle = {
  name: 'STANDARD',
  textHeight: 0,
  arrowSize: 2.5,
  precision: 2,
  unitFormat: 'decimal',
  tolerance: 'none',
  toleranceValue: 0.1,
  alternateUnits: false,
  alternateFactor: 1 / 25.4,
  alternateSuffix: ' in',
};

export function normalizeDimensionStyle(input: Partial<DimensionStyle> & { name?: string }): DimensionStyle {
  const precision = Number.isFinite(input.precision) ? Math.round(input.precision as number) : DEFAULT_DIMENSION_STYLE.precision;
  const unitFormat = DIMENSION_UNIT_FORMATS.includes(input.unitFormat as DimensionUnitFormat)
    ? (input.unitFormat as DimensionUnitFormat)
    : DEFAULT_DIMENSION_STYLE.unitFormat;
  const tolerance = input.tolerance === 'symmetrical' ? 'symmetrical' : 'none';
  const number = (value: unknown, fallback: number) =>
    Number.isFinite(value) ? (value as number) : fallback;
  return {
    name: (input.name ?? DEFAULT_DIMENSION_STYLE.name).trim().toUpperCase() || DEFAULT_DIMENSION_STYLE.name,
    textHeight: Math.max(0, number(input.textHeight, DEFAULT_DIMENSION_STYLE.textHeight)),
    arrowSize: Math.max(0, number(input.arrowSize, DEFAULT_DIMENSION_STYLE.arrowSize)),
    precision: Math.max(0, Math.min(8, precision)),
    unitFormat,
    tolerance,
    toleranceValue: Math.max(0, number(input.toleranceValue, DEFAULT_DIMENSION_STYLE.toleranceValue)),
    alternateUnits: Boolean(input.alternateUnits),
    alternateFactor: number(input.alternateFactor, DEFAULT_DIMENSION_STYLE.alternateFactor),
    alternateSuffix: input.alternateSuffix ?? DEFAULT_DIMENSION_STYLE.alternateSuffix,
  };
}

const MM_PER_INCH = 25.4;

/** Mixed imperial fraction for a positive inch value, e.g. 12.25 -> 1'-0 1/4". */
function architectural(inches: number, denominator: number): string {
  const sign = inches < 0 ? '-' : '';
  const absolute = Math.abs(inches);
  const feet = Math.floor(absolute / 12);
  const remainder = absolute - feet * 12;
  const whole = Math.floor(remainder + 1e-9);
  let numerator = Math.round((remainder - whole) * denominator);
  let reduced = denominator;
  if (numerator === denominator) numerator = 0;
  while (numerator > 0 && numerator % 2 === 0 && reduced % 2 === 0) {
    numerator /= 2;
    reduced /= 2;
  }
  let text = `${sign}${feet}'-${whole}`;
  if (numerator > 0) text += ` ${numerator}/${reduced}`;
  return text + '"';
}

/** Engineering format: feet and decimal inches, e.g. 12.25 -> 1'-0.25". */
function engineering(inches: number, precision: number): string {
  const sign = inches < 0 ? '-' : '';
  const absolute = Math.abs(inches);
  const feet = Math.floor(absolute / 12);
  const remainder = absolute - feet * 12;
  return `${sign}${feet}'-${remainder.toFixed(precision)}"`;
}

/** Plain inches as a mixed fraction, e.g. 12.5 -> 12 1/2". */
function fractionalInches(inches: number, denominator: number): string {
  const sign = inches < 0 ? '-' : '';
  const absolute = Math.abs(inches);
  const whole = Math.floor(absolute + 1e-9);
  let numerator = Math.round((absolute - whole) * denominator);
  let reduced = denominator;
  if (numerator === reduced) return `${sign}${whole + 1}"`;
  while (numerator > 0 && numerator % 2 === 0 && reduced % 2 === 0) {
    numerator /= 2;
    reduced /= 2;
  }
  return `${sign}${whole}${numerator > 0 ? ` ${numerator}/${reduced}` : ''}"`;
}

/** Unitless measurement string before tolerance and alternate units. */
export function formatDimensionBase(value: number, style: DimensionStyle): string {
  const precision = Math.max(0, Math.min(8, style.precision));
  if (style.unitFormat === 'decimal') return value.toFixed(precision);
  if (style.unitFormat === 'scientific') return value.toExponential(precision);
  const inches = value / MM_PER_INCH;
  if (style.unitFormat === 'engineering') return engineering(inches, precision);
  if (style.unitFormat === 'architectural') return architectural(inches, Math.max(2, 2 ** Math.min(7, Math.max(1, precision))));
  // fractional: plain inches as a mixed fraction with a fixed 1/16 grid
  return fractionalInches(inches, 16);
}

/** Full dimension label: measurement, optional symmetric tolerance and alternate units. */
export function formatDimensionLabel(value: number, style: DimensionStyle): string {
  let label = formatDimensionBase(value, style);
  if (style.tolerance === 'symmetrical' && style.toleranceValue > 0) {
    label += ` +/-${style.toleranceValue.toFixed(Math.max(0, Math.min(8, style.precision)))}`;
  }
  if (style.alternateUnits) {
    const alternate = value * style.alternateFactor;
    label += ` [${alternate.toFixed(3)}${style.alternateSuffix}]`;
  }
  return label;
}

/** DXF group 70 dimension type for each HI dimension kind. */
export const DIMENSION_DXF_TYPE: Record<DimensionKind, number> = {
  linear: 0,
  aligned: 1,
  angular: 2,
  diameter: 3,
  radius: 4,
  ordinate: 6,
};

/** DXF group 70 value (low three bits) back to an HI dimension kind. */
export function dimensionKindFromDxf(value: number): DimensionKind {
  switch (value & 7) {
    case 0: return 'linear';
    case 2:
    case 5: return 'angular';
    case 3: return 'diameter';
    case 4: return 'radius';
    case 6: return 'ordinate';
    default: return 'aligned';
  }
}

export type DimensionPoint = [number, number];

export interface DimensionSegment {
  from: DimensionPoint;
  to: DimensionPoint;
}

export interface DimensionArc {
  center: DimensionPoint;
  radius: number;
  /** Radians, counter-clockwise from +X. */
  startAngle: number;
  endAngle: number;
}

export interface DimensionSpec {
  kind: DimensionKind;
  points: DimensionPoint[];
  /** Offset of the dimension line for linear/aligned, label distance for angular, unused for ordinate. */
  offset: number;
  axis?: DimensionAxis;
  /** User text that replaces the computed measurement. */
  text?: string;
  style?: DimensionStyle;
}

export interface DimensionShape {
  kind: DimensionKind;
  /** Measured value: length, diameter, radius, degrees or coordinate distance. */
  value: number;
  /** Resolved label including prefixes, tolerance and alternate units. */
  label: string;
  segments: DimensionSegment[];
  arc?: DimensionArc;
  labelAt: DimensionPoint;
  /** Rotation in degrees for the label text. */
  labelRotation: number;
}

const degreesOf = (radians: number) => (radians * 180) / Math.PI;
const radiansOf = (degrees: number) => (degrees * Math.PI) / 180;

function labelFor(kind: DimensionKind, value: number, spec: DimensionSpec): string {
  if (spec.text?.trim()) return spec.text.trim();
  const style = spec.style ?? DEFAULT_DIMENSION_STYLE;
  if (kind === 'angular') return `${degreesOf(value).toFixed(Math.max(0, Math.min(4, style.precision)))} deg`;
  if (kind === 'radius') return `R${formatDimensionLabel(value, style)}`;
  if (kind === 'diameter') return `D${formatDimensionLabel(value, style)}`;
  return formatDimensionLabel(value, style);
}

/** Builds the drawn geometry and label for any supported dimension kind. */
export function dimensionShape(spec: DimensionSpec): DimensionShape | null {
  const [a, b, c] = spec.points;
  if (spec.kind === 'linear' || spec.kind === 'aligned') {
    if (!a || !b) return null;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!length) return null;
    const nx = -(b[1] - a[1]) / length;
    const ny = (b[0] - a[0]) / length;
    const q1: DimensionPoint = [a[0] + nx * spec.offset, a[1] + ny * spec.offset];
    const q2: DimensionPoint = [b[0] + nx * spec.offset, b[1] + ny * spec.offset];
    return {
      kind: spec.kind,
      value: length,
      label: labelFor(spec.kind, length, spec),
      segments: [{ from: a, to: q1 }, { from: q1, to: q2 }, { from: b, to: q2 }],
      labelAt: [(q1[0] + q2[0]) / 2, (q1[1] + q2[1]) / 2],
      labelRotation: degreesOf(Math.atan2(b[1] - a[1], b[0] - a[0])),
    };
  }
  if (spec.kind === 'radius' || spec.kind === 'diameter') {
    if (!a || !b) return null;
    const value = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!value) return null;
    if (spec.kind === 'radius') {
      return {
        kind: spec.kind,
        value,
        label: labelFor(spec.kind, value, spec),
        segments: [{ from: a, to: b }],
        labelAt: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
        labelRotation: 0,
      };
    }
    const opposite: DimensionPoint = [2 * a[0] - b[0], 2 * a[1] - b[1]];
    return {
      kind: spec.kind,
      value,
      label: labelFor(spec.kind, value, spec),
      segments: [{ from: opposite, to: b }],
      labelAt: [(opposite[0] + b[0]) / 2, (opposite[1] + b[1]) / 2],
      labelRotation: 0,
    };
  }
  if (spec.kind === 'angular') {
    if (!a || !b || !c) return null;
    const start = Math.atan2(b[1] - a[1], b[0] - a[0]);
    let end = Math.atan2(c[1] - a[1], c[0] - a[0]);
    let sweep = end - start;
    while (sweep <= -Math.PI) sweep += Math.PI * 2;
    while (sweep > Math.PI) sweep -= Math.PI * 2;
    const value = Math.abs(sweep);
    if (value < 1e-9) return null;
    const radius = spec.offset > 0 ? spec.offset : Math.max(1, Math.min(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - a[0], c[1] - a[1])) * 0.5);
    const endAngle = start + sweep;
    const mid = start + sweep / 2;
    const labelAt: DimensionPoint = [a[0] + Math.cos(mid) * radius, a[1] + Math.sin(mid) * radius];
    return {
      kind: spec.kind,
      value,
      label: labelFor(spec.kind, value, spec),
      segments: [{ from: a, to: labelAt }],
      arc: { center: a, radius, startAngle: start < endAngle ? start : endAngle, endAngle: start < endAngle ? endAngle : start },
      labelAt,
      labelRotation: 0,
    };
  }
  if (!a || !b) return null;
  const axis = spec.axis ?? 'y';
  const value = axis === 'x' ? b[0] - a[0] : b[1] - a[1];
  const labelAt: DimensionPoint = axis === 'x' ? [b[0], a[1]] : [a[0], b[1]];
  return {
    kind: spec.kind,
    value,
    label: labelFor(spec.kind, Math.abs(value), spec),
    segments: [
      { from: a, to: labelAt },
      { from: labelAt, to: b },
    ],
    labelAt: [(labelAt[0] + b[0]) / 2, (labelAt[1] + b[1]) / 2],
    labelRotation: 0,
  };
}

/** Point on an angular dimension arc in model coordinates. */
export function arcPoint(arc: DimensionArc, angle: number): DimensionPoint {
  return [arc.center[0] + Math.cos(angle) * arc.radius, arc.center[1] + Math.sin(angle) * arc.radius];
}

/** SVG path data for an angular dimension arc in a y-flipped coordinate space. */
export function arcSvgPath(arc: DimensionArc, mapX: (x: number) => number, mapY: (y: number) => number): string {
  const start = arcPoint(arc, arc.startAngle);
  const end = arcPoint(arc, arc.endAngle);
  const large = arc.endAngle - arc.startAngle > Math.PI ? 1 : 0;
  return `M ${mapX(start[0])} ${mapY(start[1])} A ${arc.radius * Math.abs(mapX(1) - mapX(0))} ${arc.radius * Math.abs(mapY(1) - mapY(0))} 0 ${large} 0 ${mapX(end[0])} ${mapY(end[1])}`;
}

/** Converts degrees to radians for dimension geometry helpers. */
export const dimensionRadians = radiansOf;
