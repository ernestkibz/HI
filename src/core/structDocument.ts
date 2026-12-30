/**
 * Hi Struct document (M1 vertical slice): a simply supported beam check.
 * The document stores the inputs; `computeBeam` derives the results.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';
import type { BeamInputs } from './structBeam';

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
}

export const initialStructState: StructDocumentState = {
  title: 'Beam check — simply supported, UDL',
  span: 6,
  udl: 12,
  elasticModulus: 210000,
  inertia: 85000000,
  sectionModulus: 1100000,
  yieldStrength: 275,
  deflectionLimit: 250,
};

function isField(value: unknown): value is keyof BeamInputs {
  return typeof value === 'string' && (STRUCT_FIELDS as readonly string[]).includes(value);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const structCommands: CommandDefinition<StructDocumentState, any>[] = [
  {
    name: 'struct.setField',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { field: string; value: number }) => {
      if (!isField(args.field)) throw new Error(`Unknown beam field: ${args.field}`);
      if (typeof args.value !== 'number' || !Number.isFinite(args.value)) {
        throw new Error('Value must be a finite number');
      }
      if (ZERO_ALLOWED.includes(args.field)) {
        if (args.value < 0) throw new Error('Load cannot be negative');
      } else if (args.value <= 0) {
        throw new Error('Value must be greater than 0');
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
];

export const structDocumentSpec: DocumentSpec<StructDocumentState> = {
  id: 'struct-1',
  app: 'struct',
  title: 'Beam check',
  initialState: initialStructState,
  commands: structCommands,
};

export function beamInputsOf(state: StructDocumentState): BeamInputs {
  const { span, udl, elasticModulus, inertia, sectionModulus, yieldStrength, deflectionLimit } = state;
  return { span, udl, elasticModulus, inertia, sectionModulus, yieldStrength, deflectionLimit };
}
