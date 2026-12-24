# HI Completion Matrix

**Status:** Historical status of the prototype baseline. **Owner:** HI lead engineering agent. **Scope:** Observed prototype capabilities only. **Compliance notice:** several "Complete" rows describe prohibited reference-project integrations (Monaco, PDF.js, draw.io, IfcOpenShell, rhino3dm, Synthea, Quarto, Sculta). They are not acceptable under the independent-engineering strategy and are scheduled for replacement in Sprint S0 (`docs/ORIGINALITY_DEPENDENCY_AUDIT.md`). Future-work or sidecar/service path wording in this historical file is superseded: the target uses HI-owned engines only, with no professional-application handoff, no embedded upstream editor, and no service conversion engine. See `.kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md` for the authoritative capability list.

Status of every advertised tool area against the functional inventory in
[`inventory/`](inventory/README.md). This matrix is deliberately conservative:
an item is **Complete** only when the workflow exists in the HI interface and
was run with a real result. Helper modules or backend commands that are not
yet connected to the interface are **Partial**, even when the logic exists.

Status keys:

- **Complete** — usable end-to-end in HI and verified by a real workflow.
- **Partial** — real logic exists (helper module, backend command, or a
  limited UI), but the listed sub-features are missing or not yet wired and
  tested in the interface.
- **Sidecar** — upstream application is detected and launched from HI with a
  workspace file; the editor itself remains the upstream app.
- **Service** — HI checks or connects to a local upstream service; it does not
  host the service.
- **Missing** — not implemented in HI yet (inventory requirement remains).
- **Blocked** — cannot be done here without a missing upstream build, license
  decision or platform dependency (reason given).
- **Excluded** — intentionally outside the HI product scope.

Development strategy: **independent engineering** (see [`STRATEGY.md`](STRATEGY.md)).
Reference repositories are study material only. This matrix records observed
prototype status; it does not approve any reused code or upstream engine.

Last reviewed: Sprint 01. Existing document format helpers are wired to the
Folio document editor for DOCX/ODT create, import, edit, save, reopen and
export. Sprint 01 adds typed storage/engine/service boundaries and process
controls. The browser preview round-trip was exercised using browser-local
storage; the native Tauri file and dialog round-trip remains unverified. Other
increment 2 helpers (workbook/slide helpers, PDF annotation export, statistics,
model create/takeoff, backup, API/Git actions) remain **Partial** until their
workflows are connected and verified.

## Cross-workspace platform

| Capability | Status | Notes |
| --- | --- | --- |
| Typed workspace, engine and service contracts | Partial | HI-owned `WorkspaceStore`, `EngineAdapter` and `ServiceAdapter` interfaces now wrap existing backend calls. Native UI workflows have not yet been re-run through these adapters. |
| Capability and readiness registry | Partial | Engine discovery reports HI capabilities, readiness and version state. Capabilities are a maintained registry and still need validation against each engine's real runtime behavior. |
| Managed process controls | Partial | Synthea and Sculta have cancellation IDs, 300s/120s timeouts and capped output; allowlisted sidecars use validated workspace paths. Native UI cancellation and installed-app handoff remain unverified. |
| Unified file handling | Complete | Per-workspace folders; shared FileExplorer; import/export. |
| Shared storage conventions | Complete | OS app-data workspaces folder; `.history` snapshots; JSON sidecar files. |
| Shared search | Partial | Command palette filters commands and searches text in the current workspace; "search all workspaces" is not wired. |
| Shared version history | Complete | Previous-version snapshots on save; restore keeps the replaced version. |
| Shared notifications | Complete | Global toast stack. |
| Preferences and themes | Complete | Settings overlay; four HI Folio themes. |
| Backup and restore | Partial | Rust `create_backup`/`restore_backup` commands and Infrastructure UI are implemented; the zip round trip was not yet run end-to-end in this review. |
| Cross-workspace workflows | Partial | Real file transfer is implemented; deep live links remain. |
| AI functionality | Excluded | HI does not include AI assistants, models, generated content, agent workflows or AI-dependent automation. |

## 1. Office

| Tool area | Status | Notes / limits |
| --- | --- | --- |
| Documents: Markdown/text editing | Complete | Write/split/preview, save, history, word count. |
| Documents: DOCX/ODT create, import, edit, save, reopen and export | Partial | Folio editor and browser preview workflow passed through import, save and export. Native Tauri filesystem storage and OS dialogs are wired but were not driven end to end. |
| Documents: rich formatting, tables and full document fidelity | Partial | Folio supports headings, bold, italic, underline and lists; imported tables remain editable. Page layout, images, embedded objects, comments and tracked changes may not round-trip, and the editor does not create new tables yet. |
| Documents: templates | Missing | Not implemented. |
| Documents: comments, tracked changes, mail merge, compare | Missing | Not implemented in the prototype; HI-owned implementation planned (no sidecar or service route). |
| Spreadsheets: grid and formulas | Complete | CSV grid, formula bar, evaluated SUM/AVERAGE/MIN/MAX/COUNT/ROUND and related formulas in `csv.ts`. |
| Spreadsheets: XLSX/ODS/CSV | Partial | Workbook helper (`office-sheets.ts`, SheetJS) exists for multi-sheet XLSX/ODS; UI still loads single-sheet CSV only. |
| Spreadsheets: charts | Missing | Not implemented. |
| Spreadsheets: sorting/filtering | Missing | Not implemented. |
| Spreadsheets: conditional formatting | Missing | Not implemented. |
| Spreadsheets: cell formatting, data validation, pivot tables | Missing | Not implemented in the prototype; HI-owned engine planned (no external suite or service engine). |
| Presentations: slides, layouts, themes, notes | Partial | Slide model and PPTX export/import helpers (`office-slides.ts`, pptxgenjs) exist; no presentation UI. |
| Presentations: presenter mode | Missing | Not implemented. |
| Presentations: PPTX/ODP compatibility | Partial | PPTX helper only; ODP missing. |
| PDF: view | Complete | PDF.js viewer with page navigation and zoom. |
| PDF: annotations and flattened export | Partial | `pdf-annotate.ts` helper exists (page notes, regions, page numbers); Office PDF tab has no annotation UI. |
| Email client | Missing | No mail connector; needs a configured mail service. |
| Calendar and scheduling | Missing | No calendar UI; `ics` is listed as a text extension only. |
| Notes and notebooks | Complete | Handled by Markdown/text documents. |
| Tasks and reminders | Missing | Not implemented. |
| Forms and surveys | Missing | HI relational forms/reports planned; optional Grist connector is external browser exchange only. |
| Relational databases | Service | Grist service entry and HTTP check only. |
| Diagrams and flowcharts | Complete | Embedded draw.io editor served from the pinned submodule, autosave to `.drawio`. |
| Whiteboards | Missing | Not implemented. |
| Project management | Missing | Not implemented. |
| Business reporting and dashboards | Missing | Not implemented. |

## 2. Code

| Tool area | Status | Notes / limits |
| --- | --- | --- |
| Editor, syntax highlighting, autocomplete, language services | Partial | Monaco with TS/JS/JSON/CSS/HTML language services and built-in suggestions; external language servers (LSP) are not connected. |
| Files, tabs, explorer | Complete | Real folder explorer and multi-tab editing with dirty tracking and save. |
| Integrated terminal | Complete | Runs real shell commands in the project folder. |
| Git integration | Partial | Branch, changes and recent commits are shown from real `git_info`. Source control dock now calls stage all, commit, branch switch and create branch (increment 4, type-checked; desktop flow not yet driven). |
| Diff and code review | Partial | Working and staged diffs open in the Monaco diff editor (`DiffEditor`, reused MIT component). Wired in increment 4; desktop flow not yet driven. |
| Debugging, breakpoints, variables, call stack | Missing | No debug adapter host yet. |
| Build systems, runtimes, SDK management, package managers | Partial | Terminal runs any installed toolchain; .NET and Gitea detection; no dedicated SDK manager. |
| Unit/integration tests and coverage | Missing | Terminal can run test commands; no test explorer or coverage UI. |
| REST API testing | Partial | `http_request` backend command and `HttpResult` type exist; no API dock in the Code UI. |
| GraphQL API testing | Missing | Not implemented. |
| SQL editor and database exploration | Missing | Not implemented. |
| Container development | Missing | Not implemented. |
| C#/.NET, web, mobile, desktop workflows | Partial | General editor + terminal support; no project wizards. |
| Security scanning, profiling, docs generation | Missing | Not implemented. |
| Remote development, CI/CD, deployment | Partial | Terminal can run git/CI commands; no remote host manager or pipeline UI. |

## 3. Design

| Tool area | Status | Notes / limits |
| --- | --- | --- |
| Asset library and preview | Complete | Workspace raster/SVG assets, thumbnails, dimensions, format and size. |
| Photo editing: filters, rotate, flip, crop, resize | Missing | Canvas editor not implemented in the prototype; HI-owned raster engine planned (no sidecar). |
| Layers, masks, retouching, brush engines | Missing | HI-owned layer stack planned; no sidecar or embedded upstream editor. |
| Vector illustration and SVG editing | Partial | SVG is previewed as a visual asset; no source or node editor yet. |
| Colour management and palettes | Partial | Dominant-colour extraction with click-to-copy; palette file export and ICC colour management are missing. |
| Typography, page layout (Scribus) | Missing | Scribus detection only; page layout not embedded. |
| Interface design, wireframing, prototypes (Penpot) | Missing | No Penpot service entry or prototyping canvas yet. |
| **3D modelling and rendering (Sculta)** | **Partial** | **New:** 3D studio tab: create/edit `.sculta` scripts, save with history, Build runs `sculta eval --strict --out <stem>.glb --render <stem>.png`, shows the PNG preview, outputs, exit code and log; engine detection checks `HI_SCULTA_BIN`, PATH and the pinned submodule build. Sculta CLI 0.5.0 was built from `projects/design/sculta` and `eval` was verified by hand (GLB + 512×512 PNG). The desktop UI flow was not yet driven end-to-end in this review. |
| 3D: converter, inspect, blueprints, lint, assemblies | Missing | Sculta capabilities are documented in `inventory/design.md`; P1 items. |
| Animation, motion graphics, video, audio | Missing | Not implemented. |
| Design 3D materials, mockups (other tools) | Missing | Not implemented beyond Sculta materials in scripts. |
| Sidecar handoff (GIMP/Krita/Inkscape) | Sidecar | Sends the selected workspace asset to a detected installed app; launch not exercised on a machine with those apps installed. |
| Export and publishing | Partial | Original asset export; no print publishing. |

## 4. Architecture Drawing

| Tool area | Status | Notes / limits |
| --- | --- | --- |
| Model review and inspection | Complete | IFC (schema, units, storeys, spaces, element counts), 3DM (units, layers, objects) and DXF (entities, layers) inspection. |
| Create models/drawings | Partial | `engines/model_tools.py` and Rust `create_model` command exist for new IFC/3DM/DXF files; no UI path yet. |
| Edit/save supported models | Partial | Re-inspect and save new versions via creation/history; direct geometric editing is not implemented. |
| Import and export | Complete | Workspace import/export of model files; prototype sidecar handoff is non-compliant and removed from the target. |
| Quantity takeoff and bills of quantities | Partial | `engines/model_tools.py` takeoff and Rust `model_takeoff` command exist; no takeoff UI yet. |
| IFC import/export, BIM object management | Partial | IFC inspection only; authoring remains in Bonsai/IfcOpenShell tools. |
| 2D CAD drafting, 3D CAD, parametric modelling, constraints | Sidecar / Missing | Prototype has LibreCAD/FreeCAD detection and non-compliant handoff; target requires HI-owned CAD kernel and no handoff. |
| Structural, MEP, site, landscape, surveying, GIS | Missing | No HI modules yet. |
| Clash detection, point clouds, construction planning, sustainability | Missing | Not implemented. |
| Visual programming / computational design (Dynamo) | Missing | Dynamo was not installed and is not embedded. |
| Material libraries, 3D visualisation | Missing | Not implemented. (Sculta studio renders could seed a 3D viewer later.) |

## 5. Research

| Tool area | Status | Notes / limits |
| --- | --- | --- |
| Reference management, BibTeX import/export | Complete | Library in `references.json`, BibTeX import/export, metadata editing. |
| Citation styles | Partial | APA, Vancouver and in-text author–year are implemented; MLA, Harvard and Chicago are not present in the code. |
| Literature discovery (DOI lookup) | Missing | No Crossref lookup in the UI. |
| Tags, collections, duplicate detection | Missing | Not implemented. |
| PDF reading, page-pinned annotations | Complete | PDF.js reader; page notes saved in `annotations.json`; click note to jump to page. |
| Text highlighting and flattened annotated PDF export | Partial | `pdf-annotate.ts` helper exists (regions, notes, page numbers); no UI for highlights or export. |
| Research collections | Missing | Nested collections not implemented. |
| Dataset management and statistical analysis | Partial | `stats.ts` helper exists (summary stats, frequencies, correlations, histograms, Markdown report); no Data tool UI. |
| Research notebooks and reproducible computing | Partial | Quarto CLI is detected and can be invoked when installed; embedded notebooks are not implemented. |
| Evidence tables, systematic review, screening | Missing | Not implemented. |
| Academic writing and publishing | Partial | Markdown writing with citation insertion and HTML export; DOCX/PDF paper export and Quarto render flow not wired/tested yet. |
| Collaboration and archiving | Missing | Local files only; backup is available from Shared Infrastructure. |

## 6. Clinical (training only — synthetic data)

| Tool area | Status | Notes / limits |
| --- | --- | --- |
| Synthetic patient generation (Synthea) | Complete | Real Synthea jar generation with CSV cohort loading. |
| Training-only safety gate and audit trail | Complete | Explicit acknowledgment gate, persistent banner, audit log in `clinical/audit.jsonl`. |
| Patient profiles, longitudinal history | Complete | Synthea charts with encounters, diagnoses, medications, allergies, observations, procedures. |
| Fictional patient registration | Missing | Not implemented. |
| Clinical notes | Complete | Notes saved per synthetic patient. |
| Vital signs and triage | Missing | Not implemented. |
| Encounters and scheduling | Missing | No local appointment tool yet. |
| Diagnoses, medications, allergies, labs, procedures | Partial | Synthea-loaded diagnoses/medications/allergies/procedures and observations are shown; local problem/order/lab entry and coding UI are missing. |
| Care plans, referrals, discharge summaries | Missing | Not implemented. |
| Clinical education scenarios and training reports | Missing | Not implemented. |
| FHIR interoperability | Missing | No FHIR export exists in the code yet. |
| Medical imaging | Service / Missing | Orthanc service check only; no DICOM viewer. |
| Role-based access | Missing | Not a security boundary; training-only workspace. |
| Backup and restoration | Partial | Covered by the Shared Infrastructure backup commands; end-to-end zip restore not yet run. |

## 7. Shared Infrastructure

| Tool area | Status | Notes / limits |
| --- | --- | --- |
| File management and local storage | Complete | Workspace file explorer and shared data folder; cross-workspace transfer implemented. |
| Service registry and monitoring | Complete | Editable addresses and real HTTP probes. |
| Backup and restoration | Partial | Implemented (zip of workspace data, safety copy before restore, log in the Backups tab); round trip not yet verified end-to-end. |
| Global search | Partial | Current-workspace text search in the palette; all-workspaces search not wired. |
| User identity, authentication, roles | Missing | Local training app has no accounts; Keycloak service check is present. |
| Communication, messaging, video meetings | Missing | Not implemented. |
| Notifications, shared tasks | Partial | In-app toasts; no cross-workspace task service. |
| Calendar services | Missing | No calendar tool yet. |
| Workflow automation (Node-RED) | Service | Node-RED detection and service check; no workflow editor. |
| Templates, import/export | Partial | Shared import/export; no central template manager. |
| Accessibility services | Partial | Keyboard palette, help shortcuts, semantic controls; no formal audit yet. |
| System administration, logs and diagnostics | Partial | Engine readiness, data folder paths, service probes; no log viewer. |
| Sync and cloud storage (Nextcloud/Syncthing) | Service | Addresses and real checks; sync stays in the upstream apps. |

## Sculta addition (increment 3)

| Item | Status | Evidence |
| --- | --- | --- |
| Submodule `projects/design/sculta` | Complete | Added at pin `9e02c2abf1d303bf18645a70657614dcfc574c85`. |
| Sculta CLI build | Complete | `cargo build --release -p sculta-cli` finished; `sculta.exe` reports `sculta 0.5.0`. |
| CLI model evaluation | Complete | Manual run of an HI template script wrote `model.glb` (24.8 KB) and `model.png` (512×512 PNG) with exit 0 and `WT=ok NM=0 B=0`. |
| Engine detection and `run_sculta` command | Partial | Code compiles (`cargo check`); not yet exercised from the running desktop window. |
| Design → 3D studio UI | Partial | Implemented (script list, New, Save, Build, render preview, log); type-checked and built, not yet driven in the desktop app. |
| Functional inventory (all 36 entries) | Complete | `docs/inventory/` (8 files). |

## Verification snapshot

See `HANDOFF.md` for increment 1 and 2 session details. Increment 3 checks
(frontend type-check/build, `cargo check`, Sculta CLI run) are recorded in the
final report of the increment 3 session; update this matrix only after a
desktop workflow is observed.
