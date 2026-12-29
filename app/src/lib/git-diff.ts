/** Unified-diff helpers for the HI source control panel. */

export interface DiffHunk {
  header: string;
  lines: string[];
}

export interface FileDiff {
  name: string;
  original: string;
  modified: string;
  /** Patch headers exactly as git emitted them (`a/name`, `b/name` or `/dev/null`). */
  originalHeader: string;
  modifiedHeader: string;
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
  const original = file.originalHeader || `a/${file.name}`;
  const modified = file.modifiedHeader || `b/${file.name}`;
  return [
    `diff --git a/${file.name} b/${file.name}`,
    `--- ${original}`,
    `+++ ${modified}`,
    hunk.header,
    ...hunk.lines,
    '',
  ].join('\n');
}

/** Rebuild before/after text and hunk boundaries from a unified diff. */
export function parseUnifiedDiff(diff: string): FileDiff[] {
  const files: FileDiff[] = [];
  let current: {
    name: string;
    original: string[];
    modified: string[];
    originalHeader: string;
    modifiedHeader: string;
    hunks: DiffHunk[];
  } | null = null;
  let hunk: DiffHunk | null = null;
  let sawHunk = false;
  const flush = () => {
    if (current) {
      files.push({
        name: current.name,
        original: current.original.join('\n'),
        modified: current.modified.join('\n'),
        originalHeader: current.originalHeader,
        modifiedHeader: current.modifiedHeader,
        hunks: current.hunks,
      });
      current = null;
      hunk = null;
      sawHunk = false;
    }
  };
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('diff --git ')) {
      flush();
      const match = raw.match(/ b\/(.+)$/);
      current = {
        name: match ? match[1] : raw.slice(11).trim(),
        original: [],
        modified: [],
        originalHeader: '',
        modifiedHeader: '',
        hunks: [],
      };
      sawHunk = false;
      continue;
    }
    if (!current) continue;
    if (raw.startsWith('@@')) {
      hunk = { header: raw, lines: [] };
      current.hunks.push(hunk);
      sawHunk = true;
      continue;
    }
    if (!sawHunk) {
      // Before the first hunk only file headers and metadata appear; `--- ` and
      // `+++ ` here are headers, not content.
      if (raw.startsWith('--- ')) current.originalHeader = raw.slice(4).trim();
      else if (raw.startsWith('+++ ')) current.modifiedHeader = raw.slice(4).trim();
      continue;
    }
    if (raw.startsWith('\\')) {
      // "\ No newline at end of file" belongs to the hunk body.
      if (hunk) hunk.lines.push(raw);
      continue;
    }
    if (raw === '') continue;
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
