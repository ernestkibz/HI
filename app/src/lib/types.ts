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

export type EngineCapability =
  | 'diagram-edit'
  | 'pdf-render'
  | 'code-edit'
  | 'synthetic-patient-generate'
  | 'ifc-inspect'
  | 'ifc-takeoff'
  | '3dm-inspect'
  | '3dm-create'
  | 'research-render'
  | 'dotnet-build-test'
  | 'repository-service'
  | 'file-sync'
  | 'backup'
  | 'workflow-automation'
  | '3d-evaluate'
  | '3d-render'
  | 'office-document-sidecar'
  | 'raster-edit-sidecar'
  | 'painting-sidecar'
  | 'vector-edit-sidecar'
  | 'page-layout-sidecar'
  | '2d-cad-sidecar'
  | 'parametric-cad-sidecar'
  | 'reference-manager-sidecar'
  | 'bibliography-sidecar';

export type EngineReadiness = 'ready' | 'missing';
export type EngineVersionState = 'reported' | 'bundled' | 'unreported';

export interface EngineDescriptor extends EngineInfo {
  readiness: EngineReadiness;
  versionState: EngineVersionState;
  capabilities: EngineCapability[];
}

export interface EnginePreflight {
  engineId: string;
  ready: boolean;
  readiness: EngineReadiness;
  version: string;
  capabilities: EngineCapability[];
  detail: string;
}

export type SidecarEngineId =
  | 'soffice'
  | 'gimp'
  | 'krita'
  | 'inkscape'
  | 'scribus'
  | 'librecad'
  | 'freecad'
  | 'zotero'
  | 'jabref';

/** Stable local file contract consumed by workspaces instead of Tauri commands. */
export interface WorkspaceStore {
  list(workspace: string): Promise<FileEntry[]>;
  readText(workspace: string, path: string): Promise<string>;
  readBinary(workspace: string, path: string): Promise<string>;
  writeText(workspace: string, path: string, content: string, snapshot?: boolean): Promise<number>;
  writeBinary(workspace: string, path: string, dataB64: string, snapshot?: boolean): Promise<number>;
  createFolder(workspace: string, path: string): Promise<void>;
  deleteEntry(workspace: string, path: string): Promise<void>;
  renameEntry(workspace: string, from: string, to: string): Promise<void>;
  history(workspace: string, path: string): Promise<HistorySnapshot[]>;
  restore(workspace: string, path: string, id: string): Promise<void>;
  importFiles(workspace: string, destination: string, sources: string[]): Promise<string[]>;
  exportFile(workspace: string, path: string, destination: string): Promise<void>;
  transfer(fromWorkspace: string, fromPath: string, toWorkspace: string, toPath?: string): Promise<string>;
  filePath(workspace: string, path: string): Promise<string>;
}

/** Typed registry over HI's known local engines and explicitly supported runs. */
export interface EngineAdapter {
  discover(): Promise<EngineDescriptor[]>;
  preflight(engineId: string): Promise<EnginePreflight>;
  runCommand(cwd: string, command: string): Promise<CommandResult>;
  runSynthea(count: number, seed: number | null, folder: string, operationId: string): Promise<SyntheaResult>;
  runSculta(path: string, operationId: string): Promise<ScultaResult>;
  cancel(operationId: string): Promise<boolean>;
  launchSidecar(engineId: SidecarEngineId, workspace: string, path: string): Promise<void>;
  inspectModel(workspace: string, path: string): Promise<ModelInspection>;
  createModel(workspace: string, kind: string, path: string, spec: Record<string, unknown>): Promise<ModelCreateResult>;
  modelTakeoff(workspace: string, path: string): Promise<ModelTakeoff>;
}

/** HTTP service boundary used by the Infrastructure workspace. */
export interface ServiceAdapter {
  probe(url: string): Promise<ProbeResult>;
  request(method: string, url: string, headers: { name: string; value: string }[], body?: string): Promise<HttpResult>;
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
