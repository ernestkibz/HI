/**
 * Hi Struct — simply supported beam under a uniform distributed load.
 *
 * Original HI-authored mechanics. SI inputs with mm-based section properties:
 *   span (m), udl (kN/m), E (N/mm²), I (mm⁴), W (mm³), fy (N/mm²),
 *   deflectionLimit as span/x.
 *
 * Units note: 1 kN/m = 1 N/mm, so max moment needs no extra factor once
 * lengths are converted to mm.
 */

export interface BeamInputs {
  span: number;
  udl: number;
  elasticModulus: number;
  inertia: number;
  sectionModulus: number;
  yieldStrength: number;
  deflectionLimit: number;
}

export interface BeamResults {
  /** Maximum bending moment, kN·m */
  moment: number;
  /** Bending stress, N/mm² (MPa) */
  stress: number;
  /** Yield utilisation `stress / fy` */
  utilisation: number;
  /** Mid-span deflection, mm */
  deflection: number;
  /** Allowed deflection `span / limit`, mm */
  allowedDeflection: number;
  /** `span / deflection`, the effective L/x ratio */
  deflectionRatio: number;
  momentOk: boolean;
  deflectionOk: boolean;
  ok: boolean;
}

export function computeBeam(inputs: BeamInputs): BeamResults {
  const { span, udl, elasticModulus, inertia, sectionModulus, yieldStrength, deflectionLimit } = inputs;
  if (!(span > 0)) throw new Error('Span must be greater than 0');
  if (!(udl >= 0)) throw new Error('Load cannot be negative');
  if (!(elasticModulus > 0)) throw new Error('Elastic modulus must be greater than 0');
  if (!(inertia > 0)) throw new Error('Inertia must be greater than 0');
  if (!(sectionModulus > 0)) throw new Error('Section modulus must be greater than 0');
  if (!(yieldStrength > 0)) throw new Error('Yield strength must be greater than 0');
  if (!(deflectionLimit > 0)) throw new Error('Deflection limit must be greater than 0');

  const spanMm = span * 1000;
  const momentNmm = (udl * spanMm * spanMm) / 8;
  const moment = momentNmm / 1e6;
  const stress = momentNmm / sectionModulus;
  const deflection = (5 * udl * spanMm ** 4) / (384 * elasticModulus * inertia);
  const allowedDeflection = spanMm / deflectionLimit;

  return {
    moment,
    stress,
    utilisation: stress / yieldStrength,
    deflection,
    allowedDeflection,
    deflectionRatio: deflection > 0 ? spanMm / deflection : Number.POSITIVE_INFINITY,
    momentOk: stress <= yieldStrength,
    deflectionOk: deflection <= allowedDeflection,
    ok: stress <= yieldStrength && deflection <= allowedDeflection,
  };
}
