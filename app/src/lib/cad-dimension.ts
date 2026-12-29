/**
 * HI-owned CAD dimension styles: measurement formatting for decimal,
 * architectural, engineering, scientific and fractional unit formats plus
 * tolerance and alternate-unit presentation.
 */

export type DimensionUnitFormat = 'decimal' | 'architectural' | 'engineering' | 'scientific' | 'fractional';
export type DimensionTolerance = 'none' | 'symmetrical';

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
