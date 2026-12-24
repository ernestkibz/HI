export type WorkspaceId =
  | 'home'
  | 'office'
  | 'code'
  | 'design'
  | 'architecture-drawing'
  | 'research'
  | 'clinical'
  | 'shared-infrastructure';

export type ThemeId = 'morning' | 'afternoon' | 'evening' | 'night';

export interface FileEntry {
  path: string;
  name: string;
  isDir: boolean;
  size: number;
  modified: number;
}

export interface AbsEntry {
  path: string;
  name: string;
  isDir: boolean;
  size: number;
  modified: number;
}

export interface HistorySnapshot {
  id: string;
  modified: number;
  size: number;
}

export interface EngineInfo {
  id: string;
  name: string;
  project: string;
  workspace: string;
  kind: string;
  available: boolean;
  version: string;
  command: string;
  detail: string;
}

export interface ProbeResult {
  ok: boolean;
  status: number;
  latencyMs: number;
  error: string;
}

export interface GitInfo {
  isRepo: boolean;
  branch: string;
  changes: { status: string; path: string }[];
  commits: { hash: string; subject: string; date: string }[];
}

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface SyntheaResult {
  exitCode: number;
  csvFiles: string[];
  directory: string;
  stdoutTail: string;
}

export interface AppPaths {
  dataDir: string;
  repoRoot: string;
  platform: string;
  desktop: boolean;
}

export interface HttpResult {
  status: number;
  headers: { name: string; value: string }[];
  body: string;
  truncated: boolean;
  durationMs: number;
}

export interface BackupResult {
  path: string;
  files: number;
  bytes: number;
}

export interface RestoreResult {
  files: number;
  safetyBackup: string;
}

export interface ModelTakeoffRow {
  category: string;
  item: string;
  count: number;
  quantity: number;
  unit: string;
  detail: string;
}

export interface ModelTakeoff {
  kind: string;
  engine: string;
  rows: ModelTakeoffRow[];
}

export interface ScultaResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  outputs: string[];
}

export interface ModelCreateResult {
  ok: boolean;
  kind: string;
  engine: string;
  file: string;
  summary: string;
}

export interface ModelInspection {
  kind: string;
  engine: string;
  file: string;
  schema?: string;
  units?: string;
  entityCount?: number | null;
  summary?: { label: string; count: number }[];
  details?: { label: string; value: string }[];
  storeys?: { name: string; elevation?: number | null }[];
  spaces?: string[];
  layers?: (string | { name: string; visible?: boolean })[];
  namedObjects?: string[];
}

export interface WorkspaceDefinition {
  id: Exclude<WorkspaceId, 'home'>;
  name: string;
  short: string;
  tagline: string;
  description: string;
  capabilities: string[];
  projects: string[];
}

export const WORKSPACES: WorkspaceDefinition[] = [
  {
    id: 'office',
    name: 'Office',
    short: 'OF',
    tagline: 'Documents, sheets, PDF, diagrams and data',
    description: 'One productivity environment for writing, calculations, reading, diagrams and collaborative records.',
    capabilities: ['Documents', 'Spreadsheets', 'PDF', 'Diagrams', 'Forms & databases'],
    projects: ['LibreOffice', 'ONLYOFFICE', 'Grist', 'Nextcloud', 'draw.io'],
  },
  {
    id: 'code',
    name: 'Code',
    short: 'CD',
    tagline: 'Editor, terminal, git and project tools',
    description: 'One development environment with a professional editor, file explorer, terminal, git history and project checks.',
    capabilities: ['Code editing', 'Project explorer', 'Terminal', 'Git', 'Build & test'],
    projects: ['VS Code', 'Eclipse Theia', 'IntelliJ IDEA Community', '.NET SDK', 'Gitea'],
  },
  {
    id: 'design',
    name: 'Design',
    short: 'DS',
    tagline: 'Assets, 3D models, colour, vector and creative handoff',
    description: 'One creative environment for visual assets, palettes, previews, 3D model scripts and handoff to the upstream creative suites.',
    capabilities: ['Asset library', 'Preview', '3D modelling', 'Colour', 'Vector', 'Publishing'],
    projects: ['GIMP', 'Krita', 'Inkscape', 'Scribus', 'Penpot', 'Sculta'],
  },
  {
    id: 'architecture-drawing',
    name: 'Architecture Drawing',
    short: 'AR',
    tagline: 'BIM, CAD models and engineering data',
    description: 'One coordination environment for IFC, 3DM and DXF models, with engine-backed inspection and CAD handoff.',
    capabilities: ['IFC / BIM', '3DM exchange', 'DXF drafting', 'Model review', 'Computational design'],
    projects: ['LibreCAD', 'FreeCAD', 'IfcOpenShell / Bonsai', 'Dynamo', 'rhino3dm'],
  },
  {
    id: 'research',
    name: 'Research',
    short: 'RS',
    tagline: 'References, PDFs, annotations and academic writing',
    description: 'One research workflow connecting references, PDF reading, page annotations and writing with citations.',
    capabilities: ['References', 'PDF library', 'Annotations', 'Writing', 'Publishing'],
    projects: ['Zotero', 'JabRef', 'PDF.js', 'Hypothesis', 'Quarto'],
  },
  {
    id: 'clinical',
    name: 'Clinical',
    short: 'CL',
    tagline: 'Synthetic patient training environment',
    description: 'A local training workspace where Synthea generates fictional patients and HI presents records, encounters and a full audit trail. Synthetic data only.',
    capabilities: ['Synthetic patients', 'Records', 'Encounters', 'Notes', 'Audit trail'],
    projects: ['OpenEMR', 'OpenMRS', 'Synthea', 'OpenELIS Global', 'Orthanc'],
  },
  {
    id: 'shared-infrastructure',
    name: 'Shared Infrastructure',
    short: 'SI',
    tagline: 'Services, sync, automation and backup',
    description: 'Shared services for HI: local service registry with live checks, detected infrastructure tools and setup guidance.',
    capabilities: ['Services', 'Authentication', 'Sync', 'Automation', 'Backup'],
    projects: ['Nextcloud', 'Keycloak', 'Syncthing', 'Node-RED', 'Restic'],
  },
];

export const THEMES: { id: ThemeId; label: string; hint: string }[] = [
  { id: 'morning', label: 'Morning', hint: 'Bright paper, warm ink' },
  { id: 'afternoon', label: 'Afternoon', hint: 'Cream and bronze' },
  { id: 'evening', label: 'Evening', hint: 'Dusk and copper' },
  { id: 'night', label: 'Night', hint: 'Deep slate and moon blue' },
];
