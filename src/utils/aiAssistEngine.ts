import type { AppModuleId } from '../types/workspace';

export type AiProviderMode =
  | 'backend-proxy'
  | 'local-hf'
  | 'ollama'
  | 'vllm'
  | 'custom-rest';

export type GhostDisplayMode = 'overlay' | 'split' | 'hidden';
export type HudDensity = 'minimal' | 'adaptive' | 'tactical';
export type ContextScope = 'selection' | 'active-file' | 'workspace';
export type ProposalStatus = 'pending' | 'accepted' | 'rejected';
export type WorkflowPhase = 'Concept' | 'Drafting' | 'Refining' | 'Review' | 'Final';

export interface AiPrivacyControls {
  shareSelection: boolean;
  shareActiveLayer: boolean;
  shareFileMetadata: boolean;
  shareSensitiveRecords: boolean;
}

export interface AiSettings {
  provider: AiProviderMode;
  endpointUrl: string;
  envSlotName: string;
  hfModelRepo: string;
  temperature: number;
  maxTokens: number;
  contextScope: ContextScope;
  ghostMode: GhostDisplayMode;
  ghostOpacity: number;
  hudDensity: HudDensity;
  autoPredict: boolean;
  privacy: AiPrivacyControls;
}

export interface GhostProposal {
  id: string;
  appId: AppModuleId;
  title: string;
  category: string;
  summary: string;
  rationale: string;
  confidence: number;
  previewText: string;
  anchorLabel: string;
  /** Target coordinates inside normalized 0-100 HUD viewport space */
  anchorX: number;
  anchorY: number;
}

export interface HudTelemetryState {
  phase: WorkflowPhase;
  phaseIndex: number; // 0..4
  progressPct: number; // 0..100
  acceptedCount: number;
  rejectedCount: number;
  pendingCount: number;
  totalCount: number;
  avgConfidence: number;
  ringSegments: number;
  vectorAngleDeg: number;
}

export const LOCAL_HF_MODELS = [
  {
    id: 'Qwen/Qwen2.5-Coder-7B-Instruct',
    label: 'Qwen 2.5 Coder 7B Instruct',
    specialty: 'Code, CAD scripts, formulas',
  },
  {
    id: 'deepseek-ai/DeepSeek-Coder-V2-Lite-Instruct',
    label: 'DeepSeek Coder V2 Lite',
    specialty: 'Multi-language systems refactoring',
  },
  {
    id: 'meta-llama/Llama-3.3-8B-Instruct',
    label: 'Llama 3.3 8B Instruct',
    specialty: 'Executive docs, slides & reasoning',
  },
  {
    id: 'BioMistral/BioMistral-7B',
    label: 'BioMistral 7B',
    specialty: 'Clinical SOAP notes & literature assays',
  },
  {
    id: 'mistralai/Mistral-7B-Instruct-v0.3',
    label: 'Mistral 7B Instruct v0.3',
    specialty: 'General architecture & engineering Q&A',
  },
] as const;

export const DEFAULT_PRIVACY_CONTROLS: AiPrivacyControls = {
  shareSelection: true,
  shareActiveLayer: true,
  shareFileMetadata: true,
  shareSensitiveRecords: false,
};

export const DEFAULT_AI_SETTINGS: AiSettings = {
  provider: 'backend-proxy',
  endpointUrl: '/api/assistant/chat',
  envSlotName: 'GEMINI_API_KEY',
  hfModelRepo: 'Qwen/Qwen2.5-Coder-7B-Instruct',
  temperature: 0.25,
  maxTokens: 1024,
  contextScope: 'active-file',
  ghostMode: 'overlay',
  ghostOpacity: 0.62,
  hudDensity: 'adaptive',
  autoPredict: true,
  privacy: DEFAULT_PRIVACY_CONTROLS,
};

export const WORKSPACE_PROPOSALS: Record<AppModuleId, GhostProposal[]> = {
  overview: [
    {
      id: 'ov-1',
      appId: 'overview',
      title: 'Pin high-frequency workflow pair',
      category: 'Navigation',
      summary: 'Group Hi Arch + Hi Struct for coordinated North Wing structural review.',
      rationale: 'Both share active Rev 4 model references in Recent Files.',
      confidence: 92,
      previewText: 'Pin: [Hi Arch, Hi Struct, Hi CAD]',
      anchorLabel: 'STAGE A1',
      anchorX: 72,
      anchorY: 36,
    },
    {
      id: 'ov-2',
      appId: 'overview',
      title: 'Sync local Hugging Face profile',
      category: 'Model Routing',
      summary: 'Bind BioMistral-7B strictly to Hi Clinical and Qwen2.5-Coder to Hi Code.',
      rationale: 'Domain-matched local models minimize latency and keep data local.',
      confidence: 88,
      previewText: 'Route: code→Qwen2.5 · clinical→BioMistral',
      anchorLabel: 'ROUTER',
      anchorX: 28,
      anchorY: 64,
    },
  ],
  code: [
    {
      id: 'code-1',
      appId: 'code',
      title: 'Bounded ring buffer backpressure',
      category: 'Refactor',
      summary: 'Cap pending telemetry queue at 2,048 samples and emit overflow warning.',
      rationale: 'Prevents unbounded heap growth during downstream collector stalls.',
      confidence: 94,
      previewText: 'if (this.buffer.length >= MAX_BATCH) this.flush();',
      anchorLabel: 'L28:INGEST',
      anchorX: 54,
      anchorY: 46,
    },
    {
      id: 'code-2',
      appId: 'code',
      title: 'Graceful shutdown timer guard',
      category: 'Reliability',
      summary: 'Add stop() method calling clearInterval and draining remaining readings.',
      rationale: 'Avoids dangling event loop handles in integration test suites.',
      confidence: 91,
      previewText: 'stop(): void { if (this.flushTimer) clearInterval(this.flushTimer); this.flush(); }',
      anchorLabel: 'L36:LIFECYCLE',
      anchorX: 58,
      anchorY: 62,
    },
    {
      id: 'code-3',
      appId: 'code',
      title: 'Strict finite-timestamp assertion',
      category: 'Validation',
      summary: 'Validate Date.parse(reading.timestampIso) before buffering.',
      rationale: 'Rejects malformed ISO strings at the ingestion boundary.',
      confidence: 87,
      previewText: 'if (Number.isNaN(Date.parse(reading.timestampIso))) throw new RangeError("Invalid ISO timestamp");',
      anchorLabel: 'L26:GUARD',
      anchorX: 48,
      anchorY: 36,
    },
  ],
  vector: [
    {
      id: 'vec-1',
      appId: 'vector',
      title: 'Optical golden-ratio outer ring',
      category: 'Geometry',
      summary: 'Add concentric dashed guide ring scaled to φ = 1.618 around the emblem.',
      rationale: 'Improves mark legibility when scaled down to 16×16 favicon sizes.',
      confidence: 90,
      previewText: 'circle(cx=260, cy=220, r=105) · φ-safe-area',
      anchorLabel: 'ARTBOARD φ',
      anchorX: 34,
      anchorY: 44,
    },
    {
      id: 'vec-2',
      appId: 'vector',
      title: 'Symmetric corner tangent handles',
      category: 'Bezier',
      summary: 'Align cubic Bezier control handles vertically to eliminate flat shoulder pinch.',
      rationale: 'Matches precision squircle curvature at 22% radius ratio.',
      confidence: 86,
      previewText: 'C 185,112 335,112 335,220',
      anchorLabel: 'NODE B4',
      anchorX: 60,
      anchorY: 34,
    },
    {
      id: 'vec-3',
      appId: 'vector',
      title: 'Monochrome clearance lockup',
      category: 'Brand System',
      summary: 'Generate 1× margin bounding frame around wordmark + monogram.',
      rationale: 'Documents minimum clear-space rule for architectural signage.',
      confidence: 84,
      previewText: 'padding: 32px · min-width: 140px',
      anchorLabel: 'LOCKUP',
      anchorX: 66,
      anchorY: 62,
    },
  ],
  raster: [
    {
      id: 'ras-1',
      appId: 'raster',
      title: 'Architectural vertical straighten',
      category: 'Perspective',
      summary: 'Correct 1.4° wide-angle keystone convergence on concrete piers.',
      rationale: 'Restores true vertical plumb lines across the atrium columns.',
      confidence: 93,
      previewText: 'Keystone V: -1.4° · Crop Safe: 98.2%',
      anchorLabel: 'PIER GRID',
      anchorX: 38,
      anchorY: 40,
    },
    {
      id: 'ras-2',
      appId: 'raster',
      title: 'Skylight highlight recovery mask',
      category: 'Tone',
      summary: 'Feather -0.65 EV linear mask over upper skylight beams.',
      rationale: 'Preserves concrete board-form texture inside brightest sun shafts.',
      confidence: 89,
      previewText: 'Exposure: -0.65 EV · Contrast: +12%',
      anchorLabel: 'MASK M1',
      anchorX: 62,
      anchorY: 26,
    },
    {
      id: 'ras-3',
      appId: 'raster',
      title: 'Navy glass reflection color split',
      category: 'Grade',
      summary: 'Cool shadows toward #0b1c36 while keeping sunlit concrete neutral.',
      rationale: 'Creates balanced cinema-grade tonal separation.',
      confidence: 85,
      previewText: 'Shadow Tint: 215° / 22% · Saturation: 108%',
      anchorLabel: 'LUT 04',
      anchorX: 48,
      anchorY: 70,
    },
  ],
  arch: [
    {
      id: 'arch-1',
      appId: 'arch',
      title: 'Cantilevered south entry canopy',
      category: 'Envelope',
      summary: 'Extend 2,400 mm glazed steel canopy over Reception Lobby entrance.',
      rationale: 'Provides solar shading and weather shelter per passive envelope guide.',
      confidence: 91,
      previewText: 'Canopy: 4,200 × 2,400 mm · Clearance: 3,050 mm',
      anchorLabel: 'GRID A–B/3',
      anchorX: 34,
      anchorY: 76,
    },
    {
      id: 'arch-2',
      appId: 'arch',
      title: '1,200 mm ADA egress corridor',
      category: 'Code Check',
      summary: 'Shift internal door B-2 swing radius 180 mm north for clear turning circle.',
      rationale: 'Guarantees 1,500 mm wheelchair turnaround clearance inside lobby.',
      confidence: 95,
      previewText: 'Turn Circle: Ø1,500 mm · Egress: PASS',
      anchorLabel: 'DOOR D-02',
      anchorX: 45,
      anchorY: 56,
    },
    {
      id: 'arch-3',
      appId: 'arch',
      title: 'Linear acoustic baffle grid',
      category: 'Interior',
      summary: 'Add ceiling baffle spacing at 600 mm centers above Engineering Studio.',
      rationale: 'Brings RT60 reverberation from 1.1s down to 0.55s.',
      confidence: 83,
      previewText: 'RT60 Target: 0.55s · 14× Timber/Steel Baffles',
      anchorLabel: 'STUDIO CLG',
      anchorX: 64,
      anchorY: 42,
    },
  ],
  cad: [
    {
      id: 'cad-1',
      appId: 'cad',
      title: 'Fire-rated stair riser enclosure',
      category: 'Revision Cloud',
      summary: 'Insert 120-min gypsum shaft wall around East stair core (Grid C–D).',
      rationale: 'Aligns drawing with updated egress revision comment REV-07.',
      confidence: 94,
      previewText: 'LAYER: A-REVCLOUD · REI 120 · W=200mm',
      anchorLabel: 'CORE D-2',
      anchorX: 74,
      anchorY: 54,
    },
    {
      id: 'cad-2',
      appId: 'cad',
      title: 'HVAC supply riser coordination',
      category: 'MEP Clash',
      summary: 'Offset 450×300 mm duct 320 mm west to clear steel girder line B.',
      rationale: 'Eliminates hard clash detected in Level 02 coordination overlay.',
      confidence: 88,
      previewText: 'DUCT: 450×300 · OFFSET: -320mm X',
      anchorLabel: 'CLASH #04',
      anchorX: 52,
      anchorY: 32,
    },
    {
      id: 'cad-3',
      appId: 'cad',
      title: 'Exterior witness dimension chain',
      category: 'Annotation',
      summary: 'Auto-generate 3-tier structural grid, opening, and overall dimensions.',
      rationale: 'Matches ISO 128 drafting standards for tender issue sheet.',
      confidence: 92,
      previewText: '5,400 + 6,200 + 5,200 = 16,800 mm',
      anchorLabel: 'DIM CHAIN',
      anchorX: 48,
      anchorY: 78,
    },
  ],
  struct: [
    {
      id: 'str-1',
      appId: 'struct',
      title: 'Optimize section IPE 360 → IPE 300',
      category: 'Value Eng',
      summary: 'Reduce steel tonnage by 26% while holding unity ratio ≤ 0.72.',
      rationale: 'Current IPE 360 section operates at 0.419 utilization — oversized.',
      confidence: 93,
      previewText: 'IPE 300 (S355) · 42.2 kg/m · Saved: 89.4 kg/beam',
      anchorLabel: 'MIDSPAN',
      anchorX: 52,
      anchorY: 50,
    },
    {
      id: 'str-2',
      appId: 'struct',
      title: 'Eaves haunch stiffening plate',
      category: 'Connection',
      summary: 'Add 12 mm web stiffener plate to mitigate shear buckling under LC2.',
      rationale: 'Increases V_pl,Rd reserve margin above 3.0× seismic demand.',
      confidence: 86,
      previewText: 'Plate: 12mm S355 · Full-pen fillet 8mm',
      anchorLabel: 'SUPPORT A',
      anchorX: 28,
      anchorY: 42,
    },
    {
      id: 'str-3',
      appId: 'struct',
      title: 'Tighten SLS deflection to L/400',
      category: 'Serviceability',
      summary: 'Verify brittle glazing head-track clearance remains ≥ 15 mm.',
      rationale: 'Prevents curtain-wall seal stress along Grid A perimeter.',
      confidence: 90,
      previewText: 'δ_max ≤ L/400 = 15.0 mm',
      anchorLabel: 'SLS CHECK',
      anchorX: 70,
      anchorY: 60,
    },
  ],
  render: [
    {
      id: 'ren-1',
      appId: 'render',
      title: 'Blue-hour key light rebalance',
      category: 'Lighting',
      summary: 'Lower sun elevation to 8° and balance warm interior Kelvin to 2900K.',
      rationale: 'Sharpens navy sky contrast against golden courtyard reflection.',
      confidence: 95,
      previewText: 'Sun: 8.0° · Interior: 2900K · EV: -0.2',
      anchorLabel: 'KEY RIG',
      anchorX: 68,
      anchorY: 32,
    },
    {
      id: 'ren-2',
      appId: 'render',
      title: 'Guest pavilion massing ghost',
      category: 'Massing',
      summary: 'Preview proposed glazed west terrace wing extending 4.8 m over pool.',
      rationale: 'Maintains uninterrupted sightline from living room toward horizon.',
      confidence: 84,
      previewText: 'Wing B: 4.8m × 6.2m · Glazing: Low-E 0.68',
      anchorLabel: 'OPTION B',
      anchorX: 30,
      anchorY: 48,
    },
    {
      id: 'ren-3',
      appId: 'render',
      title: '24mm tilt-shift framing grid',
      category: 'Camera',
      summary: 'Align vertical mullions precisely on rule-of-thirds intersections.',
      rationale: 'Matches architectural monograph publication composition.',
      confidence: 89,
      previewText: 'Lens: 24mm f/8 · Vertical Shift: +4.5%',
      anchorLabel: 'CAM 01',
      anchorX: 52,
      anchorY: 62,
    },
  ],
  writer: [
    {
      id: 'wri-1',
      appId: 'writer',
      title: 'Add audit retention escalation clause',
      category: 'Drafting',
      summary: 'Insert Section 1.2 specifying automatic 48-hour QA escalation on missing logs.',
      rationale: 'Closes gap referenced in internal engineering compliance review.',
      confidence: 92,
      previewText:
        '1.2 Non-Conformance Escalation: Any calibration record missing beyond 24 hours triggers automated notice to the Site Lead and Quality Officer with mandatory remediation within 48 hours.',
      anchorLabel: 'SEC 1.2',
      anchorX: 50,
      anchorY: 56,
    },
    {
      id: 'wri-2',
      appId: 'writer',
      title: 'Clarify telemetry SLA wording',
      category: 'Clarity',
      summary: 'Replace vague uptime wording with measured monthly rolling window.',
      rationale: 'Avoids ambiguity during external ISO 9001 audit verification.',
      confidence: 87,
      previewText: 'measured across a rolling 30-day UTC window excluding scheduled 72-hour maintenance notices.',
      anchorLabel: 'SEC 1.1',
      anchorX: 46,
      anchorY: 38,
    },
  ],
  sheets: [
    {
      id: 'sht-1',
      appId: 'sheets',
      title: 'Project Q1–Q4 2027 forecast cells',
      category: 'Forecast',
      summary: 'Populate ghost baseline column using +4.2% compounded quarterly run-rate.',
      rationale: 'Based on Oct→Dec observed trend across all 6 cost centers.',
      confidence: 91,
      previewText: 'F9..I9 Projected Q1: $186,935 · Annualized: $747,740',
      anchorLabel: 'RANGE E10:E12',
      anchorX: 56,
      anchorY: 58,
    },
    {
      id: 'sht-2',
      appId: 'sheets',
      title: 'Flag CAD licensing overrun',
      category: 'Variance',
      summary: 'Highlight -$1,400 unfavorable variance (102.5% utilization) in Row 3.',
      rationale: 'Only cost center exceeding Q4 approved budget ceiling.',
      confidence: 96,
      previewText: 'CAD & BIM Licensing · Budget: $55k · Actual: $56.4k',
      anchorLabel: 'CELL G3',
      anchorX: 68,
      anchorY: 30,
    },
  ],
  slides: [
    {
      id: 'sld-1',
      appId: 'slides',
      title: 'Add aerial twilight campus cover',
      category: 'Visual',
      summary: 'Replace plain white cover backdrop with navy-hour engineering campus plate.',
      rationale: 'Elevates executive board presence while preserving crisp legibility.',
      confidence: 94,
      previewText: 'Media: campus_twilight_aerial.jpg · Scrim: 68% navy',
      anchorLabel: 'SLIDE 01',
      anchorX: 50,
      anchorY: 46,
    },
    {
      id: 'sld-2',
      appId: 'slides',
      title: 'Snap KPI callout strip to 12-col',
      category: 'Layout',
      summary: 'Insert bottom metric strip showing 99.96% uptime, 11 apps, and 159 tools.',
      rationale: 'Gives executives immediate proof density on the opening frame.',
      confidence: 88,
      previewText: 'Strip: [99.96% Uptime] · [11 Workbenches] · [159 Tools]',
      anchorLabel: 'GRID 12C',
      anchorX: 50,
      anchorY: 74,
    },
  ],
  clinical: [
    {
      id: 'cli-1',
      appId: 'clinical',
      title: 'ACS Rule-Out SOAP assessment draft',
      category: 'Assessment',
      summary: 'Draft greyed-out HEART score breakdown & NSTEMI differential note.',
      rationale: '62F with exertional chest tightness + HTN + T2DM + HLD warrants serial hs-Troponin.',
      confidence: 93,
      previewText:
        'Differential: (1) Unstable angina / NSTEMI (priority), (2) Microvascular ischemia, (3) PE — Wells low. Recommend serial 0h/3h hs-Troponin I, continuous telemetry, repeat 12-lead ECG if chest pain recurs.',
      anchorLabel: 'ASSESSMENT',
      anchorX: 52,
      anchorY: 44,
    },
    {
      id: 'cli-2',
      appId: 'clinical',
      title: 'Serial hs-Troponin assay projection',
      category: 'Lab Assay',
      summary: 'Project 3-hour delta threshold (< 15 ng/L vs rise ≥ 20%) curve overlay.',
      rationale: 'Supports rapid ED/telemetry disposition per ESC 2025 0h/1h–3h protocol.',
      confidence: 90,
      previewText: 'Assay 0h: 11 ng/L → 3h Rule-Out cutoff < 15 ng/L · Delta < 4 ng/L',
      anchorLabel: 'TROPONIN 3H',
      anchorX: 60,
      anchorY: 70,
    },
    {
      id: 'cli-3',
      appId: 'clinical',
      title: 'Verify Metformin hold pre-angiography',
      category: 'Med Safety',
      summary: 'Confirm Metformin remains held 48h prior to iodinated contrast study.',
      rationale: 'Reduces contrast-associated lactic acidosis risk in T2DM patients.',
      confidence: 96,
      previewText: 'HOLD: Metformin 1000 mg PO BID (active in chart) · Check eGFR prior to restart',
      anchorLabel: 'MED ORDER',
      anchorX: 78,
      anchorY: 42,
    },
  ],
};

export function computeHudTelemetry(
  proposals: GhostProposal[],
  statuses: Record<string, ProposalStatus>,
): HudTelemetryState {
  const totalCount = proposals.length;
  if (totalCount === 0) {
    return {
      phase: 'Concept',
      phaseIndex: 0,
      progressPct: 0,
      acceptedCount: 0,
      rejectedCount: 0,
      pendingCount: 0,
      totalCount: 0,
      avgConfidence: 0,
      ringSegments: 4,
      vectorAngleDeg: 0,
    };
  }

  let acceptedCount = 0;
  let rejectedCount = 0;
  let pendingCount = 0;
  let confidenceSum = 0;

  for (const p of proposals) {
    const st = statuses[p.id] ?? 'pending';
    if (st === 'accepted') acceptedCount += 1;
    else if (st === 'rejected') rejectedCount += 1;
    else pendingCount += 1;
    confidenceSum += p.confidence;
  }

  const reviewedCount = acceptedCount + rejectedCount;
  const progressPct = Math.round((reviewedCount / totalCount) * 100);
  const avgConfidence = Math.round(confidenceSum / totalCount);

  let phase: WorkflowPhase = 'Concept';
  let phaseIndex = 0;
  if (progressPct === 0) {
    phase = 'Concept';
    phaseIndex = 0;
  } else if (progressPct < 45) {
    phase = 'Drafting';
    phaseIndex = 1;
  } else if (progressPct < 80) {
    phase = 'Refining';
    phaseIndex = 2;
  } else if (progressPct < 100) {
    phase = 'Review';
    phaseIndex = 3;
  } else {
    phase = 'Final';
    phaseIndex = 4;
  }

  const ringSegments = Math.max(4, totalCount * 2 + phaseIndex * 2);
  const vectorAngleDeg = Math.round((progressPct / 100) * 180) - 90;

  return {
    phase,
    phaseIndex,
    progressPct,
    acceptedCount,
    rejectedCount,
    pendingCount,
    totalCount,
    avgConfidence,
    ringSegments,
    vectorAngleDeg,
  };
}

export function clampGhostOpacity(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_AI_SETTINGS.ghostOpacity;
  return Math.max(0.15, Math.min(0.9, Math.round(value * 100) / 100));
}

export function buildAssistantEndpointLabel(settings: AiSettings): string {
  switch (settings.provider) {
    case 'local-hf':
      return `HF · ${settings.hfModelRepo.split('/').pop() ?? settings.hfModelRepo}`;
    case 'ollama':
      return 'Local Ollama';
    case 'vllm':
      return 'Local vLLM';
    case 'custom-rest':
      return 'Custom REST';
    case 'backend-proxy':
    default:
      return `Proxy · ${settings.envSlotName || 'BACKEND'}`;
  }
}

export function summarizePrivacyScope(privacy: AiPrivacyControls): {
  sharedCount: number;
  privateCount: number;
  summary: string;
} {
  const flags = [
    privacy.shareSelection,
    privacy.shareActiveLayer,
    privacy.shareFileMetadata,
    privacy.shareSensitiveRecords,
  ];
  const sharedCount = flags.filter(Boolean).length;
  const privateCount = flags.length - sharedCount;
  const summary = `${sharedCount} shared · ${privateCount} local-only`;
  return { sharedCount, privateCount, summary };
}

export function generateContextualPreviewReply(
  appId: AppModuleId,
  prompt: string,
  settings: AiSettings,
): string {
  const clean = prompt.trim();
  const route = buildAssistantEndpointLabel(settings);
  const firstProp = WORKSPACE_PROPOSALS[appId]?.[0];
  const privacy = summarizePrivacyScope(settings.privacy ?? DEFAULT_PRIVACY_CONTROLS);
  const suggestionHint = firstProp
    ? `Active ghost proposal: "${firstProp.title}" (${firstProp.confidence}% confidence). Review, edit, accept, or reject directly in the proposal preview before anything changes.`
    : 'No pending ghost proposals in this workspace.';

  return [
    `Simulated UI preview (${route} not connected yet · ${privacy.summary}):`,
    clean ? `Received request: "${clean}".` : 'Ready for context-aware commands.',
    suggestionHint,
    `To connect a live model, point Settings → Endpoint URL to your backend proxy route (using server-side env slot ${settings.envSlotName || 'GEMINI_API_KEY'}) or a local Hugging Face / Ollama server.`,
  ].join('\n\n');
}
