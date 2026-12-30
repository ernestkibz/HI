/**
 * Hi Writer document model (M1 vertical slice).
 *
 * A plain block list: style + text. All edits go through the document host so
 * they are journaled, autosaved, and reversible.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';

export type WriterBlockStyle = 'normal' | 'title' | 'subtitle' | 'h1' | 'h2' | 'h3' | 'quote';

export const WRITER_BLOCK_STYLES: readonly WriterBlockStyle[] = [
  'title',
  'subtitle',
  'h1',
  'h2',
  'h3',
  'normal',
  'quote',
];

export interface WriterBlock {
  id: string;
  style: WriterBlockStyle;
  text: string;
}

export interface WriterDocumentState {
  title: string;
  blocks: WriterBlock[];
}

export const initialWriterState: WriterDocumentState = {
  title: 'Untitled document',
  blocks: [
    { id: 'block-1', style: 'title', text: 'Untitled document' },
    { id: 'block-2', style: 'normal', text: '' },
  ],
};

function isStyle(value: unknown): value is WriterBlockStyle {
  return WRITER_BLOCK_STYLES.includes(value as WriterBlockStyle);
}

function findBlock(state: WriterDocumentState, id: string): WriterBlock {
  const block = state.blocks.find((item) => item.id === id);
  if (!block) throw new Error(`Unknown block: ${id}`);
  return block;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const writerCommands: CommandDefinition<WriterDocumentState, any>[] = [
  {
    name: 'writer.setBlockText',
    risk: 'write',
    reversible: true,
    validate: (state, args: { blockId: string; text: string }) => {
      findBlock(state, args.blockId);
      if (typeof args.text !== 'string') throw new Error('Block text must be a string');
    },
    apply: (state, args: { blockId: string; text: string }) => ({
      ...state,
      blocks: state.blocks.map((block) =>
        block.id === args.blockId ? { ...block, text: args.text } : block,
      ),
    }),
  },
  {
    name: 'writer.setBlockStyle',
    risk: 'write',
    reversible: true,
    validate: (state, args: { blockId: string; style: WriterBlockStyle }) => {
      findBlock(state, args.blockId);
      if (!isStyle(args.style)) throw new Error(`Unknown style: ${String(args.style)}`);
    },
    apply: (state, args: { blockId: string; style: WriterBlockStyle }) => ({
      ...state,
      blocks: state.blocks.map((block) =>
        block.id === args.blockId ? { ...block, style: args.style } : block,
      ),
    }),
  },
  {
    name: 'writer.addBlock',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string; afterId?: string; style?: WriterBlockStyle; text?: string }) => {
      if (!args.id) throw new Error('A block id is required');
      if (state.blocks.some((block) => block.id === args.id)) {
        throw new Error(`Duplicate block id: ${args.id}`);
      }
      if (args.afterId) findBlock(state, args.afterId);
      if (args.style !== undefined && !isStyle(args.style)) {
        throw new Error(`Unknown style: ${String(args.style)}`);
      }
    },
    apply: (state, args: { id: string; afterId?: string; style?: WriterBlockStyle; text?: string }) => {
      const next: WriterBlock = {
        id: args.id,
        style: args.style ?? 'normal',
        text: args.text ?? '',
      };
      if (!args.afterId) return { ...state, blocks: [...state.blocks, next] };
      const index = state.blocks.findIndex((block) => block.id === args.afterId);
      const blocks = [...state.blocks];
      blocks.splice(index + 1, 0, next);
      return { ...state, blocks };
    },
  },
  {
    name: 'writer.removeBlock',
    risk: 'write',
    reversible: true,
    validate: (state, args: { blockId: string }) => {
      findBlock(state, args.blockId);
      if (state.blocks.length <= 1) throw new Error('A document keeps at least one block');
    },
    apply: (state, args: { blockId: string }) => ({
      ...state,
      blocks: state.blocks.filter((block) => block.id !== args.blockId),
    }),
  },
  {
    name: 'writer.rename',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { title: string }) => {
      if (!args.title.trim()) throw new Error('Document title cannot be empty');
    },
    apply: (state, args: { title: string }) => ({ ...state, title: args.title.trim() }),
  },
  {
    name: 'writer.replaceDocument',
    risk: 'write',
    reversible: true,
    validate: (
      _state,
      args: { blocks: WriterBlock[]; title?: string },
    ) => {
      if (!Array.isArray(args.blocks) || args.blocks.length === 0) {
        throw new Error('An imported document needs at least one block');
      }
      const ids = new Set<string>();
      for (const block of args.blocks) {
        if (!block || typeof block.id !== 'string' || !block.id) {
          throw new Error('Every imported block needs an id');
        }
        if (ids.has(block.id)) throw new Error(`Duplicate block id: ${block.id}`);
        ids.add(block.id);
        if (!isStyle(block.style)) throw new Error(`Unknown style: ${String(block.style)}`);
        if (typeof block.text !== 'string') throw new Error('Block text must be a string');
      }
      if (args.title !== undefined && !args.title.trim()) {
        throw new Error('Document title cannot be empty');
      }
    },
    apply: (state, args: { blocks: WriterBlock[]; title?: string }) => ({
      title: args.title?.trim() || state.title,
      blocks: args.blocks.map((block) => ({ id: block.id, style: block.style, text: block.text })),
    }),
  },
];

export const writerDocumentSpec: DocumentSpec<WriterDocumentState> = {
  id: 'writer-1',
  app: 'writer',
  title: 'Untitled document',
  initialState: initialWriterState,
  commands: writerCommands,
};

const PREFIX: Partial<Record<WriterBlockStyle, string>> = {
  title: '# ',
  subtitle: '## ',
  h1: '# ',
  h2: '## ',
  h3: '### ',
  quote: '> ',
};

/** Render the document as Markdown (for export). */
export function writerToMarkdown(state: WriterDocumentState): string {
  return state.blocks
    .map((block) => {
      const prefix = PREFIX[block.style] ?? '';
      const text = block.style === 'quote' ? block.text.split('\n').join('\n> ') : block.text;
      return `${prefix}${text}`;
    })
    .join('\n\n');
}
