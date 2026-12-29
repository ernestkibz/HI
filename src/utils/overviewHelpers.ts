import type { AppModuleId, AppModuleMeta, RecentFileItem } from '../types/workspace';

export type SortField = 'name' | 'app' | 'suiteLabel' | 'owner' | 'modified' | 'size';

export interface DisciplineLead {
  id: string;
  name: string;
  role: string;
  discipline: string;
  appId: AppModuleId;
  portrait: string;
}

export function parseSizeToKb(size: string): number {
  const num = parseFloat(size) || 0;
  if (size.toUpperCase().includes('MB')) return num * 1024;
  return num;
}

export function matchesModuleQuery(
  mod: AppModuleMeta,
  query: string,
  referenceLabel?: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    mod.name.toLowerCase().includes(q) ||
    mod.category.toLowerCase().includes(q) ||
    mod.description.toLowerCase().includes(q) ||
    (referenceLabel ?? '').toLowerCase().includes(q) ||
    mod.fileExt.toLowerCase().includes(q)
  );
}

export function filterAndSortRecentFiles(
  files: RecentFileItem[],
  opts: {
    suiteFilter: string;
    query: string;
    sortField: SortField;
    sortDir: 'asc' | 'desc';
    appNameById: Record<string, string>;
  },
): RecentFileItem[] {
  const q = opts.query.trim().toLowerCase();
  const base = files.filter((file) => {
    const matchesSuite = opts.suiteFilter === 'All' || file.suiteLabel === opts.suiteFilter;
    const appName = (opts.appNameById[file.appId] ?? '').toLowerCase();
    const matchesQuery =
      !q ||
      file.name.toLowerCase().includes(q) ||
      file.owner.toLowerCase().includes(q) ||
      file.suiteLabel.toLowerCase().includes(q) ||
      appName.includes(q);
    return matchesSuite && matchesQuery;
  });

  const dir = opts.sortDir === 'asc' ? 1 : -1;
  return [...base].sort((a, b) => {
    if (opts.sortField === 'modified') {
      return (files.indexOf(a) - files.indexOf(b)) * dir;
    }
    if (opts.sortField === 'size') {
      return (parseSizeToKb(a.size) - parseSizeToKb(b.size)) * dir;
    }
    if (opts.sortField === 'app') {
      const an = opts.appNameById[a.appId] ?? '';
      const bn = opts.appNameById[b.appId] ?? '';
      return an.localeCompare(bn) * dir;
    }
    return String(a[opts.sortField]).localeCompare(String(b[opts.sortField])) * dir;
  });
}

export function formatDomainTag(fileExt: string): string {
  const map: Record<string, string> = {
    '.ts': 'TYPESCRIPT',
    '.svg': 'VECTOR SVG',
    '.psd': 'PIXEL RASTER',
    '.pln': 'BIM MODEL',
    '.dwg': '2D DRAFTING',
    '.msd': 'EUROCODE',
    '.blend': '3D SCENE',
    '.docx': 'MANUSCRIPT',
    '.xlsx': 'WORKBOOK',
    '.pptx': 'KEYNOTE DECK',
    '.ehr': 'CLINICAL EHR',
  };
  return map[fileExt] ?? fileExt.replace('.', '').toUpperCase();
}
