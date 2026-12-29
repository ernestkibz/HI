import { useCallback, useEffect, useMemo, useState } from 'react';
import { backend } from '../lib/backend';
import { engineAdapter } from '../lib/platform';
import { newTerminalOperationId } from '../lib/terminal';
import { parseProblems, type Problem } from '../lib/tasks';
import {
  DOTNET_TEMPLATES,
  dotnetCreateCommand,
  findDotnetProjects,
  validateDotnetName,
  type DotnetProject,
  type DotnetTemplate,
} from '../lib/dotnet';

/** .NET SDK integration panel (S8 CD-11): create, build, test and run projects. */
export function DotnetPanel({
  cwd,
  sdkAvailable,
  sdkVersion,
  onOpenProblem,
}: {
  cwd: string;
  sdkAvailable: boolean;
  sdkVersion?: string;
  onOpenProblem: (file: string, line: number) => void;
}) {
  const [projects, setProjects] = useState<DotnetProject[]>([]);
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('HiApp');
  const [template, setTemplate] = useState<DotnetTemplate>('console');
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  const [operationId, setOperationId] = useState<string | null>(null);
  const [output, setOutput] = useState('');
  const [problems, setProblems] = useState<Problem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!cwd || !backend.isDesktop) {
      setProjects([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const entries = await backend.listAbsDir(cwd);
      const found = findDotnetProjects(entries.map((entry) => entry.name));
      setProjects(found);
      setSelected((current) =>
        current && found.some((project) => project.name === current) ? current : found[0]?.name || '',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [cwd]);

  useEffect(() => {
    void load();
  }, [load]);

  const execute = async (label: string, command: string) => {
    if (!cwd) {
      setError('Open a project folder first.');
      return;
    }
    if (!sdkAvailable) {
      setError('The .NET SDK was not detected. Install it, then refresh Engine readiness.');
      return;
    }
    const opId = newTerminalOperationId();
    setRunning(label);
    setOperationId(opId);
    setError(null);
    setProblems([]);
    setOutput(`> ${command}\n`);
    try {
      const result = await engineAdapter.runCommand(cwd, command, {
        operationId: opId,
        timeoutMs: 10 * 60 * 1000,
      });
      const text = [result.stdout, result.stderr].filter(Boolean).join('\n');
      setOutput(`> ${command}\n${text || '(no output)'}\n\nExit code: ${result.exitCode}`);
      setProblems(parseProblems(text, 'msbuild'));
      if (label.startsWith('Create') && result.exitCode === 0) {
        setCreated(name.trim());
        void load();
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      setOutput((current) => `${current}\n${message}`);
    } finally {
      setRunning(null);
      setOperationId(null);
    }
  };

  const stop = async () => {
    if (!operationId) return;
    try {
      await engineAdapter.cancel(operationId);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const create = async () => {
    const nameProblem = validateDotnetName(name);
    if (nameProblem) {
      setError(nameProblem);
      return;
    }
    const command = dotnetCreateCommand(name, template);
    if (!command) {
      setError('Choose a supported .NET template.');
      return;
    }
    await execute(`Create ${name.trim()}`, command);
  };

  const projectArg = selected ? `"${selected}"` : '';
  const actions = useMemo(
    () =>
      projectArg
        ? [
            { label: 'Build', command: `dotnet build ${projectArg} --nologo` },
            { label: 'Test', command: `dotnet test ${projectArg} --nologo` },
            { label: 'Run', command: `dotnet run --project ${projectArg} --no-build` },
          ]
        : [],
    [projectArg],
  );

  return (
    <div className="dotnet-panel">
      <div className="task-head">
        <div>
          <strong>.NET</strong>
          <span className="muted small-text">
            {sdkAvailable ? ` · SDK ${sdkVersion || 'detected'}` : ' · SDK not detected'}
          </span>
        </div>
        <button className="btn ghost small" onClick={() => void load()} disabled={loading || !!running}>
          {loading ? 'Scanning…' : 'Refresh'}
        </button>
      </div>

      {!sdkAvailable && (
        <p className="pane-message">
          Install the .NET SDK locally to create, build, test and run .NET projects. HI does not bundle
          the SDK or send builds to a hosted service.
        </p>
      )}
      {error && (
        <div className="error-card small" role="alert">
          {error}
        </div>
      )}

      <section className="dotnet-create" aria-label="Create .NET project">
        <div className="eyebrow">New project</div>
        <div className="dotnet-create-row">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Project name"
            aria-label="Project name"
            spellCheck={false}
          />
          <select
            value={template}
            onChange={(event) => setTemplate(event.target.value as DotnetTemplate)}
            aria-label="Project template"
          >
            {DOTNET_TEMPLATES.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.label}
              </option>
            ))}
          </select>
          <button
            className="btn ghost small"
            onClick={() => void create()}
            disabled={!cwd || !sdkAvailable || !!running}
          >
            Create
          </button>
        </div>
        {created && <p className="muted small-text">Created {created}. Refresh or open the new folder.</p>}
      </section>

      <section className="dotnet-projects" aria-label=".NET projects">
        <div className="eyebrow">Projects and solutions</div>
        {projects.length === 0 && (
          <p className="muted small-text">No .csproj, .fsproj, .sln or .slnx files were found at the project root.</p>
        )}
        {projects.length > 0 && (
          <>
            <select
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
              aria-label="Selected .NET project"
            >
              {projects.map((project) => (
                <option key={project.name} value={project.name}>
                  {project.kind === 'solution' ? 'Solution' : 'Project'} · {project.name}
                </option>
              ))}
            </select>
            <div className="toolbar-group">
              {actions.map((action) => (
                <button
                  key={action.label}
                  className="btn ghost small"
                  onClick={() => void execute(action.label, action.command)}
                  disabled={!!running || !sdkAvailable}
                >
                  {running === action.label ? `${action.label}…` : action.label}
                </button>
              ))}
            </div>
          </>
        )}
      </section>

      {running && (
        <button className="btn ghost small" onClick={() => void stop()}>
          Stop {running}
        </button>
      )}

      {problems.length > 0 && (
        <section className="task-problems" aria-label=".NET problems">
          <div className="eyebrow">{problems.length} problems</div>
          {problems.map((problem, index) => (
            <button
              key={`${problem.file}-${problem.line}-${index}`}
              className={`problem-row is-${problem.severity}`}
              onClick={() => onOpenProblem(problem.file, problem.line)}
              disabled={!problem.file}
            >
              <span className="problem-severity">{problem.severity}</span>
              <span className="problem-message">{problem.message}</span>
              <span className="problem-location">
                {problem.file || problem.source}
                {problem.line > 0 ? `:${problem.line}` : ''}
                {problem.column > 0 ? `:${problem.column}` : ''}
              </span>
            </button>
          ))}
        </section>
      )}

      {output && <pre className="task-output">{output}</pre>}
    </div>
  );
}
