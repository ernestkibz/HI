export interface CodeFile {
  id: string;
  path: string;
  name: string;
  folder: string;
  language: 'typescript' | 'json' | 'css' | 'markdown' | 'sql';
  content: string;
  savedContent: string;
  modified?: boolean;
}

export const INITIAL_CODE_FILES: CodeFile[] = [
  {
    id: 'telemetry-gateway',
    path: 'src/core/telemetry-gateway.ts',
    name: 'telemetry-gateway.ts',
    folder: 'src/core',
    language: 'typescript',
    savedContent: `import { EventEmitter } from 'node:events';

export interface SensorReading {
  nodeId: string;
  metric: 'temperature' | 'pressure' | 'flow' | 'power_kw';
  value: number;
  unit: string;
  timestampIso: string;
}

export class TelemetryGateway extends EventEmitter {
  private readonly buffer: SensorReading[] = [];
  private flushTimer: NodeJS.Timeout | null = null;

  constructor(private readonly flushIntervalMs = 2000) {
    super();
  }

  start(): void {
    if (this.flushTimer) return;
    this.flushTimer = setInterval(() => this.flush(), this.flushIntervalMs);
    this.emit('status', { state: 'connected', intervalMs: this.flushIntervalMs });
  }

  ingest(reading: SensorReading): void {
    if (!Number.isFinite(reading.value)) {
      throw new Error(\`Invalid reading value for \${reading.nodeId}\`);
    }
    this.buffer.push(reading);
    if (this.buffer.length >= 250) {
      this.flush();
    }
  }

  flush(): SensorReading[] {
    if (this.buffer.length === 0) return [];
    const batch = this.buffer.splice(0, this.buffer.length);
    this.emit('batch', batch);
    return batch;
  }

  stop(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    this.flush();
  }
}
`,
    content: `import { EventEmitter } from 'node:events';

export interface SensorReading {
  nodeId: string;
  metric: 'temperature' | 'pressure' | 'flow' | 'power_kw';
  value: number;
  unit: string;
  timestampIso: string;
}

export class TelemetryGateway extends EventEmitter {
  private readonly buffer: SensorReading[] = [];
  private flushTimer: NodeJS.Timeout | null = null;

  constructor(private readonly flushIntervalMs = 2000) {
    super();
  }

  start(): void {
    if (this.flushTimer) return;
    this.flushTimer = setInterval(() => this.flush(), this.flushIntervalMs);
    this.emit('status', { state: 'connected', intervalMs: this.flushIntervalMs });
  }

  ingest(reading: SensorReading): void {
    if (!Number.isFinite(reading.value)) {
      throw new Error(\`Invalid reading value for \${reading.nodeId}\`);
    }
    this.buffer.push(reading);
    if (this.buffer.length >= 250) {
      this.flush();
    }
  }

  flush(): SensorReading[] {
    if (this.buffer.length === 0) return [];
    const batch = this.buffer.splice(0, this.buffer.length);
    this.emit('batch', batch);
    return batch;
  }

  stop(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    this.flush();
  }
}
`,
  },
  {
    id: 'auth-middleware',
    path: 'src/core/auth-middleware.ts',
    name: 'auth-middleware.ts',
    folder: 'src/core',
    language: 'typescript',
    savedContent: `export interface SessionPrincipal {
  userId: string;
  role: 'engineer' | 'architect' | 'physician' | 'admin';
  permissions: string[];
}

export function hasPermission(
  principal: SessionPrincipal,
  required: string
): boolean {
  if (principal.role === 'admin') return true;
  return principal.permissions.includes(required);
}

export function assertWorkspaceAccess(
  principal: SessionPrincipal,
  workspaceId: string
): void {
  const scope = \`workspace:\${workspaceId}:read\`;
  if (!hasPermission(principal, scope)) {
    throw new Error(\`Access denied for \${principal.userId} to \${workspaceId}\`);
  }
}
`,
    content: `export interface SessionPrincipal {
  userId: string;
  role: 'engineer' | 'architect' | 'physician' | 'admin';
  permissions: string[];
}

export function hasPermission(
  principal: SessionPrincipal,
  required: string
): boolean {
  if (principal.role === 'admin') return true;
  return principal.permissions.includes(required);
}

export function assertWorkspaceAccess(
  principal: SessionPrincipal,
  workspaceId: string
): void {
  const scope = \`workspace:\${workspaceId}:read\`;
  if (!hasPermission(principal, scope)) {
    throw new Error(\`Access denied for \${principal.userId} to \${workspaceId}\`);
  }
}
`,
  },
  {
    id: 'schema-sql',
    path: 'src/db/schema.sql',
    name: 'schema.sql',
    folder: 'src/db',
    language: 'sql',
    savedContent: `CREATE TABLE projects (
  id UUID PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  discipline VARCHAR(40) NOT NULL,
  owner_id UUID NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE revisions (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id),
  revision_number INTEGER NOT NULL,
  checksum_sha256 CHAR(64) NOT NULL,
  committed_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_revisions_project ON revisions(project_id, revision_number DESC);
`,
    content: `CREATE TABLE projects (
  id UUID PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  discipline VARCHAR(40) NOT NULL,
  owner_id UUID NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE revisions (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id),
  revision_number INTEGER NOT NULL,
  checksum_sha256 CHAR(64) NOT NULL,
  committed_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_revisions_project ON revisions(project_id, revision_number DESC);
`,
  },
  {
    id: 'tsconfig',
    path: 'src/config/tsconfig.json',
    name: 'tsconfig.json',
    folder: 'src/config',
    language: 'json',
    savedContent: `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "outDir": "./dist"
  },
  "include": ["src/**/*.ts"]
}
`,
    content: `{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "outDir": "./dist"
  },
  "include": ["src/**/*.ts"]
}
`,
  },
  {
    id: 'package-json',
    path: 'package.json',
    name: 'package.json',
    folder: '',
    language: 'json',
    savedContent: `{
  "name": "hi-platform-core",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/core/telemetry-gateway.ts",
    "build": "tsc -p src/config/tsconfig.json",
    "test": "node --test dist/**/*.test.js"
  },
  "dependencies": {
    "express": "^4.21.2"
  },
  "devDependencies": {
    "typescript": "^5.7.0"
  }
}
`,
    content: `{
  "name": "hi-platform-core",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/core/telemetry-gateway.ts",
    "build": "tsc -p src/config/tsconfig.json",
    "test": "node --test dist/**/*.test.js"
  },
  "dependencies": {
    "express": "^4.21.2"
  },
  "devDependencies": {
    "typescript": "^5.7.0"
  }
}
`,
  },
  {
    id: 'readme',
    path: 'README.md',
    name: 'README.md',
    folder: '',
    language: 'markdown',
    savedContent: `# Human Intelligence Core Services

Backend services powering the Human Intelligence (Hi) desktop platform.

## Directory Layout

- \`src/core/\` — Gateway ingestion and role-based access middleware
- \`src/db/\` — PostgreSQL schema migrations and revision ledger
- \`src/config/\` — Compiler and runtime configuration

## Local Commands

1. \`npm run build\` — Compile TypeScript sources
2. \`npm test\` — Execute unit test suite
3. \`npm run dev\` — Start local watcher
`,
    content: `# Human Intelligence Core Services

Backend services powering the Human Intelligence (Hi) desktop platform.

## Directory Layout

- \`src/core/\` — Gateway ingestion and role-based access middleware
- \`src/db/\` — PostgreSQL schema migrations and revision ledger
- \`src/config/\` — Compiler and runtime configuration

## Local Commands

1. \`npm run build\` — Compile TypeScript sources
2. \`npm test\` — Execute unit test suite
3. \`npm run dev\` — Start local watcher
`,
  },
];

export const INITIAL_EXTENSIONS = [
  { id: 'ext-eslint', name: 'ESLint', publisher: 'dbaeumer', version: '3.0.10', desc: 'Integrates ESLint JavaScript & TypeScript linting into Hi Code.', installed: true },
  { id: 'ext-prettier', name: 'Prettier - Code formatter', publisher: 'esbenp', version: '11.0.0', desc: 'Consistent opinionated code formatting across workspace files.', installed: true },
  { id: 'ext-gitlens', name: 'Git History', publisher: 'donjayamanne', version: '0.6.20', desc: 'Inspect git commit logs, file history, and line diffs.', installed: true },
  { id: 'ext-sqltools', name: 'SQLTools', publisher: 'mtxr', version: '0.28.3', desc: 'Database management, query runner, and schema explorer.', installed: false },
  { id: 'ext-docker', name: 'Container Tools', publisher: 'hi-tools', version: '1.29.2', desc: 'Build, inspect, and manage Dockerfiles and compose stacks.', installed: false },
  { id: 'ext-yaml', name: 'YAML', publisher: 'redhat', version: '1.15.0', desc: 'YAML language validation and schema support.', installed: true },
];
