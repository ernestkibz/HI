import { backend } from './backend';
import type {
  CommandRunOptions,
  EngineAdapter,
  EngineCapability,
  EngineDescriptor,
  EnginePreflight,
  EngineReadiness,
  EngineVersionState,
  ErrorCode,
  ProfileVaultAdapter,
  ServiceAdapter,
  StructuredFailure,
  WorkspaceStore,
} from './types';

export type IntegrationFailureCode = ErrorCode;

const ERROR_CODES: readonly ErrorCode[] = [
  'invalid-path',
  'missing-capability',
  'permission-denied',
  'timeout',
  'cancelled',
  'persistence-failure',
  'malformed-input',
  'not-found',
  'conflict',
  'unavailable',
  'backend-failure',
];

function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && (ERROR_CODES as readonly string[]).includes(value);
}

function isStructuredFailure(value: unknown): value is StructuredFailure {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<StructuredFailure>;
  return isErrorCode(candidate.code) && typeof candidate.message === 'string';
}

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
  // Native commands reject with a serialized HiError object. Preserve its
  // structured code instead of flattening it into a generic failure.
  if (isStructuredFailure(cause)) {
    const structuredOperation = typeof cause.operation === 'string' ? cause.operation : operation;
    const retryable = typeof cause.retryable === 'boolean'
      ? cause.retryable
      : cause.code === 'timeout' || cause.code === 'unavailable';
    return new IntegrationFailure(cause.code, structuredOperation, cause.message, retryable);
  }
  const raw =
    cause && typeof cause === 'object' && 'message' in cause
      ? String((cause as { message: unknown }).message)
      : String(cause);
  const message = raw || 'Unknown failure';
  const normalized = message.toLowerCase();
  let code: IntegrationFailureCode = 'backend-failure';
  if (normalized.includes('cancel')) code = 'cancelled';
  else if (normalized.includes('timed out') || normalized.includes('timeout')) code = 'timeout';
  else if (normalized.includes('permission denied') || normalized.includes('unauthorized')) code = 'permission-denied';
  else if (normalized.includes('invalid path') || normalized.includes('absolute paths') || normalized.includes('reserved or invalid path') || normalized.includes('invalid workspace')) code = 'invalid-path';
  else if (normalized.includes('not found') || normalized.includes('not built') || normalized.includes('not detected')) code = 'not-found';
  else if (normalized.includes('already exists') || normalized.includes('conflict')) code = 'conflict';
  else if (normalized.includes('not valid') || normalized.includes('invalid base64') || normalized.includes('invalid snapshot') || normalized.includes('unsupported http') || normalized.includes('only http')) code = 'malformed-input';
  else if (normalized.includes('invalid') || normalized.includes('not allowed') || normalized.includes('choose a ') || normalized.includes('enter a ')) code = 'malformed-input';
  else if (normalized.includes('missing capability') || normalized.includes('does not declare capability') || normalized.includes('not registered')) code = 'missing-capability';
  else if (normalized.includes('offline') || normalized.includes('unavailable') || normalized.includes('not installed') || normalized.includes('not available')) code = 'unavailable';
  else if (normalized.includes('could not write') || normalized.includes('could not save') || normalized.includes('could not create')) code = 'persistence-failure';
  return new IntegrationFailure(
    code,
    operation,
    message,
    code === 'timeout' || code === 'unavailable' || code === 'cancelled',
  );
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
  dotnet: ['dotnet-build-test'],
};

export type ServiceCapability = 'files' | 'calendar' | 'contacts' | 'identity' | 'device-sync' | 'workflow' | 'backup' | 'repository' | 'documents' | 'relational-data' | 'medical-imaging';

export const SERVICE_CAPABILITIES: Readonly<Record<string, readonly ServiceCapability[]>> = {
  nextcloud: ['files', 'calendar', 'contacts'],
  keycloak: ['identity'],
  syncthing: ['device-sync'],
  'node-red': ['workflow'],
  orthanc: ['medical-imaging'],
  gitea: ['repository'],
  onlyoffice: ['documents'],
  grist: ['relational-data'],
  penpot: ['files'],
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
  preflight: (engineId, capability): Promise<EnginePreflight> => boundary('engine.preflight', async () => {
    const engine = await backend.enginePreflight(engineId, capability);
    return {
      engineId: engine.engineId,
      ready: engine.ready,
      readiness: engine.readiness === 'ready' ? 'ready' : 'missing',
      version: engine.version,
      capabilities: engine.capabilities,
      detail: engine.detail,
    };
  }),
  runCommand: (cwd, command, options?: CommandRunOptions) =>
    boundary('engine.command', () => backend.runCommand(cwd, command, options)),
  cancel: (operationId) => boundary('engine.cancel', () => backend.cancelOperation(operationId)),
  versionInfo: () => boundary('engine.version', () => backend.versionInfo()),
};

export const serviceAdapter: ServiceAdapter = {
  probe: (url) => boundary('service.probe', () => backend.probeUrl(url)),
  request: (method, url, headers, body) => boundary('service.request', () => backend.httpRequest(method, url, headers, body)),
  requestBinary: (method, url, headers, bodyBase64) =>
    boundary('service.request', () => backend.httpRequestBinary(method, url, headers, bodyBase64)),
};

export const profileVault: ProfileVaultAdapter = {
  listProfiles: () => boundary('profile.list', () => backend.profileList()),
  createProfile: (profileId, displayName, password) =>
    boundary('profile.create', () => backend.profileCreate(profileId, displayName, password)),
  unlockProfile: (profileId, password) =>
    boundary('profile.unlock', () => backend.profileUnlock(profileId, password)),
  unlockProfileWithRecoveryKey: (profileId, recoveryKey) =>
    boundary('profile.recovery', () => backend.profileUnlockRecovery(profileId, recoveryKey)),
  resetPassword: (profileId, recoveryKey, newPassword) =>
    boundary('profile.reset-password', () => backend.profileResetPassword(profileId, recoveryKey, newPassword)),
  lockProfile: (profileId) => boundary('profile.lock', () => backend.profileLock(profileId)),
  writeFile: (profileId, path, dataB64) =>
    boundary('vault.write', () => backend.vaultWriteFile(profileId, path, dataB64)),
  readFile: (profileId, path) => boundary('vault.read', () => backend.vaultReadFile(profileId, path)),
  listFiles: (profileId) => boundary('vault.list', () => backend.vaultListFiles(profileId)),
  deleteFile: (profileId, path) => boundary('vault.delete', () => backend.vaultDeleteFile(profileId, path)),
  appendAudit: (profileId, event, detail) =>
    boundary('audit.append', () => backend.vaultAppendAudit(profileId, event, detail)),
  verifyAudit: (profileId) => boundary('audit.verify', () => backend.vaultVerifyAudit(profileId)),
  createBackup: (profileId, destPath) =>
    boundary('profile.backup', () => backend.profileBackup(profileId, destPath)),
  restoreBackup: (archivePath) =>
    boundary('profile.restore', () => backend.profileRestoreBackup(archivePath)),
};
