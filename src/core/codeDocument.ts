/**
 * Hi Code document model (M1 vertical slice).
 * One source file per document: name, language and content.
 */

import type { CommandDefinition } from './documentHost';
import type { DocumentSpec } from './projectSession';

export const CODE_LANGUAGES = [
  'typescript',
  'javascript',
  'tsx',
  'jsx',
  'python',
  'csharp',
  'cpp',
  'html',
  'css',
  'json',
  'markdown',
  'sql',
  'plaintext',
] as const;

export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

export interface CodeDocumentState {
  fileName: string;
  language: CodeLanguage;
  content: string;
}

export const initialCodeState: CodeDocumentState = {
  fileName: 'main.ts',
  language: 'typescript',
  content: '// New HI source file\nexport function main(): void {\n  \n}\n',
};

function isLanguage(value: unknown): value is CodeLanguage {
  return (CODE_LANGUAGES as readonly string[]).includes(value as string);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const codeCommands: CommandDefinition<CodeDocumentState, any>[] = [
  {
    name: 'code.setContent',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { content: string }) => {
      if (typeof args.content !== 'string') throw new Error('Content must be a string');
    },
    apply: (state, args: { content: string }) => ({ ...state, content: args.content }),
  },
  {
    name: 'code.rename',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { fileName: string }) => {
      const name = args.fileName.trim();
      if (!name) throw new Error('File name cannot be empty');
      if (/[\\/:*?"<>|]/.test(name)) throw new Error('File name has characters a file cannot use');
    },
    apply: (state, args: { fileName: string }) => ({ ...state, fileName: args.fileName.trim() }),
  },
  {
    name: 'code.setLanguage',
    risk: 'write',
    reversible: true,
    validate: (_state, args: { language: CodeLanguage }) => {
      if (!isLanguage(args.language)) throw new Error(`Unknown language: ${String(args.language)}`);
    },
    apply: (state, args: { language: CodeLanguage }) => ({ ...state, language: args.language }),
  },
];

export const codeDocumentSpec: DocumentSpec<CodeDocumentState> = {
  id: 'code-1',
  app: 'code',
  title: 'main.ts',
  initialState: initialCodeState,
  commands: codeCommands,
};
