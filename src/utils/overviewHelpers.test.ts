import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSizeToKb,
  matchesModuleQuery,
  filterAndSortRecentFiles,
  formatDomainTag,
} from './overviewHelpers';
import { APP_MODULES, RECENT_FILES } from '../types/workspace';

test('parseSizeToKb converts MB and KB strings accurately', () => {
  assert.equal(parseSizeToKb('14.2 KB'), 14.2);
  assert.equal(parseSizeToKb('1.5 MB'), 1536);
  assert.equal(parseSizeToKb('invalid'), 0);
});

test('matchesModuleQuery matches name, extension, and reference labels', () => {
  const cad = APP_MODULES.find((m) => m.id === 'cad')!;
  assert.equal(matchesModuleQuery(cad, 'dwg'), true);
  assert.equal(matchesModuleQuery(cad, 'drafting', '2D drafting'), true);
  assert.equal(matchesModuleQuery(cad, 'spreadsheet'), false);
});

test('filterAndSortRecentFiles filters by suite and sorts by size', () => {
  const appNameById = Object.fromEntries(APP_MODULES.map((m) => [m.id, m.name]));
  const archDesc = filterAndSortRecentFiles(RECENT_FILES, {
    suiteFilter: 'Architecture',
    query: '',
    sortField: 'size',
    sortDir: 'desc',
    appNameById,
  });
  assert.equal(archDesc.length, 3);
  assert.equal(archDesc[0].name, 'Courtyard_Pavilion_Sun.blend');
  assert.equal(archDesc[2].name, 'Site_Boundary_Grid.dwg');
});

test('formatDomainTag returns readable uppercase tags', () => {
  assert.equal(formatDomainTag('.ts'), 'TYPESCRIPT');
  assert.equal(formatDomainTag('.dwg'), '2D DRAFTING');
  assert.equal(formatDomainTag('.xyz'), 'XYZ');
});
