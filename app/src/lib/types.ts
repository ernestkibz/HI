/**
 * HI has exactly six professional workspaces. Home is the shell overview and
 * shared infrastructure is an administration layer, not a seventh workspace.
 */
export type WorkspaceId =
  | 'home'
  | 'office'
  | 'code'
  | 'design'
  | 'architecture-drawing'
  | 'research'
  | 'clinical';

/** Storage scope for platform services; not a navigable professional workspace. */
export type ServiceScope = 'shared-infrastructure';

export type ThemeId = 'obsidian' | 'morning' | 'afternoon' | 'evening' | 'night';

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
  | 'dotnet-build-test';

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
  capabilities: string[];
  detail: string;
}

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
  preflight(engineId: string, capability?: string): Promise<EnginePreflight>;
  runCommand(cwd: string, command: string, options?: CommandRunOptions): Promise<CommandResult>;
  cancel(operationId: string): Promise<boolean>;
  versionInfo(): Promise<VersionInfo>;
}

/** HTTP service boundary used by the Infrastructure workspace. */
export interface ServiceAdapter {
  probe(url: string): Promise<ProbeResult>;
  request(method: string, url: string, headers: { name: string; value: string }[], body?: string): Promise<HttpResult>;
  requestBinary(method: string, url: string, headers: { name: string; value: string }[], bodyBase64: string): Promise<HttpResult>;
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

export interface GitStashEntry {
  reference: string;
  message: string;
}

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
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

export type ErrorCode =
  | 'invalid-path'
  | 'missing-capability'
  | 'permission-denied'
  | 'timeout'
  | 'cancelled'
  | 'persistence-failure'
  | 'malformed-input'
  | 'not-found'
  | 'conflict'
  | 'unavailable'
  | 'backend-failure';

export interface StructuredFailure {
  code: ErrorCode;
  operation: string;
  message: string;
  retryable: boolean;
}

export type CapabilityStatus = 'implemented' | 'partial' | 'planned' | 'unavailable' | 'withdrawn';

export interface CapabilityEntry {
  id: string;
  title: string;
  environment: string;
  status: CapabilityStatus;
  evidence: string;
  kind: string;
}

export interface CapabilityCounts {
  implemented: number;
  partial: number;
  planned: number;
  unavailable: number;
  withdrawn: number;
  total: number;
}

export interface CapabilityManifest {
  schemaVersion: number;
  productVersion: string;
  contractsVersion: string;
  source: string;
  generatedBy: string;
  statuses: CapabilityStatus[];
  counts: CapabilityCounts;
  capabilities: CapabilityEntry[];
}

export interface VersionInfo {
  product: string;
  appVersion: string;
  contractsVersion: string;
  platform: string;
  capabilities: CapabilityManifest;
}

export interface WorkspaceListResponse {
  workspace: string;
  entries: FileEntry[];
}

export interface WorkspaceReadTextResponse {
  content: string;
}

export interface WorkspaceReadBinaryResponse {
  dataB64: string;
}

/** DS-14 palette extraction result from the HI Rust quantiser. */
export interface PaletteExtractResponse {
  colors: string[];
  swatches: number;
  sampledPixels: number;
  transparentPixels: number;
  imageWidth: number;
  imageHeight: number;
}

export interface WorkspaceWriteResponse {
  modified: number;
}

export interface WorkspaceAckResponse {
  ok: boolean;
}

export interface WorkspaceHistoryResponse {
  snapshots: HistorySnapshot[];
}

export interface WorkspaceImportResponse {
  imported: string[];
}

export interface WorkspaceTransferResponse {
  path: string;
}

export interface WorkspaceFilePathResponse {
  path: string;
}

export interface EngineDiscoveryResponse {
  engines: EngineInfo[];
}

export interface EnginePreflightResponse {
  engineId: string;
  ready: boolean;
  readiness: string;
  version: string;
  capabilities: string[];
  detail: string;
}

export interface EngineCancelResponse {
  operationId: string;
  requested: boolean;
}

export interface TerminalSessionInfo {
  id: string;
  shell: string;
  cwd: string;
}

export interface TerminalReadResponse {
  output: string;
  running: boolean;
}

export interface LspSessionInfo {
  id: string;
  command: string;
  cwd: string;
}

export interface LspReadResponse {
  messages: unknown[];
  stderr: string;
  running: boolean;
}

export interface DapSessionInfo {
  id: string;
  command: string;
  cwd: string;
}

export interface AbsReadResponse {
  content: string;
}

export interface AbsWriteResponse {
  modified: number;
}

export interface CommandRunOptions {
  timeoutMs?: number;
  operationId?: string;
}

export interface ProfileSummary {
  profileId: string;
  displayName: string;
  roles: string[];
  createdAtMs: number;
}

export interface ProfileCreated {
  profile: ProfileSummary;
  recoveryKey: string;
}

export interface ProfileUnlocked {
  profile: ProfileSummary;
  fileCount: number;
  audit: AuditVerification;
}

export interface AuditEntry {
  seq: number;
  timestampMs: number;
  event: string;
  actor: string;
  detail: string;
  prevHash: string;
  hash: string;
}

export interface AuditVerification {
  valid: boolean;
  entries: number;
  firstBadSeq: number | null;
  detail: string;
}

export interface ProfileBackupResult {
  path: string;
  files: number;
  bytes: number;
}

export interface ProfileRestoreResult {
  profileId: string;
  files: number;
  safetyBackup: string | null;
}

/** S2 profile vault boundary. Keys stay in the Rust process; only data crosses. */
export interface ProfileVaultAdapter {
  listProfiles(): Promise<ProfileSummary[]>;
  createProfile(profileId: string, displayName: string, password: string): Promise<ProfileCreated>;
  unlockProfile(profileId: string, password: string): Promise<ProfileUnlocked>;
  unlockProfileWithRecoveryKey(profileId: string, recoveryKey: string): Promise<ProfileUnlocked>;
  resetPassword(profileId: string, recoveryKey: string, newPassword: string): Promise<void>;
  lockProfile(profileId: string): Promise<void>;
  writeFile(profileId: string, path: string, dataB64: string): Promise<number>;
  readFile(profileId: string, path: string): Promise<string>;
  listFiles(profileId: string): Promise<string[]>;
  deleteFile(profileId: string, path: string): Promise<void>;
  appendAudit(profileId: string, event: string, detail: string): Promise<AuditEntry>;
  verifyAudit(profileId: string): Promise<AuditVerification>;
  createBackup(profileId: string, destPath: string): Promise<ProfileBackupResult>;
  restoreBackup(archivePath: string): Promise<ProfileRestoreResult>;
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
    tagline: 'Assets, 3D models, colour and vector work',
    description: 'One creative environment for visual assets, palettes, previews and 3D model scripts. HI-owned editing engines are planned.',
    capabilities: ['Asset library', 'Preview', '3D modelling', 'Colour', 'Vector', 'Publishing'],
    projects: ['GIMP', 'Krita', 'Inkscape', 'Scribus', 'Penpot', 'Sculta'],
  },
  {
    id: 'architecture-drawing',
    name: 'Architecture Drawing',
    short: 'AR',
    tagline: 'BIM, CAD models and engineering data',
    description: 'One coordination environment for IFC, 3DM and DXF models. HI-owned inspection and CAD engines are planned.',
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
    description: 'A local training workspace for synthetic patients with records, encounters and a full audit trail. Synthetic data only.',
    capabilities: ['Synthetic patients', 'Records', 'Encounters', 'Notes', 'Audit trail'],
    projects: ['OpenEMR', 'OpenMRS', 'Synthea', 'OpenELIS Global', 'Orthanc'],
  },
];

/** Platform services and administration, presented outside the six workspaces. */
export const SHARED_INFRASTRUCTURE = {
  id: 'shared-infrastructure' as ServiceScope,
  name: 'Shared Infrastructure',
  tagline: 'Services, sync, automation and backup',
  description:
    'Shared platform services for HI: the local service registry with live checks, detected infrastructure tools, recovery and settings. This is an administration layer, not a professional workspace.',
};

export const THEMES: { id: ThemeId; label: string; hint: string }[] = [
  { id: 'obsidian', label: 'Obsidian', hint: 'Black drafting table, blue-slate ink' },
  { id: 'morning', label: 'Morning', hint: 'Bright paper, warm ink' },
  { id: 'afternoon', label: 'Afternoon', hint: 'Cream and bronze' },
  { id: 'evening', label: 'Evening', hint: 'Dusk and copper' },
  { id: 'night', label: 'Night', hint: 'Deep slate and moon blue' },
];
