# HI Integration Architecture

## Starting point

At the start of this increment the HI repository contained the seven workspace
definitions (`workspace.txt`, `ecosystem.json`), the multi-root VS Code file
(`HI.code-workspace`), `sync.ps1`, and 34 Git submodules. No HI application
code, Tauri project, or React frontend existed. The workspace definitions and
the submodule architecture are preserved unchanged.

The user-facing goal is one professional desktop product: the upstream projects
provide engines, HI provides the unified interface, file management and
workflows.

## Development strategy

HI follows **COMBINE → REFACTOR → IMPROVE → UNIFY**. Reuse suitable upstream
applications, libraries, components and engines before considering a
replacement. Refactor selected capabilities behind HI-owned interfaces and
adapters, improve the combined workflows, then unify them in the HI desktop
experience.

HI owns its original product identity, Folio interface, navigation,
orchestration, shared file handling, adapters and independently written
business logic. Reused code remains under its original license and must retain
required notices. Keep full upstream projects as submodules where appropriate;
do not copy entire source trees into the app by default. Selective source reuse
is allowed only after reviewing the exact component, pinned license and
dependency obligations.

Keep each upstream project in its most suitable language/runtime and connect
them through APIs, IPC, CLI adapters or shared file formats. A single
programming language is not a requirement. Sidecar and service boundaries are
useful architecture options, but are not automatic legal safe harbours for
GPL/AGPL or other copyleft code. See [STRATEGY.md](STRATEGY.md) for the full
reuse policy and project ledger.

## Decision summary

| Decision | Choice | Reason |
| --- | --- | --- |
| Desktop shell | Tauri 2 + React 18 + TypeScript + Vite | The requested stack; small native footprint; Rust backend for local engines and files. |
| Upstream source handling | Keep full projects as pinned submodules; selectively reuse code, libraries and assets when permitted | Preserves upstream history while allowing focused, license-compliant reuse and adaptation. Record notices and obligations for every reused component. |
| Heavy upstream apps (LibreOffice, GIMP, FreeCAD, Zotero, OpenEMR, …) | Sidecar handoff or service connection, not reimplementation | They are full desktop/server applications. HI detects them, states their status, and sends workspace files where safe. |
| Upstream engines that are libraries or embeddable | Integrated directly | draw.io webapp (embedded with its embed protocol), PDF.js, Monaco, IfcOpenShell, rhino3dm, Synthea, BibTeX parsing, citation formatting. |
| Storage | Per-workspace folder in the OS app-data directory | Keeps user work separate from upstream source code. |
| AI | No AI service is active in this increment | No fake AI buttons. The conventions for proposals and context transparency are defined below. |

No architectural change away from Tauri/React was needed because no prior
implementation existed to preserve.

## System view

```text
┌──────────────────────────── HI desktop window (Tauri 2) ───────────────────────────┐
│  React 18 renderer (app/src)                                                        │
│  ┌─────────────┐  ┌───────────────────────────────────────────────────────────────┐ │
│  │  HI rail    │  │ Home · Office · Code · Design · Architecture Drawing ·         │ │
│  │  + topbar   │  │ Research · Clinical · Shared Infrastructure                    │ │
│  │  + overlays │  │  shared: FileExplorer, PdfViewer, HistoryMenu, CodeEditor,    │ │
│  │  (Ctrl+K,   │  │          CommandPalette, Help, Settings, Engine panel, toasts │ │
│  │   F1, …)    │  └───────────────────────────────────────────────────────────────┘ │
│  └─────────────┘                                                                    │
│  app/src/lib/backend.ts  ── Tauri invoke ──►  Rust commands (src-tauri/src/lib.rs) │
└─────────────────────────────────────────────────────────────────────────────────────┘
              │ workspace files                     │ child processes / loopback
              ▼                                     ▼
  %APPDATA%/com.hi.workspace/HI/         draw.io static server (submodule webapp)
  workspaces/<workspace-id>/             python engines/inspect_model.py (ifcopenshell, rhino3dm)
    files + .history/<path>/<ts>         java -jar synthea-with-dependencies.jar
    references.json / annotations.json   detected sidecars: soffice, gimp, krita, inkscape, …
    clinical/notes.json, audit.jsonl     HTTP probes of configured local services
    synthea/<run>/csv/*.csv
```

In browser preview mode (`npm run dev` without Tauri), `backend.ts` uses an
explicit `localStorage` simulation for workspace files, a `/drawio` Vite
middleware for the upstream webapp, and shows clearly labelled preview data for
the Code project tree and Git panel. The status bar shows **Browser preview**
so the mode is never ambiguous. Desktop-only features (terminal, real Git,
Synthea, model inspection, service probes, sidecar launch) state that they need
the desktop app.

## Application layout

```text
app/
  package.json, tsconfig.json, vite.config.ts, index.html
  engines/inspect_model.py        Python engine bridge for .ifc/.3dm/.dxf
  src/
    App.tsx, main.tsx
    components/
      AppShell.tsx                rail, topbar, workspace router, status bar, shortcuts
      Overlays.tsx                command palette, help, settings, engine panel, toasts
      FileExplorer.tsx            shared workspace file tree (create, rename, delete, import, export)
      PdfViewer.tsx               shared PDF.js viewer (Office PDF, Research PDF)
      CodeEditor.tsx              Monaco wrapper with language services and workers
      HistoryMenu.tsx             saved-version list and restore
      Common.tsx, Icon.tsx        empty states, pills, icon set
    lib/
      backend.ts                  typed bridge to Rust commands + browser preview fallback
      context.tsx                 app state, prefs, themes, recent files, workspace file cache, search
      csv.ts                      CSV parse/write + formula evaluator
      markdown.ts                 safe Markdown rendering (escaped HTML)
      bibtex.ts                   BibTeX import/export + APA/Vancouver/in-text formatting
      help.ts                     contextual help topics and shortcut list
      types.ts                    workspace definitions and shared types
    styles/app.css                HI Folio design system and four themes
    workspaces/                   Home, Office, Code, Design, Architecture, Research, Clinical, Infrastructure
  src-tauri/
    Cargo.toml, build.rs, tauri.conf.json, capabilities/default.json
    src/main.rs, src/lib.rs       Rust backend commands
    icons/                        generated desktop icons
```

## Rust backend command reference

All commands are in `app/src-tauri/src/lib.rs`; argument and result names are
camelCase over IPC (`serde(rename_all = "camelCase")`).

| Command | Purpose |
| --- | --- |
| `app_paths` | Data folder, repo root, platform, desktop flag. |
| `list_workspace_files` | Recursive workspace file list (hidden and `.history` skipped). |
| `read_workspace_text`, `write_workspace_text` | UTF-8 workspace files; `snapshot: true` copies the old version into `.history/` (max 30 per file). |
| `read_workspace_binary`, `write_workspace_binary` | Base64 binary workspace files (PDFs, images, models). |
| `create_workspace_folder`, `delete_workspace_entry`, `rename_workspace_entry` | Workspace file management; path traversal is rejected. |
| `list_workspace_history`, `restore_workspace_snapshot` | Version history; restore first snapshots the current version so it can be undone. |
| `import_into_workspace`, `export_from_workspace` | Native import/export via OS dialogs; imports get unique names. |
| `workspace_file_path` | Absolute path inside a workspace (for sidecar handoff). |
| `list_abs_dir`, `read_abs_text`, `write_abs_text` | Code workspace access to user-selected project folders (5 MB read limit, `.git` hidden). |
| `git_info` | Branch, tracked changes and up to 25 commits (`GIT_TERMINAL_PROMPT=0`). |
| `run_command` | Runs a user command in a chosen folder (`cmd /C` on Windows, `sh -lc` elsewhere); output clipped at 200 KB. |
| `detect_engines` | Checks bundled engines, Python modules, jars and local binaries; also resolves common Windows install paths. |
| `probe_url` | HTTP/HTTPS GET probe with 1.5 s connect and 3 s total timeout. |
| `start_drawio_server` | Loopback-only static HTTP server for the draw.io webapp in the submodule. |
| `inspect_model` | Runs `engines/inspect_model.py` with the workspace file path. |
| `run_synthea` | Runs the Synthea jar into `clinical/synthea/<run>/csv` with CSV exporters on and FHIR exporters off; returns generated CSV paths. |
| `launch_app` | Starts a detected sidecar application with arguments. |

Path handling: workspace paths are relative, cannot start with `/` or contain
`..`, and cannot use `.history`. Workspace ids and Synthea run labels allow
only alphanumeric characters, dash, underscore and dot.

## Workspaces and how upstream functionality is unified

- **Office** — one file workspace with Documents (Markdown/text editor with
  split preview), Sheets (CSV grid with formula bar and evaluated cells),
  PDF (PDF.js reader), and Diagrams (draw.io embedded editor with autosave to
  `.drawio`). A note links to Shared Infrastructure for ONLYOFFICE/Grist/
  Nextcloud. Any Office file can be created elsewhere in the workspace and
  opened by its extension in the matching tool.
- **Code** — project tree for a user-selected folder (defaults to the HI repo
  in the desktop app), Monaco editor with tabs, dirty tracking and Ctrl+S save,
  an integrated terminal, and a Source control panel (branch, changes,
  commits). `.NET SDK` and Gitea detection are shown; Gitea service health is in
  Shared Infrastructure.
- **Design** — asset library for raster images and SVG from the workspace,
  preview with size/dimensions, dominant-colour palette extraction from raster
  images (click to copy hex), export, and real sidecar handoff to GIMP, Krita
  (raster) or Inkscape (SVG) when detected.
- **Architecture Drawing** — file list with `.ifc`, `.3dm`, `.dxf` review.
  Selecting a model runs the Python engine and shows engine/format/schema/
  units/entity cards, element summaries, storeys, spaces, layers and named
  objects. LibreCAD/FreeCAD handoff appears only when the model type and
  detected sidecar match.
- **Research** — three connected tools on one folder: a BibTeX-backed reference
  library (import .bib, manual edit, APA/Vancouver/in-text citation, export
  .bib), a PDF library with PDF.js and page-pinned notes persisted in
  `annotations.json` (click an annotation to jump to its page), and Writing
  (Markdown editor with citation insertion, HTML export, and Quarto render
  when the CLI is installed). Workspace `.bib` files are read automatically
  before `references.json` exists.
- **Clinical** — synthetic-data training gate; Synthea generation controls
  (count, optional seed, run folder); cohort loading from the newest
  `synthea/*/csv/patients.csv`; patient list with search; chart tabs for
  demographics/overview, encounters, diagnoses, medications, allergies,
  observations, procedures and notes; notes in `clinical/notes.json`; local
  audit trail in `clinical/audit.jsonl` (acknowledge, generate success/failure,
  patient view, note save).
- **Shared Infrastructure** — editable local service registry
  (`services.json`) with HTTP status checks per service or for all, custom
  service add/remove, and detected infrastructure tools (Syncthing, Restic,
  Node-RED). Nextcloud address is shared conceptually with Office.

## Shared services

| Shared capability | Implementation |
| --- | --- |
| Unified file management | Per-workspace data folder, `FileExplorer`, Rust commands with path validation. |
| Shared navigation | Rail workspaces, tool tabs, explorer, recent files on Home, `openFile(workspace, path, tool)` routing. |
| Search | Command palette searches text files in the current workspace (line numbers + snippets) and filters commands. |
| Import / export | Explorer upload/export; native dialog in desktop; download/read in browser preview; BibTeX/HTML/asset export helpers. |
| Version management | Automatic previous-version snapshots on save; History popover with restore. |
| Preferences | `hi.prefs.v1` in local storage: theme, editor font size, status bar visibility, Clinical notice state. |
| Notifications | Global toast stack with success/info/error and dismiss. |
| Contextual help | `F1` or rail Help; one topic per workspace with usage steps and honest limits. |
| Keyboard shortcuts | `Ctrl+K` palette, `F1` help, `Ctrl+S` save, `Esc` close panels, editor undo/redo. |
| Undo / redo conventions | Native undo in textarea/Monaco; snapshot restore as file-level undo; restore keeps the replaced version. |
| Workspace-level settings | Per-workspace JSON files (`references.json`, `annotations.json`, `services.json`, `clinical/notes.json`), plus Engine readiness view. |
| Command interface | Command palette covers navigation, tool jumps, themes, panels and file search. |
| Dialogs | Modal overlays (palette, help, settings, engines), confirm for destructive actions, inline create/rename. |

## HI Folio design system

- **Foundations**: CSS custom properties for surfaces, ink, lines, accent,
  rail, status colours and shadow. Workspace components never hard-code theme
  colours except preview swatches.
- **Themes**: Morning (bright paper), Afternoon (cream/bronze), Evening (dusk
  with copper), Night (slate with moon blue). Theme applies to `:root` via
  `data-theme`; user picks it in Settings or the topbar button; palette includes
  theme commands.
- **Typography**: system UI sans for controls; `Iowan Old Style`/Palatino/
  Georgia serif for titles, home hero, document preview, citations and model
  headings; mono for editors/formulas.
- **Layout**: 68 px workspace rail, 58 px topbar with global search trigger and
  engine readiness, 26 px status bar. Each workspace uses a left context pane
  plus a professional surface: document split view, spreadsheet grid with
  formula bar, PDF canvas, draw.io canvas, explorer + terminal/Git dock, asset
  library + inspector, model review cards, patient chart tabs.
- **Restraint**: no decorative buttons. Controls are either wired to real
  operations or clearly disabled with the detected reason. Engine availability
  is always shown from real detection.

## User control and context transparency (AI conventions)

HI does not currently call any AI model, so there is no AI proposal UI yet.
The conventions are fixed now for future increments:

1. AI output must be stored as a separate proposal object (never written over
   a user document or note automatically). Accepting a proposal is an explicit
   user action, and the pre-accept version remains in `.history`.
2. Any context sent to an external model must be shown to the user as an
   itemised include/exclude list before sending, with the engine and endpoint
   named. No context is sent implicitly by opening a workspace.
3. All AI features stay optional and offline-friendly; without a configured
   provider the UI must show the feature as unavailable rather than offering a
   non-functional control.

## Verification summary

Checks and end-to-end tests run for this increment are recorded in
[`HANDOFF.md`](../HANDOFF.md). In short: TypeScript + Vite production build and
`cargo check`/`cargo build` pass; the browser preview and the running Tauri
desktop app were exercised for Office (documents, sheets formulas, PDF.js,
draw.io), Research (BibTeX/citations, PDF annotations, writing), Code (Monaco,
terminal, Git), Architecture (IFC/3DM/DXF inspection), Clinical (Synthea
generation, chart, notes, audit trail), and Shared Infrastructure (real offline
probe result).
