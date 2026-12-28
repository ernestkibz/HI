/** Unified-diff helpers for the HI source control panel. */

export interface DiffHunk {
  header: string;
  lines: string[];
}

export interface FileDiff {
  name: string;
  original: string;
  modified: string;
  hunks: DiffHunk[];
}

/** Git status codes that mean a merge or rebase left the file unmerged. */
export const UNMERGED_STATUS_CODES = ['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU'];

/**
 * True when the working tree has an unresolved merge/rebase conflict, so the
 * panel can offer the abort-merge and abort-rebase recovery actions.
 */
export function hasUnmergedChanges(changes: { status: string }[]): boolean {
  return changes.some((change) =>
    UNMERGED_STATUS_CODES.includes(change.status.trim().slice(0, 2).toUpperCase()),
  );
}

/** Build a single-hunk patch that reverts one change in the working tree. */
export function hunkPatch(file: FileDiff, hunk: DiffHunk): string {
  return [
    `diff --git a/${file.name} b/${file.name}`,
    `--- a/${file.name}`,
    `+++ b/${file.name}`,
    hunk.header,
    ...hunk.lines,
    '',
  ].join('\n');
}

/** Rebuild before/after text and hunk boundaries from a unified diff. */
export function parseUnifiedDiff(diff: string): FileDiff[] {
  const files: FileDiff[] = [];
  let current: { name: string; original: string[]; modified: string[]; hunks: DiffHunk[] } | null = null;
  let hunk: DiffHunk | null = null;
  const flush = () => {
    if (current) {
      files.push({
        name: current.name,
        original: current.original.join('\n'),
        modified: current.modified.join('\n'),
        hunks: current.hunks,
      });
      current = null;
      hunk = null;
    }
  };
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('diff --git ')) {
      flush();
      const match = raw.match(/ b\/(.+)$/);
      current = { name: match ? match[1] : raw.slice(11).trim(), original: [], modified: [], hunks: [] };
      continue;
    }
    if (!current) continue;
    if (raw.startsWith('@@')) {
      hunk = { header: raw, lines: [] };
      current.hunks.push(hunk);
      continue;
    }
    if (
      raw.startsWith('--- ') ||
      raw.startsWith('+++ ') ||
      raw.startsWith('index ') ||
      raw.startsWith('new file mode') ||
      raw.startsWith('deleted file mode') ||
      raw.startsWith('similarity index') ||
      raw.startsWith('rename from') ||
      raw.startsWith('rename to') ||
      raw.startsWith('old mode') ||
      raw.startsWith('new mode') ||
      raw.startsWith('\\') ||
      raw === ''
    ) {
      continue;
    }
    if (hunk && (raw.startsWith('+') || raw.startsWith('-') || raw.startsWith(' '))) {
      hunk.lines.push(raw);
    }
    if (raw.startsWith('+')) current.modified.push(raw.slice(1));
    else if (raw.startsWith('-')) current.original.push(raw.slice(1));
    else if (raw.startsWith(' ')) {
      current.original.push(raw.slice(1));
      current.modified.push(raw.slice(1));
    }
  }
  flush();
  return files;
}
