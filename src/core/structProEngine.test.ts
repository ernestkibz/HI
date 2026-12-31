import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DEFLECTION_LIMIT,
  DEFAULT_ELASTIC_MODULUS,
  DEFAULT_SECTION_ID,
  DEFAULT_YIELD_STRENGTH,
  PRELIMINARY_BASIS,
  SECTION_PRESETS,
  analyzeBeam,
  calculationRows,
  diagramCsv,
  findSection,
  createDefaultLoadCase,
  type BeamModel,
  type LoadCase,
  type SupportType,
} from './structProEngine';

const span = 6;
const E = 210000;

function sectionInertia(id: string): number {
  return findSection(id).inertia;
}

/** EI in kN·m² for the beam model. */
function ei(id: string, e = E): number {
  return (e * sectionInertia(id)) / 1e9;
}

function model(loadCase: LoadCase, overrides: Partial<BeamModel> = {}): BeamModel {
  return {
    span,
    support: 'simply-supported',
    sectionId: DEFAULT_SECTION_ID,
    elasticModulus: E,
    yieldStrength: DEFAULT_YIELD_STRENGTH,
    deflectionLimit: DEFAULT_DEFLECTION_LIMIT,
    loadCase,
    ...overrides,
  };
}

function caseWith(settle: Partial<LoadCase>): LoadCase {
  return { id: 'lc', name: 'test', udl: [], points: [], ...settle };
}

function closeTo(actual: number, expected: number, tolerance = 1e-6, message?: string) {
  const scale = Math.max(1, Math.abs(expected));
  assert.ok(
    Math.abs(actual - expected) <= tolerance * scale,
    message ?? `expected ${expected}, got ${actual}`,
  );
}

// ---------------------------------------------------------------------------
// Closed-form verification
// ---------------------------------------------------------------------------

test('simply supported, full-span UDL: reactions, moment and deflection match closed-form', () => {
  const w = 12;
  const lc = caseWith({ udl: [{ id: 'u', intensity: w, start: 0, end: span }] });
  const result = analyzeBeam(model(lc));

  closeTo(result.reactions.left, (w * span) / 2);
  closeTo(result.reactions.right, (w * span) / 2);
  closeTo(result.maxMoment, (w * span ** 2) / 8);
  closeTo(result.maxMomentX, span / 2, 1e-3);
  closeTo(result.maxShear, (w * span) / 2);
  closeTo(result.maxShearX, 0, 1e-3);

  const expectedDeflection = ((5 * w * span ** 4) / (384 * ei(DEFAULT_SECTION_ID))) * 1000;
  closeTo(result.maxDeflection, expectedDeflection, 1e-3);
  closeTo(result.maxDeflectionX, span / 2, 1e-2);
  closeTo(result.endMoments.left, 0, 1e-9);
  closeTo(result.endMoments.right, 0, 1e-9);
  // Deflection vanishes at both supports.
  const first = result.samples[0];
  const last = result.samples[result.samples.length - 1];
  closeTo(first.deflection, 0, 1e-9);
  closeTo(last.deflection, 0, 1e-9);
  assert.ok(result.pass);
});

test('simply supported, central point load: M = PL/4 and δ = PL³/48EI', () => {
  const p = 48;
  const lc = caseWith({ points: [{ id: 'p', magnitude: p, position: span / 2 }] });
  const result = analyzeBeam(model(lc));

  closeTo(result.reactions.left, p / 2);
  closeTo(result.reactions.right, p / 2);
  closeTo(result.maxMoment, (p * span) / 4);
  closeTo(result.maxMomentX, span / 2, 1e-3);
  closeTo(result.maxShear, p / 2);

  const expected = ((p * span ** 3) / (48 * ei(DEFAULT_SECTION_ID))) * 1000;
  closeTo(result.maxDeflection, expected, 1e-3);
  closeTo(result.maxDeflectionX, span / 2, 1e-2);
});

test('partial UDL is statically correct and ignores the unloaded length', () => {
  const w = 8;
  const loaded = 3;
  const lc = caseWith({ udl: [{ id: 'u', intensity: w, start: 0, end: loaded }] });
  const result = analyzeBeam(model(lc));
  const total = w * loaded;
  const right = (total * (loaded / 2)) / span;
  closeTo(result.reactions.right, right);
  closeTo(result.reactions.left, total - right);
  // Beyond the loaded zone the shear is constant and the moment is linear.
  const a = result.samples.reduce((best, s) => (Math.abs(s.x - 3.5) < Math.abs(best.x - 3.5) ? s : best));
  const b = result.samples.reduce((best, s) => (Math.abs(s.x - 5.5) < Math.abs(best.x - 5.5) ? s : best));
  assert.ok(Math.abs(a.x - 3.5) < 0.03 && Math.abs(b.x - 5.5) < 0.03);
  closeTo(a.shear, -right, 1e-6);
  closeTo(b.shear, -right, 1e-6);
  assert.ok(b.moment < a.moment); // moment falls toward the right support
});

test('cantilever, full UDL: fixed moment wL²/2, tip deflection wL⁴/8EI', () => {
  const w = 12;
  const lc = caseWith({ udl: [{ id: 'u', intensity: w, start: 0, end: span }] });
  const result = analyzeBeam(model(lc, { support: 'cantilever' }));

  closeTo(result.reactions.left, w * span);
  closeTo(Math.abs(result.maxShear), w * span);
  closeTo(Math.abs(result.minMoment), (w * span ** 2) / 2); // hogging at the fixed end
  closeTo(result.minMomentX, 0, 1e-9);
  const expected = ((w * span ** 4) / (8 * ei(DEFAULT_SECTION_ID))) * 1000;
  closeTo(result.maxDeflection, expected, 1e-3);
  closeTo(result.maxDeflectionX, span, 1e-3);
  closeTo(result.reactions.right, 0, 1e-6);
  closeTo(result.endMoments.right, 0, 1e-6);
  closeTo(result.samples[0].deflection, 0, 1e-9);
});

test('cantilever, tip point load: fixed moment PL, tip deflection PL³/3EI', () => {
  const p = 20;
  const lc = caseWith({ points: [{ id: 'p', magnitude: p, position: span }] });
  const result = analyzeBeam(model(lc, { support: 'cantilever' }));

  closeTo(result.reactions.left, p);
  closeTo(Math.abs(result.minMoment), p * span);
  const expected = ((p * span ** 3) / (3 * ei(DEFAULT_SECTION_ID))) * 1000;
  closeTo(result.maxDeflection, expected, 1e-3);
  closeTo(result.maxDeflectionX, span, 1e-3);
});

test('fixed-fixed, full UDL: end moment wL²/12, midspan moment wL²/24, δ = wL⁴/384EI', () => {
  const w = 12;
  const lc = caseWith({ udl: [{ id: 'u', intensity: w, start: 0, end: span }] });
  const result = analyzeBeam(model(lc, { support: 'fixed-fixed' }));

  closeTo(result.reactions.left, (w * span) / 2);
  closeTo(result.reactions.right, (w * span) / 2);
  closeTo(Math.abs(result.endMoments.left), (w * span ** 2) / 12, 1e-3);
  closeTo(Math.abs(result.endMoments.right), (w * span ** 2) / 12, 1e-3);
  closeTo(Math.abs(result.minMoment), (w * span ** 2) / 12, 1e-3);
  closeTo(result.maxMoment, (w * span ** 2) / 24, 1e-3);
  closeTo(result.maxMomentX, span / 2, 1e-3);

  const expected = ((w * span ** 4) / (384 * ei(DEFAULT_SECTION_ID))) * 1000;
  closeTo(result.maxDeflection, expected, 1e-3);
  closeTo(result.maxDeflectionX, span / 2, 1e-2);
  closeTo(result.maxShear, (w * span) / 2, 1e-6);
});

test('fixed-fixed point load at midspan: end moments PL/8 and midspan moment PL/8', () => {
  const p = 32;
  const lc = caseWith({ points: [{ id: 'p', magnitude: p, position: span / 2 }] });
  const result = analyzeBeam(model(lc, { support: 'fixed-fixed' }));

  closeTo(result.reactions.left, p / 2);
  closeTo(result.reactions.right, p / 2);
  closeTo(Math.abs(result.minMoment), (p * span) / 8, 1e-3);
  closeTo(result.maxMoment, (p * span) / 8, 1e-3);
  closeTo(result.maxMomentX, span / 2, 1e-3);
  const expected = ((p * span ** 3) / (192 * ei(DEFAULT_SECTION_ID))) * 1000;
  closeTo(result.maxDeflection, expected, 1e-3);
});

test('superposition: UDL + point load equals the sum of the separate cases', () => {
  const w = 10;
  const p = 25;
  const udl = caseWith({ udl: [{ id: 'u', intensity: w, start: 0, end: span }] });
  const point = caseWith({ points: [{ id: 'p', magnitude: p, position: span / 2 }] });
  const combined = caseWith({
    udl: [{ id: 'u', intensity: w, start: 0, end: span }],
    points: [{ id: 'p', magnitude: p, position: span / 2 }],
  });
  for (const support of ['simply-supported', 'cantilever', 'fixed-fixed'] as SupportType[]) {
    const a = analyzeBeam(model(udl, { support }));
    const b = analyzeBeam(model(point, { support }));
    const c = analyzeBeam(model(combined, { support }));
    closeTo(c.reactions.left, a.reactions.left + b.reactions.left, 1e-9);
    closeTo(c.reactions.right, a.reactions.right + b.reactions.right, 1e-9);
    // Maxima are sampled, so allow a tiny discretisation tolerance.
    closeTo(c.maxMoment, a.maxMoment + b.maxMoment, 1e-3);
    closeTo(c.maxDeflection, a.maxDeflection + b.maxDeflection, 1e-3);
  }
});

test('a symmetric fixed-fixed beam has zero shear at midspan and equal end moments', () => {
  const lc = caseWith({ udl: [{ id: 'u', intensity: 9, start: 0, end: span }] });
  const result = analyzeBeam(model(lc, { support: 'fixed-fixed' }));
  const middle = result.samples.find((s) => Math.abs(s.x - span / 2) < 1e-6);
  assert.ok(middle);
  closeTo(middle.shear, 0, 1e-6);
  closeTo(result.endMoments.left, result.endMoments.right, 1e-6);
});

// ---------------------------------------------------------------------------
// Diagrams and sampling
// ---------------------------------------------------------------------------

test('the sampled diagrams include load positions and show the shear jump', () => {
  const p = 30;
  const position = 2.5;
  const lc = caseWith({ points: [{ id: 'p', magnitude: p, position }] });
  const result = analyzeBeam(model(lc), 41);
  const at = result.samples.findIndex((s) => Math.abs(s.x - position) < 1e-7);
  assert.ok(at > 0, 'load position present in the samples');
  const before = result.samples[at - 1];
  const afterJump = result.samples[at];
  closeTo(before.shear - afterJump.shear, p, 1e-3);
  // Bending moment is continuous through the point load.
  const jump = Math.abs(before.moment - afterJump.moment);
  assert.ok(jump < 1e-3);
  assert.ok(result.samples.length >= 41);
  assert.ok(result.samples[0].x === 0);
  closeTo(result.samples[result.samples.length - 1].x, span);
});

test('deflection is zero at both ends of any supported beam and small at the supports', () => {
  const lc = caseWith({
    udl: [{ id: 'u', intensity: 15, start: 0, end: span }],
    points: [{ id: 'p', magnitude: 20, position: 4 }],
  });
  for (const support of ['simply-supported', 'fixed-fixed', 'cantilever'] as SupportType[]) {
    const result = analyzeBeam(model(lc, { support }));
    closeTo(result.samples[0].deflection, 0, 1e-9);
    if (support !== 'cantilever') {
      closeTo(result.samples[result.samples.length - 1].deflection, 0, 1e-6);
    }
  }
});

test('changing the section changes deflection in inverse proportion to inertia', () => {
  const lc = caseWith({ udl: [{ id: 'u', intensity: 10, start: 0, end: span }] });
  const a = analyzeBeam(model(lc, { sectionId: 'ipe-160' }));
  const b = analyzeBeam(model(lc, { sectionId: 'ipe-400' }));
  const ratio = a.maxDeflection / b.maxDeflection;
  closeTo(ratio, findSection('ipe-400').inertia / findSection('ipe-160').inertia, 1e-3);
  assert.ok(b.maxDeflection < a.maxDeflection);
  // Doubling the elastic modulus halves deflection.
  const stiffer = analyzeBeam(model(lc, { sectionId: 'ipe-160', elasticModulus: 2 * E }));
  closeTo(stiffer.maxDeflection, a.maxDeflection / 2, 1e-3);
});

test('an empty load case gives zero actions and a zero utilisation', () => {
  const result = analyzeBeam(model(caseWith({})));
  assert.equal(result.maxMoment, 0);
  assert.equal(result.maxShear, 0);
  assert.equal(result.maxDeflection, 0);
  assert.ok(result.samples.every((s) => s.moment === 0 && s.shear === 0 && s.deflection === 0));
  assert.ok(result.checks.every((c) => c.ratio === 0 && c.pass));
  assert.ok(result.pass);
});

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

test('rectangular preset properties follow b·h³/12 and bh²/6', () => {
  const rect = findSection('rect-200x400');
  closeTo(rect.area, 200 * 400, 0, 'area');
  closeTo(rect.inertia, (200 * 400 ** 3) / 12, 0, 'inertia');
  closeTo(rect.sectionModulus, (200 * 400 ** 2) / 6, 0, 'section modulus');
  closeTo(rect.shearArea, rect.area / 1.5, 0, 'shear area');
});

test('I-beam presets are built from flanges and web, without fillets', () => {
  const ipe200 = findSection('ipe-200');
  const area = 2 * 100 * 8.5 + (200 - 2 * 8.5) * 5.6;
  const inertia = (100 * 200 ** 3 - (100 - 5.6) * (200 - 2 * 8.5) ** 3) / 12;
  closeTo(ipe200.area, area, 1e-9);
  closeTo(ipe200.inertia, inertia, 1e-9);
  closeTo(ipe200.sectionModulus, (2 * inertia) / 200, 1e-9);
  closeTo(ipe200.shearArea, (200 - 2 * 8.5) * 5.6, 1e-9);
  // Public IPE 200 value is about 1943 cm⁴; flat rectangles under-predict it.
  assert.ok(ipe200.inertia / 1e4 > 1800 && ipe200.inertia / 1e4 < 1900);
});

test('presets are unique, well-formed and ordered by increasing inertia across I-beams', () => {
  const ids = SECTION_PRESETS.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const section of SECTION_PRESETS) {
    assert.ok(section.inertia > 0 && section.sectionModulus > 0 && section.area > 0 && section.shearArea > 0);
    assert.ok(section.depth > 0 && section.width > 0);
    assert.ok(section.sectionModulus < section.inertia); // W = 2I/h with h > 2 mm
  }
  const iBeams = ['ipe-160', 'ipe-200', 'ipe-300', 'ipe-400'].map((id) => findSection(id).inertia);
  for (let i = 1; i < iBeams.length; i += 1) assert.ok(iBeams[i] > iBeams[i - 1]);
  assert.equal(findSection('does-not-exist').id, SECTION_PRESETS[1].id);
});

// ---------------------------------------------------------------------------
// Utilisation checks
// ---------------------------------------------------------------------------

test('every check reports its formula, units, ratio and pass flag', () => {
  const lc = createDefaultLoadCase();
  const result = analyzeBeam(model(lc, { span }));
  assert.deepEqual(result.checks.map((c) => c.id), ['bending', 'shear', 'deflection']);
  for (const check of result.checks) {
    assert.ok(check.label.length > 0);
    assert.ok(check.formula.length > 0);
    assert.ok(check.unit.length > 0);
    assert.ok(Number.isFinite(check.ratio) && check.ratio >= 0);
    assert.equal(check.pass, check.ratio <= 1 + 1e-12);
    closeTo(check.ratio, check.demand / check.capacity, 1e-9);
    assert.ok(check.at >= 0 && check.at <= span);
  }
  assert.equal(result.pass, result.checks.every((c) => c.pass));
});

test('a heavily loaded small section fails bending and deflection with ratios over one', () => {
  const lc = caseWith({
    udl: [{ id: 'u', intensity: 120, start: 0, end: span }],
    points: [{ id: 'p', magnitude: 200, position: span / 2 }],
  });
  const result = analyzeBeam(
    model(lc, { span, sectionId: 'ipe-160', yieldStrength: 235, deflectionLimit: 300 }),
  );
  const bending = result.checks.find((c) => c.id === 'bending');
  const deflection = result.checks.find((c) => c.id === 'deflection');
  assert.ok(bending && bending.ratio > 1 && !bending.pass);
  assert.ok(deflection && deflection.ratio > 1 && !deflection.pass);
  assert.equal(result.pass, false);
  assert.ok(result.maxDeflection > result.allowedDeflection);
  // Bending stress follows |M| / W.
  const bendingDemand = Math.max(Math.abs(result.maxMoment), Math.abs(result.minMoment));
  closeTo(bending.demand, (bendingDemand * 1e6) / findSection('ipe-160').sectionModulus, 1e-9);
  // Deflection limit is L/x.
  closeTo(result.allowedDeflection, (span * 1000) / 300, 1e-9);
});

test('a light load on a deep section passes every check', () => {
  const lc = caseWith({ udl: [{ id: 'u', intensity: 2, start: 0, end: span }] });
  const result = analyzeBeam(model(lc, { sectionId: 'rect-250x500' }));
  assert.ok(result.checks.every((c) => c.pass));
  assert.ok(result.pass);
  for (const check of result.checks) assert.ok(check.ratio > 0 && check.ratio < 1);
});

test('the basis label is explicitly unfactored and preliminary', () => {
  assert.match(PRELIMINARY_BASIS, /UNFACTORED/);
  assert.match(PRELIMINARY_BASIS, /PRELIMINARY/);
  assert.match(PRELIMINARY_BASIS, /no code compliance/i);
  const result = analyzeBeam(model(createDefaultLoadCase()));
  assert.equal(result.basis, PRELIMINARY_BASIS);
});

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

test('invalid spans, loads and material properties throw clear errors', () => {
  const good = caseWith({ udl: [{ id: 'u', intensity: 5, start: 0, end: span }] });
  assert.throws(() => analyzeBeam(model(good, { span: 0 })), /Span/);
  assert.throws(
    () => analyzeBeam(model(caseWith({ points: [{ id: 'p', magnitude: 10, position: 7 }] }))),
    /within the span/,
  );
  assert.throws(
    () => analyzeBeam(model(caseWith({ udl: [{ id: 'u', intensity: 5, start: 4, end: 3 }] }))),
    /start < end/,
  );
  assert.throws(
    () => analyzeBeam(model(caseWith({ points: [{ id: 'p', magnitude: -4, position: 2 }] }))),
    /greater than 0/,
  );
  assert.throws(
    () => analyzeBeam(model(caseWith({ udl: [{ id: 'u', intensity: 5, start: 0, end: 9 }] }))),
    /start < end/,
  );
  assert.throws(() => analyzeBeam(model(good, { elasticModulus: 0 })), /must be greater than 0/);
  assert.throws(() => analyzeBeam(model(good, { deflectionLimit: 0 })), /must be greater than 0/);
  assert.throws(
    () => analyzeBeam(model(good, { support: 'pinned' as SupportType })),
    /Unknown support type/,
  );
});

// ---------------------------------------------------------------------------
// Export helpers
// ---------------------------------------------------------------------------

test('calculation rows contain actual values, plants and an unfactored verdict', () => {
  const lc = caseWith({
    udl: [{ id: 'u', intensity: 12, start: 0, end: span }],
    points: [{ id: 'p', magnitude: 30, position: 4 }],
  });
  const result = analyzeBeam(model(lc));
  const rows = calculationRows(result, 'Beam study');
  const text = JSON.stringify(rows);
  assert.ok(rows.some(([key]) => key === 'Basis'));
  assert.ok(text.includes(PRELIMINARY_BASIS));
  assert.ok(text.includes(result.maxDeflection.toFixed(3)));
  assert.ok(text.includes(result.maxMoment.toFixed(3)));
  assert.ok(text.includes('PASS') || text.includes('FAIL'));
  assert.ok(rows.some(([key, value]) => key === 'Overall' && /PASS|FAIL/.test(value)));
  assert.ok(result.samples.length > 100);
});

test('diagram CSV has a header plus one row per sample', () => {
  const result = analyzeBeam(model(createDefaultLoadCase()), 21);
  const csv = diagramCsv(result);
  const lines = csv.split('\n');
  assert.equal(lines[0], 'x_m,shear_kN,moment_kNm,deflection_mm');
  assert.equal(lines.length - 1, result.samples.length);
  for (const line of lines.slice(1)) {
    assert.equal(line.split(',').length, 4);
    for (const field of line.split(',')) assert.ok(Number.isFinite(Number(field)));
  }
});
