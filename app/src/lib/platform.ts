import { backend } from './backend';
import type {
  EngineAdapter,
  EngineCapability,
  EngineDescriptor,
  EnginePreflight,
  EngineReadiness,
  EngineVersionState,
  ServiceAdapter,
  SidecarEngineId,
  WorkspaceStore,
} from './types';

export type IntegrationFailureCode =
  | 'cancelled'
  | 'timeout'
  | 'not-found'
  | 'invalid-input'
  | 'permission-denied'
  | 'conflict'
  | 'unavailable'
  | 'backend-failure';

export class IntegrationFailure extends Error {
  readonly name = 'IntegrationFailure';

  constructor(
    readonly code: IntegrationFailureCode,
    readonly operation: string,
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
  }

  override toString(): string {
    return this.message;
  }
}

export function integrationFailure(operation: string, cause: unknown): IntegrationFailure {
  if (cause instanceof IntegrationFailure) return cause;
  const message = cause instanceof Error ? cause.message : String(cause);
  const normalized = message.toLowerCase();
  let code: IntegrationFailureCode = 'backend-failure';
  if (normalized.includes('cancel')) code = 'cancelled';
  else if (normalized.includes('timed out') || normalized.includes('timeout')) code = 'timeout';
  else if (normalized.includes('not found') || normalized.includes('not built') || normalized.includes('not detected')) code = 'not-found';
  else if (normalized.includes('invalid') || normalized.includes('not allowed') || normalized.includes('choose a ')) code = 'invalid-input';
  else if (normalized.includes('permission denied') || normalized.includes('unauthorized')) code = 'permission-denied';
  else if (normalized.includes('conflict') || normalized.includes('already exists')) code = 'conflict';
  else if (normalized.includes('offline') || normalized.includes('unavailable') || normalized.includes('not installed')) code = 'unavailable';
  return new IntegrationFailure(code, operation, message, code === 'timeout' || code === 'unavailable');
}

export function createOperationId(prefix: string): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 32) || 'engine';
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${safePrefix}-${random}`;
}

async function boundary<T>(operation: string, action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (cause) {
    throw integrationFailure(operation, cause);
  }
}

export const workspaceStore: WorkspaceStore = {
  list: (workspace) => boundary('workspace.list', () => backend.listWorkspaceFiles(workspace)),
  readText: (workspace, path) => boundary('workspace.read-text', () => backend.readWorkspaceText(workspace, path)),
  readBinary: (workspace, path) => boundary('workspace.read-binary', () => backend.readWorkspaceBinary(workspace, path)),
  writeText: (workspace, path, content, snapshot) =>
    boundary('workspace.write-text', () => backend.writeWorkspaceText(workspace, path, content, snapshot)),
  writeBinary: (workspace, path, dataB64, snapshot) =>
    boundary('workspace.write-binary', () => backend.writeWorkspaceBinary(workspace, path, dataB64, snapshot)),
  createFolder: (workspace, path) => boundary('workspace.create-folder', () => backend.createWorkspaceFolder(workspace, path)),
  deleteEntry: (workspace, path) => boundary('workspace.delete', () => backend.deleteWorkspaceEntry(workspace, path)),
  renameEntry: (workspace, from, to) => boundary('workspace.rename', () => backend.renameWorkspaceEntry(workspace, from, to)),
  history: (workspace, path) => boundary('workspace.history', () => backend.listWorkspaceHistory(workspace, path)),
  restore: (workspace, path, id) => boundary('workspace.restore', () => backend.restoreWorkspaceSnapshot(workspace, path, id)),
  importFiles: (workspace, destination, sources) =>
    boundary('workspace.import', () => backend.importIntoWorkspace(workspace, destination, sources)),
  exportFile: (workspace, path, destination) =>
    boundary('workspace.export', () => backend.exportFromWorkspace(workspace, path, destination)),
  transfer: (fromWorkspace, fromPath, toWorkspace, toPath) =>
    boundary('workspace.transfer', () => backend.transferWorkspaceFile(fromWorkspace, fromPath, toWorkspace, toPath)),
  filePath: (workspace, path) => boundary('workspace.file-path', () => backend.workspaceFilePath(workspace, path)),
};

export const ENGINE_CAPABILITIES: Readonly<Record<string, readonly EngineCapability[]>> = {
  drawio: ['diagram-edit'],
  pdfjs: ['pdf-render'],
  monaco: ['code-edit'],
  synthea: ['synthetic-patient-generate'],
  ifcopenshell: ['ifc-inspect', 'ifc-takeoff'],
  rhino3dm: ['3dm-inspect', '3dm-create'],
  quarto: ['research-render'],
  dotnet: ['dotnet-build-test'],
  gitea: ['repository-service'],
  syncthing: ['file-sync'],
  restic: ['backup'],
  'node-red': ['workflow-automation'],
  sculta: ['3d-evaluate', '3d-render'],
  soffice: ['office-document-sidecar'],
  gimp: ['raster-edit-sidecar'],
  krita: ['painting-sidecar'],
  inkscape: ['vector-edit-sidecar'],
  scribus: ['page-layout-sidecar'],
  librecad: ['2d-cad-sidecar'],
  freecad: ['parametric-cad-sidecar'],
  zotero: ['reference-manager-sidecar'],
  jabref: ['bibliography-sidecar'],
};

export type ServiceCapability = 'files' | 'calendar' | 'contacts' | 'identity' | 'device-sync' | 'workflow' | 'backup' | 'repository' | 'documents' | 'relational-data' | 'medical-imaging';

export const SERVICE_CAPABILITIES: Readonly<Record<string, readonly ServiceCapability[]>> = {
  nextcloud: ['files', 'calendar', 'contacts'],
  keycloak: ['identity'],
  syncthing: ['device-sync'],
  'node-red': ['workflow'],
  restic: ['backup'],
  orthanc: ['medical-imaging'],
  gitea: ['repository'],
  onlyoffice: ['documents'],
  grist: ['relational-data'],
};

function describeEngine(info: Awaited<ReturnType<typeof backend.detectEngines>>[number]): EngineDescriptor {
  const versionState: EngineVersionState = info.kind === 'bundled'
    ? 'bundled'
    : info.version && info.version !== 'shadowJar'
      ? 'reported'
      : 'unreported';
  const readiness: EngineReadiness = info.available ? 'ready' : 'missing';
  return {
    ...info,
    readiness,
    versionState,
    capabilities: [...(ENGINE_CAPABILITIES[info.id] || [])],
  };
}

export const engineAdapter: EngineAdapter = {
  discover: () => boundary('engine.discover', async () => (await backend.detectEngines()).map(describeEngine)),
  preflight: (engineId): Promise<EnginePreflight> => boundary('engine.preflight', async () => {
    const engine = (await engineAdapter.discover()).find((item) => item.id === engineId);
    if (!engine) {
      return {
        engineId,
        ready: false,
        readiness: 'missing',
        version: '',
        capabilities: [],
        detail: `Engine '${engineId}' is not registered in HI.`,
      };
    }
    return {
      engineId,
      ready: engine.readiness === 'ready',
      readiness: engine.readiness,
      version: engine.version,
      capabilities: engine.capabilities,
      detail: engine.detail,
    };
  }),
  runCommand: (cwd, command) => boundary('engine.command', () => backend.runCommand(cwd, command)),
  runSynthea: (count, seed, folder, operationId) =>
    boundary('engine.synthea.run', () => backend.runSynthea(count, seed, folder, operationId)),
  runSculta: (path, operationId) => boundary('engine.sculta.run', () => backend.runSculta(path, operationId)),
  cancel: (operationId) => boundary('engine.cancel', () => backend.cancelEngineOperation(operationId)),
  launchSidecar: (engineId: SidecarEngineId, workspace, path) =>
    boundary('engine.sidecar.launch', () => backend.launchApp(engineId, workspace, path)),
  inspectModel: (workspace, path) => boundary('engine.model.inspect', () => backend.inspectModel(workspace, path)),
  createModel: (workspace, kind, path, spec) =>
    boundary('engine.model.create', () => backend.createModel(workspace, kind, path, spec)),
  modelTakeoff: (workspace, path) => boundary('engine.model.takeoff', () => backend.modelTakeoff(workspace, path)),
};

export const serviceAdapter: ServiceAdapter = {
  probe: (url) => boundary('service.probe', () => backend.probeUrl(url)),
  request: (method, url, headers, body) => boundary('service.request', () => backend.httpRequest(method, url, headers, body)),
};
