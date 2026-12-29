import { analyzeSteelBeam, STEEL_SECTIONS, type SupportType } from './structuralMath';
import type { CadEntity } from './cadParser';

export interface GhostTextSuggestion {
  id: string;
  ghostText: string;
  confidence: number;
  label: string;
  alternates: string[];
}

export interface VectorAnchorPoint {
  id: string;
  x: number;
  y: number;
  cx1: number;
  cy1: number;
  cx2: number;
  cy2: number;
}

export interface VectorDynamicSketch {
  phiRadius: number;
  centerX: number;
  centerY: number;
  mirrorAxisX: number;
  snapLines: { x1: number; y1: number; x2: number; y2: number; label: string }[];
  tangentGuides: { x1: number; y1: number; x2: number; y2: number }[];
  boundingBox: { x: number; y: number; w: number; h: number };
}

export interface CadDynamicSketch {
  closingLine: { x1: number; y1: number; x2: number; y2: number; lengthMm: number; label: string } | null;
  offsetGhost: { x1: number; y1: number; x2: number; y2: number; offsetMm: number } | null;
  dimensionChain: { x1: number; y1: number; x2: number; y2: number; label: string } | null;
  snapNode: { x: number; y: number; kind: 'ENDPOINT' | 'MIDPOINT' | 'GRID' };
}

export interface StructDynamicGhost {
  recommendedSectionId: string;
  recommendedSectionName: string;
  massSavingsPct: number;
  unityRatio: number;
  samples: { xM: number; momentKnm: number; shearKn: number; deflectionMm: number }[];
  note: string;
}

/**
 * Predicts inline greyed-out continuation text directly after the user's cursor in Hi Writer.
 * Reacts dynamically to the trailing phrase and document context.
 */
export function predictWriterContinuation(currentText: string, docTitle = ''): GhostTextSuggestion {
  const lower = `${docTitle} ${currentText}`.toLowerCase();
  const trimmed = currentText.trim();

  if (lower.includes('escalat') || lower.includes('non-conform') || lower.includes('audit')) {
    return {
      id: 'w-audit',
      label: 'ISO 9001 Escalation',
      confidence: 94,
      ghostText:
        ' Any deviation logged beyond 24 hours automatically notifies the Site Lead and Quality Officer with a mandatory 48-hour corrective action closeout.',
      alternates: [
        ' Retain signed verification artifacts in immutable storage for a minimum of seven (7) operational years per ISO 9001 Clause 7.5.',
        ' Attach automated SHA-256 checksums to each quarterly audit packet prior to external sign-off.',
      ],
    };
  }

  if (lower.includes('sla') || lower.includes('uptime') || lower.includes('telemetry') || lower.includes('latency')) {
    return {
      id: 'w-sla',
      label: 'SLA Metric Clause',
      confidence: 92,
      ghostText:
        ' measured across a rolling 30-day UTC window, excluding scheduled maintenance announced at least 72 hours in advance.',
      alternates: [
        ' with automated failover alerting triggered when p99 ingestion latency exceeds 180 ms for three consecutive sampling intervals.',
        ' and reconciled weekly against raw node telemetry exported to CSV and archived PDF control sheets.',
      ],
    };
  }

  if (lower.includes('safety') || lower.includes('ppe') || lower.includes('hazard') || lower.includes('lockout')) {
    return {
      id: 'w-safety',
      label: 'HSE Control Step',
      confidence: 95,
      ghostText:
        ' Verify zero-energy isolation using calibrated lockout/tagout (LOTO) verification before personnel enter the service perimeter.',
      alternates: [
        ' Obtain dual supervisor sign-off on Permit-to-Work Form PTW-04 before energizing high-voltage distribution cabinets.',
        ' Immediately halt work and convene a toolbox safety briefing if site wind gusts exceed 45 km/h.',
      ],
    };
  }

  if (lower.includes('budget') || lower.includes('cost') || lower.includes('variance') || lower.includes('forecast')) {
    return {
      id: 'w-cost',
      label: 'Financial Control',
      confidence: 89,
      ghostText:
        ' Variances exceeding ±5% against the approved baseline require written justification and CFO-delegate sign-off prior to month-end close.',
      alternates: [
        ' Re-forecast remaining capital contingencies quarterly using updated supplier lead times and live bill-of-quantities schedules.',
        ' Link each cost-center line item directly to the Q4 Operating Ledger workbook for traceable reconciliation.',
      ],
    };
  }

  if (trimmed.length < 18) {
    return {
      id: 'w-intro',
      label: 'SOP Opening',
      confidence: 88,
      ghostText:
        ' This controlled procedure defines operational tolerances, verification cadence, ownership responsibilities, and audit retention controls.',
      alternates: [
        ' Scope covers all engineering, operations, and clinical support workstations governed under Revision 4.2.',
        ' Effective immediately upon approval by the Department Lead and Quality Assurance Officer.',
      ],
    };
  }

  return {
    id: 'w-general',
    label: 'Contextual Continuation',
    confidence: 86,
    ghostText:
      ' Responsible owners shall review completion checkpoints weekly, record exceptions in the revision log, and circulate final sign-offs before release.',
    alternates: [
      ' Cross-reference supporting calculations in Appendix A and preserve versioned PDF snapshots for compliance traceability.',
      ' Next action: confirm target freeze date with stakeholders and mark status as In Review prior to publication.',
    ],
  };
}

/**
 * Predicts live inline SOAP/progress text directly inside Hi Clinical's notes editor.
 */
export function predictClinicalSoapContinuation(text: string, chiefComplaint = ''): GhostTextSuggestion {
  const lower = `${chiefComplaint} ${text}`.toLowerCase();

  if (lower.includes('chest') || lower.includes('angina') || lower.includes('troponin') || lower.includes('dyspnea')) {
    return {
      id: 'c-acs',
      label: 'ESC 0h/3h ACS Pathway',
      confidence: 94,
      ghostText:
        ' Serial hs-Troponin I at 0h and 3h with continuous telemetry monitoring; repeat 12-lead ECG if chest pressure recurs. Hold Metformin 48h prior to any iodinated contrast angiography.',
      alternates: [
        ' HEART score calculated on admission; prioritize cardiology consult if delta hs-Troponin exceeds ESC rule-in cutoff.',
        ' Continue dual antiplatelet therapy, high-intensity statin, and titrate beta-blocker to resting HR 55–65 bpm.',
      ],
    };
  }

  if (lower.includes('fever') || lower.includes('cough') || lower.includes('pneumonia') || lower.includes('sepsis')) {
    return {
      id: 'c-resp',
      label: 'CAP / Sepsis Bundle',
      confidence: 91,
      ghostText:
        ' Obtain two sets of blood cultures prior to empiric beta-lactam + macrolide initiation, trend serum lactate at 3h, and reassess SpO₂ target 92–96%.',
      alternates: [
        ' Calculate CURB-65 severity score and confirm penicillin allergy alternatives before finalizing antibiotic order.',
        ' Re-evaluate fluid responsiveness and repeat chest radiograph only if clinical trajectory fails to improve at 48–72h.',
      ],
    };
  }

  if (lower.includes('acl') || lower.includes('post-op') || lower.includes('knee') || lower.includes('rehab')) {
    return {
      id: 'c-ortho',
      label: 'Post-Op Ortho Plan',
      confidence: 90,
      ghostText:
        ' Surgical portals clean, dry, and intact without erythema. Advance closed-chain quadriceps strengthening and target full symmetric extension by Week 8.',
      alternates: [
        ' Assess Lachman endpoint stability and monitor calf circumference for any signs of postoperative DVT.',
        ' Coordinate outpatient physical therapy progression prior to return-to-run clearance at Month 4.',
      ],
    };
  }

  return {
    id: 'c-gen',
    label: 'Clinical Plan Continuation',
    confidence: 87,
    ghostText:
      ' Reviewed allergies, renal dosing adjustments, and active medication reconciliation. Follow-up labs and return precautions discussed with patient.',
    alternates: [
      ' Document differential diagnoses ranked by acuity and link supporting guideline evidence before signing note.',
      ' Schedule outpatient reassessment in 14 days with trend vitals and symptom diary.',
    ],
  };
}

/**
 * Predicts inline greyed-out code completion inside Hi Code directly tied to active file content.
 */
export function predictCodeGhostLine(fileName: string, content: string): GhostTextSuggestion {
  const lower = `${fileName} ${content}`.toLowerCase();

  if (lower.includes('telemetry') || lower.includes('buffer') || lower.includes('flush')) {
    return {
      id: 'cd-ring',
      label: 'Backpressure Guard',
      confidence: 94,
      ghostText: 'if (this.buffer.length >= MAX_BATCH_SIZE) { await this.flush(); }',
      alternates: [
        'if (Number.isNaN(Date.parse(reading.timestampIso))) throw new RangeError("Invalid ISO timestamp");',
        'stop(): void { if (this.flushTimer) clearInterval(this.flushTimer); void this.flush(); }',
      ],
    };
  }

  if (lower.includes('auth') || lower.includes('token') || lower.includes('jwt')) {
    return {
      id: 'cd-auth',
      label: 'Constant-Time Check',
      confidence: 92,
      ghostText: 'if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return res.status(401).end();',
      alternates: [
        'if (payload.exp <= Math.floor(Date.now() / 1000)) throw new Error("Token expired");',
        'res.setHeader("Cache-Control", "no-store");',
      ],
    };
  }

  if (lower.includes('sql') || lower.includes('schema') || lower.includes('select')) {
    return {
      id: 'cd-sql',
      label: 'Indexed Query Hint',
      confidence: 90,
      ghostText: 'CREATE INDEX CONCURRENTLY idx_events_created_at ON events (created_at DESC);',
      alternates: [
        'WHERE status = $1 AND updated_at >= NOW() - INTERVAL \'30 days\'',
        'LIMIT 250 OFFSET $2;',
      ],
    };
  }

  return {
    id: 'cd-gen',
    label: 'Boundary Guard',
    confidence: 88,
    ghostText: 'if (!input) { throw new Error("Missing required payload"); }',
    alternates: [
      'return Object.freeze({ ok: true, timestamp: new Date().toISOString() });',
      'try { return await handler(ctx); } catch (err) { log.error(err); throw err; }',
    ],
  };
}

/**
 * Computes real-time adaptive vector sketch geometry around the user's editable Bézier nodes.
 * Every drag of an anchor point or control handle updates the golden-ratio ring, symmetry axis,
 * tangent rays, and bounding guides dynamically.
 */
export function computeVectorDynamicSketch(nodes: VectorAnchorPoint[]): VectorDynamicSketch {
  if (nodes.length === 0) {
    return {
      phiRadius: 96,
      centerX: 260,
      centerY: 220,
      mirrorAxisX: 260,
      snapLines: [],
      tangentGuides: [],
      boundingBox: { x: 164, y: 124, w: 192, h: 192 },
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const n of nodes) {
    minX = Math.min(minX, n.x);
    maxX = Math.max(maxX, n.x);
    minY = Math.min(minY, n.y);
    maxY = Math.max(maxY, n.y);
  }

  const w = Math.max(40, maxX - minX);
  const h = Math.max(40, maxY - minY);
  const centerX = Math.round((minX + maxX) / 2);
  const centerY = Math.round((minY + maxY) / 2);
  const phiRadius = Math.round((Math.max(w, h) / 2) * 1.18);

  const tangentGuides = nodes.flatMap((n) => [
    { x1: n.x, y1: n.y, x2: n.cx1, y2: n.cy1 },
    { x1: n.x, y1: n.y, x2: n.cx2, y2: n.cy2 },
  ]);

  const snapLines = [
    { x1: minX - 28, y1: centerY, x2: maxX + 28, y2: centerY, label: `CL Y:${centerY}` },
    { x1: centerX, y1: minY - 28, x2: centerX, y2: maxY + 28, label: `SYM X:${centerX}` },
    { x1: minX - 18, y1: minY, x2: maxX + 18, y2: minY, label: `TOP ${Math.round(minY)}` },
  ];

  return {
    phiRadius,
    centerX,
    centerY,
    mirrorAxisX: centerX,
    snapLines,
    tangentGuides,
    boundingBox: { x: minX - 16, y: minY - 16, w: w + 32, h: h + 32 },
  };
}

/**
 * Computes a live dynamic rubber-band closing sketch from the user's CAD drawing history.
 */
export function computeCadDynamicSketch(entities: CadEntity[], lastCursor = { x: 420, y: 240 }): CadDynamicSketch {
  const lineEntities = entities.filter((e) => e.type === 'line' && e.x2 !== undefined && e.y2 !== undefined);
  if (lineEntities.length === 0) {
    return {
      closingLine: {
        x1: 120,
        y1: 120,
        x2: 360,
        y2: 120,
        lengthMm: 2400,
        label: 'GHOST · 2,400 mm @ 0°',
      },
      offsetGhost: null,
      dimensionChain: { x1: 120, y1: 96, x2: 360, y2: 96, label: '2,400 mm' },
      snapNode: { x: Math.round(lastCursor.x / 20) * 20, y: Math.round(lastCursor.y / 20) * 20, kind: 'GRID' },
    };
  }

  const last = lineEntities[lineEntities.length - 1];
  const first = lineEntities[0];
  const lx = last.x2 ?? last.x1;
  const ly = last.y2 ?? last.y1;

  // Suggest closing polygon or orthogonal continuation from last drawn segment
  const dx = first.x1 - lx;
  const dy = first.y1 - ly;
  const dist = Math.hypot(dx, dy);

  const targetX = dist > 20 ? first.x1 : lx + 120;
  const targetY = dist > 20 ? first.y1 : ly;
  const lengthPx = Math.hypot(targetX - lx, targetY - ly);
  const lengthMm = Math.round(lengthPx * 10);

  return {
    closingLine: {
      x1: lx,
      y1: ly,
      x2: targetX,
      y2: targetY,
      lengthMm,
      label: `GHOST CLOSE · ${lengthMm.toLocaleString()} mm`,
    },
    offsetGhost: {
      x1: last.x1,
      y1: last.y1 - 22,
      x2: lx,
      y2: ly - 22,
      offsetMm: 220,
    },
    dimensionChain: {
      x1: Math.min(last.x1, lx),
      y1: Math.min(last.y1, ly) - 34,
      x2: Math.max(last.x1, lx),
      y2: Math.min(last.y1, ly) - 34,
      label: `${Math.round(Math.hypot(lx - last.x1, ly - last.y1) * 10).toLocaleString()} mm`,
    },
    snapNode: { x: lx, y: ly, kind: 'ENDPOINT' },
  };
}

/**
 * Computes live structural optimization ghost curve directly overlaid on BMD/SFD/Deflection diagrams.
 * Re-solves Eurocode 3 capacity dynamically whenever Span, UDL, Point Load, or steel grade changes.
 */
export function computeStructDynamicGhost(
  spanM: number,
  udlKnPerM: number,
  pointLoadKn: number,
  currentSectionId: string,
  steelGradeMpa: 275 | 355,
  supportType: SupportType = 'simply-supported',
  loadFactor = 1.35,
): StructDynamicGhost {
  const currentSec = STEEL_SECTIONS.find((s) => s.id === currentSectionId) ?? STEEL_SECTIONS[0];

  // Pick lightest passing section targeting utilization <= 0.88 for value engineering
  const sorted = [...STEEL_SECTIONS].sort((a, b) => a.massKgPerM - b.massKgPerM);
  let best = sorted[sorted.length - 1];
  let bestAnalysis = analyzeSteelBeam({
    spanM,
    udlKnPerM: udlKnPerM * loadFactor,
    pointLoadKn: pointLoadKn * loadFactor,
    steelGradeMpa,
    supportType,
    section: best,
  });

  for (const sec of sorted) {
    const res = analyzeSteelBeam({
      spanM,
      udlKnPerM: udlKnPerM * loadFactor,
      pointLoadKn: pointLoadKn * loadFactor,
      steelGradeMpa,
      supportType,
      section: sec,
    });
    const maxUtil = Math.max(res.bendingUtilization, res.shearUtilization);
    if (res.overallPass && maxUtil <= 0.88) {
      best = sec;
      bestAnalysis = res;
      break;
    }
  }

  const massSavingsPct = Math.round(((currentSec.massKgPerM - best.massKgPerM) / currentSec.massKgPerM) * 100);
  const unityRatio = Math.max(bestAnalysis.bendingUtilization, bestAnalysis.shearUtilization);

  const note =
    best.id === currentSec.id
      ? `${best.name} is already optimal (${unityRatio.toFixed(2)} unity).`
      : massSavingsPct > 0
      ? `Ghost optimum: ${best.name} saves ${massSavingsPct}% steel mass (unity ${unityRatio.toFixed(2)}).`
      : `Ghost upgrade: ${best.name} restores passing Eurocode 3 capacity (unity ${unityRatio.toFixed(2)}).`;

  return {
    recommendedSectionId: best.id,
    recommendedSectionName: best.name,
    massSavingsPct,
    unityRatio,
    samples: bestAnalysis.samples,
    note,
  };
}

/**
 * Generates inline forecast ghost values for Hi Sheets cells based on observed numeric series.
 */
export function computeSheetsGhostForecast(values: number[]): number[] {
  const clean = values.filter((v) => Number.isFinite(v));
  if (clean.length === 0) return [0, 0, 0];
  if (clean.length === 1) {
    const base = clean[0];
    return [Math.round(base * 1.04), Math.round(base * 1.08), Math.round(base * 1.12)];
  }
  const avgGrowth = (clean[clean.length - 1] - clean[0]) / Math.max(1, clean.length - 1);
  const last = clean[clean.length - 1];
  return [
    Math.round(last + avgGrowth),
    Math.round(last + avgGrowth * 2),
    Math.round(last + avgGrowth * 3),
  ];
}

/**
 * Generates live contextual slide bullet suggestions adapting to slide title & existing content.
 */
export function predictSlideGhostBullet(title: string, bullets: string[]): GhostTextSuggestion {
  const lower = `${title} ${bullets.join(' ')}`.toLowerCase();

  if (lower.includes('q4') || lower.includes('revenue') || lower.includes('board') || lower.includes('kpi')) {
    return {
      id: 'sl-kpi',
      label: 'Board Metric',
      confidence: 92,
      ghostText: 'Operating margin expanded +280 bps YoY while keeping engineering run-rate 3.4% under forecast.',
      alternates: [
        'All 11 unified workbenches reached v2.0 visual parity with zero critical client regressions.',
        'Recommend approving Q1 capacity expansion tied to 99.96% rolling telemetry SLA.',
      ],
    };
  }

  if (lower.includes('roadmap') || lower.includes('phase') || lower.includes('week') || lower.includes('launch')) {
    return {
      id: 'sl-road',
      label: 'Milestone Gate',
      confidence: 90,
      ghostText: 'Gate Review: complete backend proxy integration, role-based access tests, and sign-off before GA.',
      alternates: [
        'Parallel track: deploy local Hugging Face inference containers for offline CAD & clinical review.',
        'Freeze export schemas (.docx, .xlsx, .pptx, .ifc, .dwg) ahead of partner onboarding.',
      ],
    };
  }

  return {
    id: 'sl-gen',
    label: 'Executive Takeaway',
    confidence: 87,
    ghostText: 'Key decision: align owners, freeze deliverables, and validate export readiness at Friday review.',
    alternates: [
      'Highlight quantifiable delta versus baseline rather than qualitative feature descriptions.',
      'Include one visual proof metric anchored to the 12-column grid.',
    ],
  };
}
