/**
 * HI notebook reader: parses Jupyter `.ipynb` JSON (nbformat 4) into a
 * read-only cell model. No kernel, no execution — display only.
 */

export type NotebookCellKind = 'markdown' | 'code' | 'raw';

export interface NotebookImageOutput {
  mime: string;
  base64: string;
}

export interface NotebookOutput {
  kind: 'stream' | 'text' | 'error' | 'image' | 'html';
  text?: string;
  html?: string;
  image?: NotebookImageOutput;
}

export interface NotebookCell {
  index: number;
  kind: NotebookCellKind;
  source: string;
  executionCount: number | null;
  outputs: NotebookOutput[];
}

export interface NotebookDocument {
  nbformat: number;
  nbformatMinor: number;
  language: string;
  cells: NotebookCell[];
}

const MAX_CELLS = 2000;
const MAX_OUTPUTS_PER_CELL = 60;
const MAX_TEXT_CHARS = 200_000;

function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map((item) => (typeof item === 'string' ? item : '')).join('');
  return '';
}

function clip(text: string): string {
  return text.length > MAX_TEXT_CHARS ? `${text.slice(0, MAX_TEXT_CHARS)}\n… (truncated)` : text;
}

/**
 * Best-effort scrub of untrusted notebook HTML (defence in depth only).
 *
 * This is NOT a security boundary — regular expressions cannot sanitise HTML.
 * The viewer renders notebook HTML inside a sandboxed iframe with no scripts and
 * an opaque origin, which is what actually prevents script execution.
 */
export function sanitiseNotebookHtml(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<(iframe|object|embed|form|input|button|meta|link)\b[\s\S]*?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, (match) => (/javascript:/i.test(match) ? 'href="#"' : match));
}

function readOutputs(raw: unknown): NotebookOutput[] {
  if (!Array.isArray(raw)) return [];
  const outputs: NotebookOutput[] = [];
  for (const item of raw.slice(0, MAX_OUTPUTS_PER_CELL)) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const type = typeof entry.output_type === 'string' ? entry.output_type : '';
    const data = (entry.data ?? null) as Record<string, unknown> | null;
    if (type === 'stream') {
      outputs.push({ kind: 'stream', text: clip(textOf(entry.text)) });
    } else if (type === 'error') {
      const trace = Array.isArray(entry.traceback) ? entry.traceback.join('\n') : '';
      outputs.push({
        kind: 'error',
        text: clip(`${String(entry.ename ?? 'Error')}: ${String(entry.evalue ?? '')}\n${trace}`.trim()),
      });
    } else if (type === 'execute_result' || type === 'display_data') {
      const image = data ? data['image/png'] ?? data['image/jpeg'] : undefined;
      if (typeof image === 'string' && image) {
        outputs.push({
          kind: 'image',
          image: {
            mime: data && data['image/png'] ? 'image/png' : 'image/jpeg',
            base64: image,
          },
        });
      }
      const html = data ? textOf(data['text/html']) : '';
      if (html) {
        outputs.push({ kind: 'html', html: sanitiseNotebookHtml(html) });
      }
      const plain = data ? textOf(data['text/plain']) : '';
      if (plain && !image && !html) {
        outputs.push({ kind: 'text', text: clip(plain) });
      }
    }
  }
  return outputs;
}

export function parseNotebook(json: string): NotebookDocument {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('This file is not valid notebook JSON.');
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('This file is not a notebook document.');
  const root = parsed as Record<string, unknown>;
  if (!Array.isArray(root.cells)) throw new Error('Unsupported notebook: no cells array was found.');
  const nbformat = typeof root.nbformat === 'number' ? root.nbformat : 4;
  const nbformatMinor = typeof root.nbformat_minor === 'number' ? root.nbformat_minor : 0;
  const metadata = (root.metadata ?? {}) as Record<string, Record<string, unknown>>;
  const kernelspec = (metadata.kernelspec ?? {}) as Record<string, unknown>;
  const languageInfo = (metadata.language_info ?? {}) as Record<string, unknown>;
  const language =
    (typeof kernelspec.language === 'string' && kernelspec.language) ||
    (typeof languageInfo.name === 'string' && languageInfo.name) ||
    'python';

  const cells: NotebookCell[] = [];
  for (const raw of root.cells.slice(0, MAX_CELLS)) {
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as Record<string, unknown>;
    const type = entry.cell_type;
    if (type !== 'markdown' && type !== 'code' && type !== 'raw') continue;
    const count = entry.execution_count;
    cells.push({
      index: cells.length,
      kind: type,
      source: clip(textOf(entry.source)),
      executionCount: typeof count === 'number' ? count : null,
      outputs: type === 'code' ? readOutputs(entry.outputs) : [],
    });
  }
  return { nbformat, nbformatMinor, language, cells };
}

/**
 * Map a notebook's kernelspec language to a highlight language id.
 * Unknown kernels fall back to plain text so code is never mis-coloured.
 */
export function languageForNotebook(language: string): string {
  const key = language.trim().toLowerCase();
  if (!key) return 'plaintext';
  if (key.startsWith('python')) return 'python';
  if (key === 'typescript' || key === 'ts') return 'typescript';
  if (key === 'javascript' || key === 'js') return 'javascript';
  if (key === 'rust') return 'rust';
  if (key === 'csharp' || key === 'c#' || key === '.net-csharp') return 'csharp';
  if (key === 'shell' || key === 'bash' || key === 'sh') return 'shell';
  if (key === 'sql') return 'sql';
  return 'plaintext';
}

/** Plain Markdown projection used by the "Export as Markdown" action. */
export function notebookToMarkdown(document: NotebookDocument): string {
  const parts: string[] = [];
  for (const cell of document.cells) {
    if (cell.kind === 'markdown') {
      parts.push(cell.source.trim());
    } else if (cell.kind === 'code') {
      parts.push('```' + document.language + '\n' + cell.source.replace(/\s+$/, '') + '\n```');
      for (const output of cell.outputs) {
        if (output.kind === 'image') {
          parts.push(`![output](data:${output.image?.mime};base64,${output.image?.base64 ?? ''})`);
        } else if (output.kind === 'html' && output.html) {
          const text = output.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          if (text) parts.push(text);
        } else if (output.text?.trim()) {
          parts.push('```\n' + output.text.trim() + '\n```');
        }
      }
    }
  }
  return parts.filter(Boolean).join('\n\n');
}
