/**
 * Hi Writer document model (M1 vertical slice).
 *
 * A plain block list: style + text. All edits go through the document host so
 * they are journaled, autosaved, and reversible.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';
import { base64ToBytes, isImageMime, type ImageMime } from './imageData';

export type WriterBlockStyle =
  | 'normal'
  | 'title'
  | 'subtitle'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'quote'
  | 'bullet'
  | 'numbered';

export const WRITER_BLOCK_STYLES: readonly WriterBlockStyle[] = [
  'title',
  'subtitle',
  'h1',
  'h2',
  'h3',
  'normal',
  'quote',
  'bullet',
  'numbered',
];

/** A simple grid table: rows of cell text, rectangular (every row same length). */
export interface WriterTable {
  rows: string[][];
}

/** A picture stored inside the document as base64 (PNG, JPEG or GIF). */
export interface WriterImage {
  mime: ImageMime;
  /** Base64 image bytes, without a data: prefix. */
  data: string;
  alt: string;
  widthPx: number;
  heightPx: number;
}

export interface WriterBlock {
  id: string;
  style: WriterBlockStyle;
  text: string;
  /** Present only on table blocks; `text` is then empty and `style` is normal. */
  table?: WriterTable;
  /** Present only on image blocks; `text` is then empty and `style` is normal. */
  image?: WriterImage;
}

/** True when a block is a table (cell text lives in `table.rows`). */
export function isTableBlock(block: WriterBlock): boolean {
  return block.table !== undefined;
}

/** True when a block is an image. */
export function isImageBlock(block: WriterBlock): boolean {
  return block.image !== undefined;
}

/** Validate an image payload for commands and imports; throws with a clear reason. */
export function validateWriterImage(image: unknown): void {
  if (typeof image !== 'object' || image === null) throw new Error('An image needs mime, data and size');
  const candidate = image as Partial<WriterImage>;
  if (!isImageMime(candidate.mime)) throw new Error('Only PNG, JPEG and GIF images are supported');
  if (typeof candidate.data !== 'string' || candidate.data.length === 0) {
    throw new Error('Image data is missing');
  }
  try {
    base64ToBytes(candidate.data);
  } catch {
    throw new Error('Image data is not valid base64');
  }
  if (typeof candidate.alt !== 'string') throw new Error('Image alt text must be a string');
  if (
    typeof candidate.widthPx !== 'number' ||
    typeof candidate.heightPx !== 'number' ||
    !(candidate.widthPx > 0) ||
    !(candidate.heightPx > 0)
  ) {
    throw new Error('Image width and height must be positive numbers');
  }
}

export type WriterPageSize = 'a4' | 'letter';
export type WriterOrientation = 'portrait' | 'landscape';

export const WRITER_PAGE_SIZES: readonly WriterPageSize[] = ['a4', 'letter'];
export const WRITER_ORIENTATIONS: readonly WriterOrientation[] = ['portrait', 'landscape'];

/** Page setup stored with the document; older documents fall back to these defaults. */
export interface WriterPageSetup {
  size: WriterPageSize;
  orientation: WriterOrientation;
  /** Margin on every side, in millimetres. */
  marginMm: number;
}

export const DEFAULT_WRITER_PAGE_SETUP: WriterPageSetup = {
  size: 'a4',
  orientation: 'portrait',
  marginMm: 20,
};

export const WRITER_MIN_MARGIN_MM = 5;
export const WRITER_MAX_MARGIN_MM = 50;

/** A review comment attached to a block. */
export interface WriterComment {
  id: string;
  blockId: string;
  author: string;
  text: string;
  /** ISO timestamp set when the comment was created. */
  createdAt: string;
  resolved?: boolean;
}

export interface WriterDocumentState {
  title: string;
  blocks: WriterBlock[];
  /** Page setup; absent in documents saved before page setup existed. */
  page?: WriterPageSetup;
  /** Running header text (empty means no header). */
  header?: string;
  /** Running footer text (empty means no footer). */
  footer?: string;
  /** Review comments; absent in documents saved before comments existed. */
  comments?: WriterComment[];
}

/** Validate page setup fields; throws a readable message when a value is invalid. */
export function validateWriterPageSetup(page: Partial<WriterPageSetup>): void {
  if (page.size !== undefined && !WRITER_PAGE_SIZES.includes(page.size)) {
    throw new Error(`Unknown page size: ${String(page.size)}`);
  }
  if (page.orientation !== undefined && !WRITER_ORIENTATIONS.includes(page.orientation)) {
    throw new Error(`Unknown page orientation: ${String(page.orientation)}`);
  }
  if (page.marginMm !== undefined) {
    if (
      typeof page.marginMm !== 'number' ||
      !Number.isFinite(page.marginMm) ||
      page.marginMm < WRITER_MIN_MARGIN_MM ||
      page.marginMm > WRITER_MAX_MARGIN_MM
    ) {
      throw new Error(
        `Page margin must be between ${WRITER_MIN_MARGIN_MM} and ${WRITER_MAX_MARGIN_MM} mm`,
      );
    }
  }
}

/** Resolved page setup for any document (including ones saved before page setup). */
export function writerPageSetup(state: WriterDocumentState): WriterPageSetup {
  const page = state.page ?? DEFAULT_WRITER_PAGE_SETUP;
  return {
    size: WRITER_PAGE_SIZES.includes(page.size) ? page.size : DEFAULT_WRITER_PAGE_SETUP.size,
    orientation: WRITER_ORIENTATIONS.includes(page.orientation)
      ? page.orientation
      : DEFAULT_WRITER_PAGE_SETUP.orientation,
    marginMm:
      typeof page.marginMm === 'number' &&
      Number.isFinite(page.marginMm) &&
      page.marginMm >= WRITER_MIN_MARGIN_MM &&
      page.marginMm <= WRITER_MAX_MARGIN_MM
        ? page.marginMm
        : DEFAULT_WRITER_PAGE_SETUP.marginMm,
  };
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

function findTable(state: WriterDocumentState, blockId: string): { block: WriterBlock; rows: string[][] } {
  const block = findBlock(state, blockId);
  if (!block.table) throw new Error('Block is not a table');
  return { block, rows: block.table.rows };
}

/** Validate a table grid: at least one non-empty row, every row the same width. */
export function validateTableRows(rows: unknown): rows is string[][] {
  if (!Array.isArray(rows) || rows.length === 0) return false;
  let width = -1;
  for (const row of rows) {
    if (!Array.isArray(row) || row.length === 0) return false;
    if (width === -1) width = row.length;
    if (row.length !== width) return false;
    for (const cell of row) {
      if (typeof cell !== 'string') return false;
    }
  }
  return true;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const writerCommands: CommandDefinition<WriterDocumentState, any>[] = [
  {
    name: 'writer.setBlockText',
    risk: 'write',
    reversible: true,
    validate: (state, args: { blockId: string; text: string }) => {
      const block = findBlock(state, args.blockId);
      if (block.table) throw new Error('Table blocks are edited cell by cell');
      if (block.image) throw new Error('Image blocks have no text');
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
      const block = findBlock(state, args.blockId);
      if (block.table) throw new Error('A table block has no paragraph style');
      if (block.image) throw new Error('An image block has no paragraph style');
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
      args: {
        blocks: WriterBlock[];
        title?: string;
        page?: WriterPageSetup;
        header?: string;
        footer?: string;
        comments?: WriterComment[];
      },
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
        if (block.table !== undefined && !validateTableRows(block.table?.rows)) {
          throw new Error('An imported table needs a rectangular grid of cells');
        }
        if (block.table !== undefined && block.image !== undefined) {
          throw new Error('A block cannot be both a table and an image');
        }
        if (block.image !== undefined) validateWriterImage(block.image);
      }
      if (args.title !== undefined && !args.title.trim()) {
        throw new Error('Document title cannot be empty');
      }
      if (args.page !== undefined) validateWriterPageSetup(args.page);
      if (args.header !== undefined && typeof args.header !== 'string') {
        throw new Error('Header text must be a string');
      }
      if (args.footer !== undefined && typeof args.footer !== 'string') {
        throw new Error('Footer text must be a string');
      }
      if (args.comments !== undefined) {
        if (!Array.isArray(args.comments)) throw new Error('Comments must be a list');
        const commentIds = new Set<string>();
        for (const comment of args.comments) {
          if (!comment || typeof comment.id !== 'string' || !comment.id.trim()) {
            throw new Error('Every imported comment needs an id');
          }
          if (commentIds.has(comment.id)) throw new Error(`Duplicate comment id: ${comment.id}`);
          commentIds.add(comment.id);
          if (!ids.has(comment.blockId)) {
            throw new Error(`Comment ${comment.id} points to an unknown block`);
          }
          if (typeof comment.text !== 'string' || !comment.text.trim()) {
            throw new Error('Comment text cannot be empty');
          }
          if (typeof comment.author !== 'string' || typeof comment.createdAt !== 'string') {
            throw new Error('Comment author and date must be strings');
          }
          if (comment.resolved !== undefined && typeof comment.resolved !== 'boolean') {
            throw new Error('Comment resolved state must be true or false');
          }
        }
      }
    },
    apply: (
      state,
      args: {
        blocks: WriterBlock[];
        title?: string;
        page?: WriterPageSetup;
        header?: string;
        footer?: string;
        comments?: WriterComment[];
      },
    ) => ({
      ...state,
      title: args.title?.trim() || state.title,
      blocks: args.blocks.map((block) => ({
        id: block.id,
        style: block.style,
        text: block.text,
        ...(block.table ? { table: { rows: block.table.rows.map((row) => [...row]) } } : {}),
        ...(block.image ? { image: { ...block.image } } : {}),
      })),
      ...(args.page ? { page: { ...args.page } } : {}),
      ...(args.header !== undefined ? { header: args.header } : {}),
      ...(args.footer !== undefined ? { footer: args.footer } : {}),
      // Comments come from the imported document when present; otherwise the
      // old block-anchored comments are dropped because their blocks are gone.
      comments: (args.comments ?? []).map((comment) => ({
        id: comment.id,
        blockId: comment.blockId,
        author: comment.author,
        text: comment.text,
        createdAt: comment.createdAt,
        ...(comment.resolved ? { resolved: true } : {}),
      })),
    }),
  },
  {
    name: 'writer.setPageSetup',
    risk: 'write',
    reversible: true,
    validate: (_state, args: Partial<WriterPageSetup>) => {
      validateWriterPageSetup(args);
    },
    apply: (state, args: Partial<WriterPageSetup>) => ({
      ...state,
      page: { ...writerPageSetup(state), ...args },
    }),
  },
  {
    name: 'writer.setHeaderFooter',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { header?: string; footer?: string }) => {
      if (args.header === undefined && args.footer === undefined) {
        throw new Error('Provide a header or footer text');
      }
      if (args.header !== undefined && typeof args.header !== 'string') {
        throw new Error('Header text must be a string');
      }
      if (args.footer !== undefined && typeof args.footer !== 'string') {
        throw new Error('Footer text must be a string');
      }
    },
    apply: (state, args: { header?: string; footer?: string }) => ({
      ...state,
      ...(args.header !== undefined ? { header: args.header } : {}),
      ...(args.footer !== undefined ? { footer: args.footer } : {}),
    }),
  },
  {
    name: 'writer.insertTable',
    risk: 'write',
    reversible: true,
    validate: (
      state,
      args: { id: string; afterId?: string; rows: string[][]; headerRow?: boolean },
    ) => {
      if (!args.id) throw new Error('A block id is required');
      if (state.blocks.some((block) => block.id === args.id)) {
        throw new Error(`Duplicate block id: ${args.id}`);
      }
      if (args.afterId) findBlock(state, args.afterId);
      if (!validateTableRows(args.rows)) {
        throw new Error('A table needs a rectangular grid with at least one cell');
      }
    },
    apply: (state, args: { id: string; afterId?: string; rows: string[][]; headerRow?: boolean }) => {
      const next: WriterBlock = {
        id: args.id,
        style: 'normal',
        text: '',
        table: { rows: args.rows.map((row) => [...row]) },
      };
      if (!args.afterId) return { ...state, blocks: [...state.blocks, next] };
      const index = state.blocks.findIndex((block) => block.id === args.afterId);
      const blocks = [...state.blocks];
      blocks.splice(index + 1, 0, next);
      return { ...state, blocks };
    },
  },
  {
    name: 'writer.insertImage',
    risk: 'write',
    reversible: true,
    validate: (
      state,
      args: { id: string; afterId?: string; image: WriterImage },
    ) => {
      if (!args.id) throw new Error('A block id is required');
      if (state.blocks.some((block) => block.id === args.id)) {
        throw new Error(`Duplicate block id: ${args.id}`);
      }
      if (args.afterId) findBlock(state, args.afterId);
      validateWriterImage(args.image);
    },
    apply: (state, args: { id: string; afterId?: string; image: WriterImage }) => {
      const next: WriterBlock = {
        id: args.id,
        style: 'normal',
        text: '',
        image: { ...args.image },
      };
      if (!args.afterId) return { ...state, blocks: [...state.blocks, next] };
      const index = state.blocks.findIndex((block) => block.id === args.afterId);
      const blocks = [...state.blocks];
      blocks.splice(index + 1, 0, next);
      return { ...state, blocks };
    },
  },
  {
    name: 'writer.setTableCell',
    risk: 'write',
    reversible: true,
    validate: (
      state,
      args: { blockId: string; row: number; column: number; text: string },
    ) => {
      const { rows } = findTable(state, args.blockId);
      if (!Number.isInteger(args.row) || args.row < 0 || args.row >= rows.length) {
        throw new Error('Table row is out of range');
      }
      if (!Number.isInteger(args.column) || args.column < 0 || args.column >= rows[args.row].length) {
        throw new Error('Table column is out of range');
      }
      if (typeof args.text !== 'string') throw new Error('Cell text must be a string');
    },
    apply: (state, args: { blockId: string; row: number; column: number; text: string }) => ({
      ...state,
      blocks: state.blocks.map((block) => {
        if (block.id !== args.blockId || !block.table) return block;
        return {
          ...block,
          table: {
            rows: block.table.rows.map((row, rowIndex) =>
              rowIndex === args.row
                ? row.map((cell, column) => (column === args.column ? args.text : cell))
                : row,
            ),
          },
        };
      }),
    }),
  },
  {
    name: 'writer.addTableRow',
    risk: 'write',
    reversible: true,
    validate: (state, args: { blockId: string; atIndex?: number }) => {
      const { rows } = findTable(state, args.blockId);
      if (
        args.atIndex !== undefined &&
        (!Number.isInteger(args.atIndex) || args.atIndex < 0 || args.atIndex > rows.length)
      ) {
        throw new Error('Table row position is out of range');
      }
    },
    apply: (state, args: { blockId: string; atIndex?: number }) => ({
      ...state,
      blocks: state.blocks.map((block) => {
        if (block.id !== args.blockId || !block.table) return block;
        const rows = block.table.rows;
        const width = rows[0]?.length ?? 1;
        const next = rows.map((row) => [...row]);
        const empty = Array.from({ length: width }, () => '');
        next.splice(args.atIndex ?? rows.length, 0, empty);
        return { ...block, table: { rows: next } };
      }),
    }),
  },
  {
    name: 'writer.removeTableRow',
    risk: 'write',
    reversible: true,
    validate: (state, args: { blockId: string; row: number }) => {
      const { rows } = findTable(state, args.blockId);
      if (!Number.isInteger(args.row) || args.row < 0 || args.row >= rows.length) {
        throw new Error('Table row is out of range');
      }
      if (rows.length <= 1) throw new Error('A table keeps at least one row');
    },
    apply: (state, args: { blockId: string; row: number }) => ({
      ...state,
      blocks: state.blocks.map((block) => {
        if (block.id !== args.blockId || !block.table) return block;
        return {
          ...block,
          table: { rows: block.table.rows.filter((_, index) => index !== args.row) },
        };
      }),
    }),
  },
  {
    name: 'writer.addTableColumn',
    risk: 'write',
    reversible: true,
    validate: (state, args: { blockId: string }) => {
      findTable(state, args.blockId);
    },
    apply: (state, args: { blockId: string }) => ({
      ...state,
      blocks: state.blocks.map((block) => {
        if (block.id !== args.blockId || !block.table) return block;
        return {
          ...block,
          table: { rows: block.table.rows.map((row) => [...row, '']) },
        };
      }),
    }),
  },
  {
    name: 'writer.replaceAll',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { query: string; replacement: string; matchCase?: boolean }) => {
      if (typeof args.query !== 'string' || args.query.length === 0) {
        throw new Error('Search text cannot be empty');
      }
      if (typeof args.replacement !== 'string') {
        throw new Error('Replacement text must be a string');
      }
    },
    apply: (state, args: { query: string; replacement: string; matchCase?: boolean }) => ({
      ...state,
      blocks: state.blocks.map((block) => {
        if (block.table) {
          return {
            ...block,
            table: {
              rows: block.table.rows.map((row) =>
                row.map((cell) => replaceLiteral(cell, args.query, args.replacement, args.matchCase === true)),
              ),
            },
          };
        }
        return { ...block, text: replaceLiteral(block.text, args.query, args.replacement, args.matchCase === true) };
      }),
    }),
  },
  {
    name: 'writer.removeTableColumn',
    risk: 'write',
    reversible: true,
    validate: (state, args: { blockId: string; column: number }) => {
      const { rows } = findTable(state, args.blockId);
      if (!Number.isInteger(args.column) || args.column < 0 || args.column >= rows[0].length) {
        throw new Error('Table column is out of range');
      }
      if (rows[0].length <= 1) throw new Error('A table keeps at least one column');
    },
    apply: (state, args: { blockId: string; column: number }) => ({
      ...state,
      blocks: state.blocks.map((block) => {
        if (block.id !== args.blockId || !block.table) return block;
        return {
          ...block,
          table: {
            rows: block.table.rows.map((row) => row.filter((_, index) => index !== args.column)),
          },
        };
      }),
    }),
  },
  {
    name: 'writer.addComment',
    risk: 'write',
    reversible: true,
    validate: (state, args: { id: string; blockId: string; text: string; author?: string; createdAt?: string }) => {
      findBlock(state, args.blockId);
      if (!args.id) throw new Error('A comment needs an id');
      if ((state.comments ?? []).some((comment) => comment.id === args.id)) {
        throw new Error(`A comment with id ${args.id} already exists`);
      }
      if (typeof args.text !== 'string' || !args.text.trim()) {
        throw new Error('Comment text cannot be empty');
      }
    },
    apply: (state, args: { id: string; blockId: string; text: string; author?: string; createdAt?: string }) => ({
      ...state,
      comments: [
        ...(state.comments ?? []),
        {
          id: args.id,
          blockId: args.blockId,
          text: args.text.trim(),
          author: args.author?.trim() || 'Human',
          createdAt: args.createdAt ?? new Date().toISOString(),
        },
      ],
    }),
  },
  {
    name: 'writer.removeComment',
    risk: 'write',
    reversible: true,
    validate: (state, args: { commentId: string }) => {
      if (!(state.comments ?? []).some((comment) => comment.id === args.commentId)) {
        throw new Error(`Unknown comment: ${args.commentId}`);
      }
    },
    apply: (state, args: { commentId: string }) => ({
      ...state,
      comments: (state.comments ?? []).filter((comment) => comment.id !== args.commentId),
    }),
  },
  {
    name: 'writer.setCommentResolved',
    risk: 'write',
    reversible: true,
    validate: (state, args: { commentId: string; resolved: boolean }) => {
      if (!(state.comments ?? []).some((comment) => comment.id === args.commentId)) {
        throw new Error(`Unknown comment: ${args.commentId}`);
      }
      if (typeof args.resolved !== 'boolean') throw new Error('Resolved must be true or false');
    },
    apply: (state, args: { commentId: string; resolved: boolean }) => ({
      ...state,
      comments: (state.comments ?? []).map((comment) =>
        comment.id === args.commentId ? { ...comment, resolved: args.resolved } : comment,
      ),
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

/** Markdown for a list block: one item per text line. */
function markdownList(style: 'bullet' | 'numbered', text: string): string {
  return text
    .split('\n')
    .map((line, index) => (style === 'bullet' ? `- ${line}` : `${index + 1}. ${line}`))
    .join('\n');
}

/** One find match: a block paragraph, or a cell when `row`/`column` are set. */
export interface WriterMatch {
  blockId: string;
  row?: number;
  column?: number;
  /** Offsets in the block text or cell text. */
  start: number;
  end: number;
}

/** Replace every literal (non-overlapping) occurrence; case-insensitive unless asked. */
export function replaceLiteral(
  text: string,
  query: string,
  replacement: string,
  matchCase: boolean,
): string {
  if (!query) return text;
  const pattern = new RegExp(
    query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    matchCase ? 'g' : 'gi',
  );
  return text.replace(pattern, () => replacement);
}

/** Find literal matches in text blocks and table cells, in document order. */
export function findWriterMatches(
  state: WriterDocumentState,
  query: string,
  options: { matchCase?: boolean } = {},
): WriterMatch[] {
  if (!query) return [];
  const pattern = new RegExp(
    query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    options.matchCase ? 'g' : 'gi',
  );
  const matches: WriterMatch[] = [];
  const scan = (text: string, base: Pick<WriterMatch, 'blockId' | 'row' | 'column'>) => {
    for (const found of text.matchAll(pattern)) {
      const start = found.index ?? 0;
      matches.push({ ...base, start, end: start + found[0].length });
    }
  };
  for (const block of state.blocks) {
    if (block.table) {
      block.table.rows.forEach((row, rowIndex) =>
        row.forEach((cell, column) => scan(cell, { blockId: block.id, row: rowIndex, column })),
      );
    } else {
      scan(block.text, { blockId: block.id });
    }
  }
  return matches;
}

/** Render the document as Markdown (for export). */
export function writerToMarkdown(state: WriterDocumentState): string {
  return state.blocks
    .map((block) => {
      if (block.image) {
        return `![${block.image.alt.replace(/[\[\]]/g, '')}](data:${block.image.mime};base64,${block.image.data})`;
      }
      if (block.table) {
        const rows = block.table.rows;
        const line = (cells: string[]) => `| ${cells.map((cell) => cell.replace(/\|/g, '\\|')).join(' | ')} |`;
        const divider = `| ${rows[0].map(() => '---').join(' | ')} |`;
        return [line(rows[0]), divider, ...rows.slice(1).map(line)].join('\n');
      }
      if (block.style === 'bullet' || block.style === 'numbered') {
        return markdownList(block.style, block.text);
      }
      const prefix = PREFIX[block.style] ?? '';
      const text = block.style === 'quote' ? block.text.split('\n').join('\n> ') : block.text;
      return `${prefix}${text}`;
    })
    .join('\n\n');
}
