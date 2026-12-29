export interface SteelSection {
  id: string;
  name: string;
  depthMm: number;
  widthMm: number;
  massKgPerM: number;
  inertiaCm4: number; // Ixx
  plasticModulusCm3: number; // Wpl,x
  shearAreaCm2: number; // Avz
}

export const STEEL_SECTIONS: SteelSection[] = [
  {
    id: 'ipe240',
    name: 'IPE 240',
    depthMm: 240,
    widthMm: 120,
    massKgPerM: 30.7,
    inertiaCm4: 3892,
    plasticModulusCm3: 366.6,
    shearAreaCm2: 19.1,
  },
  {
    id: 'ipe300',
    name: 'IPE 300',
    depthMm: 300,
    widthMm: 150,
    massKgPerM: 42.2,
    inertiaCm4: 8356,
    plasticModulusCm3: 628.4,
    shearAreaCm2: 25.7,
  },
  {
    id: 'ipe360',
    name: 'IPE 360',
    depthMm: 360,
    widthMm: 170,
    massKgPerM: 57.1,
    inertiaCm4: 16270,
    plasticModulusCm3: 1019,
    shearAreaCm2: 35.1,
  },
  {
    id: 'ub406',
    name: 'UB 406x178x67',
    depthMm: 409.4,
    widthMm: 178.8,
    massKgPerM: 67.1,
    inertiaCm4: 24331,
    plasticModulusCm3: 1346,
    shearAreaCm2: 38.6,
  },
  {
    id: 'heb280',
    name: 'HEB 280',
    depthMm: 280,
    widthMm: 280,
    massKgPerM: 103,
    inertiaCm4: 19270,
    plasticModulusCm3: 1534,
    shearAreaCm2: 41.1,
  },
];

export type SupportType = 'simply-supported' | 'cantilever';

export interface BeamInput {
  spanM: number;
  udlKnPerM: number; // Factored uniform load w (kN/m)
  pointLoadKn: number; // Factored point load P at midspan (or tip for cantilever)
  steelGradeMpa: 275 | 355;
  section: SteelSection;
  supportType: SupportType;
}

export interface BeamSample {
  xM: number;
  shearKn: number;
  momentKnm: number;
  deflectionMm: number;
}

export interface BeamAnalysisResult {
  reactionLeftKn: number;
  reactionRightKn: number;
  maxShearKn: number;
  maxMomentKnm: number;
  momentCapacityKnm: number;
  shearCapacityKn: number;
  bendingUtilization: number;
  shearUtilization: number;
  maxDeflectionMm: number;
  deflectionLimitMm: number;
  deflectionPass: boolean;
  overallPass: boolean;
  samples: BeamSample[];
}

export function analyzeSteelBeam(input: BeamInput): BeamAnalysisResult {
  const L = Math.max(0.5, input.spanM);
  const w = Math.max(0, input.udlKnPerM);
  const P = Math.max(0, input.pointLoadKn);
  const fy = input.steelGradeMpa; // MPa = N/mm^2
  const E = 210000; // MPa for structural steel
  const I = input.section.inertiaCm4 * 1e4; // mm^4
  const Wpl = input.section.plasticModulusCm3 * 1e3; // mm^3
  const Av = input.section.shearAreaCm2 * 1e2; // mm^2

  let ra = 0;
  let rb = 0;
  let maxMoment = 0;
  let maxShear = 0;
  let maxDeflMm = 0;

  const samples: BeamSample[] = [];
  const steps = 40;

  if (input.supportType === 'simply-supported') {
    ra = (w * L) / 2 + P / 2;
    rb = ra;
    maxShear = ra;
    maxMoment = (w * L * L) / 8 + (P * L) / 4;

    // Serviceability unfactored deflection estimate (~w/1.4)
    const Lmm = L * 1000;
    const wUnfactored = w / 1.4; // N/mm == kN/m
    const pUnfactored = (P / 1.4) * 1000; // N
    maxDeflMm =
      (5 * wUnfactored * Math.pow(Lmm, 4)) / (384 * E * I) +
      (pUnfactored * Math.pow(Lmm, 3)) / (48 * E * I);

    for (let i = 0; i <= steps; i++) {
      const x = (L * i) / steps;
      const V = x < L / 2 ? ra - w * x : ra - w * x - P;
      const M =
        x <= L / 2
          ? ra * x - (w * x * x) / 2
          : ra * x - (w * x * x) / 2 - P * (x - L / 2);
      const u = x / L;
      const deflShape = Math.sin(Math.PI * u);
      samples.push({
        xM: Math.round(x * 100) / 100,
        shearKn: Math.round(V * 100) / 100,
        momentKnm: Math.round(M * 100) / 100,
        deflectionMm: Math.round(maxDeflMm * deflShape * 100) / 100,
      });
    }
  } else {
    // Cantilever fixed at x = 0, free at x = L
    ra = w * L + P;
    rb = 0;
    maxShear = ra;
    maxMoment = (w * L * L) / 2 + P * L;

    const Lmm = L * 1000;
    const wUnfactored = w / 1.4;
    const pUnfactored = (P / 1.4) * 1000;
    maxDeflMm =
      (wUnfactored * Math.pow(Lmm, 4)) / (8 * E * I) +
      (pUnfactored * Math.pow(Lmm, 3)) / (3 * E * I);

    for (let i = 0; i <= steps; i++) {
      const x = (L * i) / steps;
      const V = w * (L - x) + P;
      const M = -(w * Math.pow(L - x, 2)) / 2 - P * (L - x);
      const u = x / L;
      const deflShape = (u * u * (3 - u)) / 2;
      samples.push({
        xM: Math.round(x * 100) / 100,
        shearKn: Math.round(V * 100) / 100,
        momentKnm: Math.round(M * 100) / 100,
        deflectionMm: Math.round(maxDeflMm * deflShape * 100) / 100,
      });
    }
  }

  // Eurocode 3 plastic moment and shear resistance (gamma_M0 = 1.0)
  const momentCapacityKnm = (Wpl * fy) / 1e6;
  const shearCapacityKn = (Av * (fy / Math.sqrt(3))) / 1000;
  const bendingUtilization = momentCapacityKnm > 0 ? maxMoment / momentCapacityKnm : 99;
  const shearUtilization = shearCapacityKn > 0 ? maxShear / shearCapacityKn : 99;
  const deflectionLimitMm = (L * 1000) / 360;
  const deflectionPass = maxDeflMm <= deflectionLimitMm;
  const overallPass = bendingUtilization <= 1.0 && shearUtilization <= 1.0 && deflectionPass;

  return {
    reactionLeftKn: Math.round(ra * 100) / 100,
    reactionRightKn: Math.round(rb * 100) / 100,
    maxShearKn: Math.round(maxShear * 100) / 100,
    maxMomentKnm: Math.round(maxMoment * 100) / 100,
    momentCapacityKnm: Math.round(momentCapacityKnm * 100) / 100,
    shearCapacityKn: Math.round(shearCapacityKn * 100) / 100,
    bendingUtilization: Math.round(bendingUtilization * 1000) / 1000,
    shearUtilization: Math.round(shearUtilization * 1000) / 1000,
    maxDeflectionMm: Math.round(maxDeflMm * 100) / 100,
    deflectionLimitMm: Math.round(deflectionLimitMm * 100) / 100,
    deflectionPass,
    overallPass,
    samples,
  };
}
