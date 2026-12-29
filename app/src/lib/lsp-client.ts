/** Pure LSP client helpers for the HI Language panel (S8 CD-3). */

export interface LspServerConfig {
  language: string;
  command: string;
  args: string[];
  extensions: string[];
}

export interface LspPosition {
  line: number;
  character: number;
}

export interface LspTextEdit {
  range: { start: LspPosition; end: LspPosition };
  newText: string;
}

export interface LspLocation {
  file: string;
  line: number;
  column: number;
}

/** Read `.hi/lsp.json`; malformed server entries are skipped. */
export function parseLspConfig(json: string): LspServerConfig[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return [];
  }
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { servers?: unknown }).servers)
      ? (data as { servers: unknown[] }).servers
      : [];
  const configs: LspServerConfig[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const language = typeof record.language === 'string' ? record.language.trim() : '';
    const command = typeof record.command === 'string' ? record.command.trim() : '';
    if (!language || !command) continue;
    const args = Array.isArray(record.args)
      ? record.args.filter((arg): arg is string => typeof arg === 'string')
      : [];
    const extensions = Array.isArray(record.extensions)
      ? record.extensions
          .filter((ext): ext is string => typeof ext === 'string')
          .map((ext) => ext.toLowerCase())
      : [];
    configs.push({ language, command, args, extensions });
  }
  return configs;
}

export function pickServerForFile(
  configs: LspServerConfig[],
  filePath: string,
): LspServerConfig | null {
  const lower = filePath.toLowerCase();
  return (
    configs.find((config) =>
      config.extensions.some((ext) => {
        const suffix = ext.startsWith('.') ? ext : `.${ext}`;
        return lower.endsWith(suffix.toLowerCase());
      }),
    ) || null
  );
}

export function lspFileUri(filePath: string): string {
  const normalised = filePath.replace(/\\/g, '/');
  if (/^[A-Za-z]:\//.test(normalised)) return `file:///${normalised}`;
  if (normalised.startsWith('/')) return `file://${normalised}`;
  return `file:///${normalised}`;
}

export function filePathFromUri(uri: string): string {
  let decoded = uri;
  try {
    decoded = decodeURIComponent(uri);
  } catch {
    // Keep the original URI if it is not valid escape text.
  }
  if (decoded.startsWith('file://')) decoded = decoded.slice('file://'.length);
  if (/^\/[A-Za-z]:\//.test(decoded)) decoded = decoded.slice(1);
  if (/^[A-Za-z]:\//.test(decoded)) return decoded.replace(/\//g, '\\');
  if (decoded.startsWith('/')) return decoded;
  return decoded;
}

/** LSP positions count UTF-16 code units, which is what JavaScript strings use. */
export function offsetAtPosition(text: string, position: LspPosition): number {
  const lines = text.split('\n');
  if (position.line >= lines.length) return text.length;
  const lineIndex = Math.max(0, position.line);
  let offset = 0;
  for (let index = 0; index < lineIndex; index += 1) offset += lines[index].length + 1;
  return Math.min(offset + Math.max(0, position.character), offset + lines[lineIndex].length);
}

export function positionAtOffset(text: string, offset: number): LspPosition {
  const safe = Math.max(0, Math.min(offset, text.length));
  const before = text.slice(0, safe);
  const lines = before.split('\n');
  return { line: lines.length - 1, character: lines[lines.length - 1].length };
}

/** Apply a workspace edit to one document; edits are sorted by start offset. */
export function applyTextEdits(text: string, edits: LspTextEdit[]): string {
  const sorted = [...edits].sort(
    (a, b) => offsetAtPosition(text, b.range.start) - offsetAtPosition(text, a.range.start),
  );
  let result = text;
  for (const edit of sorted) {
    const start = offsetAtPosition(result, edit.range.start);
    const end = offsetAtPosition(result, edit.range.end);
    if (end < start) continue;
    result = `${result.slice(0, start)}${edit.newText}${result.slice(end)}`;
  }
  return result;
}

export function completionLabels(result: unknown): { label: string; detail: string }[] {
  if (!result || typeof result !== 'object') return [];
  const record = result as Record<string, unknown>;
  const items = Array.isArray(record.items) ? record.items : Array.isArray(result) ? result : [];
  const labels: { label: string; detail: string }[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const label = typeof entry.label === 'string' ? entry.label : '';
    if (!label) continue;
    labels.push({ label, detail: typeof entry.detail === 'string' ? entry.detail : '' });
    if (labels.length >= 60) break;
  }
  return labels;
}

export function hoverText(result: unknown): string {
  if (!result || typeof result !== 'object') return '';
  const contents = (result as Record<string, unknown>).contents;
  if (typeof contents === 'string') return contents;
  if (contents && typeof contents === 'object') {
    const record = contents as Record<string, unknown>;
    if (typeof record.value === 'string') return record.value;
    if (Array.isArray(contents)) {
      return contents
        .map((entry) =>
          typeof entry === 'string'
            ? entry
            : entry && typeof entry === 'object' && typeof (entry as Record<string, unknown>).value === 'string'
              ? ((entry as Record<string, unknown>).value as string)
              : '',
        )
        .filter(Boolean)
        .join('\n');
    }
  }
  return '';
}

/** Normalise Location | Location[] | LocationLink[] from definition/reference replies. */
export function locationList(result: unknown): LspLocation[] {
  if (!result) return [];
  const list = Array.isArray(result) ? result : [result];
  const locations: LspLocation[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const record = entry as Record<string, unknown>;
    const uri = typeof record.uri === 'string' ? record.uri : '';
    const targetUri =
      typeof record.targetUri === 'string' ? record.targetUri : '';
    const range = record.range && typeof record.range === 'object'
      ? (record.range as { start?: LspPosition })
      : record.targetSelectionRange && typeof record.targetSelectionRange === 'object'
        ? (record.targetSelectionRange as { start?: LspPosition })
        : null;
    const selected = uri || targetUri;
    if (!selected || !range?.start) continue;
    locations.push({
      file: filePathFromUri(selected),
      line: range.start.line + 1,
      column: range.start.character + 1,
    });
  }
  return locations;
}

/** WorkspaceEdit `changes` map to a simple list of file edits. */
export function workspaceEditChanges(result: unknown): { file: string; edits: LspTextEdit[] }[] {
  if (!result || typeof result !== 'object') return [];
  const changes = (result as { changes?: unknown }).changes;
  if (!changes || typeof changes !== 'object') return [];
  const entries: { file: string; edits: LspTextEdit[] }[] = [];
  for (const [uri, edits] of Object.entries(changes as Record<string, unknown>)) {
    if (!Array.isArray(edits)) continue;
    const valid = edits.filter(
      (edit): edit is LspTextEdit =>
        !!edit &&
        typeof edit === 'object' &&
        typeof (edit as { newText?: unknown }).newText === 'string' &&
        !!(edit as { range?: unknown }).range,
    );
    if (valid.length > 0) entries.push({ file: filePathFromUri(uri), edits: valid });
  }
  return entries;
}
