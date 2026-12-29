import type { IconName } from '../components/Icon';
import { CAPABILITY_MANIFEST } from './capabilityRegistry.ts';
import type { CapabilityEntry, CapabilityStatus, WorkspaceId } from './types';

/**
 * UI-02 workspace module registry.
 *
 * Each module is one professional area of a workspace. `surface` describes the
 * interface HI currently has for that area, not what the product will have:
 *
 * - `available` — a working HI interface exists and calls real local data.
 * - `partial`   — an interface exists but covers only part of the area.
 * - `none`      — no interface yet; the module only shows its capability record.
 *
 * Capability status always comes from the generated manifest, so the interface
 * can never claim more than the feature inventory records.
 */
export type ModuleSurface = 'available' | 'partial' | 'none';

export type ProfessionalWorkspaceId = Exclude<WorkspaceId, 'home'>;

export interface WorkspaceModule {
  id: string;
  label: string;
  summary: string;
  icon: IconName;
  capabilities: string[];
  surface: ModuleSurface;
}

export const WORKSPACE_MODULES: Record<ProfessionalWorkspaceId, WorkspaceModule[]> = {
  office: [
    {
      id: 'documents',
      label: 'Documents',
      summary: 'Word processing, DOCX/ODT/Markdown editing, styles, tables and tracked changes.',
      icon: 'file',
      capabilities: ['OF-1', 'OF-2', 'OF-3', 'OF-4', 'OF-5', 'OF-6', 'OF-7', 'OF-8', 'OF-9', 'OF-10'],
      surface: 'available',
    },
    {
      id: 'sheets',
      label: 'Spreadsheets',
      summary: 'Workbooks, formula engine, formatting, charts, pivots and print.',
      icon: 'table',
      capabilities: ['OF-11', 'OF-12', 'OF-13', 'OF-14', 'OF-15', 'OF-16', 'OF-17'],
      surface: 'available',
    },
    {
      id: 'presentations',
      label: 'Presentations',
      summary: 'Slide decks, masters, shapes, motion, speaker notes and presenter view.',
      icon: 'presentation',
      capabilities: ['OF-18', 'OF-19', 'OF-20', 'OF-21'],
      surface: 'available',
    },
    {
      id: 'pdf',
      label: 'PDF',
      summary: 'HI-owned PDF parsing, rendering, annotation, forms and flattening.',
      icon: 'pdf',
      capabilities: ['OF-22', 'OF-23', 'OF-24'],
      surface: 'available',
    },
    {
      id: 'diagrams',
      label: 'Diagrams',
      summary: 'Diagram canvas, shapes and connectors with import and export.',
      icon: 'diagram',
      capabilities: ['OF-25', 'OF-26'],
      surface: 'available',
    },
    {
      id: 'data',
      label: 'Relational data',
      summary: 'Tables, typed columns, formula columns, views, forms and reports.',
      icon: 'database',
      capabilities: ['OF-27', 'OF-28', 'OF-29'],
      surface: 'available',
    },
    {
      id: 'calendar',
      label: 'Calendar',
      summary: 'Calendar with recurrence and exchange with local calendars.',
      icon: 'calendar',
      capabilities: ['OF-30'],
      surface: 'available',
    },
    {
      id: 'tasks',
      label: 'Tasks',
      summary: 'Task list with projects, due dates and status.',
      icon: 'tasks',
      capabilities: ['OF-31'],
      surface: 'available',
    },
  ],
  code: [
    {
      id: 'editor',
      label: 'Editor',
      summary: 'Multi-tab editing with syntax highlighting, find and replace.',
      icon: 'code',
      capabilities: ['CD-1', 'CD-2'],
      surface: 'partial',
    },
    {
      id: 'project',
      label: 'Project',
      summary: 'Project explorer over a folder on this device with file operations.',
      icon: 'folder',
      capabilities: ['CD-5'],
      surface: 'available',
    },
    {
      id: 'terminal',
      label: 'Terminal',
      summary: 'Integrated terminal running local commands with cancellation.',
      icon: 'terminal',
      capabilities: ['CD-6'],
      surface: 'available',
    },
    {
      id: 'git',
      label: 'Source control',
      summary: 'Git status, staging, commit and history; unified diffs.',
      icon: 'git',
      capabilities: ['CD-7', 'CD-4'],
      surface: 'available',
    },
    {
      id: 'language',
      label: 'Language',
      summary: 'Language server completions, hover, definition and rename.',
      icon: 'search',
      capabilities: ['CD-3'],
      surface: 'partial',
    },
    {
      id: 'debug',
      label: 'Debug',
      summary: 'Debug adapter: breakpoints, stepping, watch and memory views.',
      icon: 'bug',
      capabilities: ['CD-8'],
      surface: 'partial',
    },
    {
      id: 'runner',
      label: 'Tasks',
      summary: 'Task runner with problem matchers for build diagnostics.',
      icon: 'play',
      capabilities: ['CD-9'],
      surface: 'partial',
    },
    {
      id: 'tests',
      label: 'Tests',
      summary: 'Test explorer with pass and fail results.',
      icon: 'check',
      capabilities: ['CD-10'],
      surface: 'partial',
    },
    {
      id: 'dotnet',
      label: '.NET',
      summary: '.NET SDK detection and local build and test commands.',
      icon: 'cpu',
      capabilities: ['CD-11'],
      surface: 'partial',
    },
    {
      id: 'http',
      label: 'HTTP',
      summary: 'Saved REST requests with local execution.',
      icon: 'globe',
      capabilities: ['CD-12'],
      surface: 'partial',
    },
    {
      id: 'notebooks',
      label: 'Notebooks',
      summary: 'Read-only notebook display.',
      icon: 'notebook',
      capabilities: ['CD-13'],
      surface: 'partial',
    },
  ],
  design: [
    {
      id: 'assets',
      label: 'Assets',
      summary: 'Shared design asset library with previews and colour extraction.',
      icon: 'image',
      capabilities: ['DS-14', 'DS-19'],
      surface: 'available',
    },
    {
      id: 'raster',
      label: 'Raster',
      summary: 'Image operations, colour adjustments, layers, selections and filters.',
      icon: 'image',
      capabilities: ['DS-1', 'DS-2', 'DS-3', 'DS-4', 'DS-6'],
      surface: 'available',
    },
    {
      id: 'paint',
      label: 'Paint',
      summary: 'Brush engine and digital painting.',
      icon: 'brush',
      capabilities: ['DS-5', 'DS-7'],
      surface: 'available',
    },
    {
      id: 'vector',
      label: 'Vector',
      summary: 'Paths, shapes, typography, booleans and object management.',
      icon: 'vector',
      capabilities: ['DS-9', 'DS-10', 'DS-11'],
      surface: 'available',
    },
    {
      id: 'layout',
      label: 'Layout',
      summary: 'Page layout with text flow and print output.',
      icon: 'layout',
      capabilities: ['DS-12'],
      surface: 'available',
    },
    {
      id: 'interface',
      label: 'Interface',
      summary: 'Interface design: components, variants, tokens and prototyping.',
      icon: 'layout',
      capabilities: ['DS-13'],
      surface: 'available',
    },
    {
      id: 'animation',
      label: 'Animation',
      summary: 'Animation timeline and frame playback.',
      icon: 'play',
      capabilities: ['DS-8'],
      surface: 'available',
    },
    {
      id: 'modeling',
      label: '3D studio',
      summary: 'HI solid modeller (DS-15) with a script-based studio preview.',
      icon: 'cube',
      capabilities: ['DS-15'],
      surface: 'available',
    },
    {
      id: 'penpot',
      label: 'Penpot',
      summary: 'External Penpot projects, files and SVG/PNG exchange. No embedded editor.',
      icon: 'layout',
      capabilities: ['DS-16'],
      surface: 'available',
    },
  ],
  'architecture-drawing': [
    {
      id: 'models',
      label: 'Model review',
      summary: 'Inspect IFC models (tree, properties, quantities) and view OBJ, STL, PLY and GLB meshes.',
      icon: 'eye',
      capabilities: ['AR-5', 'AR-9', 'AR-11'],
      surface: 'none',
    },
    {
      id: 'dxf',
      label: 'DXF viewer',
      summary: 'Read ASCII DXF, inspect layers and entity counts, and render in SVG.',
      icon: 'architecture',
      capabilities: ['AR-10'],
      surface: 'available',
    },
    {
      id: 'cad',
      label: '2D CAD',
      summary: 'Editable DXF subset: lines, polylines, circles, text and layers.',
      icon: 'architecture',
      capabilities: ['AR-10'],
      surface: 'available',
    },
    {
      id: 'ifc',
      label: 'IFC / BIM',
      summary: 'IFC authoring, quantity takeoff and model validation.',
      icon: 'cube',
      capabilities: ['AR-6', 'AR-7', 'AR-8'],
      surface: 'none',
    },
    {
      id: 'coordination',
      label: 'Coordination',
      summary: 'Clash detection, model comparison and issue tracking.',
      icon: 'diagram',
      capabilities: ['AR-14'],
      surface: 'none',
    },
    {
      id: 'parametric',
      label: 'Parametric',
      summary: 'Parametric modelling and visual programming node graph.',
      icon: 'cube',
      capabilities: ['AR-12', 'AR-15'],
      surface: 'none',
    },
    {
      id: 'documentation',
      label: 'Documentation',
      summary: 'Technical documentation, title blocks and sheet sets.',
      icon: 'file',
      capabilities: ['AR-16'],
      surface: 'none',
    },
  ],
  research: [
    {
      id: 'references',
      label: 'Library',
      summary: 'References, collections, identifiers, import and export.',
      icon: 'book',
      capabilities: ['RS-1', 'RS-2', 'RS-3'],
      surface: 'available',
    },
    {
      id: 'pdf',
      label: 'PDF reader',
      summary: 'PDF library, reading and page annotations.',
      icon: 'pdf',
      capabilities: ['RS-4', 'RS-5', 'RS-11'],
      surface: 'partial',
    },
    {
      id: 'writing',
      label: 'Writing',
      summary: 'Markdown manuscript writing with citation checks.',
      icon: 'edit',
      capabilities: ['RS-6'],
      surface: 'available',
    },
    {
      id: 'citations',
      label: 'Citations',
      summary: 'CSL formatting for in-text citations and bibliographies.',
      icon: 'book',
      capabilities: ['RS-7'],
      surface: 'none',
    },
    {
      id: 'publishing',
      label: 'Publishing',
      summary: 'Render manuscripts to HTML, PDF and Word.',
      icon: 'upload',
      capabilities: ['RS-8'],
      surface: 'none',
    },
    {
      id: 'review',
      label: 'Literature review',
      summary: 'Evidence tables, reading queues and citation graph.',
      icon: 'check',
      capabilities: ['RS-9'],
      surface: 'partial',
    },
    {
      id: 'analysis',
      label: 'Data analysis',
      summary: 'Descriptive statistics and charts for research data.',
      icon: 'table',
      capabilities: ['RS-10'],
      surface: 'none',
    },
  ],
  clinical: [
    {
      id: 'patients',
      label: 'Patients',
      summary: 'Synthetic patient cohort list, search and registration.',
      icon: 'clinical',
      capabilities: ['CL-1', 'CL-2'],
      surface: 'partial',
    },
    {
      id: 'chart',
      label: 'Chart',
      summary: 'Encounters, diagnoses, medications, allergies, observations and procedures.',
      icon: 'file',
      capabilities: ['CL-3', 'CL-4', 'CL-5'],
      surface: 'available',
    },
    {
      id: 'notes',
      label: 'Notes',
      summary: 'Clinical notes and structured documents.',
      icon: 'edit',
      capabilities: ['CL-7', 'CL-8'],
      surface: 'available',
    },
    {
      id: 'orders',
      label: 'Orders & labs',
      summary: 'Orders and laboratory results, with interaction visibility.',
      icon: 'flask',
      capabilities: ['CL-6', 'CL-13'],
      surface: 'none',
    },
    {
      id: 'imaging',
      label: 'Imaging',
      summary: 'Imaging study links and DICOM image viewing.',
      icon: 'image',
      capabilities: ['CL-10', 'CL-14'],
      surface: 'none',
    },
    {
      id: 'reports',
      label: 'Reports',
      summary: 'Clinical reports and synthetic FHIR R4 exchange.',
      icon: 'pdf',
      capabilities: ['CL-11'],
      surface: 'none',
    },
    {
      id: 'audit',
      label: 'Audit',
      summary: 'Local audit trail, reset and PHI gate.',
      icon: 'history',
      capabilities: ['CL-9', 'CL-12'],
      surface: 'available',
    },
  ],
};

const CAPABILITY_BY_ID: Record<string, CapabilityEntry> = Object.fromEntries(
  CAPABILITY_MANIFEST.capabilities.map((entry) => [entry.id, entry]),
);

export function moduleCapabilities(module: WorkspaceModule): CapabilityEntry[] {
  return module.capabilities
    .map((id) => CAPABILITY_BY_ID[id])
    .filter((entry): entry is CapabilityEntry => Boolean(entry));
}

/** Highest capability status recorded for a module (implemented is strongest). */
export function moduleCapabilityStatus(module: WorkspaceModule): CapabilityStatus | 'unknown' {
  const entries = moduleCapabilities(module);
  if (entries.length === 0) return 'unknown';
  const has = (status: CapabilityStatus) => entries.some((entry) => entry.status === status);
  if (has('implemented')) return 'implemented';
  if (has('partial')) return 'partial';
  if (has('planned')) return 'planned';
  if (has('unavailable')) return 'unavailable';
  return 'unknown';
}

export const MODULE_SURFACE_LABELS: Record<ModuleSurface, string> = {
  available: 'Interface available',
  partial: 'Partial interface',
  none: 'No interface yet',
};

export function findWorkspaceModule(
  workspace: ProfessionalWorkspaceId,
  moduleId: string,
): WorkspaceModule | undefined {
  return WORKSPACE_MODULES[workspace].find((module) => module.id === moduleId);
}

/** Maps an open-file request tool to a module id on the same workspace. */
export function moduleIdForTool(workspace: ProfessionalWorkspaceId, tool: string | undefined): string | null {
  if (!tool) return null;
  return WORKSPACE_MODULES[workspace].some((module) => module.id === tool) ? tool : null;
}
