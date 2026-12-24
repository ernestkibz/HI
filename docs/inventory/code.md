# Code — Functional Inventory

Applications: VS Code / Code-OSS (`microsoft/vscode`), Eclipse Theia
(`eclipse-theia/theia`), IntelliJ IDEA Community
(`JetBrains/intellij-community`), .NET SDK (`dotnet/sdk`), Gitea
(`go-gitea/gitea`).

HI's Code workspace is one development environment: project explorer, editor
tabs, terminal, Git, API client, debug/test views and build helpers. Monaco
(the editor component from VS Code) is embedded; .NET SDK is a CLI engine;
Theia, IntelliJ and Gitea are sidecars or services in HI today.

---

## 1. VS Code

**Role**: extensible source-code editor and IDE.
**Rebuild priority**: P0 editing/explorer/search/Git/terminal; P1 debug,
tasks, extensions, LSP; P2 remote and extension marketplace.

### Capabilities

- **Editing**: text buffer with undo/redo, multi-cursor and column selection,
  find/replace (regex, case, whole word, selection, replace all, preserve
  case), incremental search, go to line, snippets and tab stops, emmet,
  code folding, bracket matching and colourisation, indent guides, word wrap,
  minimap, breadcrumbs, sticky scroll, split editors and editor groups,
  compare two files or a file with a buffer, diff editor, multi-root
  workspaces, hot exit, auto save, file encoding and line ending selection.
- **Navigation**: quick open (`Ctrl+P`), go to symbol, go to definition,
  peeking and inline preview, find all references, call hierarchy, outline,
  breadcrumb navigation, go to diagnostic.
- **Language services (LSP)**: completion, hover, signature help, inlay hints,
  diagnostics, formatting, rename symbol, code actions and quick fixes, code
  lens, document and workspace symbols, semantic highlighting, folding ranges.
  Built in for TS/JS (with JSX), JSON, CSS/SCSS/LESS, HTML, Markdown; others
  through extensions or language servers.
- **Search**: text search across the workspace (include/exclude globs,
  regex, case, whole word, replace in files), file search, symbol search.
- **Source control**: Git status decorations, staging (per hunk/line/file),
  commit (with message, amend, sign-off), diff viewer, branch list, checkout,
  create branch, merge, rebase, stash, pull/push/fetch, conflict editor
  (current/incoming/both), history and blame, multiple repositories,
  gutter annotations. Other SCM providers through extensions.
- **Run, debug and test**: launch configurations (`.vscode/launch.json`),
  breakpoints (conditional, hit count, log points, function breakpoints),
  stepping, call stack, variables (local, globals, closures, watch,
  evaluate in debug console), run and debug panel, tasks
  (`.vscode/tasks.json`) with problem matchers, test explorer with
  run/debug single test or group, coverage display. Debug adapters are
  installed as extensions (Node, Python, C#, C++, etc.).
- **Terminal**: integrated terminal instances by shell, split, profiles,
  cwd inheritance, link detection, command history, environment variables,
  tasks integration, shell integration, process management.
- **Extensions**: marketplace install/uninstall/enable/disable/update,
  extension host (Node and web worker), extension API (commands, menus,
  keybindings, languages, grammars, themes, debuggers, notebooks, webviews,
  tree views, status bar, tasks, custom editors), extension recommendations,
  workspace trust, extension bisect, profiles, sync via GitHub accounts.
- **Notebooks**: `.ipynb` and custom notebook documents, cells (code/markdown),
  cell execution, cell outputs (text, image, HTML, error), kernel picker,
  reorder cells (all/markdown/code), save, outline, cell toolbar.
- **UI and customisation**: command palette, keybindings editor
  (`keybindings.json`), settings editor (`settings.json` user/workspace/
  language-specific/folder), colour themes and file icons, zen mode,
  accessibility features (screen reader mode, high contrast, accessible
  view), layout customisation (activity bar, panel, secondary sidebar,
  custom layout controls), emoji picker, portable mode.
- **Remote and dev containers**: Remote – SSH, WSL, Containers, Tunnels,
  Dev Containers, Remote – Tunnels, vscode.dev for browser.
- **Other**: markdown preview (side-by-side, math, mermaid via extension),
  webview views, ports panel, timeline (local file history, Git), profiles,
  settings sync, command line (`code .`, `--diff`, `--goto`,
  `--wait`, `--install-extension`, `--list-extensions`), multi-selection in
  explorer (refactor preview), file decorations, file nesting.

### Shortcuts (defaults)

- `Ctrl+P` quick open, `Ctrl+Shift+P` command palette, `Ctrl+Shift+F`
  search in files, `Ctrl+Shift+E` explorer, `Ctrl+Shift+G` source control,
  `Ctrl+`` ` `` terminal, `Ctrl+B` toggle sidebar, `Ctrl+J` panel,
  `Ctrl+Shift+V` markdown preview, `Ctrl+K Z` zen mode, `Ctrl+K V` preview
  to side, `F5` start debugging, `F9` toggle breakpoint, `F10` step over,
  `F11` step into, `Shift+F5` stop, `F2` rename symbol, `F12` go to
  definition, `Alt+F12` peek definition, `Shift+Alt+F` format document,
  `Ctrl+/` toggle comment, `Ctrl+D` add selection to next find match,
  `Alt+Up/Down` move line, `Shift+Alt+Up/Down` copy line, `Ctrl+Shift+K`
  delete line, `Ctrl+Space` suggestions, `Ctrl+K Ctrl+S` keybindings,
  `Ctrl+,` settings, `Alt+Click` multi-cursor, `Ctrl+Shift+L` select all
  occurrences.

### Formats and configuration

- `.vscode/settings.json`, `launch.json`, `tasks.json`, `extensions.json`,
  `.code-workspace` multi-root file, `keybindings.json`, `snippets.json`;
  text files in UTF-8/UTF-16/other encodings; diff of any text.
- Command line and `code --help`; `argv.json`; portable data directory.

### Edge cases and limits

- Large files are disabled for tokenisation or open read-only above limits;
  binary files are not edited in the text editor.
- Untrusted workspaces restrict tasks, debug and some extensions.
- In HI, Monaco gives the editor, TS/JSON/CSS/HTML language services and
  workers; the full workbench, extension marketplace, debug adapters and
  remote hosts are not embedded.

### HI rebuild target

HI owns explorer, tabs, search, terminal, Git (status, diff, stage/commit,
branches, history), REST client, and a curated set of development flows.
P1 additions: problem panel (from terminal output patterns), debug adapter
protocol host, test runner view, settings/keymap editor. The workbench is
HI's own design; Monaco remains the editor component.

---

## 2. Eclipse Theia

**Role**: extensible browser and desktop IDE platform built on VS Code
architecture ideas (DI, extension model, LSP/DAP).
**Rebuild priority**: P2 (sidecar/platform reference); P0 lessons: extension
model and LSP/DAP reuse.

### Capabilities

- **Workbench**: explorer, editors, tabs, diff editor, terminal, debug,
  source control, search, problems, outline, timeline, scm, task, output
  panels; Monaco editor included; multi-root workspace; preferences
  (`.theia-workspace`); keybindings; theming and branding.
- **Extension platform**: Theia extensions (frontend/backend plugins in
  Node), VS Code extension compatibility (subset of the API), dependency
  injection, plugin marketplace/Open VSX, `theia` CLI (`theia start`,
  `theia build`, `theia dev`, `theia generate`, `teia update`).
- **Running modes**: Electron desktop, browser, Docker, cloud IDE
  (Gitpod-style), collaborative editing and terminal sharing.
- **Integrations**: LSP, DAP, Tree-sitter highlighting, VS Code text
  grammars, task definitions, debug adapter configs, SCM providers
  (Git), file system providers (local, remote), user preferences sync.
- **Application generator**: custom IDE products, custom commands, menus,
  widgets, views, preference schemas.

### Formats and configuration

- `.theia-workspace`, `package.json` (Theia extensions), `preferences.json`,
  `launch.json`/`tasks.json` compatible subsets, LSP/DAP protocols.

### Edge cases and limits

- Heavy Node/Electron process; running as a sidecar needs a packaged build
  (not present in HI's submodule). VS Code extension compatibility is partial.
- HI uses Theia as an inventory reference for extension and platform
  architecture, not as an embedded editor.

### HI rebuild target

HI provides its own workspace and file model and connects languages through
LSP when available (P1). A Theia-compatible extension host is P3; a packaged
Theia launcher is P2.

---

## 3. IntelliJ IDEA Community

**Role**: JVM-focused language IDE (Java, Kotlin, Groovy, Scala via plugins)
with rich refactoring, build tools and debugger.
**Rebuild priority**: P1 Java/Kotlin/JVM essentials through LSP and CLI; P2
full refactoring and build-tool UI.

### Capabilities

- **Editing and navigation**: smart completion (basic, smart, statement,
  type-aware), code generation (constructors, getters/setters, `toString`,
  equals/hashCode, override/implement), intention actions and quick fixes,
  inspections with severity and quick-fix, live templates, postfix
  completion, structural search and replace, breadcrumbs, structure view,
  file and symbol navigation, go to class/file/symbol/declaration/
  implementation/super, find usages, recent files and locations, bookmarks,
  todo list.
- **Refactoring**: rename, move, copy, change signature, extract method,
  variable, field, parameter, constant, inline, introduce variable/field/
  parameter, safe delete, pull/push members, change class, make static,
  convert anonymous to inner, replace inheritance with delegation, extract
  superclass/interface, type migration, migrate to Java version, convert to
  Kotlin/Java, refactorings with preview and undo.
- **Code quality**: inspections (naming, redundancy, nullability, threading,
  performance, frameworks), code cleanup, optimize imports, reformat code,
  code style schemes (`.editorconfig`, project code style), analyze data
  flow, check duplicates, dependency analysis.
- **Build tools**: Maven, Gradle (import, sync, tasks, run, tool windows,
  dependency diagrams), Ant, SBT; artifact packaging; run configurations;
  test runner (JUnit, TestNG) with coverage and test history.
- **Debugging**: breakpoints (condition, log, method, exception, class,
  field, lambda), step into/over/out, drop frame, smart step, inline values,
  variables view, watches, evaluate, call stack, threads, frames, memory
  view, hot swap, remote debug.
- **JVM and frameworks**: Java 8–latest, Kotlin, Groovy, Scala (plugin),
  Android (plugin), Spring/Gradle/Maven integration, database tools
  (plugin), HTTP client (`.http` files), terminal, UML diagrams, coverage.
- **VCS and collaboration**: Git (log, diff, commit, branches, merge,
  rebase, cherry-pick, stash, shelves, annotate/blame, conflict resolution,
  undo), Subversion/Mercurial via plugins, code with me (paid), task
  management, issue trackers.
- **Plugin system**: plugin marketplace, bundled plugins, custom language
  support, scratch files, database tool window, JCEF previews.
- **Profiling/analysis**: profiler integration (async-profiler/JFR), heap
  dump inspection (plugin), thread dump.

### Shortcuts (defaults, Windows/Linux keymap)

- `Ctrl+Space` basic completion, `Ctrl+Shift+Space` smart completion,
  `Ctrl+Alt+Space` class name completion, `Ctrl+Shift+Enter` complete
  statement, `Ctrl+P` parameter info, `Ctrl+Q` quick documentation,
  `Ctrl+B` go to declaration, `Ctrl+Alt+B` go to implementation,
  `Ctrl+Shift+F7` highlight usages, `Alt+F7` find usages, `Ctrl+Alt+L`
  reformat, `Ctrl+Alt+O` optimize imports, `Shift+F6` rename, `Ctrl+Alt+M`
  extract method, `Ctrl+Alt+V` extract variable, `Ctrl+Alt+F` extract field,
  `Shift+F10` run, `Shift+F9` debug, `F7` step into, `F8` step over,
  `Shift+F8` step out, `Alt+F9` run to cursor, `Ctrl+F8` toggle breakpoint,
  `Ctrl+Shift+F8` view breakpoints, `Ctrl+Shift+N` go to file,
  `Ctrl+N` go to class, `Ctrl+E` recent files, `Ctrl+Shift+A` find action
  (search everywhere), `Ctrl+Shift+F` find in path, `Ctrl+R` replace,
  `Alt+1` project view, `Alt+9` Git log, `Ctrl+Shift+T` tests.

### Formats and configuration

- `.idea/` project settings, `*.iml`, `.editorconfig`, Maven `pom.xml`,
  Gradle `build.gradle(.kts)`, run configurations (`.run/*.xml`),
  introspection of JDK and classpath; supports JAR/WAR/EAR builds, `.class`
  decompilation, bytecode viewer.

### Edge cases and limits

- Full IntelliJ is very large and JVM-dependent; it is not appropriate to
  embed. It is listed as an optional sidecar launcher (P2).
- HI rebuilds the JVM workflow steps that are practical: edit with syntax
  and LSP, terminal builds (`mvn`, `gradle`, `javac`, `java`), run and
  test output parsing, and a project outline.

### HI rebuild target

P1: language-agnostic project model, problems panel, run/test console
parsing, Maven/Gradle task shortcuts, HTTP client, Git tool window.
P2: packaged IntelliJ sidecar handoff, refactoring actions that can be done
safely through LSP (rename symbol, format).

---

## 4. .NET SDK

**Role**: command-line SDK and toolchain for C#, F#, VB.NET, ASP.NET Core,
MAUI, desktop and libraries.
**Rebuild priority**: P1 CLI workflows; P2 project wizards and templates UI.

### Capabilities

- **CLI commands**: `dotnet new` (templates: console, classlib, web, webapi,
  mvc, blazor, maui, winforms, wpf, worker, xunit, nunit, mstest, sln,
  gitignore, editorconfig, nugetconfig, globaljson), `dotnet restore`,
  `build`, `run`, `test`, `publish`, `pack`, `clean`, `format`, `watch`,
  `sln` (add/list/remove), `add package/reference`, `remove package/
  reference`, `list package/reference`, `nuget` (sources, push, locals),
  `tool` (install/update/list/uninstall/run), `workload`, `dev-certs`,
  `user-secrets`, `vstest`, `msbuild`, `fsi`, `ef` (EF Core tool).
- **Project system**: `.csproj`/`.vbproj`/`.fsproj` MSBuild XML, target
  frameworks (`net8.0`, `net8.0-windows`, multi-targeting), runtime IDs,
  project references, package references, global usings, implicit usings,
  nullable reference types, C# language version, `Directory.Build.props`,
  `Directory.Packages.props`, `global.json`, NuGet `nuget.config` and
  `packages.lock.json`.
- **Templates and tooling**: template engine, custom templates, solution
  files `.sln`/`.slnx`, build configurations Debug/Release, publish
  profiles, runtime identifiers, self-contained and single-file publish,
  trimming, AOT, NativeAOT, source generators, analyzers and code fixes
  (`dotnet format`, `.editorconfig`), `dotnet test` with TRX/coverage.
- **Languages**: C# latest, F#, VB.NET.

### Edge cases and limits

- Requires the .NET SDK installed; first restore needs network (NuGet).
- In HI, the SDK is detected and driven through the terminal and run
  shortcuts; no dedicated project wizard or solution explorer yet.

### HI rebuild target

P1: solution/project detection, one-click restore/build/run/test with parsed
diagnostics in a Problems panel, templates list. P2: package browser using
`dotnet list package --outdated` and NuGet source editing.

---

## 5. Gitea

**Role**: lightweight self-hosted Git forge: repositories, issues, pull
requests, releases, packages, actions, wiki, organizations.
**Rebuild priority**: P1 local repository workflows (already native Git in
HI); P2 service connector for issues/PRs/CI.

### Capabilities

- **Repositories**: create, fork, mirror, migrate, stars, watch, labels,
  milestones, branches, tags, releases (attachments, notes), wiki, LFS,
  submodules, large file and archive downloads, code search, blame, history,
  commit view, compare, protected branches, webhooks, deploy keys, email
  notifications.
- **Issues**: labels, assignees, milestones, comments, reactions, close/
  reopen, issue templates, time tracking, dependencies, reference to issues
  and commits, pin, lock, transfer.
- **Pull requests**: create from branch/fork, reviews (approve, request
  changes, comment), inline comments, suggestion blocks, required reviewers,
  merge methods (merge, rebase, squash, fast-forward only), conflict
  detection, auto-merge, draft PRs, cherry-pick, delete branch after merge.
- **Actions (CI/CD)**: workflow files `.gitea/workflows/*.yml` /
  `.github/workflows`, jobs, steps, matrix, services, caches, artifacts,
  secrets and variables, runners (act runner), schedules, status checks.
- **Packages**: container registry, generic, npm, Maven, NuGet, PyPI, RubyGems,
  Composer, Cargo, Helm, Pub, Swift, Vagrant.
- **Collaboration and admin**: organizations, teams and permissions, user
  profiles, followers, OAuth2 and OIDC, 2FA, SSH/GPG keys, access tokens,
  LDAP/SMTP/PAM auth, rate limits, audit log, site administration, themes,
  custom branding, incoming webhooks.
- **API**: REST API v1 (repos, issues, PRs, orgs, users, admin, packages),
  Git smart HTTP/SSH, webhook events.

### Formats and configuration

- Git repositories; `app.ini` configuration, environment variables,
  `docker-compose` setup, SQLite/MySQL/MariaDB/PostgreSQL; SSH host keys.

### Edge cases and limits

- Gitea is a Go server with a database; HI does not host it. HI's Source
  control uses local Git directly. A Gitea connector needs the address and
  a token.

### HI rebuild target

P1: local Git review parity (staging, diff viewer, commit, branch, merge,
stash, history, conflict view). P2: Gitea REST connector for issues, PR
review and Actions runs using the configured service address and user token;
offline falls back to "not connected" without fake data.

---

## Code parity checklist for HI

| Area | Required for parity | Current state reference |
| --- | --- | --- |
| Explorer, tabs, save, dirty state | P0 | see COMPLETION_MATRIX |
| Search and replace across files | P0/P1 | see COMPLETION_MATRIX |
| Terminal | P0 | see COMPLETION_MATRIX |
| Git status/diff/stage/commit/branch/history | P0 | see COMPLETION_MATRIX |
| Problems panel from compiler output | P1 | planned |
| Debug adapter (breakpoints, stepping, variables) | P1 | planned |
| Test explorer | P1 | planned |
| REST/GraphQL client | P1 | REST built; GraphQL planned |
| Settings, keymap, snippets | P1 | planned |
| Extensions/plugins | P2 | not embedded |
| Remote hosts and containers | P2 | not embedded |
| IntelliJ/Theia sidecars | P2 | detection/handoff |
| Gitea connector | P2 | service check only |
| .NET workflows | P1 | CLI via terminal |
