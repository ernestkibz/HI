/** Line-level diff for the HI diff editor (S7 CD-4). */

export type DiffRowKind = 'same' | 'add' | 'del';

export interface DiffRow {
  kind: DiffRowKind;
  text: string;
  oldLine: number | null;
  newLine: number | null;
}

const MAX_CELLS = 4_000_000;

/** Longest-common-subsequence diff over lines. Falls back to replace-all for huge inputs. */
export function lineDiff(original: string, modified: string): DiffRow[] {
  const a = original.split('\n');
  const b = modified.split('\n');
  // A single trailing newline is a terminator, not an empty final line.
  if (a.length > 0 && a[a.length - 1] === '') a.pop();
  if (b.length > 0 && b[b.length - 1] === '') b.pop();

  const rows: DiffRow[] = [];
  if (a.length * b.length > MAX_CELLS) {
    a.forEach((text, index) => rows.push({ kind: 'del', text, oldLine: index + 1, newLine: null }));
    b.forEach((text, index) => rows.push({ kind: 'add', text, oldLine: null, newLine: index + 1 }));
    return rows;
  }

  // dp[i][j] = LCS length of a[i..] and b[j..]
  const width = b.length + 1;
  const dp = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      dp[i * width + j] =
        a[i] === b[j]
          ? dp[(i + 1) * width + (j + 1)] + 1
          : Math.max(dp[(i + 1) * width + j], dp[i * width + (j + 1)]);
    }
  }

  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      rows.push({ kind: 'same', text: a[i], oldLine: i + 1, newLine: j + 1 });
      i += 1;
      j += 1;
    } else if (dp[(i + 1) * width + j] >= dp[i * width + (j + 1)]) {
      rows.push({ kind: 'del', text: a[i], oldLine: i + 1, newLine: null });
      i += 1;
    } else {
      rows.push({ kind: 'add', text: b[j], oldLine: null, newLine: j + 1 });
      j += 1;
    }
  }
  while (i < a.length) {
    rows.push({ kind: 'del', text: a[i], oldLine: i + 1, newLine: null });
    i += 1;
  }
  while (j < b.length) {
    rows.push({ kind: 'add', text: b[j], oldLine: null, newLine: j + 1 });
    j += 1;
  }
  return rows;
}

export function diffSummary(rows: DiffRow[]): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const row of rows) {
    if (row.kind === 'add') added += 1;
    else if (row.kind === 'del') removed += 1;
  }
  return { added, removed };
}
