import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORKSPACES } from '../src/lib/types.ts';
import { CAPABILITY_MANIFEST } from '../src/lib/capabilityRegistry.ts';
import {
  MODULE_SURFACE_LABELS,
  WORKSPACE_MODULES,
  findWorkspaceModule,
  moduleCapabilities,
  moduleCapabilityStatus,
  moduleIdForTool,
} from '../src/lib/workspaceModules.ts';

const PROFESSIONAL = ['office', 'code', 'design', 'architecture-drawing', 'research', 'clinical'] as const;

test('HI exposes exactly six professional workspaces', () => {
  assert.deepEqual(
    WORKSPACES.map((workspace) => workspace.id),
    [...PROFESSIONAL],
  );
  assert.equal(WORKSPACES.some((workspace) => (workspace.id as string) === 'shared-infrastructure'), false);
});

test('every workspace has a module registry with unique ids', () => {
  for (const workspace of PROFESSIONAL) {
    const modules = WORKSPACE_MODULES[workspace];
    assert.ok(modules.length >= 6, `${workspace} has ${modules.length} modules`);
    const ids = modules.map((module) => module.id);
    assert.equal(new Set(ids).size, ids.length, `${workspace} has duplicate module ids`);
    for (const module of modules) {
      assert.ok(module.label.trim(), `${workspace}/${module.id} has no label`);
      assert.ok(module.summary.trim(), `${workspace}/${module.id} has no summary`);
      assert.ok(module.capabilities.length > 0, `${workspace}/${module.id} has no capability`);
      assert.ok(module.surface in MODULE_SURFACE_LABELS, `${workspace}/${module.id} has an invalid surface`);
    }
  }
});

test('every module capability id exists in the generated manifest', () => {
  const known = new Set(CAPABILITY_MANIFEST.capabilities.map((entry) => entry.id));
  for (const workspace of PROFESSIONAL) {
    for (const module of WORKSPACE_MODULES[workspace]) {
      for (const id of module.capabilities) {
        assert.ok(known.has(id), `${workspace}/${module.id} references unknown capability ${id}`);
      }
      assert.equal(moduleCapabilities(module).length, module.capabilities.length, `${workspace}/${module.id}`);
    }
  }
});

test('module capability status is derived from the manifest, never invented', () => {
  const officeDocs = findWorkspaceModule('office', 'documents');
  assert.ok(officeDocs);
  assert.equal(moduleCapabilityStatus(officeDocs), 'partial');
  const clinicalImaging = findWorkspaceModule('clinical', 'imaging');
  assert.ok(clinicalImaging);
  assert.equal(moduleCapabilityStatus(clinicalImaging), 'planned');
});

test('planned or unavailable modules are not marked as having an interface', () => {
  for (const workspace of PROFESSIONAL) {
    for (const module of WORKSPACE_MODULES[workspace]) {
      const status = moduleCapabilityStatus(module);
      if (module.surface !== 'none') continue;
      assert.ok(
        status === 'planned' || status === 'unavailable' || status === 'partial',
        `${workspace}/${module.id} has a working surface claim with ${status} capability`,
      );
    }
  }
});

test('open-file tool ids resolve only to known modules', () => {
  assert.equal(moduleIdForTool('office', 'sheets'), 'sheets');
  assert.equal(moduleIdForTool('research', 'writing'), 'writing');
  assert.equal(moduleIdForTool('office', 'not-a-module'), null);
  assert.equal(moduleIdForTool('code', undefined), null);
});
