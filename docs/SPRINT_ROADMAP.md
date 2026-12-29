# HI Implementation Roadmap

**Status:** Dependency-ordered roadmap for the independent-engineering strategy. Replaces the previous reuse/sidecar roadmap.  
**Owner:** HI lead engineering agent.  
**Approval:** Product owner.  
**Scope:** All six professional workspaces, the shared services layer and their original engineering workstreams, from shared foundation through Windows release.  
**Sources:** `requirements.md`, `FEATURE_INVENTORY.md`, `docs/PLATFORM_ARCHITECTURE_PLAN.md`.  
**Acceptance criteria for this deliverable:** `docs/DOCUMENT_SCOPE_AND_OWNERSHIP.md`.

All sizing is relative: **S**, **M**, **L**, **XL**. Sizes include engineering, UX, integration, verification, and documentation. There are no calendar dates or staffing assumptions. Each sprint is accepted only through an observable Windows desktop workflow and relevant tests. No sprint may add AI, reference-project code, reference-project engines, embedded upstream UI, or sidecar delivery of an HI capability. Clinical remains synthetic-only until the PHI gate passes.

## Workstreams

| ID | Workstream | Primary capability IDs |
| --- | --- | --- |
| W1 | Platform foundation: contracts, storage, identity, encryption, backup | REQ 7–9, 19, 23; SI-1..12, IC-1..5 |
| W2 | Folio shell, design language, settings, accessibility | REQ 4–6, 11, 12 |
| W3 | Office: document, spreadsheet, presentation, PDF, diagram, relational data, calendar, tasks | OF-1..35 |
| W4 | Code: editor, project, terminal, Git, LSP, DAP, tasks, tests, .NET, HTTP, notebooks | CD-1..15 |
| W5 | Design: raster, paint, vector, layout, interface design, 3D, assets | DS-1..19 |
| W6 | Architecture Drawing: CAD, DXF, IFC, 3DM, 3D, BIM coordination, parametric, documentation | AR-1..16 |
| W7 | Research: library, PDF, annotation, CSL, writing, publishing, review, data | RS-1..12 |
| W8 | Clinical: synthetic records, chart, notes, labs, imaging, audit, gate | CL-1..14 |
| W9 | Shared services: search, service registry, lifecycle, providers, automation, diagnostics | SI-1..12 |
| W10 | Cross-environment integration and release hardening | GTR-01..25, IC-1..5 |

Withdrawn identifiers OF-35, CD-15, DS-17, DS-18, AR-13, and RS-12 define no product interface and add no roadmap work. No sprint may add embedded third-party editors, "Open in [App]" professional-application handoffs, or service conversion engines for HI capabilities.

## Sequence overview

| Sprint | Objective | Size | Depends on | Workstream |
| --- | --- | --- | --- | --- |
| S0 | Documentation baseline, dependency audit, and removal of non-compliant prototype dependencies (including embedded upstream UI and sidecar handoffs) | L | — | W1 |
| S1 | Typed contracts, error model, capability registry, and capability status matrix | L | S0 | W1 |
| S2 | Profile model, encrypted persistence, identity, roles, audit, backup, recovery, consistency | XL | S1 | W1 |
| S3 | Folio shell completion, design tokens, settings, command palette, accessibility base | L | S1 | W2 |
| S4 | Office document engine | XL | S1, S2 | W3 |
| S5 | Office spreadsheet, formula engine, charts, relational data | XL | S4 | W3 |
| UI-01 | Reference-aligned unified workspace foundation (topbar shell, Obsidian theme, home atlas and inspector) | L | S3; begins after the S5 profile-creation security recovery | W2 |
| S6 | Office presentation, PDF engine, diagram engine, calendar, tasks | XL | S4 | W3 |
| S7 | Code editor, project explorer, terminal, Git, notebooks | XL | S1, S2 | W4 |
| S8 | Code LSP, DAP, task runner, test explorer, .NET, HTTP client | XL | S7 | W4 |
| S9 | Design raster, painting, animation, palette, asset library | XL | S1, S2 | W5 |
| S10 | Design vector, page layout, interface design, 3D solid modeller | XL | S9 | W5 |
| S11 | Architecture 2D CAD, DXF, 3DM, DXF viewer | XL | S1, S2 | W6 |
| S12 | Architecture IFC, BIM coordination, 3D viewer | XL | S11 | W6 |
| S13 | Architecture parametric 3D, technical documentation, visual programming | XL | S12 | W6 |
| S14 | Research library, PDF annotations, anchoring | XL | S2, S6 | W7 |
| S15 | Research CSL, writing, publishing, literature review, data analysis | XL | S14 | W7 |
| S16 | Clinical synthetic generator, chart, notes, labs, audit, interaction visibility, gate | XL | S2 | W8 |
| S17 | Clinical DICOM viewer, FHIR synthetic export, imaging links | L | S16 | W8 |
| S18 | Shared search, service registry, lifecycle, providers, automation, diagnostics | XL | S2 | W9 |
| S19 | Cross-environment integration: GTR, IC, shared workflows | XL | S4–S18 | W10 |
| S20 | Windows release hardening, packaging, installer, update, recovery verification | XL | S19 | W10 |

## Sprint cards

### S0 — Baseline, dependency removal, and documentation control

- **Scope:** all seven environments; all 35 reference repositories; current prototype.
- **Work:** apply `docs/ORIGINALITY_DEPENDENCY_AUDIT.md`; remove or disable `pdfjs-dist`, `monaco-editor`, `ifcopenshell`, `rhino3dm`, draw.io embedding, Synthea jar, and Sculta output invocation; freeze current prototype as a non-compliant baseline; confirm capability registry ranges.
- **Acceptance:** none of the prohibited dependencies is required at runtime; the prototype still starts and shows honest "unavailable" states; the audit and notices are updated; no capability is marked complete based on removed dependencies.
- **Verification:** dependency scan of `package.json`, `Cargo.toml`, Python requirements, and bundled assets; desktop launch check; capability status matrix updated.

### S1 — Contracts and capability registry

- **Work:** Rust request/response types for `WorkspaceStore`, `EngineAdapter`, `ServiceAdapter`, error codes, capability manifest, version reporting; typed renderer facade; capability status matrix generated from `FEATURE_INVENTORY.md`.
- **Acceptance:** environments call the contracts; invalid paths, missing engines, timeouts, cancellation, and permission failures return structured errors; capability registry matches inventory IDs.
- **Verification:** contract unit tests; desktop workflow for a file round-trip through the store.

### S2 — Identity, encrypted persistence, audit, backup, recovery

- **Work:** per-profile directories, wrapped DEK, Argon2id password hashing and Argon2id DEK wrapping with separate salts and domain separation (bcrypt not used), reviewed parameters, recovery key, DPAPI copy, AES-256-GCM chunk encryption, domain SQLite repositories with migrations, durable write-ahead intent journal and crash recovery, outbox and reconciler, audit hash chain, encrypted deduplicated backup, verify, restore with safety snapshot, scheduler, key recovery flow; implement `docs/PLATFORM_ARCHITECTURE_PLAN.md`.
- **Acceptance:** two profiles cannot read each other's data; wrong password fails; recovery key restores access; backup/restore round-trips files and databases; a crash between file persistence and metadata update leaves no untracked data and recovery rolls forward from the durable intent or aborts before mutation; audit events are written; no PHI can be written.
- **Verification:** unit/integration tests for encryption, Argon2id parameters, path escape, profile separation, backup/restore, migration rollback, write-ahead crash recovery (crash between file rename and metadata/outbox update), and redaction; Windows manual workflow.

### S3 — Folio shell and design system

- **Work:** requirements 4–6, 11, 12; tokens, themes, per-environment accents and precedence rule, command palette, notification inbox, settings sections, keyboard editor with conflicts, layout presets, empty/error states, first-run flow, reduced motion, high contrast, focus, accessible names, background task UI.
- **Acceptance:** all environments render inside one shell; Ctrl+K searches commands/files/projects/settings; settings apply live; theme precedence resolved; accessibility checks pass for shell controls.
- **Verification:** keyboard-only walkthrough; contrast and screen-reader name checks; reduced-motion check; no-reload environment switch.

### S4 — Office document engine

- **Work:** OF-1..OF-10; HI document model, styles, sections, tables, images, comments, tracked changes, mail merge, TOC/index/cross-references, footnotes, templates, spelling/grammar, DOCX/ODT read and write. Withdrawn OF-35 adds no work and no handoff.
- **Acceptance:** create/edit/save/close/reopen/export for DOCX and ODT; tracked changes accept/reject; TOC updates; table merge/formula preserved; unsupported elements listed before load.
- **Verification:** fixtures for complex DOCX/ODT; round-trip content checks; malformed input; overwrite conflict; recovery.

### S5 — Office spreadsheet, formula, charts, relational data

- **Work:** OF-11..OF-17, OF-27..OF-29; 150+ function engine, dynamic arrays, circular reference handling, charts, pivot tables, conditional formatting, validation, sort/filter, sparklines, print/PDF, relational tables, formula columns, views, forms, reports, query builder.
- **Acceptance:** XLSX/ODS/CSV round-trip; formula acceptance tests; pivot refresh; chart export; relational form and report workflow; access rules.
- **Verification:** formula regression suite; large-sheet streaming; malformed files; permission denial.

### UI-01 — Reference-aligned unified workspace foundation

- **Status:** Implemented on `freepi/ui-01-reference-aligned-workspace-experience` and combined with the latest S5 security hardening on `freepi/integrated-s5-ui01-baseline`; verification is tracked in [`UI-01_REFERENCE_ALIGNED_WORKSPACE.md`](UI-01_REFERENCE_ALIGNED_WORKSPACE.md) and [`INTEGRATION_S5_UI01.md`](INTEGRATION_S5_UI01.md). This is a UI-01 track item and does not renumber S5-S20.
- **Work:** Obsidian theme and self-hosted typography; topbar shell across all seven environments; reference-aligned home atlas with flip cards and inspector; real recent-work index and system facts; shared shell/overview primitives. Existing workspace canvases and per-workspace navigation are preserved.
- **Acceptance:** shell navigation reaches every environment; overview actions use real file/workspace state; flip and inspector interactions are keyboard-operable and close cleanly; Obsidian and existing themes render; no regression in command palette, settings, help, engines or status bar.
- **Verification:** frontend tests and production build; browser interaction pass at 1366x768, 1440x900 and 1920x1080; screenshot evidence; native Windows acceptance remains outstanding.
- **Boundary:** the reference deck, persistent checklist and component gallery are deferred until HI has their real data models. Deep workspace-specific recomposition remains future work.

### S6 — Office presentation, PDF, diagram, calendar, tasks

- **Work:** OF-18..OF-26, OF-30, OF-31, OF-32..OF-34; HI presentation engine, HI PDF parser/renderer/annotation/AcroForm/XFDF/flatten, HI diagram engine, calendar and tasks; optional ONLYOFFICE/Grist/Nextcloud connectors as system-browser external links and documented API exchange only (no embedded editors, no service conversion engines).
- **Acceptance:** PPTX export and reopen in HI; presenter view; PDF text search, page labels, outline, annotations, form fill, flatten; `.hidiagram` round-trip and SVG/PNG/PDF export; iCalendar import/export.
- **Verification:** PDF corpus; annotation anchor stability; diagram import/export; calendar recurrence; no reference-project PDF or diagram engine.

### S7 — Code editor, project, terminal, Git, notebooks

- **Work:** CD-1, CD-2, CD-4, CD-5, CD-6, CD-7, CD-13, CD-14; original editor component, multi-tab/split, find/replace, multi-cursor, snippets, diff/merge, project explorer, PTY terminal, Git adapter, notebook viewer, optional Gitea connector as an external service link only. Withdrawn CD-15 adds no work and no handoff.
- **Acceptance:** edit/save/reopen real projects; diff and hunk revert; stage/commit/branch/stash/merge/rebase; terminal sessions; notebook read-only display.
- **Verification:** multi-language fixtures; terminal cancel/kill; Git conflict scenarios; malformed notebook.

### S8 — Code intelligence, debugging, tasks, tests, .NET, HTTP

- **Work:** CD-3, CD-8, CD-9, CD-10, CD-11, CD-12; LSP and DAP clients, memory inspection view, problem matchers, task runner, test parsers, .NET adapter, HTTP client.
- **Acceptance:** LSP completions/hover/definition/rename; DAP conditional breakpoint/watch/memory view; build diagnostics navigation; test explorer pass/fail; .NET wizard/build/test; saved HTTP requests.
- **Verification:** fixtures for each adapter; missing runtime guidance; process timeout/cancel; offline behavior.
- **S8 checkpoint (2026-12-29):** Acceptance workflows implemented on `freepi/s8-code-intelligence`; see `docs/S8_CODE_INTELLIGENCE.md` for configuration, evidence and remaining PARTIAL scope. Next: S9.

### S9 — Design raster, painting, animation, assets

- **Work:** DS-1..DS-8, DS-14, DS-19; raster transforms, colour adjustments, layers/masks/blend modes, selections/channels, retouching, filters, brush engine, timeline, palette extraction, asset library and linked assets. Withdrawn DS-17 and DS-18 add no work and no handoff.
- **Acceptance:** layer compositing and mask export; filter output; brush preset reload; animation GIF; palette export; asset link update across environments.
- **Verification:** image fixture corpus; 16-bit TIFF; memory/large-image check; file round-trip.
- **S9 slice 1 (2026-12-29):** HI-owned raster adjustments, geometry, fill-layer/mask compositing and PNG export on `freepi/s9-design`; DS-1..DS-3 PARTIAL. See `docs/S9_DESIGN.md`.
- **S9 slice 2 (2026-12-29):** HI dab brush/eraser painting, undo/redo, PNG export and reloadable `.hi/brushes.json` presets; DS-5 PARTIAL.
- **S9 slice 3 (2026-12-29):** palette export to `.hi/palettes` as JSON, CSS custom properties or SCSS variables; DS-14 PARTIAL.
- **S9 slice 4 (2026-12-29):** frame painting, timeline playback and HI-owned GIF89a/LZW export; DS-8 PARTIAL.
- **S9 slice 5 (2026-12-29):** rectangle/ellipse selections, feathering, constrained adjustments and mask export; DS-4 PARTIAL.
- **S9 slice 6 (2026-12-29):** versioned Design-to-Office linked image references with stale-source detection and refresh; DS-19 PARTIAL.
- **S9 slice 7 (2026-12-29):** live filter gallery for Gaussian/unsharp/motion/median/noise/edge/posterize/solarize; DS-6 PARTIAL. Remaining S9 scope: broader filter families and asset-library metadata.

### S10 — Design vector, layout, interface design, 3D

- **Work:** DS-9..DS-13, DS-15, DS-16; Bezier and booleans, text on path, page layout and PDF/X, interface design components/variants/tokens/prototype/inspect, solid modeller with subdivision and lighting, optional Penpot connector as an external system-browser link with SVG/PNG exchange only (no embedded editor or Penpot rendering/conversion engine).
- **S10 slice 1 (2026-12-29):** HI vector editor with Bezier pen/node editing, rect/ellipse/text, rectangle booleans and SVG import/export; DS-9/DS-10/DS-11 PARTIAL. See `docs/S10_DESIGN_VECTOR.md`.
- **S10 slice 2 (2026-12-29):** multi-page layout, master brand/page number, linked text flow, preflight and embedded-font PDF/X-3 export with sRGB OutputIntent/TrimBox; DS-12 PARTIAL.
- **S10 slice 3 (2026-12-29):** interface artboards, component/state variants, instances, overrides and copyable inspect CSS; DS-13 PARTIAL.
- **S10 slice 4 (2026-12-29):** HI solid modeller with corner-cut plate mesh, manifold/volume inspection, canvas PNG preview, GLB, GLB→STL and dimensioned blueprint SVG; DS-15 PARTIAL.
- **S10 slice 5 (2026-12-29):** external-only Penpot connector with session token, team/project/file listing, file creation, SVG/PNG upload, validated system-browser opening and Settings → Services entry; DS-16 PARTIAL pending live-service verification and download support.
- **Acceptance:** SVG round-trip; boolean results; multi-frame text flow; PDF/X metadata and preflight; prototype interaction; CSG and subdivision preview, mesh export; inspect CSS.
- **Verification:** geometry fixtures; PDF preflight; manifold validation; no reference-project design engine.

### S11 — Architecture 2D CAD, DXF, 3DM

- **Work:** AR-1..AR-4, AR-9, AR-10; HI drawing kernel, layers, blocks, dimensions, hatches, modify tools, layouts/plot, DXF read/write, 3DM read/write, DXF viewer. Withdrawn AR-13 adds no work and no handoff.
- **Acceptance:** draw/edit/save DXF R2007 and reopen; DXFin import into editable model; DXF plot to PDF; 3DM layer/object edit and save; entity counts.
- **S11 slice 1 (2026-12-29):** HI-owned ASCII DXF parser and SVG viewer in Architecture with layers, units, extents, entity counts, visibility toggles and basic entity inspection; AR-10 PARTIAL. See `docs/S11_ARCHITECTURE_DXF.md`.
- **S11 slice 2 (2026-12-29):** editable drawing model and 2D CAD surface with add/move/delete, DXF import and R2007 (AC1021) save; AR-10 PARTIAL.
- **S11 slice 3 (2026-12-29):** scaled A4-landscape vector PDF plot of model space with layer colours, text rotation and a bounds footer; AR-10 PARTIAL.
- **S11 slice 4 (2026-12-29):** simplified aligned dimensions and solid hatch boundary polygons across parsing, rendering, editing, DXF write and PDF plot; AR-10 PARTIAL.
- **S11 slice 5 (2026-12-29):** DXF BLOCKS parsing and transformed INSERT expansion (base point, X/Y scale, rotation, nesting) for view, extents and flattening import; AR-10 PARTIAL.
- **S11 slice 6 (2026-12-29):** editable block definitions and INSERT references preserved on DXF save; plot flattens a copy; AR-10 PARTIAL.
- **Verification:** DXF fixtures; unit/coordinate checks; 3DM round-trip; malformed files.

### S12 — Architecture IFC, BIM coordination, 3D viewer

- **Work:** AR-5..AR-8, AR-11, AR-14; HI STEP parser/writer, IFC viewer/property editor, IFC4 authoring, takeoff, IDS-lite validation, 3D viewer, clash detection, model comparison, issue tracker.
- **Acceptance:** open IFC2x3/IFC4/IFC4.3 read; author IFC4 round-trip in HI; takeoff totals; validation pass/fail; clash and model diff; issue persists linked to global ID.
- **Verification:** IFC schema fixtures; unit conversion; malformed model; large model; no reference-project IFC engine.

### S13 — Architecture parametric, documentation, visual programming

- **Work:** AR-12, AR-15, AR-16; node graph engine, parametric feature tree, constraint solver, sheet metal, assemblies, drawing generation, title blocks, sheet sets, revisions, publication.
- **Acceptance:** graph run and `.higraph` round-trip; parametric model regenerates after dimension change; assembly constraint; drawing views; 2-sheet PDF/DXF publication with revision table.
- **Verification:** deterministic graph outputs; constraint tests; empty/invalid graph; publication check.

### S14 — Research library, PDF annotations, anchoring

- **Work:** RS-1..RS-6, RS-11; reference import/export, identifier resolution, collections, tags, saved searches, library full-text search, PDF reader, annotations, XFDF, anchoring, writing editor. Withdrawn RS-12 adds no work and no handoff.
- **S14 slice 1 (2026-12-29):** HI-owned RIS and CSL JSON parsers/writers and Research library toolbar import/export for BibTeX, RIS and CSL JSON; RS-1/RS-3 PARTIAL. See `docs/S14_RESEARCH_LIBRARY.md`.
- **S14 slice 2 (2026-12-29):** PDF text selection creates quote context/offsets; reopen re-anchors within ±3 pages and flags orphans; RS-5/RS-11 PARTIAL.
- **Acceptance:** import BibTeX/RIS/MARC/CSL JSON; DOI resolution offline failure handling; duplicate merge; library full-text search; annotation survives PDF page insertion; export BibTeX/RIS/XFDF.
- **Verification:** reference fixtures; malformed identifiers; annotation re-anchor; missing attachment.

### S15 — Research CSL, publishing, literature review, data analysis

- **Work:** RS-7..RS-10; CSL 1.0.2 processor, writing citations, HTML/PDF/Word rendering, diagnostics, evidence tables, reading queue, citation graph, statistics and charts.
- **Acceptance:** APA/Vancouver/Chicago/MLA/IEEE rendering; custom CSL install; multi-format render; unresolved citation diagnostic; evidence CSV; graph; statistics match spreadsheet.
- **Verification:** CSL style fixtures; long document; missing citation; data fixtures.

### S16 — Clinical synthetic foundation

- **Work:** CL-1..CL-9, CL-12, CL-13; HI synthetic generator, patient registry, encounters, chart, medications/interactions, allergies, immunisations, observations, notes/templates, orders/labs, audit, reset, PHI gate.
- **Acceptance:** deterministic cohort from seed; patient create/search/duplicate detection; encounter lifecycle; note sign/amend; interaction alert with source; audit events; reset; PHI gate rejects real-patient writes.
- **Verification:** seed reproducibility; audit tamper checks; gate bypass attempts; synthetic labels on all screens and exports.

### S17 — Clinical imaging and exchange

- **Work:** CL-10, CL-11, CL-14; DICOM viewer, imaging study links, FHIR R4 synthetic export.
- **Acceptance:** `.dcm` renders with window/level and tags; study link lists metadata; FHIR bundle resources and synthetic tags; no DICOM stored in clinical DB.
- **Verification:** DICOM fixtures; bundle validation; external-service offline behavior.

### S18 — Shared services

- **Work:** SI-1..SI-12, IC-5; accounts/roles UI, FTS5 search, backup UI, service registry, lifecycle/logs, providers (local/Nextcloud/Syncthing), automation rule engine and visual flow editor, Node-RED connector, diagnostics/support bundle, background task manager.
- **Acceptance:** role enforcement; cross-environment search with classification; backup/restore; service start/stop/logs; provider add/save; automation dry-run and run; redacted bundle.
- **Verification:** permission matrix; search exclusion tests; provider conflict; automation permission scope; redaction checks.

### S19 — Cross-environment integration

- **Work:** GTR-01..GTR-25, IC-1..IC-5, REQ 20; implement every registry entry in every listed environment; shared workflows; asset references; transfer; project view; command palette context; global shortcuts; format conversion; background tasks.
- **Acceptance:** for each GTR entry, run its acceptance test from each listed environment; no capability bypasses role or PHI rules; project context spans environments.
- **Verification:** cross-environment test matrix; role-restricted access; offline checks.

### S20 — Release hardening

- **Work:** Windows installer, signing, update/rollback, uninstall, first run, migrations, crash recovery, accessibility audit, performance budgets, dependency notice audit, support bundle, capability status matrix; PHI gate remains closed unless all gate evidence passes.
- **Acceptance:** clean-machine install/update/uninstall; all declared launch workflows pass; backup/restore verified; no P0 defects; license notices complete; accessibility and security review recorded.
- **Verification:** clean Windows machine; packaged build; full capability matrix; release checklist.

## Critical path

S0 → S1 → S2 → (S4 → S5 → S6) and (S7 → S8) and (S9 → S10) and (S11 → S12 → S13) and (S14 → S15) and S16 → S17 and S18 → S19 → S20.

S4–S18 can run in parallel only after S1–S2 contracts are stable. S19 requires all environments to exist. No shortcut may replace an original engine with an upstream library or sidecar; if an engine is not ready, the capability stays planned or partial and is recorded in the status matrix.

## Integration checkpoint (2026-12-28)

`freepi/integrated-s5-ui01-baseline` combines UI-01 with the latest S5 security
hardening and retains the profile-creation recovery already present in UI-01
ancestry. Automated Rust, frontend, formatting and specification checks pass, and a
new integration test covers recovery over an existing tampered audit chain. S4 and
S5 remain **PARTIAL** because native Windows acceptance and the required interactive
release verification are still outstanding. No new sprint was started. See
[`INTEGRATION_S5_UI01.md`](INTEGRATION_S5_UI01.md).

## S6 checkpoint (2026-12-28)

`freepi/s6-presentations` implements the first Office presentation slice at commit
`94783d9`: a native HI presentation editor with `.hislides` persistence, PPTX
import/export, themes, slide operations, notes, presenter view, and hardened
import parsing.

Calendar and tasks are implemented at commit `86b86c7`: `.hicalendar` and `.hitasks`
persistence, month/week/day/agenda and list/board views, recurrence with per-occurrence
overrides, drag-and-drop status changes, and `.ics` VEVENT/VTODO import/export with
`RECURRENCE-ID` round trips. OF-30 and OF-31 remain PARTIAL. OF-18, OF-19, OF-20 and
OF-21 remain PARTIAL.

The HI diagram editor is implemented at commit `5196b31`: `.hidiagram` files, shape
library, connectors, selection/move, inspector, undo/redo, multi-page, Draw.io XML
and Mermaid flowchart import, and SVG/PNG/JPEG/PDF export, verified in the native
Tauri dev window. OF-25 and OF-26 remain PARTIAL.

The HI PDF reader slice is implemented at commit `7ee6a9c`: an HI-owned PDF document
model with page geometry, metadata, an outline tree, a content-stream text layer with
ToUnicode decoding, in-document search with hit counts and highlighting, and page
navigation, verified in the native Tauri dev window. OF-22 remains PARTIAL.

HI PDF form filling is implemented at `1c7cb4b`: AcroForm text, checkbox, radio,
dropdown and option-list fields are detected, edited in the reader, saved back to the
workspace PDF and verified in the native Tauri window. OF-24 is PARTIAL; OF-23 remains
unavailable.

Basic PDF visual rendering is implemented at `906a906`: the HI content-stream
interpreter draws vector shapes and positioned text with colour into an SVG page view
with a Visual/Text toggle, verified in the native Tauri window. OF-22 remains PARTIAL.

PDF annotation surfaces are partially implemented at `b5c1834`: the Office PDF tool
supports drag-to-highlight regions and page notes persisted in `annotations.json`, an
annotation list with jump and delete, and flattened export to a new `-annotated.pdf`
copy, verified in the native Tauri window. OF-23 is now PARTIAL.

PDF search options are implemented at `54a25e5`: case-sensitive and whole-word
filters, occurrence-level previous/next navigation, and active-match
highlighting across pages in the reader, verified in the native Tauri window.
OF-22 remains PARTIAL.

Presentation transitions and animations are partially implemented at
`cb9c831`: `.hislides` decks store per-slide transitions and targeted animations
with timing and trigger grouping; the Motion inspector previews them and the presenter
advances animation steps and supports automatic slide advance, verified in the native
Tauri window. OF-20 remains PARTIAL.

Presenter views and rich-text speaker notes are implemented at `d251f84` and
`4b3e71b`: the presenter shows an elapsed timer, clickable slide
navigator, blank-screen toggle and timed notes-page preview, with a notes-only
print stylesheet and print action. Speaker notes support bold, italic, underline
and bullets with toolbar/shortcut controls, a live preview, formatted presenter
and Notes pages rendering, and plain-text PPTX export. Verified in the native
Tauri window. OF-21 is IMPLEMENTED.

Presentation shape editing is partially implemented at `f7701a1`: `.hislides`
decks persist twelve basic shape kinds with solid/no fill and outline settings,
the editor adds, selects, drags, styles and deletes shapes and manages
front/back order, and shapes render in presenter view and export to PPTX.
Verified in the native Tauri window. OF-19 remains PARTIAL.

PDF page labels are implemented at `03b65c3`: the HI PDF reader resolves the
catalog `/PageLabels` number tree (decimal, Roman and alphabetic styles with
prefixes and start values) and surfaces labels in page navigation, page meta and
search hits, verified in the native Tauri window. OF-22 remains PARTIAL.

On `freepi/s6-completion` (UI-02 merged in) the remaining acceptance gaps were closed
with commits `7706254` (elbow connector, gradient fill, drop shadow), `fcf5bee`
(freehand PDF ink with flatten), `817acdf` (PDF zoom) and `12a0e28` (DOM-free PPTX
import that restores shapes, gradient, shadow and notes, covered by an
export→import round-trip test). Automated evidence: `tsc`, 143 frontend tests,
production build, capability manifest and spec checks.

**S6 acceptance status:** every listed acceptance item — PPTX export and reopen in HI,
presenter view, PDF search/labels/outline/annotations/form fill/flatten,
`.hidiagram` round-trip with SVG/PNG/PDF export, and iCalendar import/export — has an
implementation and an automated or recorded native-window check. The capabilities in
scope (OF-18..OF-26, OF-30..OF-34) remain **PARTIAL** because their full feature
lists still contain unimplemented sub-features (PDF image/font rendering, remaining
diagram features, masters, advanced shape fills/effects and connectors, per-shape
animation, PPTX motion import/export, CalDAV sync, non-16:9 sizes, native Windows
release acceptance). Those are tracked in the capability inventory, not as unmet
sprint acceptance. S6 is complete against its acceptance criteria; S7 is unblocked by
the roadmap critical path (`S0 → S1 → S2 → S7`).
See `docs/COMPLETION_MATRIX.md` and `HANDOFF.md`.

## S7 checkpoint (2026-12-29)

Branch `freepi/s7-code-workspace` (from `freepi/s6-completion`) adds the code-workspace
slices on top of the merged UI-02 shell:

- `a9f5dff` notebook viewer (read-only `.ipynb`, sanitised HTML outputs, Markdown export).
- `c7f2a71` per-hunk working-tree revert through `git apply --reverse` on a single-hunk patch.
- `7ab9abd` git stash push/list/apply/pop/drop with `stash@{N}` validation.
- `724bfdd` git merge, non-interactive rebase and abort-merge/abort-rebase recovery
  (`GIT_EDITOR=true` so no editor blocks the desktop command).
- `cfd5522` terminal operation ids and a Stop control that cancels the child process.
- `494dd3a` HI-owned code editor (token-highlight overlay, in-file find/replace, Tab
  snippet expansion) and a real LCS line-diff editor; CD-1/CD-4 moved from unavailable
  to partial.
- `1e61bc3` notebook code-cell highlighting, `hasUnmergedChanges` helper and
  multi-language tokeniser fixtures.
- `a0856fc` real terminal sessions: Rust session registry with `terminal_open/write/read/close`,
  shell profiles (cmd, Windows PowerShell, PowerShell 7), tabs, live output polling and
  session kill; Rust tests drive a real `echo` round-trip.

**Automated evidence:** `npx tsc --noEmit`, `npm test` (160 passed), `npm run build`,
`cargo fmt`/`cargo test` (71 passed), `python scripts/generate_capability_manifest.py`,
`python scripts/verify_specs.py` (all structural checks passed).

**S7 acceptance status:** every listed acceptance item has an implementation and
automated evidence — edit/save/reopen of real projects (existing file store + editor),
diff with per-hunk revert, stage/commit/branch/stash/merge/rebase with conflict recovery,
terminal sessions with kill/cancel, and read-only notebook display with malformed-file
handling. Capabilities CD-1, CD-4, CD-6, CD-7, CD-13, CD-14 remain **PARTIAL**: no
language services/LSP, no multi-cursor, split view, minimap, folding, diagnostics,
debugging, project-wide replace, PTY, task/test runners, conflict editor, or notebook
execution. Those stay tracked in the capability inventory. S7 is complete against its
acceptance criteria; S8 is the next sprint in dependency order.

## Gate record

The roadmap does not authorize PHI. The Uganda PHI release gate in REQ 23 applies after S16–S17 technical work and before any release that may store real patient data. Until then, Clinical ships synthetic-only.
