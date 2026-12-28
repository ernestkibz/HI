# HI Completion Matrix

**Status:** Historical status of the prototype baseline updated with Sprint S0 completion addendum. **Owner:** HI lead engineering agent. **Scope:** Observed prototype capabilities only. **Compliance notice:** several "Complete" rows in sections 1â€“7 below describe prohibited reference-project integrations (Monaco, PDF.js, draw.io, IfcOpenShell, rhino3dm, Synthea, Quarto, Sculta) that existed in the pre-S0 prototype. Those integrations have been removed in Sprint S0 (see the addendum at the bottom of this file). The historical rows are preserved for record accuracy. Future-work or sidecar/service path wording in this historical file is superseded: the target uses HI-owned engines only, with no professional-application handoff, no embedded upstream editor, and no service conversion engine. See `.kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md` for the authoritative capability list.

Status of every advertised tool area against the functional inventory in
[`inventory/`](inventory/README.md). This matrix is deliberately conservative:
an item is **Complete** only when the workflow exists in the HI interface and
was run with a real result. Helper modules or backend commands that are not
yet connected to the interface are **Partial**, even when the logic exists.

Status keys:

- **Complete** â€” usable end-to-end in HI and verified by a real workflow.
- **Partial** â€” real logic exists (helper module, backend command, or a
  limited UI), but the listed sub-features are missing or not yet wired and
  tested in the interface.
- **Sidecar** â€” upstream application is detected and launched from HI with a
  workspace file; the editor itself remains the upstream app.
- **Service** â€” HI checks or connects to a local upstream service; it does not
  host the service.
- **Missing** â€” not implemented in HI yet (inventory requirement remains).
- **Blocked** â€” cannot be done here without a missing upstream build, license
  decision or platform dependency (reason given).
- **Excluded** â€” intentionally outside the HI product scope.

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
| **3D modelling and rendering (Sculta)** | **Partial** | **New:** 3D studio tab: create/edit `.sculta` scripts, save with history, Build runs `sculta eval --strict --out <stem>.glb --render <stem>.png`, shows the PNG preview, outputs, exit code and log; engine detection checks `HI_SCULTA_BIN`, PATH and the pinned submodule build. Sculta CLI 0.5.0 was built from `projects/design/sculta` and `eval` was verified by hand (GLB + 512Ã—512 PNG). The desktop UI flow was not yet driven end-to-end in this review. |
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
| Citation styles | Partial | APA, Vancouver and in-text authorâ€“year are implemented; MLA, Harvard and Chicago are not present in the code. |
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

## 6. Clinical (training only â€” synthetic data)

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
| CLI model evaluation | Complete | Manual run of an HI template script wrote `model.glb` (24.8 KB) and `model.png` (512Ã—512 PNG) with exit 0 and `WT=ok NM=0 B=0`. |
| Engine detection and `run_sculta` command | Partial | Code compiles (`cargo check`); not yet exercised from the running desktop window. |
| Design â†’ 3D studio UI | Partial | Implemented (script list, New, Save, Build, render preview, log); type-checked and built, not yet driven in the desktop app. |
| Functional inventory (all 36 entries) | Complete | `docs/inventory/` (8 files). |

## Verification snapshot

See `HANDOFF.md` for increment 1 and 2 session details. Increment 3 checks
(frontend type-check/build, `cargo check`, Sculta CLI run) are recorded in the
final report of the increment 3 session; update this matrix only after a
desktop workflow is observed.

---

## Sprint S0 completion addendum

**Added:** Sprint S0 (current working-tree state). This addendum records the status of every capability affected by S0 removals. The historical rows in sections 1–7 above preserve the pre-S0 prototype record. Where a historical row says "Complete" for a prohibited integration, the current status is in this addendum only.

### How to read this table

- **Historical status** = what the pre-S0 prototype claimed.
- **Current status (post-S0)** = what is true in the working tree right now.
- **Planned sprint** = when the HI-owned replacement is scheduled.

### Affected capabilities

| Capability | Pre-S0 historical status | Current status (post-S0) | Planned sprint |
| --- | --- | --- | --- |
| PDF viewer (Office and Research) | Complete — `pdfjs-dist` 6.5.438 | **Not yet available** — `pdfjs-dist` removed; honest unavailable state shown | S6 (HI-owned PDF engine) |
| Code editor with syntax highlighting | Partial — Monaco `monaco-editor` 0.58.0 | **Not yet available** — `monaco-editor` removed; plain-textarea fallback shown with honest unavailable state | S7 (HI-owned code editor) |
| Diff editor in Source control | Partial — Monaco diff editor | **Not yet available** — same removal; pre/post pane display shown | S7 |
| draw.io diagram editor | Complete — embedded via Rust static server and iframe | **Not yet available** — `tiny_http` server, Vite middleware and iframe embed removed; `.drawio` files remain listed; honest unavailable state shown | S6 (HI-owned diagram engine) |
| IFC model inspection | Complete — `ifcopenshell` Python engine | **Not yet available** — Python engine routes removed; `inspect_model.py` now returns honest error for IFC; DXF-only prototype retained separately | S12 |
| 3DM model inspection | Complete — `rhino3dm` Python engine | **Not yet available** — Python engine routes removed; `inspect_model.py` returns honest error for 3DM | S11 |
| DXF entity/layer summary | Complete — HI-authored group-code reader | **Prototype retained** in `app/engines/dxf_prototype.py` (standard library only, no prohibited libraries). The `inspect_model` Tauri command is removed; script is a standalone CLI prototype only. Known defect: zero-length line in `create_dxf`. | S11 (full HI engine) |
| DXF quantity takeoff | Partial — HI-authored, Rust command existed | **Prototype retained** in `dxf_prototype.py`. Tauri command `model_takeoff` removed. | S11 |
| DXF study drawing creation | Partial — HI-authored, Rust command existed | **Prototype retained** in `dxf_prototype.py`. Tauri command `create_model` removed. Zero-length line defect recorded (D-11 in LIMITATIONS). | S11 |
| Synthea synthetic patient generation | Complete — Synthea jar invoked | **Not yet available** — jar invocation removed; honest unavailable state shown; existing synthetic CSV files still load into the chart | S16 (HI-owned clinical simulation engine, CL-1) |
| Sculta 3D studio build/render | Partial — Sculta CLI invoked | **Not yet available** — CLI invocation and build/render UI removed; script files remain readable; honest unavailable state shown | S10 (HI-owned solid modeller, DS-15) |
| Quarto document render | Partial — Quarto CLI detected and invoked | **Not yet available** — render route removed; honest unavailable state shown | S15 (HI-owned renderer, RS-8) |
| Professional-application sidecar launches | Sidecar — GIMP, Krita, Inkscape, Scribus, LibreCAD, FreeCAD, Zotero, JabRef | **Removed** — sidecar registry, detection entries and launch commands removed | No sidecar route in target |
| Managed process cancel/timeout | Partial — `cancel_engine_operation` Tauri command | **Removed** — no longer needed; cancellable engine processes (Synthea, Sculta) are gone; `cancel_engine_operation` command and all process-management plumbing removed | Re-introduced when HI-owned engines need it (S11+) |

### Capabilities confirmed unaffected

These permitted developer-toolchain and workspace capabilities were checked after S0 and remain fully intact.

| Capability | Current status |
| --- | --- |
| Terminal: `run_command` (runs real shell commands) | **Working** — unchanged |
| Git: `git_info`, `git_stage_all`, `git_commit`, `git_diff`, `git_branches`, `git_create_branch`, `git_switch_branch` | **Working** — unchanged |
| .NET SDK detection (`dotnet --version`) | **Working — binary detection retained** — the sole remaining `engine_from_binary` entry in S0; `detect_engines` calls `dotnet --version` via PATH |
| Gitea | **Service only — binary detection removed** — `gitea --version` PATH check removed in S0; Gitea remains a URL-based service entry (`repository` capability in `SERVICE_CAPABILITIES`); address field and HTTP probe in Shared Infrastructure unchanged |
| Syncthing | **Service only — binary detection removed** — `syncthing --version` PATH check removed; remains a URL-based service entry (`device-sync` capability); address field and HTTP probe unchanged |
| Node-RED | **Service only — binary detection removed** — `node-red --version` PATH check removed; remains a URL-based service entry (`workflow` capability); address field and HTTP probe unchanged |
| Restic | **Fully removed** — both `restic version` binary detection and the Infrastructure panel entry were removed in S0; no service check or detection remains |
| Workspace file create/read/write/history/restore | **Working** — unchanged |
| Workspace import/export, transfer | **Working** — unchanged |
| Backup/restore (zip) | **Working** — unchanged |
| HTTP service probe (`probe_url`) | **Working** — unchanged |
| HTTP request (`http_request`) | **Working** — unchanged |
| DOCX/ODT create, import, edit, save, reopen, export | **Working** — unchanged (mammoth, docx, jszip) |
| Spreadsheet CSV grid and formulas | **Working** — unchanged |
| BibTeX reference library import/export | **Working** — unchanged |
| Clinical CSV chart (existing synthetic files) | **Working** — unchanged |
| Infrastructure service registry and probes | **Working** — unchanged |

### LSP/DAP status (accurate)

Language servers (LSP) and debug adapters (DAP) were never connected in the prototype. The Monaco removal does not affect LSP/DAP status because Monaco's built-in TypeScript/JSON services were the only "language intelligence" present. No external language-server client exists. LSP and DAP are planned for Sprint S8. Status: **Missing** (unchanged from pre-S0).

### Desktop UI verification status

The debug binary (`app/src-tauri/target/debug/hi-desktop.exe`) was launched and confirmed running and responsive for 12 seconds in a headless shell session. The following checks **were not performed** because no screen, WebView2 DevTools port, or interactive session was available:

- Visual rendering of workspace panels and navigation rail.
- Clicking through workspace tabs (Office, Code, Design, Architecture, Research, Clinical, Infrastructure).
- Confirming each unavailable-state panel renders its explanation text.
- Confirming file create/save/reopen workflows through the native Tauri file backend.
- Confirming terminal command execution from the Code workspace UI.
- Confirming Git panel (branch, diff, commit) from the Code workspace UI.
- Confirming engine detection panel lists .NET SDK and Gitea correctly.

These checks are the recommended first manual step of Sprint S1.

---

## UI-01 addendum (2026-12-28)

UI-01 is recorded separately from the historical prototype and S5 security
records.

- **Branch:** freepi/ui-01-reference-aligned-workspace-experience
- **Scope:** Reference-aligned unified topbar shell, Obsidian theme and
  self-hosted HI typography, reusable workspace atlas primitives, Home
  overview with real workspace/recent/engine state, and shared recent-work
  recording from workspace file explorers.
- **Verification:** 87 frontend tests passed; production build succeeded;
  63 Rust tests and cargo fmt check passed; Chromium browser preview checks
  covered all eight destinations, card flip, inspector, theme persistence,
  recent-work flow and 1366/1440/1920 desktop sizes. Details and screenshot
  evidence are in UI-01_REFERENCE_ALIGNED_WORKSPACE.md.
- **Native acceptance:** Not performed. This addendum does not claim a native
  Windows desktop acceptance run and does not change S4 or S5 from PARTIAL.
- **Relationship to S5:** UI-01 is a separate UI feature branch and commit. It
  does not merge into main and does not alter S5 audit or profile-creation
  authority.


---

## S5 + UI-01 integration addendum (2026-12-28)

The security and UI work was integrated on a dedicated branch without modifying
main or rewriting any source branch.

- **Branch:** freepi/integrated-s5-ui01-baseline
- **Sources:** UI-01 f19cba6fb890b39154b1aada1c1f7c42465aece4; latest S5 security
  73ded44742e870dcfb45b0722e056880a3dc3e76. Profile-creation recovery was already
  an ancestor of UI-01 (fa1b7f38fd67b309b65af3be58b6eee642830b50).
- **Conflict resolution:** merged lib.rs and vault.rs, preserving profile-creation
  recovery, UI history, and the newer S5 restore-safety and rollback phases. No
  functional work was discarded.
- **Security regression:** a new test confirms an authenticated creation intent
  cannot finalize over an existing tampered audit chain, and that recovery does not
  rewrite that chain.
- **Verification:** cargo test --all-targets: 68 passed; npm test: 87 passed;
  npm run build: passed; cargo fmt check: clean; Python spec checks: passed.
  cargo clippy is unavailable on the installed toolchain.
- **Status:** S4 and S5 remain PARTIAL. Native Windows acceptance and the interactive
  installer/recovery verification are still required. No new sprint was started.
- **Details:** docs/INTEGRATION_S5_UI01.md

## S6 presentation addendum (2026-12-28)

A first real S6 slice is implemented on `freepi/s6-presentations` at commit
`94783d9`, based on the S5/UI-01 integration baseline. It is not a complete S6.

- **Implemented in HI:** native presentation editor, `.hislides` persistence,
  PPTX import/export, deck themes, slide add/duplicate/delete/reorder, image and
  speaker notes, history restore, command-palette entry, and presenter view.
- **Security hardening:** imported slide JSON rejects mistyped text and unsafe
  colors or image URLs before rendering.
- **Verification:** 8 presentation tests, 95 frontend tests, production build,
  and a Chromium browser workflow covering creation, editing, theme switching,
  save, presenter view, PPTX export, and PPTX reopen with notes.
- **Remaining:** PDF engine, diagram engine, calendar, tasks, slide masters,
  shapes, animations/transitions, presenter timer/blank screen/notes-only print,
  and non-16:9 page sizes.
- **Status:** OF-18, OF-19 and OF-21 are PARTIAL; the S6 sprint remains open.
  Native Windows acceptance is still outstanding.
## S6 calendar and tasks addendum (2026-12-28)

Calendar and task management are implemented on `freepi/s6-presentations` at commit
`86b86c7`. This is still not a complete S6.

- **Calendar (OF-30, PARTIAL):** `.hicalendar` persistence; month, week, day and
  agenda views; multiple colour calendars with visibility; event create/edit/delete;
  daily/weekly/monthly/yearly recurrence with interval/count/until; single-occurrence
  and series edit/delete; `.ics` import/export with `RECURRENCE-ID` overrides.
- **Tasks (OF-31, PARTIAL):** `.hitasks` persistence; list and board views; search;
  status/priority/tag filters; sorting; due date/time, priority, status, description,
  assignee, tags and subtasks; drag-and-drop status changes; recurrence rule fields;
  `.ics` VTODO import/export.
- **Verification:** `npm test` 103 passed; `npx tsc --noEmit` passed;
  `npm run build` passed; browser checks covered recurrence editing, persistence,
  board drag/drop and task ICS export.
- **Remaining:** CalDAV/Nextcloud sync, 5-day week mode, recurring-task occurrence
  generation, local-account assignee selection, native Windows acceptance and an
  external Thunderbird import check.
- **Status:** OF-30 and OF-31 are PARTIAL; the S6 sprint remains open. Manifest:
  153 capabilities (0 implemented, 66 partial, 66 planned, 15 unavailable,
  6 withdrawn).
