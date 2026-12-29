/** Pure Debug Adapter Protocol helpers (S8 CD-8). */

export interface DapAdapterConfig {
  language: string;
  type: string;
  command: string;
  args: string[];
  extensions: string[];
  program: string;
}

export interface BreakpointSpec {
  line: number;
  condition?: string;
}

export function parseDapConfig(json: string): DapAdapterConfig[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return [];
  }
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { adapters?: unknown }).adapters)
      ? (data as { adapters: unknown[] }).adapters
      : [];
  const adapters: DapAdapterConfig[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const language = typeof record.language === 'string' ? record.language.trim() : '';
    const type = typeof record.type === 'string' ? record.type.trim() : '';
    const command = typeof record.command === 'string' ? record.command.trim() : '';
    if (!language || !type || !command) continue;
    adapters.push({
      language,
      type,
      command,
      args: Array.isArray(record.args)
        ? record.args.filter((arg): arg is string => typeof arg === 'string')
        : [],
      extensions: Array.isArray(record.extensions)
        ? record.extensions
            .filter((ext): ext is string => typeof ext === 'string')
            .map((ext) => ext.toLowerCase())
        : [],
      program: typeof record.program === 'string' ? record.program : '',
    });
  }
  return adapters;
}

export function pickDapAdapter(
  adapters: DapAdapterConfig[],
  filePath: string,
): DapAdapterConfig | null {
  const lower = filePath.toLowerCase();
  return (
    adapters.find((adapter) =>
      adapter.extensions.some((ext) => {
        const suffix = ext.startsWith('.') ? ext : `.${ext}`;
        return lower.endsWith(suffix.toLowerCase());
      }),
    ) || null
  );
}

export function sourceBreakpoints(breakpoints: BreakpointSpec[]) {
  return breakpoints
    .filter((breakpoint) => breakpoint.line > 0)
    .map((breakpoint) => ({
      line: breakpoint.line,
      ...(breakpoint.condition && breakpoint.condition.trim()
        ? { condition: breakpoint.condition.trim() }
        : {}),
    }));
}

/** Render a base64 memory response as a 16-byte-wide addressable hex dump. */
export function hexDump(base64: string, baseAddress: number | string): string {
  let binary = '';
  try {
    binary = atob(base64);
  } catch {
    return '';
  }
  const start = typeof baseAddress === 'number' ? baseAddress : Number(baseAddress) || 0;
  const lines: string[] = [];
  for (let offset = 0; offset < binary.length; offset += 16) {
    const bytes: string[] = [];
    let ascii = '';
    for (let index = offset; index < Math.min(offset + 16, binary.length); index += 1) {
      const code = binary.charCodeAt(index);
      bytes.push(code.toString(16).padStart(2, '0'));
      ascii += code >= 32 && code < 127 ? binary[index] : '.';
    }
    lines.push(
      `${(start + offset).toString(16).padStart(8, '0')}  ${bytes.join(' ').padEnd(47)}  ${ascii}`,
    );
  }
  return lines.join('\n');
}
