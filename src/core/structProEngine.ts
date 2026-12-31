/**
 * Hi Struct — preliminary beam analysis engine.
 *
 * Linear-elastic Euler–Bernoulli beam, constant EI, downward loads positive.
 * Sign convention: sagging moment positive; shear positive when it acts upward
 * on the left cut; deflection positive downward.
 *
 * The internal actions are evaluated with Macaulay (singularity) functions and
 * the deflection curve is obtained by integrating the curvature twice with the
 * support boundary conditions. Sampling those functions produces SFD, BMD and
 * deflection diagrams.
 *
 * IMPORTANT: every check here is UNFACTORED and PRELIMINARY. No load factors,
 * no combinations, no stability (buckling / lateral-torsional) checks, no
 * connection or self-weight checks, and no claim of code compliance.
 */

export type SupportType = 'simply-supported' | 'cantilever' | 'fixed-fixed';

export interface UdlLoad {
  id: string;
  /** kN/m, downward positive */
  intensity: number;
  /** start of loaded length, m from the left end */
  start: number;
  /** end of loaded length, m from the left end */
  end: number;
}

export interface PointLoad {
  id: string;
  /** kN, downward positive */
  magnitude: number;
  /** m from the left end */
  position: number;
}

export interface LoadCase {
  id: string;
  name: string;
  udl: UdlLoad[];
  points: PointLoad[];
}

export type SectionFamily = 'I-beam' | 'Rectangular' | 'Hollow';

export interface SectionPreset {
  id: string;
  name: string;
  family: SectionFamily;
  /** Overall depth h, mm */
  depth: number;
  /** Width b (rectangle) or flange width (I-beam), mm */
  width: number;
  /** Web thickness (I-beam) or wall thickness (hollow), mm */
  webThickness?: number;
  /** Flange thickness (I-beam), mm */
  flangeThickness?: number;
  /** Gross cross-section area, mm² — derived from the geometry */
  area: number;
  /** Second moment of area about the strong axis, mm⁴ — derived */
  inertia: number;
  /** Elastic section modulus about the strong axis, mm³ — derived */
  sectionModulus: number;
  /**
   * Effective area for an approximate maximum shear stress `τ ≈ V / shearArea`:
   * web area for I-sections, `A / 1.5` for rectangles (parabolic shear
   * distribution), combined web area for hollow sections.
   */
  shearArea: number;
  /** How the numbers were obtained, shown in the picker. */
  note: string;
}

function rectangleProps(b: number, h: number): { area: number; inertia: number } {
  return { area: b * h, inertia: (b * h ** 3) / 12 };
}

/** I-section without root fillets: two flanges plus the clear web. */
function iSectionProps(b: number, h: number, tw: number, tf: number) {
  const webDepth = h - 2 * tf;
  const area = 2 * b * tf + webDepth * tw;
  const inertia = (b * h ** 3 - (b - tw) * webDepth ** 3) / 12;
  return { area, inertia, webArea: webDepth * tw };
}

function hollowProps(b: number, h: number, t: number) {
  const innerB = b - 2 * t;
  const innerH = h - 2 * t;
  return {
    area: b * h - innerB * innerH,
    inertia: (b * h ** 3 - innerB * innerH ** 3) / 12,
    webArea: 2 * h * t,
  };
}

function makeSection(
  id: string,
  name: string,
  family: SectionFamily,
  dims: { depth: number; width: number; webThickness?: number; flangeThickness?: number },
  note: string,
): SectionPreset {
  const { depth, width, webThickness, flangeThickness } = dims;
  let area: number;
  let inertia: number;
  let shearArea: number;
  if (family === 'I-beam') {
    const p = iSectionProps(width, depth, webThickness ?? 1, flangeThickness ?? 1);
    area = p.area;
    inertia = p.inertia;
    shearArea = p.webArea;
  } else if (family === 'Rectangular') {
    const p = rectangleProps(width, depth);
    area = p.area;
    inertia = p.inertia;
    shearArea = area / 1.5;
  } else {
    const p = hollowProps(width, depth, webThickness ?? 1);
    area = p.area;
    inertia = p.inertia;
    shearArea = p.webArea;
  }
  return {
    id,
    name,
    family,
    depth,
    width,
    webThickness,
    flangeThickness,
    area,
    inertia,
    sectionModulus: (2 * inertia) / depth,
    shearArea,
    note,
  };
}

/** Flat-geometry presets (no root fillets or corner radii) — indicative only. */
export const SECTION_PRESETS: readonly SectionPreset[] = [
  makeSection('ipe-160', 'IPE 160', 'I-beam', { depth: 160, width: 82, webThickness: 5, flangeThickness: 7.4 }, 'Rectangular flanges + web, no fillets'),
  makeSection('ipe-200', 'IPE 200', 'I-beam', { depth: 200, width: 100, webThickness: 5.6, flangeThickness: 8.5 }, 'Rectangular flanges + web, no fillets'),
  makeSection('ipe-300', 'IPE 300', 'I-beam', { depth: 300, width: 150, webThickness: 7.1, flangeThickness: 10.7 }, 'Rectangular flanges + web, no fillets'),
  makeSection('ipe-400', 'IPE 400', 'I-beam', { depth: 400, width: 180, webThickness: 8.6, flangeThickness: 13.5 }, 'Rectangular flanges + web, no fillets'),
  makeSection('rect-150x300', 'Rect 150 × 300', 'Rectangular', { depth: 300, width: 150 }, 'Solid rectangle b×h'),
  makeSection('rect-200x400', 'Rect 200 × 400', 'Rectangular', { depth: 400, width: 200 }, 'Solid rectangle b×h'),
  makeSection('rect-250x500', 'Rect 250 × 500', 'Rectangular', { depth: 500, width: 250 }, 'Solid rectangle b×h'),
  makeSection('rhs-200x100x8', 'RHS 200 × 100 × 8', 'Hollow', { depth: 200, width: 100, webThickness: 8 }, 'Sharp-corner hollow section, strong axis'),
  makeSection('rhs-300x200x10', 'RHS 300 × 200 × 10', 'Hollow', { depth: 300, width: 200, webThickness: 10 }, 'Sharp-corner hollow section, strong axis'),
];

export const DEFAULT_SECTION_ID = 'ipe-300';
export const DEFAULT_SPAN = 6;
export const DEFAULT_ELASTIC_MODULUS = 210000;
export const DEFAULT_YIELD_STRENGTH = 275;
export const DEFAULT_DEFLECTION_LIMIT = 250;

export function findSection(id: string): SectionPreset {
  return SECTION_PRESETS.find((section) => section.id === id) ?? SECTION_PRESETS[1];
}

export function createEmptyLoadCase(id: string, name: string): LoadCase {
  return { id, name, udl: [], points: [] };
}

export function createDefaultLoadCase(): LoadCase {
  return {
    id: 'lc-1',
    name: 'LC1 · UDL + point load',
    udl: [{ id: 'udl-1', intensity: 12, start: 0, end: 6 }],
    points: [{ id: 'point-1', magnitude: 30, position: 4 }],
  };
}

export interface BeamModel {
  /** Span, m */
  span: number;
  support: SupportType;
  sectionId: string;
  /** N/mm² */
  elasticModulus: number;
  /** N/mm² */
  yieldStrength: number;
  /** span / x deflection limit */
  deflectionLimit: number;
  loadCase: LoadCase;
}

export interface DiagramPoint {
  /** Position along the span, m */
  x: number;
  /** Shear force, kN */
  shear: number;
  /** Bending moment, kN·m (sagging positive) */
  moment: number;
  /** Deflection, mm (downward positive) */
  deflection: number;
}

export type CheckId = 'bending' | 'shear' | 'deflection';

export interface UtilisationCheck {
  id: CheckId;
  label: string;
  /** Demand in engineering units (e.g. N/mm², mm) */
  demand: number;
  /** Capacity in the same units */
  capacity: number;
  /** demand / capacity; PASS when ≤ 1 */
  ratio: number;
  pass: boolean;
  unit: string;
  /** Where the demand was found, m from the left end */
  at: number;
  /** Engineering formula used, shown in the calculation sheet */
  formula: string;
}

export interface BeamAnalysis {
  span: number;
  support: SupportType;
  loadCaseId: string;
  loadCaseName: string;
  section: SectionPreset;
  elasticModulus: number;
  yieldStrength: number;
  deflectionLimit: number;
  /** Vertical reactions (upward positive), kN */
  reactions: { left: number; right: number };
  /** End moments (sagging positive), kN·m */
  endMoments: { left: number; right: number };
  maxShear: number;
  maxShearX: number;
  maxMoment: number;
  maxMomentX: number;
  minMoment: number;
  minMomentX: number;
  maxDeflection: number;
  maxDeflectionX: number;
  allowedDeflection: number;
  checks: UtilisationCheck[];
  pass: boolean;
  samples: DiagramPoint[];
  /** Basis string that must accompany every reported PASS/FAIL. */
  basis: string;
}

export const PRELIMINARY_BASIS =
  'UNFACTORED PRELIMINARY — linear elastic, unfactored loads, no load factors or combinations, no buckling / lateral-torsional or connection checks. Not a design certification and no code compliance is claimed.';

export interface Primitive {
  kind: 'udl' | 'point';
  a: number;
  b: number;
  w: number;
}

export function validateLoadCase(loadCase: LoadCase, span: number): void {
  if (!(span > 0) || !Number.isFinite(span)) throw new Error('Span must be greater than 0');
  if (!loadCase || !Array.isArray(loadCase.udl) || !Array.isArray(loadCase.points)) {
    throw new Error('Load case is malformed');
  }
  for (const load of loadCase.udl) {
    if (!(load.intensity > 0) || !Number.isFinite(load.intensity)) {
      throw new Error('UDL intensity must be greater than 0');
    }
    if (!(load.start >= 0) || !(load.end <= span) || !(load.end > load.start)) {
      throw new Error('UDL must satisfy 0 ≤ start < end ≤ span');
    }
  }
  for (const load of loadCase.points) {
    if (!(load.magnitude > 0) || !Number.isFinite(load.magnitude)) {
      throw new Error('Point load magnitude must be greater than 0');
    }
    if (!(load.position >= 0) || !(load.position <= span)) {
      throw new Error('Point load position must lie within the span');
    }
  }
}

function primitivesOf(loadCase: LoadCase): Primitive[] {
  return [
    ...loadCase.udl.map((load) => ({ kind: 'udl' as const, a: load.start, b: load.end, w: load.intensity })),
    ...loadCase.points.map((load) => ({ kind: 'point' as const, a: load.position, b: load.position, w: load.magnitude })),
  ];
}

/** Cumulative load terms at x (see the header for the singularity convention). */
function loadTerms(primitives: readonly Primitive[], x: number) {
  let q = 0;
  let s = 0;
  let s2 = 0;
  let s3 = 0;
  for (const p of primitives) {
    const da = Math.max(0, x - p.a);
    const db = Math.max(0, x - p.b);
    if (p.kind === 'udl') {
      q += p.w * (da - db);
      s += (p.w * (da ** 2 - db ** 2)) / 2;
      s2 += (p.w * (da ** 3 - db ** 3)) / 6;
      s3 += (p.w * (da ** 4 - db ** 4)) / 24;
    } else {
      // Shear is taken just to the right of the load position.
      if (x >= p.a) q += p.w;
      s += p.w * da;
      s2 += (p.w * da ** 2) / 2;
      s3 += (p.w * da ** 3) / 6;
    }
  }
  return { q, s, s2, s3 };
}

interface Constants {
  /** End moment at x = 0, kN·m (sagging positive) */
  m0: number;
  /** Shear at x = 0, kN */
  v0: number;
  /** EI·θ0, kN·m³ */
  k0: number;
  /** EI in kN·m² */
  ei: number;
}

function solveConstants(model: BeamModel, primitives: readonly Primitive[]): Constants {
  const { span, support } = model;
  const section = findSection(model.sectionId);
  // E [N/mm²] · I [mm⁴] · 1e-9 = EI [kN·m²]
  const ei = (model.elasticModulus * section.inertia) / 1e9;
  if (!(ei > 0) || !Number.isFinite(ei)) throw new Error('EI must be greater than 0');
  const atSpan = loadTerms(primitives, span);

  if (support === 'simply-supported') {
    const m0 = 0;
    const v0 = atSpan.s / span;
    // v(L) = 0  →  k0·L − V0·L³/6 + S3(L) = 0  →  k0 = V0·L²/6 − S3(L)/L
    const k0 = (v0 * span ** 2) / 6 - atSpan.s3 / span;
    return { m0, v0, k0, ei };
  }
  if (support === 'cantilever') {
    const v0 = atSpan.q;
    const m0 = atSpan.s - v0 * span;
    return { m0, v0, k0: 0, ei };
  }
  // fixed-fixed: θ0 = 0, v(L) = 0 and θ(L) = 0 give a 2×2 system for M0, V0.
  //   (L²/2) M0 + (L³/6) V0 = S3(L)
  //   L·M0 + (L²/2) V0 = S2(L)
  const a11 = span ** 2 / 2;
  const a12 = span ** 3 / 6;
  const a21 = span;
  const a22 = span ** 2 / 2;
  const det = a11 * a22 - a12 * a21;
  const m0 = (atSpan.s3 * a22 - atSpan.s2 * a12) / det;
  const v0 = (a11 * atSpan.s2 - a21 * atSpan.s3) / det;
  return { m0, v0, k0: 0, ei };
}

/** Evaluate shear (kN), sagging moment (kN·m) and deflection (mm) at x. */
function evaluate(
  primitives: readonly Primitive[],
  constants: Constants,
  x: number,
): { shear: number; moment: number; deflection: number } {
  const { q, s, s3 } = loadTerms(primitives, x);
  const { m0, v0, k0, ei } = constants;
  const moment = m0 + v0 * x - s;
  const shear = v0 - q;
  // EI·v = k0·x − M0·x²/2 − V0·x³/6 + S3(x)  [kN·m³]; v in mm = ·1000/EI
  const deflection = ((k0 * x - (m0 * x ** 2) / 2 - (v0 * x ** 3) / 6 + s3) * 1000) / ei;
  return { shear, moment, deflection };
}

/** Sample positions: uniform grid plus every load discontinuity. */
function sampleGrid(span: number, count: number, primitives: readonly Primitive[]): number[] {
  const n = Math.max(2, Math.floor(count));
  const xs = new Set<number>();
  for (let i = 0; i <= n; i += 1) xs.add((span * i) / n);
  xs.add(span / 2); // midspan is a common governing location
  for (const p of primitives) {
    if (p.a >= 0 && p.a <= span) xs.add(p.a);
    if (p.b >= 0 && p.b <= span) xs.add(p.b);
    // Points just either side keep jumps visible on the diagram.
    const eps = span * 1e-6;
    if (p.a - eps >= 0) xs.add(p.a - eps);
    if (p.a + eps <= span) xs.add(p.a + eps);
    if (p.b + eps <= span) xs.add(p.b + eps);
  }
  return [...xs].sort((a, b) => a - b);
}

function round(value: number, digits = 6): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

function extremum(
  points: Array<{ x: number; value: number }>,
  pickAbs: boolean,
): { value: number; x: number } {
  let best = { value: 0, x: 0 };
  let bestScore = -1;
  for (const point of points) {
    const score = pickAbs ? Math.abs(point.value) : point.value;
    if (score > bestScore) {
      bestScore = score;
      best = point;
    }
  }
  return best;
}

/** Analyse one load case on one beam. Throws on invalid input. */
export function analyzeBeam(model: BeamModel, sampleCount = 161): BeamAnalysis {
  const { span, loadCase, support } = model;
  if (!(span > 0) || !Number.isFinite(span)) throw new Error('Span must be greater than 0');
  if (!(model.elasticModulus > 0) || !(model.yieldStrength > 0) || !(model.deflectionLimit > 0)) {
    throw new Error('E, fy and the deflection limit must be greater than 0');
  }
  if (support !== 'simply-supported' && support !== 'cantilever' && support !== 'fixed-fixed') {
    throw new Error(`Unknown support type: ${String(support)}`);
  }
  validateLoadCase(loadCase, span);

  const section = findSection(model.sectionId);
  const primitives = primitivesOf(loadCase);
  const constants = solveConstants(model, primitives);
  const grid = sampleGrid(span, sampleCount, primitives);
  const samples: DiagramPoint[] = grid.map((x) => {
    const value = evaluate(primitives, constants, x);
    return {
      x: round(x, 6),
      shear: round(value.shear, 6),
      moment: round(value.moment, 6),
      deflection: round(value.deflection, 6),
    };
  });

  // Fine scan for the reported maxima (diagram sampling stays lighter).
  const scan = sampleGrid(span, Math.max(801, sampleCount * 4), primitives).map((x) => ({
    x,
    ...evaluate(primitives, constants, x),
  }));

  const maxShear = extremum(scan.map((p) => ({ x: p.x, value: p.shear })), true);
  const maxDeflection = extremum(scan.map((p) => ({ x: p.x, value: p.deflection })), true);

  // Signed moment extremes: maxMoment is the largest sagging value, minMoment
  // the most negative (hogging) value. Both are reported with their location.
  let maxMoment = { value: -Infinity, x: 0 };
  let minMoment = { value: Infinity, x: 0 };
  for (const point of scan) {
    if (point.moment > maxMoment.value) maxMoment = { value: point.moment, x: point.x };
    if (point.moment < minMoment.value) minMoment = { value: point.moment, x: point.x };
  }

  const endLeft = evaluate(primitives, constants, 0);
  const endRight = evaluate(primitives, constants, span);

  const momentDemand = Math.max(Math.abs(maxMoment.value), Math.abs(minMoment.value));
  const bendingStress = (momentDemand * 1e6) / section.sectionModulus; // N/mm²
  const shearStress = (Math.abs(maxShear.value) * 1000) / section.shearArea; // N/mm²
  const shearStrength = model.yieldStrength / Math.sqrt(3);
  const allowedDeflection = (span * 1000) / model.deflectionLimit;
  const deflectionDemand = Math.abs(maxDeflection.value);

  const checks: UtilisationCheck[] = [
    {
      id: 'bending',
      label: 'Bending stress / fy (elastic section modulus)',
      demand: bendingStress,
      capacity: model.yieldStrength,
      ratio: bendingStress / model.yieldStrength,
      pass: bendingStress <= model.yieldStrength + 1e-9,
      unit: 'N/mm²',
      at: momentDemand === Math.abs(maxMoment.value) ? maxMoment.x : minMoment.x,
      formula: 'σ = |M|max / W ; utilisation = σ / fy',
    },
    {
      id: 'shear',
      label: 'Approx. max shear stress / (fy/√3)',
      demand: shearStress,
      capacity: shearStrength,
      ratio: shearStress / shearStrength,
      pass: shearStress <= shearStrength + 1e-9,
      unit: 'N/mm²',
      at: maxShear.x,
      formula: 'τ ≈ Vmax / shear area ; utilisation = τ / (fy/√3)',
    },
    {
      id: 'deflection',
      label: 'Deflection / limit (L / x)',
      demand: deflectionDemand,
      capacity: allowedDeflection,
      ratio: deflectionDemand / allowedDeflection,
      pass: deflectionDemand <= allowedDeflection + 1e-9,
      unit: 'mm',
      at: maxDeflection.x,
      formula: 'δ from EI·v″ = −M ; limit = L / (L/x)',
    },
  ];

  return {
    span,
    support,
    loadCaseId: loadCase.id,
    loadCaseName: loadCase.name,
    section,
    elasticModulus: model.elasticModulus,
    yieldStrength: model.yieldStrength,
    deflectionLimit: model.deflectionLimit,
    reactions: { left: constants.v0, right: -endRight.shear },
    endMoments: { left: endLeft.moment, right: endRight.moment },
    maxShear: maxShear.value,
    maxShearX: maxShear.x,
    maxMoment: maxMoment.value,
    maxMomentX: maxMoment.x,
    minMoment: minMoment.value,
    minMomentX: minMoment.x,
    maxDeflection: maxDeflection.value,
    maxDeflectionX: maxDeflection.x,
    allowedDeflection,
    checks,
    pass: checks.every((check) => check.pass),
    samples,
    basis: PRELIMINARY_BASIS,
  };
}

export const SUPPORT_LABELS: Record<SupportType, string> = {
  'simply-supported': 'Simply supported',
  cantilever: 'Cantilever (fixed left, free right)',
  'fixed-fixed': 'Fixed–fixed',
};

/** Human-readable rows for a calculation sheet (HTML, text or CSV). */
export function calculationRows(analysis: BeamAnalysis, title: string): Array<[string, string]> {
  const s = analysis.section;
  const rows: Array<[string, string]> = [
    ['Document', title],
    ['Basis', PRELIMINARY_BASIS],
    ['Load case', analysis.loadCaseName],
    ['Support', SUPPORT_LABELS[analysis.support]],
    ['Span L', `${analysis.span.toFixed(3)} m`],
    ['Section', `${s.name} (${s.family})`],
    ['Section properties', `A = ${s.area.toFixed(0)} mm², I = ${s.inertia.toExponential(4)} mm⁴, W = ${s.sectionModulus.toExponential(4)} mm³`],
    ['E', `${analysis.elasticModulus.toFixed(0)} N/mm²`],
    ['fy', `${analysis.yieldStrength.toFixed(0)} N/mm²`],
    ['Deflection limit', `L / ${analysis.deflectionLimit}`],
    ['Left reaction', `${analysis.reactions.left.toFixed(3)} kN ↑`],
    ['Right reaction', `${analysis.reactions.right.toFixed(3)} kN ↑`],
    ['Left end moment', `${analysis.endMoments.left.toFixed(3)} kN·m`],
    ['Right end moment', `${analysis.endMoments.right.toFixed(3)} kN·m`],
    ['Max |V|', `${Math.abs(analysis.maxShear).toFixed(3)} kN at x = ${analysis.maxShearX.toFixed(3)} m`],
    ['Max sagging M', `${analysis.maxMoment.toFixed(3)} kN·m at x = ${analysis.maxMomentX.toFixed(3)} m`],
    ['Max hogging M', `${Math.abs(analysis.minMoment).toFixed(3)} kN·m at x = ${analysis.minMomentX.toFixed(3)} m`],
    ['Max deflection', `${analysis.maxDeflection.toFixed(3)} mm at x = ${analysis.maxDeflectionX.toFixed(3)} m`],
    ['Allowable deflection', `${analysis.allowedDeflection.toFixed(3)} mm`],
  ];
  for (const check of analysis.checks) {
    rows.push([
      check.label,
      `demand ${check.demand.toFixed(3)} ${check.unit} / capacity ${check.capacity.toFixed(3)} ${check.unit} → utilisation ${(check.ratio * 100).toFixed(1)}% → ${check.pass ? 'PASS' : 'FAIL'} (unfactored preliminary)`,
    ]);
  }
  rows.push(['Overall', `${analysis.pass ? 'PASS' : 'FAIL'} — unfactored preliminary only`]);
  return rows;
}

/** CSV text of the sampled diagrams, for spreadsheets. */
export function diagramCsv(analysis: BeamAnalysis): string {
  const lines = ['x_m,shear_kN,moment_kNm,deflection_mm'];
  for (const p of analysis.samples) {
    lines.push(`${p.x.toFixed(4)},${p.shear.toFixed(4)},${p.moment.toFixed(4)},${p.deflection.toFixed(4)}`);
  }
  return lines.join('\n');
}
