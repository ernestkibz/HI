/** .NET workspace helpers (S8 CD-11). */

export const DOTNET_TEMPLATES = [
  { id: 'console', label: 'Console app' },
  { id: 'classlib', label: 'Class library' },
  { id: 'xunit', label: 'xUnit test project' },
  { id: 'nunit', label: 'NUnit test project' },
  { id: 'mstest', label: 'MSTest test project' },
] as const;

export type DotnetTemplate = (typeof DOTNET_TEMPLATES)[number]['id'];

export interface DotnetProject {
  name: string;
  kind: 'solution' | 'project';
  extension: string;
}

/** Project/solution names are bounded and cannot contain separators or quotes. */
export function validateDotnetName(name: string): string | null {
  const value = name.trim();
  if (!value) return 'Enter a project name.';
  if (!/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(value)) {
    return 'Use a name that starts with a letter and contains only letters, digits, ".", "_" or "-".';
  }
  if (value === '.' || value === '..') return 'Choose a real project name.';
  return null;
}

/** Build a quoted dotnet command after validating every interpolated value. */
export function dotnetCreateCommand(name: string, template: DotnetTemplate): string | null {
  if (validateDotnetName(name)) return null;
  if (!DOTNET_TEMPLATES.some((entry) => entry.id === template)) return null;
  return `dotnet new ${template} --name "${name.trim()}" --output "${name.trim()}"`;
}

export function findDotnetProjects(names: string[]): DotnetProject[] {
  const projects: DotnetProject[] = [];
  for (const name of names) {
    const lower = name.toLowerCase();
    if (lower.endsWith('.sln') || lower.endsWith('.slnx')) {
      projects.push({ name, kind: 'solution', extension: lower.endsWith('.slnx') ? '.slnx' : '.sln' });
    } else if (lower.endsWith('.csproj') || lower.endsWith('.fsproj')) {
      projects.push({
        name,
        kind: 'project',
        extension: lower.endsWith('.csproj') ? '.csproj' : '.fsproj',
      });
    }
  }
  return projects.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'solution' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}
