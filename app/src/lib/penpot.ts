import type { HttpResult } from './types';

export interface PenpotConfig {
  baseUrl: string;
  token: string;
}

export interface PenpotTransport {
  request(
    method: string,
    url: string,
    headers: { name: string; value: string }[],
    body?: string,
  ): Promise<HttpResult>;
  requestBinary(
    method: string,
    url: string,
    headers: { name: string; value: string }[],
    bodyBase64: string,
  ): Promise<HttpResult>;
}

export interface PenpotTeam {
  id: string;
  name: string;
}

export interface PenpotProject {
  id: string;
  name: string;
  teamId: string;
}

export interface PenpotFile {
  id: string;
  name: string;
  projectId: string;
}

/** Normalize an install URL and reject credentials or non-HTTP schemes. */
export function penpotBaseUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error('Enter a valid Penpot URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Penpot URL must start with http:// or https://');
  }
  if (url.username || url.password) {
    throw new Error('Do not put credentials in the Penpot URL');
  }
  url.search = '';
  url.hash = '';
  return url.toString().replace(/\/+$/, '');
}

function assertConfig(config: PenpotConfig): PenpotConfig {
  return { baseUrl: penpotBaseUrl(config.baseUrl), token: config.token.trim() };
}

function authorization(config: PenpotConfig): { name: string; value: string }[] {
  if (!config.token) throw new Error('Add a Penpot access token');
  return [
    { name: 'Authorization', value: `Token ${config.token}` },
    { name: 'Accept', value: 'application/json' },
  ];
}

function listFrom(value: unknown, key: string): Record<string, unknown>[] {
  if (Array.isArray(value)) return value as Record<string, unknown>[];
  if (value && typeof value === 'object') {
    const candidate = value as Record<string, unknown>;
    for (const name of [key, 'data', 'result']) {
      if (Array.isArray(candidate[name])) return candidate[name] as Record<string, unknown>[];
    }
  }
  return [];
}

function errorText(result: HttpResult): string {
  try {
    const parsed = JSON.parse(result.body) as Record<string, unknown>;
    const detail = parsed['~:detail'] ?? parsed.detail ?? parsed.message ?? parsed.error;
    if (typeof detail === 'string' && detail) return detail;
  } catch {
    // The status and short body are enough for non-JSON server errors.
  }
  return result.body.slice(0, 200).replace(/\s+/g, ' ').trim();
}

async function rpc<T>(
  configInput: PenpotConfig,
  transport: PenpotTransport,
  method: string,
  body: Record<string, unknown>,
): Promise<T> {
  const config = assertConfig(configInput);
  const result = await transport.request(
    'POST',
    `${config.baseUrl}/api/main/methods/${method}`,
    [...authorization(config), { name: 'Content-Type', value: 'application/json' }],
    JSON.stringify(body),
  );
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`Penpot ${method} failed (${result.status}): ${errorText(result)}`);
  }
  if (!result.body.trim()) return {} as T;
  try {
    return JSON.parse(result.body) as T;
  } catch {
    throw new Error(`Penpot ${method} returned invalid JSON`);
  }
}

export async function listPenpotTeams(
  config: PenpotConfig,
  transport: PenpotTransport,
): Promise<PenpotTeam[]> {
  const response = await rpc<unknown>(config, transport, 'get-teams', {});
  return listFrom(response, 'teams').map((team) => ({
    id: String(team.id ?? ''),
    name: String(team.name ?? 'Untitled team'),
  }));
}

export async function listPenpotProjects(
  config: PenpotConfig,
  transport: PenpotTransport,
  teamId: string,
): Promise<PenpotProject[]> {
  if (!teamId) throw new Error('Choose a Penpot team');
  const response = await rpc<unknown>(config, transport, 'get-projects', { teamId });
  return listFrom(response, 'projects').map((project) => ({
    id: String(project.id ?? ''),
    name: String(project.name ?? 'Untitled project'),
    teamId,
  }));
}

export async function listPenpotFiles(
  config: PenpotConfig,
  transport: PenpotTransport,
  projectId: string,
): Promise<PenpotFile[]> {
  if (!projectId) throw new Error('Choose a Penpot project');
  const response = await rpc<unknown>(config, transport, 'get-project-files', { projectId });
  return listFrom(response, 'files').map((file) => ({
    id: String(file.id ?? ''),
    name: String(file.name ?? 'Untitled file'),
    projectId,
  }));
}

export async function createPenpotFile(
  config: PenpotConfig,
  transport: PenpotTransport,
  projectId: string,
  name: string,
): Promise<{ id: string; name: string }> {
  if (!projectId) throw new Error('Choose a Penpot project');
  if (!name.trim()) throw new Error('Enter a file name');
  const response = await rpc<Record<string, unknown>>(config, transport, 'create-file', {
    name: name.trim(),
    projectId,
  });
  return { id: String(response.id ?? ''), name: String(response.name ?? name.trim()) };
}

export function penpotProjectUrl(config: PenpotConfig, teamId: string, projectId: string): string {
  return `${penpotBaseUrl(config.baseUrl)}/#/dashboard/team/${encodeURIComponent(teamId)}/project/${encodeURIComponent(projectId)}`;
}

export function penpotExternalLabel(): string {
  return 'Open Penpot in system browser (external)';
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

/**
 * Upload an SVG or PNG to a Penpot file through its media-object endpoint.
 * Only the documented fields are sent. No Penpot editor or rendering engine is
 * loaded by HI.
 */
export async function uploadPenpotMedia(
  configInput: PenpotConfig,
  transport: PenpotTransport,
  fileId: string,
  fileName: string,
  mime: 'image/svg+xml' | 'image/png',
  bytes: Uint8Array,
): Promise<Record<string, unknown>> {
  if (!fileId) throw new Error('Choose a Penpot file');
  if (!fileName.trim()) throw new Error('Enter a file name');
  const config = assertConfig(configInput);
  const boundary = `----HIBoundary${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const field = (name: string, value: string) => {
    chunks.push(encoder.encode(
      `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
    ));
  };
  field('file-id', fileId);
  field('name', fileName.trim());
  field('is-local', 'true');
  chunks.push(encoder.encode(
    `--${boundary}\r\nContent-Disposition: form-data; name="content"; filename="${fileName.replace(/["\r\n]/g, '')}"\r\nContent-Type: ${mime}\r\n\r\n`,
  ));
  chunks.push(bytes);
  chunks.push(encoder.encode(`\r\n--${boundary}--\r\n`));
  const size = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  const result = await transport.requestBinary(
    'POST',
    `${config.baseUrl}/api/main/methods/upload-file-media-object`,
    [
      ...authorization(config),
      { name: 'Content-Type', value: `multipart/form-data; boundary=${boundary}` },
    ],
    bytesToBase64(body),
  );
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`Penpot upload failed (${result.status}): ${errorText(result)}`);
  }
  try {
    return result.body.trim() ? JSON.parse(result.body) as Record<string, unknown> : {};
  } catch {
    throw new Error('Penpot upload returned invalid JSON');
  }
}
