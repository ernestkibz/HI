/**
 * Hi Struct document — beam study inputs.
 *
 * The document stores every input (support, section, load cases and the legacy
 * single-UDL fields). `structProEngine` derives the diagrams and checks.
 * Commands here are additive: the original `struct.setField` and
 * `struct.rename` commands keep working unchanged for older callers.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';
import type { BeamInputs } from './structBeam';
import {
  DEFAULT_DEFLECTION_LIMIT,
  DEFAULT_ELASTIC_MODULUS,
  DEFAULT_SECTION_ID,
  DEFAULT_YIELD_STRENGTH,
  SECTION_PRESETS,
  findSection,
  validateLoadCase,
  type LoadCase,
  type PointLoad,
  type SupportType,
  type UdlLoad,
} from './structProEngine';

export const STRUCT_FIELDS: readonly (keyof BeamInputs)[] = [
  'span',
  'udl',
  'elasticModulus',
  'inertia',
  'sectionModulus',
  'yieldStrength',
  'deflectionLimit',
];

/** Fields that may be zero (everything else must be positive). */
const ZERO_ALLOWED: readonly (keyof BeamInputs)[] = ['udl'];

export interface StructDocumentState extends BeamInputs {
  title: string;
  support: SupportType;
  sectionId: string;
  loadCases: LoadCase[];
  activeLoadCaseId: string;
  /** Inline note accepted from the Ghost co-sketch bar. */
  note: string;
}

/** One UDL + one point load so the multi-case editor is meaningful at first run. */
export function defaultStructLoadCase(): LoadCase {
  return {
    id: 'lc-1',
    name: 'LC1 · UDL + point load',
    udl: [{ id: 'udl-1', intensity: 12, start: 0, end: 6 }],
    points: [{ id: 'point-1', magnitude: 30, position: 4 }],
  };
}

export const initialStructState: StructDocumentState = {
  title: 'Beam check — simply supported, UDL',
  span: 6,
  udl: 12,
  elasticModulus: DEFAULT_ELASTIC_MODULUS,
  inertia: 85000000,
  sectionModulus: 1100000,
  yieldStrength: DEFAULT_YIELD_STRENGTH,
  deflectionLimit: DEFAULT_DEFLECTION_LIMIT,
  support: 'simply-supported',
  sectionId: DEFAULT_SECTION_ID,
  loadCases: [defaultStructLoadCase()],
  activeLoadCaseId: 'lc-1',
  note: '',
};

function isField(value: unknown): value is keyof BeamInputs {
  return typeof value === 'string' && (STRUCT_FIELDS as readonly string[]).includes(value);
}

function isSupport(value: unknown): value is SupportType {
  return value === 'simply-supported' || value === 'cantilever' || value === 'fixed-fixed';
}

function findCase(state: StructDocumentState, caseId: string): LoadCase {
  const loadCase = state.loadCases.find((entry) => entry.id === caseId);
  if (!loadCase) throw new Error(`Unknown load case: ${String(caseId)}`);
  return loadCase;
}

function withLoadCases(state: StructDocumentState, loadCases: LoadCase[]): StructDocumentState {
  return { ...state, loadCases };
}

function updateCase(
  state: StructDocumentState,
  caseId: string,
  update: (loadCase: LoadCase) => LoadCase,
): StructDocumentState {
  const current = findCase(state, caseId);
  return withLoadCases(
    state,
    state.loadCases.map((entry) => (entry.id === caseId ? update(current) : entry)),
  );
}

function maxLoadExtent(state: StructDocumentState): number {
  let extent = 0;
  for (const loadCase of state.loadCases) {
    for (const udl of loadCase.udl) extent = Math.max(extent, udl.end);
    for (const point of loadCase.points) extent = Math.max(extent, point.position);
  }
  return extent;
}

export function isPositiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const structCommands: CommandDefinition<StructDocumentState, any>[] = [
  {
    name: 'struct.setField',
    risk: 'write',
    reversible: true,
    validate: (state, args: { field: string; value: number }) => {
      if (!isField(args.field)) throw new Error(`Unknown beam field: ${args.field}`);
      if (typeof args.value !== 'number' || !Number.isFinite(args.value)) {
        throw new Error('Value must be a finite number');
      }
      if (ZERO_ALLOWED.includes(args.field)) {
        if (args.value < 0) throw new Error('Load cannot be negative');
      } else if (args.value <= 0) {
        throw new Error('Value must be greater than 0');
      }
      if (args.field === 'span') {
        const extent = maxLoadExtent(state);
        if (args.value < extent) {
          throw new Error(`Span must cover the existing loads (max extent ${extent} m)`);
        }
      }
    },
    apply: (state, args: { field: keyof BeamInputs; value: number }) => ({
      ...state,
      [args.field]: args.value,
    }),
  },
  {
    name: 'struct.rename',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { title: string }) => {
      if (!args.title.trim()) throw new Error('Title cannot be empty');
    },
    apply: (state, args: { title: string }) => ({ ...state, title: args.title.trim() }),
  },
  {
    name: 'struct.setSupport',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { support: SupportType }) => {
      if (!isSupport(args.support)) throw new Error(`Unknown support type: ${String(args.support)}`);
    },
    apply: (state, args: { support: SupportType }) => ({ ...state, support: args.support }),
  },
  {
    name: 'struct.setSection',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { sectionId: string }) => {
      if (!SECTION_PRESETS.some((section) => section.id === args.sectionId)) {
        throw new Error(`Unknown section preset: ${String(args.sectionId)}`);
      }
    },
    apply: (state, args: { sectionId: string }) => ({ ...state, sectionId: args.sectionId }),
  },
  {
    name: 'struct.setActiveLoadCase',
    risk: 'write',
    reversible: true,
    validate: (state, args: { caseId: string }) => {
      findCase(state, args.caseId);
    },
    apply: (state, args: { caseId: string }) => ({ ...state, activeLoadCaseId: args.caseId }),
  },
  {
    name: 'struct.addLoadCase',
    risk: 'write',
    reversible: true,
    validate: (state, args: { caseId: string; name: string }) => {
      if (!args.caseId.trim()) throw new Error('Load case id cannot be empty');
      if (state.loadCases.some((entry) => entry.id === args.caseId)) {
        throw new Error(`Load case id already exists: ${args.caseId}`);
      }
      if (!args.name.trim()) throw new Error('Load case name cannot be empty');
    },
    apply: (state, args: { caseId: string; name: string }) => ({
      ...state,
      loadCases: [
        ...state.loadCases,
        { id: args.caseId, name: args.name.trim().slice(0, 80), udl: [], points: [] },
      ],
      activeLoadCaseId: args.caseId,
    }),
  },
  {
    name: 'struct.renameLoadCase',
    risk: 'write',
    reversible: true,
    validate: (state, args: { caseId: string; name: string }) => {
      findCase(state, args.caseId);
      if (!args.name.trim()) throw new Error('Load case name cannot be empty');
    },
    apply: (state, args: { caseId: string; name: string }) =>
      updateCase(state, args.caseId, (loadCase) => ({
        ...loadCase,
        name: args.name.trim().slice(0, 80),
      })),
  },
  {
    name: 'struct.removeLoadCase',
    risk: 'write',
    reversible: true,
    validate: (state, args: { caseId: string }) => {
      findCase(state, args.caseId);
      if (state.loadCases.length <= 1) {
        throw new Error('At least one load case is required');
      }
    },
    apply: (state, args: { caseId: string }) => {
      const index = state.loadCases.findIndex((entry) => entry.id === args.caseId);
      const loadCases = state.loadCases.filter((entry) => entry.id !== args.caseId);
      const activeLoadCaseId =
        state.activeLoadCaseId === args.caseId
          ? loadCases[Math.min(index, loadCases.length - 1)].id
          : state.activeLoadCaseId;
      return { ...state, loadCases, activeLoadCaseId };
    },
  },
  {
    name: 'struct.upsertUdl',
    risk: 'write',
    reversible: true,
    validate: (state, args: { caseId: string; load: UdlLoad }) => {
      const loadCase = findCase(state, args.caseId);
      if (!args.load || typeof args.load.id !== 'string' || !args.load.id.trim()) {
        throw new Error('UDL id is required');
      }
      if (!args.load.id.startsWith('udl-')) throw new Error('UDL id must start with udl-');
      if (!isPositiveNumber(args.load.intensity)) throw new Error('UDL intensity must be greater than 0');
      const next: LoadCase = {
        ...loadCase,
        udl: loadCase.udl.some((entry) => entry.id === args.load.id)
          ? loadCase.udl.map((entry) => (entry.id === args.load.id ? args.load : entry))
          : [...loadCase.udl, args.load],
        points: loadCase.points,
      };
      validateLoadCase(next, state.span);
    },
    apply: (state, args: { caseId: string; load: UdlLoad }) =>
      updateCase(state, args.caseId, (loadCase) => ({
        ...loadCase,
        udl: loadCase.udl.some((entry) => entry.id === args.load.id)
          ? loadCase.udl.map((entry) => (entry.id === args.load.id ? args.load : entry))
          : [...loadCase.udl, args.load],
      })),
  },
  {
    name: 'struct.removeUdl',
    risk: 'write',
    reversible: true,
    validate: (state, args: { caseId: string; loadId: string }) => {
      const loadCase = findCase(state, args.caseId);
      if (!loadCase.udl.some((entry) => entry.id === args.loadId)) {
        throw new Error(`Unknown UDL: ${args.loadId}`);
      }
    },
    apply: (state, args: { caseId: string; loadId: string }) =>
      updateCase(state, args.caseId, (loadCase) => ({
        ...loadCase,
        udl: loadCase.udl.filter((entry) => entry.id !== args.loadId),
      })),
  },
  {
    name: 'struct.upsertPoint',
    risk: 'write',
    reversible: true,
    validate: (state, args: { caseId: string; load: PointLoad }) => {
      const loadCase = findCase(state, args.caseId);
      if (!args.load || typeof args.load.id !== 'string' || !args.load.id.trim()) {
        throw new Error('Point load id is required');
      }
      if (!args.load.id.startsWith('point-')) throw new Error('Point load id must start with point-');
      if (!isPositiveNumber(args.load.magnitude)) throw new Error('Point load magnitude must be greater than 0');
      const next: LoadCase = {
        ...loadCase,
        udl: loadCase.udl,
        points: loadCase.points.some((entry) => entry.id === args.load.id)
          ? loadCase.points.map((entry) => (entry.id === args.load.id ? args.load : entry))
          : [...loadCase.points, args.load],
      };
      validateLoadCase(next, state.span);
    },
    apply: (state, args: { caseId: string; load: PointLoad }) =>
      updateCase(state, args.caseId, (loadCase) => ({
        ...loadCase,
        points: loadCase.points.some((entry) => entry.id === args.load.id)
          ? loadCase.points.map((entry) => (entry.id === args.load.id ? args.load : entry))
          : [...loadCase.points, args.load],
      })),
  },
  {
    name: 'struct.removePoint',
    risk: 'write',
    reversible: true,
    validate: (state, args: { caseId: string; loadId: string }) => {
      const loadCase = findCase(state, args.caseId);
      if (!loadCase.points.some((entry) => entry.id === args.loadId)) {
        throw new Error(`Unknown point load: ${args.loadId}`);
      }
    },
    apply: (state, args: { caseId: string; loadId: string }) =>
      updateCase(state, args.caseId, (loadCase) => ({
        ...loadCase,
        points: loadCase.points.filter((entry) => entry.id !== args.loadId),
      })),
  },
  {
    name: 'struct.setNote',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { note: string }) => {
      if (typeof args.note !== 'string') throw new Error('Note must be text');
      if (args.note.length > 600) throw new Error('Note is limited to 600 characters');
    },
    apply: (state, args: { note: string }) => ({ ...state, note: args.note.slice(0, 600) }),
  },
];

// ---------------------------------------------------------------------------
// Migration for documents saved before multi-load cases existed
// ---------------------------------------------------------------------------

function finiteOr(value: unknown, fallback: number, min: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min ? value : fallback;
}

function sectionClosestTo(inertia: unknown): string {
  if (typeof inertia !== 'number' || !Number.isFinite(inertia) || inertia <= 0) {
    return DEFAULT_SECTION_ID;
  }
  let best = findSection(DEFAULT_SECTION_ID);
  let bestDistance = Infinity;
  for (const section of SECTION_PRESETS) {
    const distance = Math.abs(Math.log(section.inertia / inertia));
    if (distance < bestDistance) {
      bestDistance = distance;
      best = section;
    }
  }
  return best.id;
}

function sanitizeLoadCases(saved: Partial<StructDocumentState>, span: number): LoadCase[] {
  const cases: LoadCase[] = [];
  if (Array.isArray(saved.loadCases)) {
    for (const raw of saved.loadCases) {
      if (!raw || typeof raw !== 'object') continue;
      const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id : `lc-m${cases.length + 1}`;
      const name =
        typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 80) : `Load case ${cases.length + 1}`;
      const udl: UdlLoad[] = Array.isArray(raw.udl)
        ? raw.udl
            .filter(
              (load): load is UdlLoad =>
                !!load &&
                typeof load.id === 'string' &&
                typeof load.intensity === 'number' &&
                Number.isFinite(load.intensity) &&
                load.intensity > 0 &&
                typeof load.start === 'number' &&
                typeof load.end === 'number' &&
                load.start >= 0 &&
                load.end > load.start &&
                load.end <= span,
            )
            .map((load) => ({ ...load }))
        : [];
      const points: PointLoad[] = Array.isArray(raw.points)
        ? raw.points
            .filter(
              (load): load is PointLoad =>
                !!load &&
                typeof load.id === 'string' &&
                typeof load.magnitude === 'number' &&
                Number.isFinite(load.magnitude) &&
                load.magnitude > 0 &&
                typeof load.position === 'number' &&
                load.position >= 0 &&
                load.position <= span,
            )
            .map((load) => ({ ...load }))
        : [];
      if (cases.some((entry) => entry.id === id)) continue;
      cases.push({ id, name, udl, points });
    }
  }
  if (cases.length === 0) {
    const udl = finiteOr(saved.udl, initialStructState.udl, 0);
    cases.push({
      id: 'lc-1',
      name: 'LC1 · UDL from legacy fields',
      udl: udl > 0 ? [{ id: 'udl-1', intensity: udl, start: 0, end: span }] : [],
      points: [],
    });
  }
  return cases;
}

/**
 * Upgrade older saved documents: fill the new fields, keep the legacy fields,
 * and derive a load case from the original single UDL when none is stored.
 */
export function migrateStructState(saved: unknown): StructDocumentState {
  const raw: Partial<StructDocumentState> =
    saved && typeof saved === 'object' ? (saved as Partial<StructDocumentState>) : {};
  const span = finiteOr(raw.span, initialStructState.span, 0.001);
  const loadCases = sanitizeLoadCases(raw, span);
  const active = loadCases.some((entry) => entry.id === raw.activeLoadCaseId)
    ? (raw.activeLoadCaseId as string)
    : loadCases[0].id;
  const rawTitle = typeof raw.title === 'string' && raw.title.trim() ? raw.title : initialStructState.title;
  const state: StructDocumentState = {
    title: rawTitle,
    span,
    udl: finiteOr(raw.udl, initialStructState.udl, 0),
    elasticModulus: finiteOr(raw.elasticModulus, DEFAULT_ELASTIC_MODULUS, 0.001),
    inertia: finiteOr(raw.inertia, initialStructState.inertia, 0.001),
    sectionModulus: finiteOr(raw.sectionModulus, initialStructState.sectionModulus, 0.001),
    yieldStrength: finiteOr(raw.yieldStrength, DEFAULT_YIELD_STRENGTH, 0.001),
    deflectionLimit: finiteOr(raw.deflectionLimit, DEFAULT_DEFLECTION_LIMIT, 0.001),
    support: isSupport(raw.support) ? raw.support : 'simply-supported',
    sectionId: SECTION_PRESETS.some((section) => section.id === raw.sectionId)
      ? (raw.sectionId as string)
      : sectionClosestTo(raw.inertia),
    loadCases,
    activeLoadCaseId: active,
    note: typeof raw.note === 'string' ? raw.note.slice(0, 600) : '',
  };
  return state;
}

export const structDocumentSpec: DocumentSpec<StructDocumentState> = {
  id: 'struct-1',
  app: 'struct',
  title: 'Beam check',
  initialState: initialStructState,
  commands: structCommands,
  migrate: migrateStructState,
};

export function beamInputsOf(state: StructDocumentState): BeamInputs {
  const { span, udl, elasticModulus, inertia, sectionModulus, yieldStrength, deflectionLimit } = state;
  return { span, udl, elasticModulus, inertia, sectionModulus, yieldStrength, deflectionLimit };
}
