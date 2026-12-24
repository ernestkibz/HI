# 02 — HI Code Specification

**Product:** HI Code  
**Functional References (study only — do not copy, embed, or wrap):** VS Code / Code-OSS (`microsoft/vscode`), Eclipse Theia (`eclipse-theia/theia`), IntelliJ IDEA Community (`JetBrains/intellij-community`), .NET SDK (`dotnet/sdk`), Gitea (`go-gitea/gitea`).

---

## 1. Purpose & Product Standard

HI Code is a full-featured, high-performance native desktop software development environment. It supports polyglot development (Rust, TypeScript/JS, Python, C/C++, C#/.NET, Go, Java/Kotlin, SQL, HTML/CSS, Markdown, YAML/TOML/JSON, Shell) with genuine IDE architecture: workspace indexing, LSP language intelligence, DAP debugging, real PTY terminals, Git & code review, testing/coverage, REST/GraphQL/SQL clients, build/packaging tools, containers, and remote workflows.

---

## 2. Core Modules & Feature Requirements

### 2.1 Original Editor & Workbench Engine
- **Multi-buffer Editing:** Tabs, split panes (horizontal/vertical/grid), floating tear-out editor windows, hot-exit unsaved buffers, multi-cursor & column/box selection, code folding, bracket pair colorization, sticky scroll, minimap, breadcrumbs, indent guides, inline whitespace/EOL controls, large-file mode (streaming virtualized view for 100 MB+ logs/dumps).
- **Syntax & Structural Intelligence:** Tree-sitter incremental AST parsing (original grammar bindings) for fast highlighting, structural selection, folding, and outline symbols — complemented by TextMate grammar compatibility where useful as standard ordinary assets.
- **Navigation & Search:** Fast fuzzy file open, Go to Symbol (file & workspace), Go to Definition/Declaration/Type/Implementation, Peek preview, Find All References, Call Hierarchy, Type Hierarchy, workspace-wide regex/glob Find & Replace with preview & batch undo.
- **Snippets & Formatting:** User/workspace snippets, Emmet expansion for HTML/CSS, `.editorconfig` support, format-on-save/selection, import organization.
- **Evaluation of `monaco-editor`:** Keep `monaco-editor` only as an evaluated ordinary MIT library option *if* it satisfies HI's original workbench architecture, or replace it with HI's own native canvas/virtualized text engine if deeper control (split performance, custom gutters, unified docking, zero Electron assumptions) warrants it. Document the decision in an ADR.

### 2.2 Project, Solution & Multi-Root Management
- Multi-root workspaces (`.hi-code-workspace`), file explorer with drag/drop, bulk rename, git-ignored dimming, file watchers (OS native `notify` events), workspace trust gate (explicit confirmation before auto-running project tasks, debuggers, or build scripts).
- Project scaffolding wizards (web app, Rust crate, Python package, .NET solution, Java/Gradle, Go module, Tauri/HI plugin) invoking installed system SDKs only when the user initiates them (never silently).
- Dedicated Solution/Project tree view for structured ecosystems (Cargo workspaces, npm/pnpm monorepos, `.sln`/`.csproj`, Maven/Gradle).

### 2.3 Language Intelligence (LSP Client Host)
- Clean-room **Language Server Protocol (LSP 3.17)** client written in HI's Rust backend, speaking stdio/TCP to user-configured/installed language servers.
- Full feature set: completions + auto-import, hover docs, signature help, inlay hints, semantic tokens, live diagnostics (Problems panel), quick fixes / code actions, rename symbol with multi-file preview, code lens, document/range formatting, linked editing ranges.
- Structural Refactorings: preview diff + transactional multi-file undo (extract function/variable, inline, move symbol, safe delete, organize imports) powered by LSP or HI's Tree-sitter AST engine.

### 2.4 Build Systems, Tasks & SDK Detection
- `.hi/tasks.json` task runner with dependency chains, parallel/background jobs, environment profiles, watch mode, and regex problem matchers mapping compiler errors directly into Problems panel & clickable editor markers.
- First-class CLI orchestration (user-installed toolchains detected honestly — no bundled upstream apps disguised as HI): Cargo, npm/pnpm/yarn, Python/uv/pip, `dotnet` CLI, Maven/Gradle, Go, Make/CMake.
- Package Manager UI: view/search/upgrade/audit dependencies for `package.json`, `Cargo.toml`, `pyproject.toml`, `.csproj`, `go.mod`.

### 2.5 Debugging & Profiling (DAP Client Host)
- Clean-room **Debug Adapter Protocol (DAP)** client in Rust supporting breakpoints, conditional/hit-count/logpoint/exception/function breakpoints, step over/into/out/continue/restart/pause, call stack, locals/globals/watch expressions, inline editor values, debug console REPL, memory/hex viewer, multi-threaded & multi-process attach, `.hi/launch.json`.
- Profiling panels: capture/visualize CPU flamegraphs, memory allocation timelines, and benchmark comparison tables from standard profiler outputs (perf/pprof/chrome trace/JFR).

### 2.6 Integrated Terminal Multiplexer
- True **PTY-backed terminal** (not one-shot `sh -lc` command execution!) with interactive shells (bash, zsh, PowerShell, cmd, fish), ANSI/256/truecolor, Unicode, scrollback buffer, search, split panes, multiple named profiles, shell integration (command boundaries, exit code badges, cwd tracking), clickable file:line links, and copy/paste.
- Secure terminal policy: interactive commands execute directly inside the user's explicit terminal PTY; backend commands never interpolate untrusted paths into shell strings.

### 2.7 Source Control & Code Review
- Native **Git** engine (using `git` CLI with `--` separator & safe args, or `git2`/`gix` library):
  - Status (staged/unstaged/untracked/ignored), **hunk & line-level staging/unstaging/discarding**.
  - Interactive commit editor (amend, sign-off, GPG/SSH signing, commit templates).
  - Full visual branch/commit graph, branch create/switch/merge/rebase/cherry-pick/revert, stash manager, tag manager, submodule inspection, reflog/timeline.
  - 3-way **merge conflict editor** (Accept Current / Incoming / Both / Manual edit).
  - Inline Git blame annotations & per-file history timeline (unified with HI's local snapshot history).
- **Forge Connector (Opt-in API):** Generic REST/GraphQL client for Git hosting services (self-hosted or cloud APIs using user-supplied URL + OS-keychain token) for PRs, inline review comments, issues, and CI workflow status — without wrapping or hosting any upstream server.

### 2.8 Testing & Code Coverage
- Unified Test Explorer panel discovering and running unit/integration tests across Rust (`cargo test`), JS/TS (`vitest`/`jest`/`node --test`), Python (`pytest`), .NET (`dotnet test`), Go (`go test`), Java (`junit`).
- Live pass/fail/skip tree, inline gutter status dots, failure diff viewer, rerun failed, watch mode, and line/branch coverage overlays (LCOV/Cobertura/LLVM cov).

### 2.9 Built-In Developer Tooling
- **HTTP / REST / GraphQL Client:** Request collections stored cleanly as versionable `.http`/JSON files in the workspace, environments & secret vars (OS keychain), auth helpers (Bearer/Basic/OAuth2/API Key), response viewer (formatted JSON/XML/HTML/headers/timing/cookies), GraphQL schema introspection & query editor, assertions & history.
- **SQL & Database Explorer:** Connect to local SQLite (incl. HI Tables/project DBs), PostgreSQL, MySQL/MariaDB via native drivers; schema browser, ER diagram preview (rendered via HI's diagram engine), query editor with autocomplete, virtualized result grid, explain plan, safe CSV/JSON export.
- **Notebooks:** Interactive local `.hinb` / `.ipynb` code+markdown notebook view connecting to user-installed Jupyter kernels (Python/R/Julia) with rich table/chart/image outputs (shared with HI Research).
- **Containers & Remote Dev:** Optional Docker/Podman CLI inspection (containers, images, logs, exec, compose), SSH remote filesystem & terminal sessions, Dev Container config reader.
- **Security & Docs:** Secret-pattern scanner (pre-commit check), dependency audit runner (invoking standard `npm audit` / `cargo audit` / `pip-audit`), doc-comment preview & static docs generator hook.

### 2.10 Extensibility
- Sandboxed **HI Plugin Host** (WASM / isolated worker RPC) with strict capability grants (`fs:read`, `ui:panel`, `editor:decorate`, `net:none` by default), custom themes, keymaps, commands, and panels.

---

## 3. Cross-Workspace Integration

- Open any **HI Research** `.qmd`/`.bib`/dataset or **HI Architecture** parametric script directly with full syntax, Git, and terminal support.
- Edit **HI Shared Infrastructure** automation flow definitions and inspect live logs in a real terminal/JSON viewer.
- Export code architecture diagrams straight into **HI Office** Documents/Slides.
- Unified Problems, Tasks, and Background Jobs status feeds Shared Infrastructure diagnostics.

---

## 4. Non-Negotiable Quality Criteria

- Replace one-shot `run_command` shell wrapper with a true PTY terminal + typed task runner.
- Eliminate `git_switch_branch` flag injection, `parseUnifiedDiff` blank-line drop bug, and unrestricted `read_abs_text`/`write_abs_text` outside user-granted project roots.
- Zero AI coding assistants/agents in this phase.
