/**
 * Hi Clinical document (M1 vertical slice).
 *
 * Documentation, research and evidence notes only. No electronic health
 * record, no ordering, and the case label is explicitly non-identifying.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';

export type ClinicalSection = 'subjective' | 'objective' | 'assessment' | 'plan';

export const CLINICAL_SECTIONS: readonly ClinicalSection[] = [
  'subjective',
  'objective',
  'assessment',
  'plan',
];

export const CLINICAL_SECTION_LABELS: Record<ClinicalSection, string> = {
  subjective: 'Subjective',
  objective: 'Objective',
  assessment: 'Assessment',
  plan: 'Plan',
};

export interface ClinicalSource {
  id: string;
  label: string;
  citation: string;
}

export interface ClinicalDocumentState {
  title: string;
  /** Non-identifying case label. Never a patient name or record number. */
  caseLabel: string;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  sources: ClinicalSource[];
}

export const initialClinicalState: ClinicalDocumentState = {
  title: 'Untitled clinical note',
  caseLabel: 'Case A',
  subjective: '',
  objective: '',
  assessment: '',
  plan: '',
  sources: [],
};

function isSection(value: unknown): value is ClinicalSection {
  return CLINICAL_SECTIONS.includes(value as ClinicalSection);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const clinicalCommands: CommandDefinition<ClinicalDocumentState, any>[] = [
  {
    name: 'clinical.rename',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { title: string }) => {
      if (!args.title.trim()) throw new Error('Title cannot be empty');
    },
    apply: (state, args: { title: string }) => ({ ...state, title: args.title.trim() }),
  },
  {
    name: 'clinical.setCaseLabel',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { caseLabel: string }) => {
      if (!args.caseLabel.trim()) throw new Error('Case label cannot be empty');
    },
    apply: (state, args: { caseLabel: string }) => ({ ...state, caseLabel: args.caseLabel.trim() }),
  },
  {
    name: 'clinical.setSection',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { section: ClinicalSection; text: string }) => {
      if (!isSection(args.section)) throw new Error(`Unknown section: ${String(args.section)}`);
    },
    apply: (state, args: { section: ClinicalSection; text: string }) => ({
      ...state,
      [args.section]: args.text,
    }),
  },
  {
    name: 'clinical.addSource',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string; label: string; citation: string }) => {
      if (!args.label.trim()) throw new Error('Source label cannot be empty');
      if (state.sources.some((source) => source.id === args.id)) {
        throw new Error(`Duplicate source id: ${args.id}`);
      }
    },
    apply: (state, args: { id: string; label: string; citation: string }) => ({
      ...state,
      sources: [
        ...state.sources,
        { id: args.id, label: args.label.trim(), citation: args.citation.trim() },
      ],
    }),
  },
  {
    name: 'clinical.removeSource',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string }) => {
      if (!state.sources.some((source) => source.id === args.id)) {
        throw new Error(`Unknown source: ${args.id}`);
      }
    },
    apply: (state, args: { id: string }) => ({
      ...state,
      sources: state.sources.filter((source) => source.id !== args.id),
    }),
  },
];

export const clinicalDocumentSpec: DocumentSpec<ClinicalDocumentState> = {
  id: 'clinical-1',
  app: 'clinical',
  title: 'Untitled clinical note',
  initialState: initialClinicalState,
  commands: clinicalCommands,
};

/** Render the note as Markdown (documentation export only). */
export function clinicalToMarkdown(state: ClinicalDocumentState): string {
  const lines = [`# ${state.title}`, `Case: ${state.caseLabel}`, ''];
  for (const section of CLINICAL_SECTIONS) {
    lines.push(`## ${CLINICAL_SECTION_LABELS[section]}`, state[section].trim() || '_Not recorded_', '');
  }
  lines.push('## Sources');
  if (state.sources.length === 0) lines.push('_None recorded_');
  for (const source of state.sources) {
    lines.push(`- ${source.label}${source.citation ? ` — ${source.citation}` : ''}`);
  }
  return lines.join('\n');
}
