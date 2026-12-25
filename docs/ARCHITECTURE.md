# HI Prototype Architecture (Non-Compliant Baseline)

**Status:** Descriptive record of the current prototype. **This document is NOT the target architecture.** The target architecture is [`PLATFORM_ARCHITECTURE_PLAN.md`](PLATFORM_ARCHITECTURE_PLAN.md).

**Owner:** HI lead engineering agent. **Scope:** How the checked-in prototype in `app/` is built today. **Compliance:** Sprint S0 removed the prohibited reference-project dependencies and handoff routes from active runtime code: `pdfjs-dist`, `monaco-editor`, the draw.io embedded server (tiny_http), the Synthea jar invocation, the Sculta CLI invocation, the Quarto render route, the ifcopenshell/rhino3dm Python engine commands, and all sidecar/application handoffs. Affected capabilities now render honest unavailable states. The description below records the pre-S0 prototype baseline and remains accurate as history; it is not the target architecture (see `docs/PLATFORM_ARCHITECTURE_PLAN.md`). The prototype is not approved for distribution.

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

The old strategy (**COMBINE → REFACTOR → IMPROVE → UNIFY**) and its reuse of
upstream engines are **withdrawn**. The current strategy is in [`STRATEGY.md`](STRATEGY.md):
HI is independently engineered, and the 35 repositories are functional
references only. The target architecture is
[`PLATFORM_ARCHITECTURE_PLAN.md`](PLATFORM_ARCHITECTURE_PLAN.md).

## Prototype decision summary (historical)

| Decision | Prototype choice | Target under the strategy |
| --- | --- | --- |
| Desktop shell | Tauri 2 + React 18 + TypeScript + Vite | Keep Tauri 2 + React + TypeScript + Rust policy layer |
| Reference repositories | Pinned submodules for study | Keep as study material only; no runtime reuse |
| Heavy applications (LibreOffice, GIMP, FreeCAD, Zotero, OpenEMR, …) | Sidecar handoff or service check in the prototype | Remove as capability routes; no "Open in [App]" handoff action in the target. External service UI opens only in the system browser and is labelled external. |
| Format and engine libraries | draw.io webapp, PDF.js, Monaco, IfcOpenShell, rhino3dm, Synthea, Quarto, Sculta | Replace with HI-owned engines (see dependency audit) |
| Storage | Per-workspace folder in the OS app-data directory | Per-profile encrypted partitions with verified backup and recovery |
| AI | Excluded | Excluded |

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

## Workspaces in the prototype (historical; replace under Sprint S0)

- **Office** — one file workspace with Documents (Markdown/text editor with
  split preview and a Folio rich-text editor for DOCX/ODT import, save and
  export), Sheets (CSV grid with formula bar and evaluated cells),
  PDF (PDF.js reader), and Diagrams (draw.io embedded editor with autosave to
  `.drawio`). A generic Connected services link points to Shared Infrastructure.
  Any Office file can be created elsewhere in the workspace and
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

## Target architecture

For the target architecture, persistence, per-user isolation, encryption,
backup, recovery, and cross-environment consistency, see
[`PLATFORM_ARCHITECTURE_PLAN.md`](PLATFORM_ARCHITECTURE_PLAN.md). The prototype
layout below is kept only as a record of what exists today.

## Excluded functionality

HI has no AI feature roadmap. Do not add model calls, assistants, agents,
generated text or media, AI coding help, AI-powered automation, AI proposals,
context-sharing flows or UI placeholders for those capabilities. Upstream
projects may contain agent or model-related components; those components are
outside HI's integration scope. This is a product boundary for every workspace
and future increment. See [`MASTER_PRODUCT_PLAN.md`](MASTER_PRODUCT_PLAN.md).

## Verification summary

Checks and end-to-end tests run for this increment are recorded in
[`HANDOFF.md`](../HANDOFF.md). In short: TypeScript + Vite production build and
`cargo check`/`cargo build` pass; the browser preview and the running Tauri
desktop app were exercised for Office (documents, sheets formulas, PDF.js,
draw.io), Research (BibTeX/citations, PDF annotations, writing), Code (Monaco,
terminal, Git), Architecture (IFC/3DM/DXF inspection), Clinical (Synthea
generation, chart, notes, audit trail), and Shared Infrastructure (real offline
probe result).
