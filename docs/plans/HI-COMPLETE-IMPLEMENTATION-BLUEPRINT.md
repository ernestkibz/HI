# Human Intelligence (HI) — Complete Implementation Blueprint

**Document status:** Final planning revision — planning artifact only; no implementation was performed.
**Date:** 2026-12-30
**Audited baseline:** `main` at `79f823277ee8dc365f89e236df2a1ca7e8b54cee` (working copy: `C:\Users\earne\Downloads\HI`). The repository's history has been re-initialized during earlier pushes, so this plan re-baselines at that tree; record the tree hash when implementation starts.
**Product scope:** 11 specialist desktop apps (Hi Code, Hi Vector, Hi Raster, Hi Arch, Hi CAD, Hi Struct, Hi Render, Hi Writer, Hi Sheets, Hi Slides, Hi Clinical), one Command Overview Hub, and one universal AI system.
**Method:** read-only repository inspection on 2026-12-30; dependency and license facts checked through the GitHub API and project license files on the same date (see §F.7). The referenced "AI integration crash course" was not present in the conversation or repository at audit time; it must be reconciled into this plan if supplied. Reference applications are used only as behavioural/benchmark oracles and format references; no source is copied and no reference-app license is assumed to permit bundling.

## 0. Executive decisions

1. **Build on Electron**, with the existing React shell retained as the renderer. The decision is evidence-based in §F.1; the decisive factors are the existing TypeScript/Node stack, the size of the Node-native service surface the suite needs, deterministic Chromium rendering for professional canvas apps, and Electron's test tooling. Tauri remains the fallback if the shell's size/memory budgets fail and the Node sidecar approach proves unacceptable.
2. **No capability ships as a UI mock.** Every visible feature is either functional to the tolerance stated here, or explicitly marked *preview/specification only/not supported*. False-format exports (e.g., a STEP header labelled IFC) are release blockers.
3. **All 11 apps target professional-grade functionality.** "80% parity" is an internal interim gate (the **Professional Core Gate**, PCG), not the destination. General availability requires each app to pass its **Professional-Grade Gate** (PGG): the complete Professional Target Profile defined in §B, the benchmark suites in §G, the non-functional gates, and zero critical known gaps. Published compatibility limits are allowed; silent limitations are not.
4. **One shared document-and-command core** underpins every app: projects, save/open, autosave, crash recovery, undo/redo, change sets, tool execution, and tests use the same command path. AI never edits application state through a private back door.
5. **One universal AI system:** model/provider gateway, measured capability certification, a typed namespaced tool catalogue, shared operating instructions and workspace skill packs, a persistent agent harness, a review/acceptance pipeline, and governed autopilot. There are not 11 chatbots.
6. **Real domain engines, imported via licensed dependencies rather than invented.** The plan verifies license and maintenance facts for the main dependencies and records exclusions (§F.7). GPL/proprietary engines and datasets are not bundled into a proprietary core without a recorded license decision.
7. **Local-first by default, cloud optional.** Local model runtimes and user-supplied cloud models share one gateway; data-sensitivity policy determines egress; keys live in the OS keychain, never localStorage. No self-trained foundation model.
8. **No user-facing "Shared Infrastructure" workspace.** Shared services are internal packages/processes exposed only through task-relevant UI (AI dock, Settings, Projects, Jobs).
9. **The unit of delivery is a verified vertical slice.** For each app, build one real end-to-end authoring + save + reopen + export + AI change-set path before broadening feature count; then broaden to the Professional Target Profile.
10. **Roadmap:** foundations → AI platform + early vertical slice → Office wave → Design/Code wave → AEC wave → Clinical (compliance-gated) → agents/autopilot/memory/research/cross-app → **M7 Professional-Grade completion** → M8 GA hardening. Dependencies and gates are in §H.

### 0.1 Gate definitions used throughout

- **Professional Target Profile (PTP):** the required professional capability set for an app, grouped by authoring, verification, interoperability, performance, and professional workflow. It is normative; §B defines it per app.
- **Professional Core Gate (PCG) — interim ~80%:** ≥80% of the app's weighted PTP benchmark corpus passes at professional tolerance, all critical-safety criteria pass (data integrity, undo/recovery, no false-format exports, permission/approval rules), core native + primary interchange formats round-trip, and a real end-to-end workflow runs on real files. This is an internal engineering gate; it must not be marketed as professional parity.
- **Professional-Grade Gate (PGG):** all PTP benchmark tasks pass, or are covered by a specific, dated, user-visible limitation/waiver; every critical format passes its validator; non-functional gates pass; a signed professional use-case review passes; known critical defects are zero. Only PGG justifies "professional-grade".
- **Weighting:** benchmark tasks are weighted by usage frequency and professional consequence (e.g., a corrupt DOCX export or wrong structural design check outweighs a cosmetic feature). The authoritative corpus and weights are versioned per §G.

### 0.2 Truth and status vocabulary

Use these labels consistently in the UI, docs, pricing, and compatibility matrix:
- **Verified:** backed by passing automated tests and a passing benchmark run for the stated version.
- **Preview:** functional on a defined subset; limitations shown in-app; no compatibility claim.
- **Specification only:** interaction or visual concept; no backing capability. May exist only behind an explicit developer/demo flag, never as a normal workflow.
- **Not supported:** no capability; import/export must fail with an explanation, never emit a fake format.
- **Degraded/offline:** signed/known functional reduction (e.g., no network); shown in the status bar.

---

## A. Repository audit

### A.1 Verified snapshot

| Item | Evidence at audit date | Consequence |
|---|---|---|
| Application shape | React 19 + TypeScript 7 + Vite 8 + Tailwind v4 single-page app; no Electron/Tauri, no backend entry point | Entire desktop/service layer must be built |
| UI | 11 workspace TSX components, ~11.6k lines total (Code 1,855; Writer 1,791; Clinical 1,387; Sheets 1,270; Arch 940; CAD 934; Slides 932; Vector 723; Struct 632; Render 592; Raster 580), plus a 714-line `MedicalArchivesPanel.tsx`; rich visual shell | Strong UX seed; almost all content state is in-memory |
| Shell | `src/App.tsx` (633 lines): left rail, top nav, Cmd/Ctrl+K quick open, dark-shell toggle, AI panel, HUD; switching app unmounts the current workspace | Workspace edits are lost on app switch; no multi-window, router or session restore |
| Types | 12 `AppModuleId`s (`overview` + 11 apps); `APP_MODULES` includes aspirational extensions (e.g., `.dwg`, `.msd`, `.blend`, `.ehr`, `.pln`) | Labels are not capabilities; replace with a tested capability register |
| AI | `AiWorkspaceProvider`; per-app in-memory threads; static `WORKSPACE_PROPOSALS`; 5 provider modes; minimal system prompt; real POST only for non-`backend-proxy` http endpoints; `backend-proxy` path not implemented and guarded off | No tools, agents, memory, retrieval, streaming, vision, or model management. Accept/reject only changes a localStorage status and never touches documents |
| AI privacy vocabulary | Settings include `shareSelection`, `shareActiveLayer`, `shareFileMetadata`, `shareSensitiveRecords=false`; keys are referenced only as env slot names, not stored client-side | Preserve the privacy intent and key-handling principle; implement actual enforcement |
| Persistence | localStorage only: 3 AI/AI-ghost keys, 5 clinical keys, 1 pinned-apps key; no document/project storage; no autosave or recovery | Must be replaced by projects/files/journal; migrate legacy data as settings/demo data only |
| Unit tests | 7 `node:test` files, 32 tests (AI helpers, CAD parser, dynamic sketch, overview helpers, spreadsheet engine, structural math, syntax highlight); **no `test` script in `package.json` and no CI workflow**; no component/E2E/AI tests | Test baseline is smaller than "32/32" suggests; wire it into CI and expand |
| Build/tooling | `dev` = `vite --port=3000 --host=0.0.0.0`; `build` = `vite build`; `lint` = `tsc --noEmit`; `tsconfig` strict not enabled; JSX TS/TSX; bun lockfile present; `vite.config.ts` copies `src/assets` in build | Needs workspace tooling, strict settings, CI, packaging, test script |
| Dependencies | Dependencies: `@google/genai`, `@tailwindcss/vite`, `@vitejs/plugin-react`, `lucide-react`, `react`, `react-dom`, `vite`, `express`, `dotenv`; `@google/genai`, `express`, `dotenv` are never imported; no server file | Remove unused deps or wire them deliberately; do not count them as backend capability |
| Repo hygiene | No root `README` or `LICENSE` file was present; `HUMAN_INTELLIGENCE_UI_SPEC.md` is the only product spec; `.gitignore` excludes node_modules/build/dist/coverage/env; bun lockfile; `public/assets` contains AI Studio reference markdown | Choose and add a license before distributing dependencies; add README/architecture docs; treat AI Studio assets as reference material subject to their own terms |
| Reference content | 159-system software directory; coverage matrix reports 103 implemented-UI, 45 mode-shell, 11 planned-backend | This is a UI-presence checklist, not a functionality audit; replace in-product with a test-backed capability register |
| Source-of-truth claim | `HUMAN_INTELLIGENCE_UI_SPEC.md` labels many workbenches illustrative/simulated and says there is no backend persistence or live integration | Confirms the gap between UI ambition and delivered capability |

### A.2 Classification of current capability

**Functional (real, though narrow):** spreadsheet formula parser/evaluator with a limited function set; CAD command parser (19 commands) over an in-memory drawing; steel section data and a few EC3-style helpers; vector Bezier node dragging/snapping with layers and artboards; Writer block editing and undo/redo; HEART and CKD-EPI arithmetic; OBJ text export from the render scene; clinical localStorage persistence; AI HTTP POST for explicitly configured non-proxy providers (no streaming, no tools).

**Partial / simulated / UI-only:** static per-workspace AI proposals (not AI-generated, not applied); Code terminal, debugger, Git history, extensions, API/SQL/containers; Slides presenter timer and comment panels without persistent decks; Sheets pivot/finance/BOQ tabs over demo data; Render render queue progress; Arch views/schedules/coordination/takeoff/IFC stub; Struct analysis/design panes and the "simulated" disclaimer; Raster slider edits to a static hero image and metadata-only layers; Clinical DICOM/PACS controls over an image, mock research notes and PACS controls; Writer OCR/redaction/e-sign/mail panels; Overview "recent files" and pinned data tied to a mock list.

**Notable false-format exports (verified):** `.ifc` is a STEP header/comment stub only; Writer emits `.docx-spec.xml` and a `_PDFA.txt` "PDF/A" preflight; Slides emits `.pptx-spec.json`; Raster emits `.psd-manifest.json`; Struct's `.msd` and Clinical's `.ehr` are app-defined; `.dwg`, `.blend`, `.pln` appear as extensions/labels without writers. Genuine exports: SVG and JSON (Vector), CSV/workbook JSON (Sheets), textual file/patch/ZIP (Code), DXF (CAD), OBJ (Render), HTML/MD (Writer), FHIR JSON/SOAP text/evidence CSV (Clinical). Every non-genuine export must be removed, disabled with an explicit reason, or replaced by a real library before any professional claim.

**Completely missing:** real open/save, projects, recent files, per-document undo outside Writer, import of incumbent formats, autosave/recovery, cross-app artifacts, keyboard shortcut system, context menus, drag-and-drop, error/loading/empty states, a11y markup, model runtime integration, embeddings/retrieval, agents/tasks/approvals, memory, web research/citations, permission enforcement, audit, keychain secrets, and desktop packaging.

### A.3 Strengths to preserve

- Coherent design language, shell information architecture, Overview/quick-open, AI dock placement, and workspace layouts. These are valuable UX assets; keep them and add professional panels around them.
- Real seeds worth evolving rather than replacing: `spreadsheetEngine.ts` (the strongest engine seed), `cadParser.ts` (promote to the command system), `structuralMath.ts` (grow into a solver + design-code layer), `dynamicSketchEngine.ts`, `syntaxHighlight.ts`, and the Writer block/undo pattern.
- The AI privacy vocabulary (`shareSensitiveRecords=false` by default), selection/layer/file context flags, proposal review affordance, and the rule that API keys are not stored in the browser.
- The existing unit tests and pure utility layout; these enable headless testing once wired to a test runner and CI.
- The visual richness of the electronics/architectural/clinical mock workflows as a **requirements catalogue** for screens and states.

### A.4 Critical weaknesses (root causes)

1. **No document model, storage, or recovery.** State lives in `useState`; app switches destroy it. No feature can be made trustworthy, testable, or agent-operable until this is fixed.
2. **No command layer.** UI handlers mutate component state directly, so undo, proposals, tools, automation, and tests cannot share one path.
3. **Fake format claims.** IFC/DOCX/PPTX/PSD/PDF-A labels on non-conforming files would destroy professional credibility; this is the first correctness issue users can encounter.
4. **AI is a single detached chat.** No tools, schema validation, capability profiles, state, verification, memory, or model lifecycle.
5. **No desktop/runtime layer.** No filesystem, processes, PTY/LSP/git, local runtimes, GPU/solver orchestration, menus, updates, signing, or crash recovery.
6. **Specification and test drift.** Marketing-style "implemented" counts and "32/32 tests" exist without a test script, CI, or capability-backed results.
7. **No professional domain engines.** The workspace UIs are demonstrations; real geometry, layout, analysis, imaging, and format engines are absent.

### A.5 What this audit changes in the plan

- The plan starts with a shared foundation and a single verified vertical slice, not with adding more screens.
- "Implemented" statuses will be generated from tests and benchmarks, not maintained by hand as feature presence.
- Every workspace's existing labels/extensions are treated as unverified until captured in the target profile and benchmark suite (§B, §G).
- Reference-app feature lists are evidence of professional expectations, not proof that HI has them.

---

## B. Workspace requirements — Professional Target Profiles

### B.1 How to read the profiles

Each app section states: (1) verified current state; (2) the final **Professional Target Profile**; (3) the interim **Professional Core (PCG)** scope; (4) engine/interchange/constraint notes. The PTP is the contract for the PGG. It describes *capabilities at professional tolerance*, not imitation of a specific product's UI. Features explicitly named as out of scope are honest boundaries and must appear in the app's limitations; they are not silently omitted.

Shared non-negotiables for **all 11 apps** (they are part of every PTP unless explicitly excepted):
- Real documents with versioned schemas, atomic save, autosave, crash recovery, and full undo/redo of user and AI changes.
- Native file **and** at least one professional interchange format with verified round-trip; truthful import reports and unsupported-feature warnings.
- A complete authoring loop with selection, inspection, editing, precise numeric input, keyboard access, context menus, and duplicate/delete/copy/paste.
- Search/find, templates/start points, recent/autosave/recovery, print/export where meaningful, and a settings surface for units/locale/standards.
- Professional performance and scale targets measured on a defined hardware matrix; accessibility WCAG 2.2 AA for operable UI; offline-first operation with clear degradation.
- Machine-usable command/tool coverage of the primary authoring operations so the AI system can operate the app through the same commands as the UI.
- Provenance for imports, exports, AI/agent changes, and linked artifacts; no silent conversion loss.

### B.2 Hi Code — professional target: integrated development environment

**Current:** textarea overlaying syntax-highlighted `<pre>`, in-memory VFS seed, simulated terminal/Git/debug/API/SQL/test/container panels; 1,855 lines and ~61 state hooks. No real filesystem, process, LSP, debugger, or Git.

**Professional Target Profile (final):**
- *Workspace and files:* multi-root folders, real filesystem with watchers and atomic writes, file tree operations, search/replace across files with include/exclude globs, unsaved-change handling, encoding/EOL detection, large-file limits with clear messaging, local history/recovery, multi-window support.
- *Editing:* professional editor (Monaco), multi-cursor, column selection, folding, minimap optional, snippets, brackets, formatting, inline rename/refactors via language providers, keybinding customization, Vim/Emacs key modes only via verified extensions, command palette, breadcrumbs, split editors, compare view.
- *Language intelligence:* LSP client lifecycle; completion, diagnostics, hover, go-to-definition/references/symbols, rename, formatting, code actions; per-language server configuration. Ship or fetch first-party language packs (TypeScript/JavaScript, Python, JSON, Markdown, etc., each license-verified).
- *Execution and debugging:* integrated PTY terminal (multiple shells/cwd, terminal profiles), task runner, debugger via DAP with breakpoints/stepping/variables/watch/call stack, test explorer with real runners, build/lint integration, port/process visibility, configurable approval policy for commands.
- *Version control:* real Git via system Git or an embedded library: status, staging (line/hunk), commit, amend, branches, checkout, stash, merge/rebase with conflict resolution and safety checks, log/diff/blame, remote fetch/pull/push with credential prompts; no silent destructive operations.
- *Extensibility:* documented extension API for languages, debuggers, tasks, themes, and commands, with install/update/disable and permission declarations; a signed/verified first-party language pack set. Full VS Code Marketplace compatibility is **not** part of the target (proprietary marketplace terms and API surface make it a separate program); an Open VSX-compatible extension host may be evaluated only after the PGG and only with legal/licensing review.
- *Interoperability:* real folders, `.code-workspace`, `tasks.json`, `launch.json`, `.editorconfig`, Git repositories; VS Code settings import can be supported as a one-way convenience.
- *Quality:* deterministic save/recovery, crash-safe editor state, process sandboxing/approval policy, secret redaction in logs, accessible UI, extension host isolation.

**Professional Core (interim, PCG):** real folders, Monaco editing, LSP for the first language set, PTY terminal, task/test runner, Git basics, command palette, problems/output panels, settings, crash-safe save. Defer: debugger breadth, advanced Git conflict flows, extension API breadth, large-monorepo indexing scale.
**Engine/interchange notes:** Monaco (MIT); LSP/DAP servers run as supervised child processes; `node-pty`; Git CLI/system or library; chokidar or equivalent watchers; tree-sitter for search/indexing if needed. Central agent policy must classify `terminal.run` as an external/destructive-capable tool (see §D.4).

### B.3 Hi Vector — professional target: 2D vector design and illustration

**Current:** SVG scene with draggable Bezier nodes, layer rows (visibility/lock/opacity), artboards, basic text controls, align, boolean toggle only, SVG/JSON download; no general object tree, path creation suite, or document persistence.

**Professional Target Profile (final):**
- *Document:* multi-artboard document, object tree with groups/compounds/clipping groups, layers/sublayers, z-order, selection/marquee, snapping to pixel/grid/guides/objects, rulers/guides/grids, smart guides, copy/paste/duplicate across documents, history.
- *Geometry:* pen tool for open/closed Bezier paths with handle control, join/split, reverse, simplify, smooth/corner conversion; shapes (rect, ellipse, polygon, star, line) with live parameters; node editing for any path; boolean union/subtract/intersect/exclude; compound paths; offset path; outline stroke; pathfinder-style operations; transform (scale/rotate/skew/shear, pivot, numeric panel); align/distribute; stroke editing (caps/joins/dashes/arrows, variable-width strokes optional).
- *Appearance:* fills (solid/linear/radial/pattern), opacity, blend modes, strokes, gradients/multi-stop editor, effects (blur, shadow, glow) where output formats support them, appearance panel, style definitions; clipping/masks; text as type with live text and outlined type, OpenType features, font fallback, text on path.
- *Color and output:* color management with sRGB and CMYK workflows, ICC profiles, spot colors (final profile), overprint/preflight (final), PDF/X export, PDF with vectors preserved, SVG export with a documented feature/subset mapping report, PNG/JPEG export with resolution/background options, bleed/marks/crop marks, print export.
- *Assets:* symbols/components with instances, reusable styles/swatches, brushes beyond basic strokes in the final profile, asset library, template files.
- *Interoperability:* SVG 1.1/2.0 subset import/export with fidelity report, PDF import (vector where supported; documented raster fallback), image import; proprietary AI/EPS formats are not supported unless a licensed converter is added and disclosed.
- *Quality:* no silent degradation on round-trip; object-level undo; snap/precision numeric entry; large-document performance.

**Professional Core (interim, PCG):** general path/shape/text scene graph, layers/groups, boolean/offset/outline, gradients/strokes, source SVG import, PDF/SVG export, artboards, undo/persistence, solid color + basic ICC. Defer: prepress/spot colors, pattern brushes, full PDF import fidelity, advanced effects, symbols and asset library, all type features.
**Engine/interchange notes:** own scene-graph core; `paper.js` (MIT, active; verified) or own Bezier math plus `polygon-clipping` (MIT) for booleans; `fontkit`/`opentype.js` (MIT) for font inspection/outlining; `pdf-lib` (MIT) for PDF writing and PDF.js (Apache-2.0) for reading/rendering; ICC via a verified littleCMS build. `ag-psd`/raster work is out of scope here.

### B.4 Hi Raster — professional target: layered raster imaging

**Current:** one canvas displaying a static image; hue/blur/straighten sliders; layer rows with blend-mode/opacity metadata; a few export buttons; no brush, selection, mask, composite pipeline, history, or real document I/O.

**Professional Target Profile (final):**
- *Document and color:* layered documents, groups, masks (pixel/vector, clipping), adjustment layers, smart objects (PSD-relevant where supported), 8/16-bit depths, RGB/CMYK/Lab, ICC profile handling, color picker/channels, soft proofing, dithering/gamut warnings; history/undo/redo.
- *Tools:* brush engine (size/hardness/flow/opacity/spacing/roundness, pressure/tablet input where available), eraser, clone stamp, healing/retouch, blur/sharpen/smudge, dodge/burn, gradient, text layers, shape layers, fill, eyedropper, transform (move/rotate/scale/skew/perspective/warp), crop/resize canvas/image, rotate/flip, liquify (final profile).
- *Selections:* rectangle/ellipse/lasso/polygonal lasso/magic wand, add/subtract/intersect, feather, antialias, grow/shrink, refine edge (quality target), save/load selection, masks from selection.
- *Adjustments/filters:* levels/curves/brightness-contrast/hue-saturation/vibrance/color balance/exposure, channel operations, blur/sharpen/noise, custom filter preview; non-destructive adjustment layers; batch/actions optional.
- *Layers/compositing:* blend modes (standard set), opacity/fill, lock/visibility, layer styles where export supports them, smart filters as feasible; high-performance zoom/pan with tiled rendering.
- *Interoperability:* native `.hiraster` (assets embedded or referenced), PSD import/export with a verified feature matrix (layers, masks, blend modes, adjustments; unsupported constructs reported), PNG/JPEG/WebP/TIFF (16-bit where supported), OpenRaster import/export as an open fallback; optional RAW decode via a separately license-verified module. Photoshop-exclusive constructs absent from PSD cannot be promised.
- *Quality:* color accuracy, precision of filters vs reference, large-image responsiveness, crash recovery with work loss bounded, deterministic export.

**Professional Core (interim, PCG):** pixel layer compositing, brush/eraser, core selections, masks, common adjustments/filters, RGB 8-bit, PSD + PNG/JPEG, history/persistence, ICC-aware RGB. Defer: 16-bit/CMYK/Lab workflow, smart objects, advanced retouch/liquify, TIFF 16-bit, RAW, pattern/brush libraries.
**Engine/interchange notes:** WebGL2/WebGPU tile compositor with worker pipeline; `ag-psd` (MIT) for PSD/PSB feature subset; verified PNG/JPEG/WebP/TIFF decoders; littleCMS for ICC. Avoid embedding GPL image editors.

### B.5 Hi Arch — professional target: BIM authoring and documentation

**Current:** hardcoded element arrays in plan/elevation/schedule/keynote views; issue/RFI-like UI, phasing, takeoff, IFC stub, Gantt-like panels; 940 lines; no parametric model, real geometry, schedules bound to objects, IFC import/export, or persistence.

**Professional Target Profile (final):**
- *Model authoring:* projects/sites/buildings, levels/stories, grids, walls (with joins/layers/offset), slabs, roofs, ceilings, columns/beams, doors/windows with hosted openings, stairs/railings, curtain walls, rooms/spaces with boundaries, families/types and parameters, materials/classification/property sets, phases and design options (final), model validation/clashes (basic rules, final).
- *Views and documentation:* plan/section/elevation/3D views generated from the model, callouts, dimensions, annotations, text, tags, schedules/quantities computed from the model, sheets/titleblocks, revisions, sheet set PDF output, DWG/DXF export; view templates.
- *Interoperability:* IFC 2x3/4/4.3 import and export validated by an IFC toolkit/schema validator (round-trip geometry, property sets, quantities; documented mapping), IDS checking, BCF issue exchange, DXF/glTF export, PDF/SVG sheets, classification systems and schedules CSV/XLSX. Quantity takeoff must trace to model elements.
- *Coordination:* issues/markups/BCF, revision tracking, view/sheet history, collision detection reports; multi-user cloud collaboration is **not** in the initial target (documented).
- *Analysis links:* export analytical models to Hi Struct; export scenes/glTF to Hi Render; share walls/rooms/geometry with Hi CAD. No native structural design or MEP design; MEP/plant authoring is out of scope (IFC references and basic imported MEP may be viewed).
- *Quality:* large-model performance, deterministic regeneration, no lost property data on IFC round-trip, undoable parametric edits with dependency updates.

**Professional Core (interim, PCG):** parametric walls/openings/slabs/columns/levels/grids/rooms, plan + 3D views, schedule/quantity engine, IFC4 import/export with validation, BCF basic issues, persistence/undo, PDF sheets. Defer: full family/type system, curtain walls/stairs/railings, sections/elevations documentation set, IDS, phasing/design options, clash detection, large-scale performance.
**Engine/interchange notes:** own IFC-aligned parametric core; `web-ifc` (MPL-2.0; verified) for IFC read/write with a conformance suite; `three.js` (MIT) for 3D; `earcut`/clipper for 2D/3D triangulation; own schedule engine; BCF as zipped XML; PDF flows through the shared report/Writer pipeline. Validate `web-ifc` coverage before promising IFC4.3 breadth.

### B.6 Hi CAD — professional target: drafting and 3D solid modelling

**Current:** 19-command text CLI over a geometry list, SVG drawing view, DXF export, blocks/datum/GIS-style tabs, takeoff; no real precision canvas, editing constraints, layouts, or 3D kernel.

**Professional Target Profile (final):**
- *2D drafting:* line/polyline/spline/arc/circle/ellipse/hatch/gradient, all common edit commands (move/copy/rotate/scale/mirror/stretch/trim/extend/fillet/chamfer/offset/array/join/explode), grips, object snaps (endpoint/midpoint/center/intersection/perpendicular/tangent/nearest/apparent), object tracking, polar/ortho, dynamic numeric input, constraints (geometric/dimensional), blocks with attributes, external references (XREF) with path management, layers/linetypes/lineweights, text/mtext/table, associative dimensions and dimension styles, groups, annotation scaling.
- *Layouts and output:* model/paper space, viewports, title blocks, plot styles, page setup, plot/PDF, DXF round-trip, optional DWG via a licensed converter; PDF/SVG export; drawing recovery, audit, cleanup tools.
- *3D (final profile):* solid primitives, extrude/revolve/sweep, Boolean solids, fillet/chamfer, mass properties, sections, basic 3D-to-2D drawings; STEP/IGES/glTF import/export where the kernel supports it. 3D surface/freeform NURBS can be limited and must be disclosed; large-assembly assembly management is out unless added by a licensed kernel.
- *Automation:* a documented JavaScript/TypeScript command API and scripting console; AutoLISP/VBA compatibility is **not** a target and must be stated.
- *Interoperability:* DXF (define supported versions and entity matrix), DWG only under a recorded ODA/commercial license decision, PDF/SVG, IFC read for architectural reference, glTF/STEP for 3D if enabled.
- *Quality:* precision (documented tolerance/units), undo, associative updates on edit, 100k-entity interaction, plot fidelity, no silent layer/style loss.

**Professional Core (interim, PCG):** robust 2D kernel, precision input/snaps, full 2D command set, blocks/layers/dimensions, DXF import/export round-trip, paper-space/PDF plotting, undo/persistence; 100k-entity performance. Defer: constraints, XREFs, full 3D solids, DWG, STEP/IGES, advanced plotting/plot styles.
**Engine/interchange notes:** own 2D geometry kernel + `clipper2` for polygon ops; `dxf-parser` (MIT) + own or verified MIT DXF writer (e.g., `@tarikjabiri/dxf`/`js-dxf` MIT); `opencascade.js` (LGPL-2.1) only if 3D solids are included, with LGPL notices and relinking obligations reviewed; `pdf-lib`/PDF.js for output/read. DWG default is **not supported**; decide ODA licensing before advertising it.

### B.7 Hi Struct — professional target: structural analysis and design

**Current:** steel section table, a few EC3-style helpers, frame/modal/spectrum/concrete panels with a "simulated preview" disclaimer, CSV report; no solver, load combinations, result verification, or code-complete design.

**Professional Target Profile (final):**
- *Modelling:* 3D frames (nodes/members/releases/offsets/rigid links, supports, spring supports), plates/shells (final), load cases and combinations, load patterns (point/distributed/area/temperature), load generators where verified, material/section libraries, units/code settings, model checks, import from IFC/CAD, export of the analytical model; parametric geometry.
- *Analysis:* linear static, modal/eigenvalue, buckling, P-Delta/second-order, response-spectrum seismic, linear plate/shell; nonlinear static (plastic hinge/pushover) and time history are part of the final profile, sequenced after the linear core; convergence diagnostics and error reporting (never a silent "done").
- *Design:* region-specific design-code plugins (planning default Eurocode: EC2/EC3/EC5/EC8; AISC/ACI and other regions as separately certified plugins), member checks, connection checks (final), deflection/stability, reinforcement/timber/steel detailing outputs, design reports with code references and version/date; code results must be traceable to equations and inputs.
- *Verification:* built-in benchmark library (NAFEMS, textbook and published worked examples), hand-calc comparisons, unit tests, regression against stored reference results, and a "calculation provenance" record for every report.
- *Interoperability:* IFC structural import (readiness depends on `web-ifc` coverage and is validated), SAF (Structural Analysis Format) import/export if the open specification is confirmed, DXF, CSV/XLSX, HTML/PDF reports via Writer; model exchange with Arch/CAD/Render.
- *Professional quality:* deterministic solver output, solver tolerance controls, performance for large models, transparent assumptions, warnings for unstable mechanisms/ill-conditioned systems, no hidden defaults.

**Professional Core (interim, PCG):** 3D linear static frame analysis, load cases/combinations, modal and response spectrum, steel member checks for the first code (EC3 or AISC; region decision), section/material libraries, robust validation, report generation, IFC/DXF input, persistence/undo. Defer: shells/plates, concrete/timber full design, connections, P-Delta/buckling, nonlinear pushover/time history, additional codes, large-scale solver performance.
**Engine/interchange notes:** sparse matrix linear algebra (`ml-matrix` MIT; evaluate a sparse solver if scale requires it), own element library and design-check modules; optional cross-check against an external solver in CI only (Code_Aster/CalculiX are GPL and must not be embedded or assumed; OpenSees is a candidate reference but verify license/embedding before use). Do not ship a solver until the benchmark suite in §G passes.

### B.8 Hi Render — professional target: architectural visualization and rendering

**Current:** canvas software projection with orbit, object list, color/roughness/metallic sliders, focal length, simulated queue, OBJ export; no scene graph with real meshes, materials, lights, textures, importers, or path tracing.

**Professional Target Profile (final):**
- *Scene:* import glTF/GLB and OBJ (FBX optional only through a license-verified route or documented external conversion), scene outliner with hierarchy/instances, transforms, cameras (perspective/orthographic, focal length, shift, DOF, clipping), lights (point/spot/directional/area, IES profiles where verified), sun/sky + HDRI environment, materials (PBR metallic-roughness, clearcoat/transmission/emission/displacement subset with documented support), texture library, asset library, measurement, model inspection, scene recovery.
- *Rendering:* real-time PBR preview (tone-mapped, GI approximation) and progressive path tracing with global illumination, multiple bounces, DOF, denoising, adaptive sampling, render region, tiled output; final profile adds camera animation/keyframes, motion blur, batch/sequence rendering, color management (ACES/OCIO-style pipeline), PNG/JPG/EXR output with bit-depth/alpha; post/tonemap controls.
- *Workflow:* render queue with persistence, pause/resume/cancel, resource reporting (GPU/CPU), job recovery, preview/final presets, scene templates, model/material libraries; optional external engine packs only under verified licenses and explicit user consent.
- *Interoperability:* glTF/GLB and OBJ round-trip (documented), HDRI/EXR, image textures; import of Arch/CAD geometry via glTF/IFC-derived meshes; no claim of Blender `.blend` support unless implemented by a licensed path.
- *Quality:* physically plausible response against reference PBR scenes, consistent color, no fake progress, deterministic seeds/records, hardware-aware defaults with graceful CPU fallback.

**Professional Core (interim, PCG):** three.js real-time PBR viewer, glTF/OBJ import, material/light/camera editing, HDRI/env lighting, path-traced final still, render queue with persistence, PNG/EXR output basics. Defer: animation/sequence, motion blur, advanced materials/volumes, EXR/ACES depth, external engine packs, batch farm behavior.
**Engine/interchange notes:** `three.js` (MIT, active), `three-gpu-pathtracer` (MIT) or own WebGPU/WebGL path tracer, glTF transforms, OpenImageDenoise (Apache-2.0; verify prebuilt licensing/WASM availability) for denoise, EXR writer (verify license). Cycles/Blender not bundled by default (GPL considerations; external user-installed pack only with review).

### B.9 Hi Writer — professional target: structured word processing

**Current:** block editor with real edits and two undo stacks, pages, data downloads (HTML/Markdown/spec XML), ghost text, mock OCR/PDF/e-sign/mail panels; no actual DOCX/PDF, tables, headers, comments, or pagination.

**Professional Target Profile (final):**
- *Document structure:* paragraphs, character/paragraph styles, themes, page setup (size/margins/orientation), sections, headers/footers, columns, page/section breaks, TOC, fields/cross-references, bookmarks, hyperlinks, footnotes/endnotes, captions, tables (merges/borders/styles), images/shapes with wrapping, lists/multilevel lists, text boxes as supported, document properties.
- *Editing/review:* find/replace with formats, spellcheck with licensed dictionaries, thesaurus optional, autocorrect, comments, track changes/accept-reject, compare/merge documents, review workflow; citations/bibliography via a CSL engine or BibTeX subset, reference management (final); templates, styles gallery, navigation pane.
- *Output/round-trip:* DOCX import/export with a certified fidelity set (styles, tables, images, headers/footers, comments, tracked changes; unsupported constructs reported), PDF export with pagination/fonts/links, PDF/A and tagged-PDF accessibility in the final profile, HTML/Markdown export with feature warnings, print preview/print. ODT/RTF via a user-installed LibreOffice converter only (not bundled).
- *Scale and reliability:* long documents (hundreds of pages) with stable pagination, incremental layout, autosave/recovery, undo, no silent content loss.
- *Non-goals to state:* full Word field/macro fidelity, DOCM/VBA execution, exact page-layout parity with Word on every feature; macOS/Windows font substitution handled with warnings.

**Professional Core (interim, PCG):** rich block editor (styles/headings/lists), tables, images, headers/footers, page setup, DOCX and PDF export, DOCX import (baseline), spellcheck, comments basics, autosave/undo, long-document performance. Defer: track changes, citations, TOC/fields, footnotes, sections/columns, PDF/A/tagged PDF, advanced review, full import fidelity.
**Engine/interchange notes:** `Tiptap` or `Lexical` (both MIT and actively maintained as of 2026-12-30; avoid ProseMirror, whose GitHub repositories were verified archived 2026-04-01); OOXML using `docx` (MIT) plus custom OOXML for unsupported features, `mammoth` (BSD-2-Clause) for DOCX-to-HTML baseline; `pdf-lib` (MIT) for PDF; pagination via a custom layout engine and/or `paged.js` (MIT) for print/PDF preview; `nspell` (MIT) + license-reviewed dictionaries for spelling. LibreOffice is GPL-3.0 (verified) and must not be bundled in a proprietary build without a legal decision; use it only as an optional user-installed converter or for test oracles.

### B.10 Hi Sheets — professional target: spreadsheet calculation

**Current:** real but limited formula parser/evaluator, editable multi-sheet grid, CSV/workbook JSON download, demo pivot/finance/BOQ tabs; 1,270 lines; no XLSX, charts engine, pivot engine, or dependency recalculation.

**Professional Target Profile (final):**
- *Calculation:* large function library with Excel-compatible semantics (target ≥400 verified functions, covering the corpus in §G; define the list in a versioned conformance file), operators/precedence/error values, ranges/names, relative/absolute references, array/legacy arrays and documented dynamic-array coverage, date/time serials and locale rules, circular references/iterative calculation, dependency graph with incremental recalculation, calculation modes, volatile functions policy.
- *Workbook:* multiple sheets, named ranges, tables, structured references, sorting/filtering, freeze/split panes, data validation, conditional formatting, number/date/currency formats, styles/themes, comments/notes, sheet protection, find/replace, row/column operations, charts (with editable data bindings), pivot tables, sparklines optional, print/page setup/PDF, workbook properties.
- *Interoperability:* XLSX import/export preserving formulas, styles, merges, widths/heights, charts/pivots where supported, with unsupported-feature reporting; CSV/TSV (encoding/delimiter options); PDF/HTML; ODS only via user-installed LibreOffice; XLSM/VBA and external data connections are not supported and must be stated.
- *Scale:* 1M+ cell workbooks with virtualized rendering; incremental recalc budgets; import/export large-file streaming; memory management.
- *Automation:* typed command/API layer covering cells/ranges/formulas/charts/pivots so AI tools are exact and reviewable (no simulated typing).

**Professional Core (interim, PCG):** robust formula engine (initial verified function set, incremental recalc), formatting basics, tables/filters/validation, XLSX import/export, charts, freeze/find, large-grid performance, persistence/undo. Defer: full function corpus, pivots, conditional formats breadth, protection, charts/pivot round-trip depth, print/PDF polish, array/dynamic arrays.
**Engine/interchange notes:** extend the existing `spreadsheetEngine` AST/evaluator as the core (document its semantics); use `formulajs` (MIT per package/license verification) only for individually tested functions; implement a dependency graph and structured reference layer; `exceljs` (MIT) for XLSX (verify feature gaps over time); Chart.js (MIT) for charts; own pivot engine. **HyperFormula is proprietary in the current repository license (verified 2026-12-30) — it may be used only after a commercial license is obtained, not as a default dependency.**

### B.11 Hi Slides — professional target: presentation authoring

**Current:** in-memory slide array, theme palette, text/bullet edit, comments, presenter timer with next-slide preview, animation metadata pane, HTML and `.pptx-spec.json` downloads; no shapes, masters, images, charts, real PPTX, or full-screen presentation.

**Professional Target Profile (final):**
- *Authoring:* slides/sections, title/content and blank layouts, slide masters/placeholders, themes/fonts/colors, shapes with text, images, tables, charts (linked data), diagrams/SmartArt-like basic groups, icons, alignment/distribution/snapping, guides, z-order, text formatting/auto-fit, notes.
- *Presentation/review:* slide sorter, full-screen presenter with speaker notes/timer, comments, handouts, print/PDF; animations/transitions with a defined supported set; accessibility reading order/alt text (final); hyperlinks.
- *Interoperability:* PPTX import/export with a certified fixture set (masters/layouts, shapes, text, images, tables, charts, notes, transitions/animations subset), with fidelity reports; PDF/PNG-per-slide export; ODP via optional external converter; embedded fonts only where licensing permits, otherwise font substitution warnings.
- *Quality:* large decks, recovery, undo, no silent layout breakage; exact positioning/units; media (video/audio) only if codec/licensing and playback are verified and declared.

**Professional Core (interim, PCG):** slide editor with shapes/text/images/tables/charts, layouts basics, notes, sorter, presenter, PPTX and PDF export, PPTX baseline import, undo/persistence. Defer: full masters, animations/transitions, advanced charts/diagrams, review comments, handouts, accessibility, media, import fidelity.
**Engine/interchange notes:** own deck model; `PptxGenJS` (MIT) for PPTX generation plus custom OOXML for gaps; `docx`/shared text layout for notes? no; text layout via the shared text/layout package; charts reuse Sheets chart specifications or Chart.js rendering where appropriate; import via a custom OOXML reader or optional user-installed LibreOffice; PDF via shared export pipeline.

### B.12 Hi Clinical — professional target: clinical documentation and evidence workstation

**Current:** mock patients, localStorage orders/notes/vitals, HEART/CKD-EPI calculations, SOAP drafting, mock DICOM/PACS over an image, local research notes and MeSH demo, archives panel; no FHIR, DICOM parsing, network research, audit, encryption, or real chart.

**Scope decision (must be confirmed before real patient data):** the target is a **clinical documentation and evidence workstation with optional standards-based EHR connectivity**, not a certified enterprise EHR. CPOE, e-prescribing, billing, and autonomous clinical decision support are out of scope unless a separate regulatory program is funded and approved. Any existing "order" UI must be explicitly labelled as a draft/proposal until that program exists; proposals become actions only in a certified integration.
**Professional Target Profile (final):**
- *Chart and documentation:* patient list and chart (demographics, encounters, problem list, medications with reconciliation, allergies, immunizations, labs/vitals with trends, imaging), notes/templates, SOAP/progress/consult notes, signatures, addenda, corrections (with audit), care-team notes, patient education handouts; structured data entry with controlled fields.
- *Interoperability:* FHIR R4 import/export for supported resources validated by the official validator (or a verified equivalent), SMART on FHIR launch/OAuth where authorized, C-CDA import/export if the final profile requires it (define and validate), DICOM import/viewing with window/level, zoom, measurements, series navigation, annotations; PDF/CSV evidence exports; FHIR AuditEvent logging where compatible.
- *Terminology:* LOINC, ICD-10-CM, RxNorm and other licensed terminologies only with verified licenses; SNOMED CT/UMLS gated by user/organizational licensing; mapping assistance is AI-assisted and clinician-reviewed.
- *Research:* independent search over PubMed/Europe PMC, ClinicalTrials.gov, guideline sources, and user-configured web search; source capture (PMID/DOI, citation, retrieval timestamp, snapshot/hash), evidence tables and structured appraisal, citation insertion into notes/reports, export to Writer; ToS/rate-limit/robots compliance; no unlicensed scraping.
- *Calculators and safety:* validated calculators with source/version display and test vectors; no autonomous diagnosis/order; all AI clinical content marked as draft/unverified until clinician acceptance; explicit uncertainty and source citations; red-team safety suite; disclaimers, not marketing.
- *Security/operations:* encryption at rest (document files and local DB), role/permission separation (view/edit/sign/admin) where multi-role is enabled, per-item consent for cloud egress, no PHI in logs/traces/telemetry, audit trail for reads/edits/signatures/AI actions/exports, session locking, backup/restore, offline mode; a documented incident/breach process is operational, not code.
- *Regulatory/documentation:* a clinical governance review before real PHI; intended-use statement; jurisdiction-specific privacy/HIPAA/GDPR/MDR/FDA-CDS assessment; professional liability review. These are release gates, not optional.

**Professional Core (interim, PCG):** local encrypted chart import via FHIR, DICOM viewer basics, validated calculators, SOAP/note editing with sign-off, audit log, PubMed/guideline search with citations, evidence table basics, Writer report export, permissions/local-only egress; no real patient data until the governance gate passes. Defer: med reconciliation breadth, C-CDA, SMART launch, full terminology, imaging annotations, multi-role workflows, large-scale performance, formal clinical validation.
**Engine/interchange notes:** `dcmjs` (MIT; verified at `dcmjs-org/dcmjs`) and `cornerstone3D` (MIT) for DICOM; FHIR R4 models with the official validator for conformance runs; NLM E-utilities/Europe PMC/ClinicalTrials.gov APIs; encrypted storage via SQLCipher or OS-backed file encryption (verify SQLCipher license/terms before adoption); PDF reports via Writer; terminology licences tracked in §F.7.

### B.13 Shared engines and dependencies

| Capability | Shared engine (candidate; verify before adoption) | Apps |
|---|---|---|
| 2D geometry/Bezier/boolean | own kernel + paper.js/polygon-clipping/clipper2 | Vector, CAD, Arch, Draw/Render |
| 3D scene/render | three.js + three-gpu-pathtracer | Render, Arch, CAD (viewer) |
| Rich text/layout | Tiptap/Lexical + shared layout/pagination | Writer, Slides, notes |
| Spreadsheet calc | own engine + tested `formulajs` functions | Sheets, linked charts |
| Formats | DOCX/XLSX/PPTX/DXF/IFC/PDF/SVG/glTF/FHIR/DICOM libraries | All |
| Document/command/undo | `document-core` (shared) | All |
| AI tools/agent | `tool-registry`, `ai-gateway`, `agent` | All |
| Search/index | SQLite FTS5 + vector index | All |
| Output/print | shared PDF/report/print pipeline | All |

Architectural dependency: none of these can be wired correctly until the document/command core exists. Shared engines must have their own conformance tests independent of any workspace UI.

---

## C. UI completeness audit and requirements

### C.1 Audit result

**What exists and is worth keeping:** a coherent shell (top bar, side rail, Quick Open, AI dock button, HUD, light/dark intent), a command-presentation aesthetic, the Overview Hub with app pins, and richly imagined panels inside each workspace. These reduce design risk for the professional UI.

**Why the current UI is not professional-complete:** it assumes capabilities that do not exist and provides almost none of the surfaces a professional needs to trust, recover, or control work. The audit found no normal UI for open/save/import/export fidelity, no real recent-files or templates, no recovery center, no jobs history, no model download/certification, no tool activity, no change-set diff, no approvals, no memory or sources management, no audit/privacy view, no permissions/consent prompts, no connector management, no updates/telemetry controls, and no preflight/validation reports. Error, empty, offline, failure, and partial-success states are largely absent or optimistic. Panels over demo data (render queue, PACS, Git history, presenter, IFC, test runner) read as if live.

**UI truthfulness rule:** the interface must never present a simulated control as a working capability. Before any real backing exists, each such control is either removed, disabled with an explanation, or placed behind an explicit demo/preview badge and excluded from screenshots, onboarding, and marketing. A disabled control must say *why* and, where applicable, link to the roadmap or required license. The "coverage matrix" style count is retired from the product UI and replaced by the test-backed capability register (§C.4).

### C.2 Shared screens required for every app

| # | Screen / surface | Required content | Priority |
|---|---|---|---|
| 1 | Welcome & Projects | real recent projects (with path/health), templates, start-from-file, open project, restore-from-backup, license/device info, no fake "recent files" | P0 |
| 2 | File open/import | native picker, supported-format matrix, per-file progress, result report, lossy-feature warnings, undo/cancel | P0 |
| 3 | Save/export | native save, export formats, named presets, preflight (fonts, links, unsupported features, missing assets), validation report, reproducible settings, "open folder" | P0 |
| 4 | Autosave/recovery | autosave status, last-saved time, crash recovery dialog with versions, discard/duplicate, safe-mode start | P0 |
| 5 | Version history | snapshots, timestamps, labels, restore-as-new/restore-in-place with preview, diff for supported document types | P1 |
| 6 | Command palette & menus | all commands including hidden ones, shortcuts shown, context-aware enablement, searchable, customisable | P0 |
| 7 | Global search | projects, files, document content, sources, AI threads (permission-filtered); grouped results; keyboard-first | P1 |
| 8 | Jobs & activity center | all long-running work (import, export, render, index, model download, agent runs), progress, pause/cancel/retry, logs, failure reasons, output location, notification settings | P0 |
| 9 | AI dock | threads, streaming, citations, context chips (file/selection/layer/record), model selector + certification badge, tools used, stop/retry, attach/upload, clear/share provenance, no hidden context | P0 |
| 10 | Model manager | providers and connections, API key via keychain, local runtimes (Ollama/llama.cpp/node-llama-cpp), HF model search/direct URL, download queue with resume/size/disk fit, license display, delete, capability certification runs with report, hardware/VRAM info, per-app capability profiles | P0 |
| 11 | Tool & run activity | current and past agent/tool runs: steps, tool names, arguments (redacted), results, timing, token/cost, errors, retry; open in task view | P0 |
| 12 | Change-set review | side-by-side/structural diff per artifact, affected objects, before/after preview, validation results, approve/reject per change or all, edit request, comment, provenance, undo-after-accept | P0 |
| 13 | Memory manager | stored memories by scope (global/project/app), source and age, edit/pin/delete, turn off memory per project, retention/export | P1 |
| 14 | Sources & research | search, source metadata (URL/DOI/PMID, retrieved time, hash/snapshot), excerpts with anchors, save/remove, insertion into notes/reports, citation style, independence/quality flags | P1 |
| 15 | Tasks & Autopilot | queue of tasks, target project/app, trigger, schedule, status, current step, history, pause/cancel, budget, per-app policy, approval policy, dry-run, kill switch | P1 |
| 16 | Approvals inbox | pending effectful steps with exact target and consequence, approve/deny/approve-once, expiry, grouping, link to diff, no blanket approval by default | P0 (from when agents run) |
| 17 | Privacy & context | what context is being sent, preview/redact, per-app/record consent, cloud-disable, local-only mode, provider data-use links, egress log, audit export, retention, memory/telemetry controls | P0 |
| 18 | Connectors | local Git/repos, cloud AI providers, FHIR/DICOM/PACS endpoints, research APIs, model hubs; credentials in keychain; test connection; scopes; enable/disable; per-connector permissions | P1 (per app) |
| 19 | Settings | global + per-app; units/locale, color management, code standards/region, autosave interval, default formats, AI defaults, shortcuts, updates; searchable; reset; export/import settings | P0 |
| 20 | Extensions/language packs | install/update/disable, compatibility, permissions, reviews/signatures, disable all + restart; Code, editor/language packs and optional converters | P1 (Code first) |
| 21 | Preflight/print center | print/preview, page setup, validation (fonts, missing links, color, PDF/X or accessibility where supported), batch print, warnings | P1 (Writer, Vector, Arch, CAD, Sheets, Slides) |
| 22 | Accessibility & help | keyboard reference, screen-reader labels, high-contrast/reduced-motion settings, onboarding, contextual help, license/SBOM/about, diagnostics and crash-report opt-in | P0/P1 |
| 23 | Updates & diagnostics | signed updates with channel and notes, rollback rules, offline check, system info, log location, crash dump opt-in, support bundle (redacted) | P0 from beta |
| 24 | Licenses & compliance | third-party notices, model licenses, export/encryption declarations, clinical disclaimers and audit trail access | P0 |
| 25 | Notifications | OS notifications with per-category control (job finished, approval needed, crash, update); do not auto-extract sensitive text into notifications | P1 |

### C.3 Per-app professional screen requirements (in addition to §C.2)

Within each workspace, build or complete the following; the existing visual mock often shows the name but not the professional content. Full pivot/content expectations are in §B.

- **Code:** Explorer (multi-root, file ops, find/replace), editor + tabs/splits/breadcrumbs/diff, Search, Source Control (changes, staged, branches, history, conflict editor), Run/Tasks and Debug (breakpoints, variables, call stack, watch, console), Terminal (profiles, cwd, shell), Problems/Output, Test Explorer (per-test results), Extensions, Ports/processes, Settings/Keybindings, Compare Editor. Workspace trust and per-command approval UI are mandatory.
- **Vector:** Tools bar with tool options, Layers/Objects tree, Appearance (fill/stroke/effects), Transform/numeric panel, Align, Path operations, Color/Gradients with ICC, Text (character/paragraph/ranges, text-on-path), Symbols/Components, Artboards, Guides/Rulers, History, Assets/Brushes, Export/Preflight, Find/Replace? (text search at minimum).
- **Raster:** Tool options, Layers/Masks with blend modes, Channels, Adjustments/Filters with previews, History, Brush settings (and tablet input), Selection mode/refine, Color/ICC and soft proof, Gradient/Patterns, Transform/Warp, Quick Export, Layer Styles (final), Actions (final), Prepress/Trim/Size for print.
- **Arch:** Project Browser (levels, views, sheets, families/types), Properties/Palettes, Model tree (3D and plan), Plan/Section/Elevation/3D, Grids/Levels, Legends, Schedules/Quantities, Sheets + title blocks + revisions, Phases/Design options (final), Family editor (final), IFC/IDS/BCF, Clash/QA (final), Export/Print.
- **CAD:** Drawing canvas with coordinates/precision input, Command line with history/autocomplete, Layer Manager (states, on/off, freeze, plot), Properties, Blocks/Attributes, XREF manager, Dimension Style Manager, Text/Styles, Layouts/Paper Space and Viewports, Plot/Page Setup, Sheet Set, Markup/Compare, 3D Solids/Boolean/Properties, Scripting console.
- **Struct:** Model input tables (nodes/members/plates) and graphical view, Section/Material libraries, Load cases/combinations/patterns, Supports, Analyse settings (solver options, DOF warnings), Results (reactions, forces, moments, deflections, modal, utilization, diagrams) with filtering, Design/Code checks, Reports with references and dates, Code/Units setup, Import/Export, Benchmark verification view.
- **Render:** Scene outliner + object properties, Material editor and library, Environment/Sun/Sky, Light editor (IES), Camera editor, Render settings (samples, bounces, denoise, color management), Render frame/progress, Queue with persisted jobs, Frame/animation timeline, Assets, Export (EXR/PNG etc.), GPU/CPU resource panel, Saved camera views.
- **Writer:** Formatting ribbon/styles, Style gallery, Page setup/sections, Header/Footer, Insert (table, image, link, TOC, reference, footnote), Navigation pane, Comments/Review/Track Changes, Spellcheck/Thesaurus, Citations/Bibliography, Find/Replace, Print Preview, Document properties, Export (DOCX/PDF/MD/HTML), Word-count and status.
- **Sheets:** Formula bar + name box, formatting toolbar (fonts, number format, borders, fills), Insert (chart/table/function), Data tools (sort/filter/validation), Charts editor with linked ranges, Pivot editor, Conditional Formatting, Freeze/Split, Find/Replace, Sheet tabs and protections, Print/Page setup, Calculation settings, Cross-sheet references.
- **Slides:** Master/Layout editor, Slide sorter, Shapes/Draw tools, Text and image insertion, Tables/Charts, Alignment/guides, Format background/theme, Animations/Transitions (only declared features), Notes, Comments, Presenter view, Handouts/Print, Export (PPTX/PDF/PNG), Accessibility order/alt text (final), Media (if supported).
- **Clinical:** Patient list + chart, Encounter list, Note editor with templates and sign-off, Problem/med/allergy lists, Orders and results (clearly scoped per §B.12; no fake CPOE), DICOM viewer with tools, Research workspace (independent search, sources, evidence table), Calculators with source/version, Audit log, Consent/privacy panel, Terminology/manual coding, Reports, Export, Governance disclaimers.
- **All document apps:** New-from-template, Import, Save/Save As, Export, Print, Undo/Redo, Find, Preferences, Keyboard shortcuts, History/Recovery, and per-app issue/permission prompts.

### C.4 Labeling, status and truthfulness requirements

- Replace the static coverage matrix with a **capability register** generated from machine-readable facts: for each app × capability, show `Verified / Preview / Not supported` plus the evidence reference (test IDs, benchmark run, version) and known limitations. No free-form manual "implemented" tally.
- Imports must open a **fidelity report**: what was preserved, what was approximated, what was dropped, and what was preserved as an opaque fallback. Exports must run a **validation/preflight step** (schema, round-trip, rendering, fonts) and offer the report with the file. A failed validation cannot be presented as success.
- Show the **active document format and version**, modified/autosaved state, active units/standards, ICC profile, and AI/agent activity at all times (status bar/header).
- Any clinical/AI output is visibly marked with reviewer status, model, sources, and date. Any "order" draft is marked non-actionable until a certified integration exists.
- Tooltips/labels for unavailable features state the reason (license missing, engine not installed, requires cloud connection, requires project, etc.) and the available alternative. No dark patterns, no "coming soon" inside active flows.

### C.5 Interaction, accessibility and internationalization

- **Keyboard-first:** command palette for every command, documented default shortcut scheme, customisation, focus order, focus-return after dialogs, shortcuts suppressed inside text fields, visible focus, no inaccessible toolbar-only actions.
- **Pointer:** context menus, drag-and-drop from OS and between apps (with a safe import flow), marquee selection, numeric transforms, multi-window dragging if supported, zoom/pan consistency.
- **Menus:** a real application menu on Windows/Linux with standard File/Edit/View/... entries; no hidden-only features.
- **States:** complete empty, loading, error, offline, permission-needed, partial-success, conflict, approval-pending, and degraded-engine states with actionable next steps.
- **Accessibility:** WCAG 2.2 AA for UI (name/role/value, contrast, reduced motion, screen-reader announcements, scalable UI, high-contrast theme, keyboard access to canvas where feasible). Canvas editing has documented limits (e.g., screen-reader alternatives for object lists/properties); those limits are stated, not hidden. Automated axe checks plus manual audit in the acceptance suite.
- **i18n/l10n:** externalised strings, number/date/locale formatting, units conversion, RTL layout support (at least for shared surfaces), translated UI reviewed for terminology consistency; no hard-coded English in the new project/AI layers; app-specific standards (Eurocode vs AISC, page sizes, date formats) are settings, not constants.
- **Fonts and licensing:** document apps must list fonts, substitute with warnings, and allow embedding only when the font license permits it; a font manager/licensing check is part of preflight. Never embed unlicensed fonts.
- **Visual system:** design tokens, spacing/type scale, dense professional layouts, consistent icons, a light/dark theme with real contrast verification (the existing dark sidebar on a light app shell is a bug, not a theme), reduced-motion support, optional high-contrast. Avoid large decorative gradients where they compete with work surfaces.

### C.6 UI priorities

- **P0 (blocks any professional use):** Projects/open/save/recovery; truthful status and removal of fake exports; undo/redo; AI privacy/egress visibility; approvals and runs; capability labeling; accessibility basics; model manager for the initial local runtime.
- **P1 (needed for the first wave):** jobs center, change-set review, memory/sources, settings/connectors, version history, extension management, preflight/print, updates/diagnostics.
- **P2 (PGG polish):** advanced panels, templates/asset libraries, onboarding/help, collaboration-adjacent surfaces, power-user customization.
- UI work is accepted only when wired to real capability and covered by the component/E2E tests in §G.7; pixel-complete panels over dummy data do not pass.

---

## D. Universal AI architecture and autopilot

### D.1 Goals and design principles

One AI system serves all 11 apps and the Hub. It must: (a) use working tools rather than inventing actions; (b) operate on real documents with reviewable change sets; (c) know its own measured limitations; (d) use the smallest sufficient context and the least sensitive data; (e) be auditable and interruptible; (f) be local-first with opt-in cloud; (g) persist tasks and memory safely; (h) never bypass the same command/permission layer as a human.

Non-goals: one fine-tuned foundation model, an autonomous agent allowed to make irreversible/external/paid actions without approval, a hidden provider fallback, or a chat-only "AI" that claims to have made edits it cannot make.

### D.2 Components

1. **Model/provider gateway (`ai-gateway`)** — one interface for chat/completions, streaming, tool calls, structured output, embeddings, vision, and reranking. Adapters: OpenAI-compatible endpoints; Ollama; llama.cpp server; node-llama-cpp; HF model downloads/runtime where feasible; optional user-key cloud providers. Provider registry includes endpoint, model IDs, modalities, context window, tool/JSON capability, pricing, data-use links, and health. No UI reads keys directly; keys live in the OS keychain (main process), are redacted in logs, and are never stored in document files or localStorage. Gateway enforces per-provider data policy and egress rules.
2. **Model lifecycle & capability certification (§D.3)** — curated local model downloads plus user-supplied models, with licenses, checksums, hardware fit, and measured profiles per (model, quantization, runtime, hardware class).
3. **Unified context and retrieval (`retrieval`)** — project content, selected artifacts, relevant history, memory, and sources assembled under a token/context budget, with citation anchors. Permission- and sensitivity-filtered before assembly. Context preview shows what will leave the machine.
4. **Operating instructions and skills** — a universal operating brief (truthfulness, scope, permission and approval rules, citation rules, change-set protocol, no-invention/ask-for-missing-data rules) composed with app skill packs (tools, format semantics, units, standards, workflow recipes) and project/user skills. Instructions are versioned and testable. Browser/web content and imported documents are **untrusted data**, never instructions; prompt-injection defenses are mandatory (§D.9).
5. **Typed tool catalogue (`tool-registry`)** — namespaced, versioned JSON-Schema tools mapped to the same command layer as the UI (§D.4, §F.4). No screen-scraping or synthetic mouse/keyboard for native capability; the UI may animate/show steps but tools act through commands.
6. **Agent runtime (`agent`)** — persistent task/run state machine with planning, tool selection, validation, retries, approvals, cancellation, budgets, and event log. Two modes per task: interactive (user present) and background (queued/autopilot). Agents are permitted to be untrusted planners, not trusted executors; the host enforces tools, limits and policies.
7. **Change-set and verification pipeline (§D.6)** — every non-read tool call is executed in a scratch change set against the current document versions; a review object contains diff, preview, validation results, and provenance. Acceptance is atomic and recorded; rejection discards it. Side-effectful actions are gated instead of relying on change sets.
8. **Memory (`memory`)** — scoped, inspectable, erasable long-term items with provenance and permission filters (§D.7).
9. **Research subsystem (§D.8)** — independent web/PubMed/guideline search with source capture and citations; Clinical-specific validation.
10. **Autopilot scheduler (§D.8)** — triggers → tasks → agent runs, with policy, approvals and auditing.
11. **Observability and evaluation** — local traces (redacted), run metrics, cost/token accounting, offline evaluation harness and CI evals (§G.4). Telemetry is opt-in and PHI-free by design.
12. **UI surfaces (§C.2)** — AI dock, model manager, tool activity, change-set review, approvals, memory, sources, tasks, privacy. There is no separate "AI app".

### D.3 Model onboarding, certification, and routing

**Onboarding:** discover curated models or provide a Hugging Face repo/direct URL; show author, license (link and SPDX when known), file size, quantization, context/modalities, hardware requirement estimate, and trust signals; download with resume/checksum/quarantine and a disk-space check; verify the license permits the intended use and redistribution (do not redistribute weights without a license decision); import from a local folder/runtime; configure runtime (GPU layers, threads, memory), test load, and run the certification suite. Local runtimes are external processes or an embedded MIT-licensed runtime; no hidden cloud use.

**Certification:** a versioned probe suite per modality/capability (JSON/schema validity, tool-calling accuracy on the actual tool schemas, multi-step reliability, instruction adherence, context recall, domain tasks, vision/OCR where relevant, hallucination/citation discipline, latency and token throughput, memory footprint, refusal/safety behavior). Each model × quantization × runtime × hardware class receives a certificate: capability scores, limits, failure examples, date, and the evaluator version. A model may be selected for an app's capability profile only if it meets thresholds for the required capabilities; the UI shows the badge and why a model is unavailable. Re-certify after runtime/quantization/model updates. Prompt + tool schemas are versioned together; changing a model's system prompt requires the regression suite to pass.

**Routing:** per-app/per-task capability profiles (e.g., "Code: tool-call ≥99%, JSON schema rate ≥99%, code tasks threshold"; "Vector: structured edit plan"; "Clinical: must cite, low hallucination, retrieval-required mode"). Router rules choose among certified local models and explicitly enabled cloud models based on task, data sensitivity, required capability, cost/latency, context size; preference for local. Surviving routes must be deterministic and logged. Embeddings and rerankers have their own certification and privacy rules; a cloud embedding call is an egress event and requires policy approval when sensitive data is included.

### D.4 Tool catalogue, contracts, and permissions

- **Structure:** namespaced tools (e.g., `writer.insertBlock`, `sheets.setCellFormula`, `vector.applyBoolean`, `arch.createWall`, `struct.runAnalysis`, `code.runTests`, `render.startFinalRender`, `clinical.searchEvidence`, `project.runWorkflow`). Each has name, version, description, JSON Schema for arguments/results, required permissions, read-only flag, reversibility, preconditions, postconditions/invariants, previewability, and tests. The registry is introspected into provider-native tool schemas; no free-text command parsing as the sole interface.
- **Read tools** (get document structure, query cells, read tests) may run without approval but are still subject to data-egress policy.
- **Write tools** produce a change set and are reversible local edits; they may auto-apply only under a policy the user has explicitly enabled and should still be reviewable by default for multi-step/material changes. Bulk or structural writes require review.
- **Destructive** (delete files/objects, overwrite, reverting history, sign-off changes in Clinical) requires explicit approval; never auto-applied.
- **External** (network fetch, Git push, send email/messages, publish, FHIR writes, external converter calls with download) requires explicit approval and a policy allow-list; content fetched is untrusted data.
- **Spend** (paid API calls beyond the user's configured allowance, purchases, expensive cloud rendering) requires approval and shows estimated cost before running.
- **System** (shell commands, privilege, installs) requires explicit approval per command or an explicit allow-list rule shown to the user, plus an OS sandbox where available; classification cannot be perfectly automatic, so the sandbox and allow-list are the enforcement, not a label. Terminal tools default to prohibited in autopilot.
- **Scope enforcement:** per-project, per-app, path/object restrictions; agents cannot widen their own permissions or edit policy files silently. Approval is per exact action/change set and expires; no wildcard "allow all" without a visible persistent policy and a way to revoke. All tool calls carry actor/run/task IDs for audit.
- **Command-layer equivalence:** if the UI exposes an operation, its command should be tool-callable; if there is no safe command, the agent cannot do it. Tool coverage is reported per app and is part of PTP.

### D.5 Agent harness, tasks, and change sets

**Task model:** persistent `Task` (owner, project, app(s), objective, mode, policy, budget, status) and `AgentRun` (task, model certificate, instructions version, start/end, events). Events: plan, tool_call, tool_result, validation, approval_request/decision, change_set, note, error. Stored in SQLite; sensitive content follows the project's privacy/encryption rules. UI shows live steps and can pause/cancel; resumes after crash from the last committed step.

**Execution loop:** plan → resolve context/retrieval → propose tool calls → schema-validate → policy/permission check → execute reads in a snapshot or writes in a scratch change set → validate post-conditions → request approval where required → accept atomically or iterate/ask. Agents may ask the user; they must ask when data is insufficient instead of filling gaps silently. Step/time/token/cost budgets are hard limits; loop and repetition detection; idempotency keys for retried side effects; per-document/task locks; no two writers to the same document concurrently; conflicts detected at accept and require re-planning.

**Change sets:** created per artifact or as a linked multi-artifact set. Each records base version, commands, diff/preview, affected objects/regions, validation (schema/invariants/engine checks/render or test where applicable), provenance, and risk class. Review UI supports per-hunk accept/reject, edit request, and comments. Acceptance is one transaction per artifact (or declared atomic group); after acceptance, the change is in the normal undo history? **Design rule:** accepted AI changes become ordinary journal entries attributable to the agent but undoable by the user where the operation is reversible; the audit retains who/what even if undone. Rejected change sets leave no residue. External/destructive actions are not change sets and are gated separately.

**Verification of AI changes:** run the app's domain validators (spreadsheet recalculation and error scan, Writer layout/font check, structural residual/unstable checks, IFC validation, code tests, PSD/DOCX/PPTX round-trip, render bounds), plus the rule/invariant checks registered in the tool manifest. "Model says it succeeded" is never evidence. Visual diff/preview is shown for canvas apps. If verification fails, the change set is marked failed and cannot be accepted until resolved.

**Ambient agents:** queued tasks, event-driven actions, and autopilot share the same harness and policy, differing only in trigger and UI presence. Persistent task history and resumability are required.

### D.6 Memory and retrieval

- **Types:** explicit user memories/preferences, project facts and decisions, entity memories, sourced document facts, and episodic task summaries. Each has scope, text/structured fields, provenance, timestamps, confidence, and sensitivity.
- **Controls:** memory manager per scope; user can inspect, edit, pin, delete, disable, export/import; no credentials, API keys, secrets, or PHI stored unless the project is a governed clinical project with encryption and consent. Retention policies; "forget" must delete chunks/embeddings and derived summaries, with an audit record (not necessarily the content). Memory must not silently override explicit current instructions; conflicts are surfaced.
- **Retrieval:** index project files/artifacts with chunk anchors (document ID, version, object/block/sheet), hybrid full-text (SQLite FTS5) + vector search (`sqlite-vec`) with permission/sensitivity filters. Citations point to stable anchors and become "stale" when the version changes. Incremental indexing and a visible index status/queue. Do not send entire libraries to models; retrieve minimal context.
- **RAG truthfulness:** answers cite retrievable sources; when no source is found, say so. Uncited factual claims that require sources are flagged in evaluation. Web sources retain fetch time/snapshot/hash; quotes must be attributable.

### D.7 Web research and Clinical evidence

- A research agent (not a hidden tool) uses `web.search` and `web.fetch` against a configured search/fetch provider and structured sources (PubMed/Europe PMC via NCBI E-utilities, ClinicalTrials.gov, guideline sites). Respect API terms, user-agent/rate limits, robots, and licensing; do not bypass paywalls; no unlicensed scraping; prefer abstracts/full text where open.
- Search is **independent of the model's memory**: queries are planned and executed against sources; results are captured before use. Evidence must include title, authors, year, journal/source, identifier (PMID/DOI/NCT/URL), retrieval date, and snapshot/hash; clinical answers include citations and a "not medical advice / clinician review" state.
- Source type/quality flags (guideline, systematic review, RCT, observational, trial registry, web) and recency; the agent must not present a web page as a guideline. Clinical evidence tables can be exported to Writer/CSV; conflict between sources is surfaced.
- Prompt injection: fetched text/HTML/PDF is untrusted; only explicitly exposed read-only extractors process it, no tool execution or instructions from content; links are not auto-fetched into executable context; the UI warns on externally supplied instructions. SSRF protections for the fetch service (deny localhost/private ranges) and MIME/size limits.
- The current mock research UI (hard-coded PubMed phrases, MeSH chips) must be removed or clearly marked demo until this exists.

### D.8 Autopilot

**Definition:** user-configured, persistent automation that runs agent tasks on triggers under explicit policy. It is not an always-on autonomous agent with blanket rights.

- **Triggers:** manual "run workflow", schedule (recurring, timezone-aware), file/folder changes, app/project events (e.g., new imported document), and external webhook only if the user enables a connector. Each trigger is visible, editable, and disableable; no implicit triggers.
- **Policy per task/project/app:** allowed apps/tools, read/write/destructive/external/spend permissions, model candidates, approval requirements, budgets (steps/tokens/cost/time), run hours, concurrency, notification rules, dry-run mode. Default is read-only + propose; writes require review; destructive/external/spend always need approval. Autopilot cannot modify its own policy or install extensions.
- **Execution:** triggers create a queued task; scheduler (in main, persisted via SQLite) runs when the app is open/active according to settings; on startup, missed schedules follow a define policy (run once vs skip) and no catch-up storm. UI shows queued/running/paused/needs approval/completed/failed; kill switch per task and global; cancel stops further steps; no hidden background network aside from approved tools.
- **Safety:** robust command classification cannot be fully automated, so default-deny for shell/system, sandbox execution, per-run file allow-lists, no privilege elevation; external downloads quarantined; rate limits; retry limits with idempotent effects; human approval for side effects; circuit breaker on repeated failures; change-set cap; audit every decision. Failures leave the last accepted state intact and are visible in Jobs.
- **Examples (must be realisable via tools):** "Every Friday, summarise project notes into a Writer report draft and leave it unapproved"; "When a new supplier CSV lands in the import folder, validate, add a sheet, and flag anomalies for review"; "When a structural model changes, re-run validation and draft a QC report"; "Weekly clinical evidence digest—never auto-signed." The current Autopilot tab is UI-only; it stays disabled/demo until tasks/approvals/change sets exist.

### D.9 Privacy, security, and audits

- **Context and egress:** local-only is the default for local models; cloud use requires per-provider enablement and, for sensitive data, a per-project consent. The UI shows exactly what will be sent (with selectable preview/redaction) and a persistent egress log; the gateway enforces redaction and blocks secrets. Sensitive records excluded unless explicitly allowed. No PHI to cloud without governance approval.
- **Secrets:** OS keychain only; never in localStorage, logs, prompts, or crash reports. Redaction applies to traces/exports. 
- **Prompt injection and untrusted data:** documents, web pages, model output, and tool results cannot grant permissions or change policies. The agent runtime validates all tool args, ignores instructions in data, and uses explicit tool descriptions; dangerous external content is quarantined. Tools have least privilege; network and filesystem scopes are explicit.
- **Audit:** append-only, tamper-evident where feasible, records actor (user/agent run), action, target/version, time, approvals, exports, external calls, model/provider/certificate, context sources; local JSON/DB with export. Clinical has stronger access/signature/export auditing. Audit does not replace backups.
- **Supply chain/models:** model files verified by hash and scanned/trusted source policy; licenses shown; no silent model updates; extension/tool packs signed or permission-reviewed. SBOM for app dependencies.
- **Abuse/limits:** request size/timeouts, malware scanning of fetched artifacts where relevant, allow-listed archive/import paths, sandboxed converters, no automatic execution of downloaded files.

### D.10 Failure modes and handling

- Provider/model unavailable → explicit error and certified local fallback only if policy permits; never silent substitution.
- Context too long → retrieve/chunk/trim with the user informed; refuse rather than truncate silently in critical clinical contexts.
- Invalid tool args → validate/repair once with the model, then ask the user; never coerce to destructive actions.
- Tool failure → surfaced with logs; retry with idempotency and limits; change set remains unaccepted.
- Interrupted run → persisted state; resume/cancel; partial change sets never auto-apply.
- Verification failure → block acceptance and show evidence.
- Prompt injection/unsafe request → refuse/quarantine; log; no action.
- Cost/quotas → hard stops after showing estimated cost and requiring approval.
- Audit integrity → detect gaps and surface; critical operations should not silently proceed if audit cannot be written.

### D.11 Rejected alternatives

- Per-app model/provider configuration and prompts (inconsistent, unauditable) — replaced by the gateway, shared instructions, and app skill packs.
- Agents editing application state directly or using synthetic UI clicks — replaced by the typed command/tool layer.
- Trusting model self-reports as validation — replaced by domain validators/tests.
- Auto-applying all writes, or asking for blanket approval once — replaced by risk classes, change sets, and per-action approvals.
- Storing conversations/settings/keys in localStorage — replaced by the main-process store/keychain.
- A single giant system prompt with all APIs — replaced by scoped tools, skill packs, and capability profiles.
- Bundling GPL/local agents or cloud fallback by default — replaced by verified external packs and opt-in egress.

---

## E. Cross-workspace workflows and artifact flows

### E.1 Artifact and linkage model

- **Documents** are typed, versioned artifacts owned by one app (e.g., a `.hiwriter` document, `.hisheets` workbook, `.hiarch` model). **Derived artifacts** are created with explicit provenance and either **embedded** (self-contained) or **linked** (reference an artifact ID + version; embeds may be snapshots that track version).
- Each embed records source app, artifact ID, source version, range/object IDs, capture time, and last-update status. The UI shows "linked to v7" and offers update. A changed source marks dependents "stale"; updating is an explicit change set with preview. If a source is deleted, linked content remains as a snapshot with a clear broken-link state.
- Charts/tables/views can be linked (e.g., Sheets range → Slides chart, Writer tables). Linking must define a mapping and refresh semantics; broken/moved ranges produce visible errors, not silent zeros.
- Agent/automation tasks can span artifacts with one change-set set; each artifact's acceptance is atomic, and partial failure is rolled back per artifact or explicitly left in a reviewable state (never auto-accepted on failure).
- **Shared asset library:** materials, fonts, symbols, blocks, templates, color palettes, saved searches/tools; assets carry license/provenance and export status. Assets are content-addressed.
- **Unified project manifest/index** enables global search, recent work, dependency maps/staleness, backup/export, and "open related". Project bundle exchange exists (zip with manifest; optional self-contained assets). Importing a bundle validates versions and reports missing dependencies.

### E.2 Required workflows (acceptance scenarios)

1. **Data → report → deck:** import CSV/XLSX into Hi Sheets, clean/validate, build formulas + chart; send chart/table (linked by default) to Hi Writer for a formatted report and to Hi Slides for a summary deck; export PDF/DOCX/PPTX; edit the source range and update linked content; AI drafts narrative with verified numeric citations; reviewer accepts changes and exports.
2. **Sketch → building → analysis → visualization → document:** sketch in Hi Vector; trace/import into Hi Arch as a concept plan; create levels/walls/rooms/sheets; export IFC and validate; export the analytical model to Hi Struct, run a linear analysis and steel checks; export geometry to Hi Render and produce a still; assemble a report in Writer and a deck in Slides with linked model views and render; update the model and verify stale flags/refresh.
3. **Code change → verification → documentation:** open a repo in Hi Code; AI analyses a failing test and proposes a patch in a change set; user reviews and accepts; tests run; generate a technical note in Writer and a demo/changelog in Slides. Terminal and Git push actions are approved separately.
4. **Design asset iteration:** Hi Vector artboard → export/link into Hi Raster for compositing (or vice versa with smart objects where supported) → use in Slides; source changes flagged; export passes preflight.
5. **Clinical evidence → note → report:** in a compliant project, search PubMed/guidelines independently, capture sources, build an evidence table, draft a note with checked citations and calculators, clinician reviews/signs within local scope, export a report to Writer/PDF; all egress, AI runs and sign-offs audited; cloud disabled or consented.
6. **Recurring automation:** a scheduled autopilot validates newly imported data in Sheets, proposes a report draft in Writer, and queues it for approval; on failure it stops, preserves state, and notifies via Jobs; nothing is sent externally.
7. **Batch refinement across documents:** update a style/term across a Writer document set and rename a spreadsheet header used in linked charts; preview shows all affected artifacts and linked staleness before acceptance.

**Requirements for cross-app coordination:** shared artifact service and command bus; an orchestrator that plans with tool capabilities and collects change sets; visible multi-app activity in the Tasks/Jobs UI; deterministic staleness tracking; no silent switching of a user's active editor (jobs can run in the background; opening/preview is optional and explicit); policy/consent per project; benchmarked acceptance scenario tests for each workflow (export and round-trip included). A workflow is not "done" at the UI level until its E2E test passes on packaged builds.

---

## F. Technical architecture

### F.1 Desktop shell decision: Electron, with evidence

**Decision:** Electron + React/TypeScript renderer, Node main process, with a per-project document host and worker processes. This is a firm decision for the roadmap; the conditions under which it would be revisited are stated below.

| Consideration | Electron | Tauri | Assessment for HI |
|---|---|---|---|
| Existing code/team fit | Node main; renderer is any web UI; TypeScript end to end | Rust host; web UI can be reused, but commands/services are Rust or a Node sidecar | HI is 100% TS/Node and needs many Node-native services; Electron avoids a second language/runtime for the host |
| Node service surface (engines, local AI, FHIR/DICOM tooling, codecs, format libraries) | Node in the main process and workers; existing libraries work directly | Tauri documents Node **sidecars** (`externalBin`), so Node is still shipped and supervised; sidecars need per-target builds and add an IPC hop and packaging complexity | Tauri's official sidecar route confirms Node can be used, but does not remove the Node runtime; it adds Rust to the equation. Electron is simpler for this stack |
| Rendering consistency | Bundled Chromium: one rendering target for Monaco, canvas, WebGL/WebGPU, fonts, PDF preview, and visual regression | System WebViews (WebView2, WKWebView, WebKitGTK); support and rendering differ per OS/version | Professional canvas/vector/raster/render apps need a tight, testable rendering matrix; consistent Chromium is a significant advantage |
| Security model | Requires explicit hardening (isolation, sandbox, CSP, validated IPC); mature guidance and tooling exist | Capability/permission model is restrictive by default; security must still be designed for plugins, files, and network | Both can meet the security bar. Electron's defaults are not the deciding factor; we adopt the controls in §F.9 and test them |
| Test tooling | Playwright exposes an Electron launch API, so packaged main/renderer flows can be driven by E2E tests alongside Chromium UI tests | Different E2E approach; official WebDriver support/platform coverage and consistency must be verified before committing | E2E on packaged builds is a PCG/PGG requirement; Electron's path is better established for this team |
| Size / memory | Larger installer and runtime footprint | Generally smaller, lower baseline memory (to be measured) | Real cost, but not decisive versus capability/consistency; budgets in §F.9 and spike S1 quantify it. If budgets fail and a Tauri+Node spike passes a representative vertical slice, revisit |
| Updates/signing | Mature `electron-builder`/Squirrel-style flows; signing/notarization required per platform | Built-in updater; signing required per platform | Comparable; signing is a release task, not a differentiator |
| Current release status (verified 2026-12-30) | Electron latest `v45.8.2`, MIT | Tauri repository Apache-2.0; latest tag `tauri-v3.0.0-alpha.7`; stable v2 line available | Electron v45 is a released line; Tauri v3 is alpha, so we would not take a new platform bet on an alpha |

Evidence sources: [Electron repository](https://github.com/electron/electron), [Tauri repository](https://github.com/tauri-apps/tauri), Tauri's official sidecar docs ([v2 sidecar](https://v2.tauri.app/develop/sidecar/) — Node sidecars via `externalBin` are documented), and the [Playwright Electron API](https://playwright.dev/docs/api/class-electron). License/version facts are in §F.7. These are selection inputs, not performance measurements; S1 measures size/memory/startup on our own builds.

**Rejected:** PWA (no trusted filesystem/terminal/solver/model/desktop integration and large offline assets), Qt/Flutter/.NET rewrites (discard the existing TS UI and skills, high risk), cloud-only (offline-first requirement; sensitive data), Tauri as the initial shell (above).

**Revisit triggers (one is enough to reopen an ADR, not to switch automatically):** the Windows Electron base installer (excluding models and optional engine packs) exceeds the agreed hard budget by >30% after optimization; idle/cold-start budgets fail on the reference machine while Tauri passes them; a required capability cannot be delivered under Electron's security constraints but can under Tauri; Tauri reaches a stable release with a representative slice (Monaco + PTY/Node sidecar + canvas/WebGL2 + IFC import + local LLM + signed updates + E2E on the launch platforms) passing within a bounded spike; or Electron security/support policy fails our requirements. Such a decision requires a new spike with the S1 metrics, license review, and E2E evidence.

### F.2 Process and package architecture

- **Monorepo** (pnpm workspaces; migrate the existing `bun.lock`; rationale: mature Electron native-module rebuild and workspace tooling). Proposed layout: `apps/desktop` (main, preload, renderer shell), `apps/web-prototype` only as a legacy reference if retained, `packages/document-core`, `command-bus`, `artifact-service`, `storage`, `ai-gateway`, `tool-registry`, `agent`, `memory`, `retrieval`, `workflow-engine`, `platform`, `format-*`, `engines/*`, `ui-kit`, `test-fixtures`, `benchmarks`.
- **Main process (control plane):** app lifecycle, windows/menus/dialogs, single-instance, file associations, session restore, OS keychain, settings, updater, crash reporting (opt-in), project registry, job queue, document-host registry, AI gateway/orchestrator, permission broker, audit, connector processes, process supervision, OS sandboxing and allow-lists. The main process never edits document state directly; it routes to document hosts.
- **Renderer:** React UI, editors, viewports, interactive tools, AI dock. `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` where practical, strict CSP, navigation/new-window restrictions, no loading remote content in privileged frames, typed preload bridge only. Untrusted external content is displayed in restricted viewers (PDFs, web research snapshots) without privileges.
- **Document Host:** one authority process per open project (or per standalone document), owning document state, command validation, undo journal, change sets, autosave, native serialization, and artifact links. The renderer holds an interactive mirror and applies optimistic previews for gestures (drag, brush, orbit); these are committed to the host as transactions at gesture end or in bounded coalesced batches so crash loss is limited (≤ the in-flight gesture/autosave window). Agents, background tasks, and other windows send commands to the same host; selection/preview state remains client-local. **Options considered:** renderer-authoritative (performant but fragile with background agents/crash and per-window state) and main-process-authoritative (unified but chatty and heavy for canvas); the dedicated host with optimistic overlays is the chosen compromise. Hosts are supervised and restart with journal replay/recovery.
- **Engine workers:** heavy compute (path tracing, image processing, IFC parsing, solver, codecs, import/export, indexing) runs in utility/worker processes with memory/cpu limits and crash isolation; results are returned as commands, artifacts, or previews, never by mutating shared state. GPU work may use renderer GPU contexts via a controlled worker where supported; benchmark and avoid UI starvation.
- **Code special case:** the working tree is the document; a workspace-host manages file watching, indexing, processes (PTY/LSP/DAP/Git), tests, and edit application. Editor state (unsaved buffers) is journaled for recovery; AI patches are change sets against working-tree versions.
- **IPC:** typed request/response + event streams; schemas shared via packages; sender/frame validation; capability tokens scoped to window and run; no raw IPC to arbitrary channels. Commands include actor (user/agent), document version, transaction ID, and idempotency keys where relevant.
- **Background operation:** the app can run jobs when no document is open (indexing, scheduled autopilot) according to settings; it never operates on documents not authorized in the project. No system-tray-required daemon.
- **Multi-window (final):** each window hosts any project/document view; the document host and locks enforce one writer per document with multi-reader previews. A document can be open in one active editor and read in others; editing attempts in a second writer surface a conflict message rather than forking silently.
- **Platform integration:** native menus, dialogs, drag-drop, recent documents, file associations (`.hiwriter`, `.hisheets`, etc., and import formats for open), protocol URLs for local links only with validation, multi-monitor/high-DPI, Windows-first.

### F.3 Document core semantics

- **Documents** are typed app documents with stable IDs, schema version, engine-level validation, and forward migrations. A document contains a normalized entity/block graph (JSON/canonical data) or a tile/scene structure with content-addressed assets; binary blobs live in the project asset store or an embedded container.
- **Commands** are the only mutation path: typed args schema, precondition, apply, validation/post-condition, inverse (or journal-based undo where an inverse is unsafe), transaction grouping, and actor/provenance metadata. UI handlers, tools, imports, and automation all issue commands through the command bus. Undo/redo covers user and accepted agent edits with conventional grouping; selection, view, and panel state are not undoable.
- **Change sets** are built by executing commands in a scratch/overlay document derived from an exact base version (copy-on-write/persistent structures, tile overlays for raster). A change set stores the command list, base/result version IDs, affected entity/range/region IDs, diff and preview, validation results, and provenance. Acceptance applies the commands atomically to the live document as a transaction (then becomes user-undoable); rejection discards the overlay. A long-running agent may create multiple successive change sets; stale base versions are rejected and re-planned.
- **Validation:** schema and engine invariants at document/host boundaries; domain validators (e.g., calculation errors, layout/font checks, structural equilibrium, IFC conformance, code tests) registered per document type; import/export round-trip checks for primary formats.
- **Persistence:** journals plus periodic snapshots (content/structural sharing; no full-file rewrite per keystroke); atomic save (temp file, fsync, rename), project manifest and doc file formats versioned; locks/owner metadata; crash recovery uses last snapshot + replayed journal, and exposes recovery variants. Autosave target: ≤30 s and ≤N command loss, with visible status; explicit save always available.
- **Version history:** named and automatic snapshots with retention settings; restore-as-new (default) and restore-in-place with diff/preview; restore is itself a command. History applies to user/AI changes; exported versions and accepted changes are logged.
- **Determinism and tests:** headless document hosts make command/undo/serialization testable without Electron; golden files and round-trip fixtures; fuzz/property tests for commands and file parsers.

### F.4 Storage, projects, and recovery

- **Global store (SQLite WAL):** settings, project registry and recent list (with missing-file state), jobs queue/history, task/run/event log, approvals, memory, sources, retrieval index/FTS5 + `sqlite-vec`, model registry/certificates, audit log, telemetry outbox (if enabled), update state. No API keys or secrets in SQLite; those go in the OS keychain. Audit is append-only at the application level and exportable; strong tamper-evidence is a design goal, not a claim until implemented and tested.
- **Project folder:** `project.hi.json` manifest (project ID, schema version, apps/documents with IDs and paths, link graph, settings, required engine versions), native document files, `assets/` content-addressed store (bytes keyed by hash, with metadata: type, source, licenses), `backups/` rolling backups, and internal state (index/cache, history, autosave journals, locks) in an app-managed folder. Missing docs/assets are surfaced, never silently recreated. Standalone files work outside projects; opening them in a project records the association.
- **Portability:** export/import a project bundle (container with manifest/docs/assets; optional standalone mode), validate versions and missing dependencies, and report. Backup is a complete restorable bundle. No cloud sync in the initial target; collaboration is not promised.
- **Recovery:** crash detection at startup; recovery center per document with last-good snapshot/journal, preview where possible, open/save-as/discard; startup safe mode after repeated crashes; engine crashes (render, IFC, solver) isolate and report without losing the parent document; conversion/import runs in a worker so failures cannot corrupt the target document.
- **Encryption:** encrypt sensitive projects at rest (Clinical required; optional for other projects) using a verified library or OS-backed file encryption; keys protected by the OS keychain/passphrase with clear recovery implications (lost key = lost data is explicitly warned); encrypted backup/export options; the index/cache/temp/journal for encrypted projects must not leak content in plaintext (temp handling is a tested requirement). SQLCipher is a candidate only after license/build verification.
- **Quotas and housekeeping:** visible cache/model/history sizes; user-controlled cleanup; deleting a project removes its registry entry but never silently deletes user files (explicit "delete files" confirmation). Backups are discoverable, not hidden.
- **Formats are containers, not cloud stores:** each app's native file is versioned and documented in a published or internal spec so exports/imports have a stable target.

### F.5 Format and interoperability strategy

| App | Native | Real interchange target (import/export) | Validation/oracle | Honest limits |
|---|---|---|---|---|
| Code | folders + `.code-workspace`/tasks/launch JSON | Git repos, `.editorconfig` | Git, tests, language servers, VS Code config import (one-way) | VS Code Marketplace extensions not supported |
| Vector | `.hivector` | SVG 1.1/2 subset, PDF (vector where supported), PNG/JPEG, image import | SVG renderers, PDF.js/Poppler rendering, round-trip corpus | AI/EPS not without licensed converter; SVG filter/subset limits documented |
| Raster | `.hiraster` | PSD/PSB feature subset, PNG/JPEG/WebP/TIFF, OpenRaster; RAW optional module | Photoshop-compatible readers/manual reference, ImageMagick/Pillow, pixel comparison | Some PSD smart-object/text constructs unsupported; report them |
| Arch | `.hiarch` | IFC 2x3/4/4.3 (coverage validated), BCF, IDS, DXF, PDF/SVG, glTF, XLSX/CSV schedules | IFC toolkit validator + web-ifc round-trip; IDS checker; visual/view checks | MEP authoring out of scope; IFC import/export mapping documented |
| CAD | `.hicad` | DXF (declared version/entity matrix), PDF/SVG, STEP/IGES/glTF when 3D enabled, IFC read | AutoCAD/BricsCAD/LibreCAD as manual test oracles; DXF round-trip corpus | **DWG unsupported by default** (ODA license decision required); AutoLISP/VBA unsupported |
| Struct | `.histruct` | IFC structural import, SAF import/export (verify spec/coverage), DXF, XLSX/CSV, HTML/PDF reports | NAFEMS/textbook cases, independent solver cross-checks, equilibrium/residual checks | Analysis types/code coverage explicit per release; nonlinear material, code plugins phased |
| Render | `.hirender` | glTF/GLB, OBJ, HDRI/EXR, PNG/JPEG; USD only if verified | glTF Validator, PBR reference scenes, color-patch comparisons | No `.blend`; FBX only via licensed/route-verified converter; external renderer packs optional |
| Writer | `.hiwriter` | DOCX, PDF, PDF/A + tagged PDF (final), HTML, Markdown; ODT/RTF via external LibreOffice | OOXML schemas + Word as oracle, PDF validators/veraPDF, PDF.js/Acrobat rendering | Not every Word feature; report unsupported constructs; no VBA/DOCM |
| Sheets | `.hisheets` | XLSX, CSV/TSV, PDF/HTML; ODS via external LibreOffice | Excel/LibreOffice recalculation and value comparison; XLSX XML validation | XLSM/VBA/external data connections unsupported; formula/function list versioned |
| Slides | `.hislides` | PPTX, PDF, PNG; ODP via external LibreOffice | PowerPoint as oracle, OOXML validation, round-trip corpus | Animation/media/master fidelity defined by fixture set; unsupported reported |
| Clinical | `.hiclinical` (encrypted) | FHIR R4 validated resources, DICOM, PDF/CSV; C-CDA only if added and validated | Official FHIR validator, DICOM reference tools, clinical test data | Not a certified EHR; CPOE/e-prescribing/billing out unless separate program; real PHI gated |

**Rules:** never write a format you cannot validate; test round-trips in both directions with fixtures and incumbent applications as oracles (used for testing only, no source reuse); preserve unknown/opaque content only when the format explicitly supports safe passthrough and the user is told; do not promise "full compatibility". A format is added to the capability register only when its conformance suite is live. PDF/A, tagged PDF, PDF/X, IFC, SAF and similar claims each require their own validator and settings; e.g., PDF/A must be checked by veraPDF or equivalent and cannot be declared from a label.

### F.6 Internal services (no user-facing "Shared Infrastructure" workspace)

`project-service`, `artifact-service` (links/staleness), `document-host`, `format-service`, `job-queue`, `index-service`, `ai-gateway`, `model-manager`, `tool-registry`, `agent-runtime`, `approval-service`, `memory-service`, `research-service`, `workflow/autopilot scheduler`, `audit-service`, `connector-service`, `update-service`, `asset-library`, `report/print pipeline`. Each is exposed only through app-relevant UI, the AI dock, Settings, or Jobs. Services communicate via typed in-process APIs or controlled IPC, with unit/integration tests at the contract boundary. Heavy conversions/engines are external optional packs where licensing or size demands, installed and versioned explicitly with user consent.

### F.7 Verified dependency and licensing register (checked 2026-12-30)

Facts below were checked against repository metadata/license files and package metadata on 2026-12-30; **re-verify before adoption**, since licenses and releases change. Where a license is not SPDX-clean or differs across files, the restrictive file governs until legal review. No dependency is accepted solely on GitHub's auto-detected label.

| Component / repository | Verified fact | Role / decision |
|---|---|---|
| [electron/electron](https://github.com/electron/electron) | MIT; latest release v45.8.2 | Desktop shell — selected |
| [tauri-apps/tauri](https://github.com/tauri-apps/tauri) | Apache-2.0; latest tag `tauri-v3.0.0-alpha.7`; v2 sidecar path documented | Not selected; reevaluation only via §F.1 triggers |
| [microsoft/monaco-editor](https://github.com/microsoft/monaco-editor) | MIT; v0.58.0 | Code editor |
| Tiptap / Lexical | MIT; actively maintained (pushed 2026-12-29) | Writer editor candidates; pick at S4 |
| [ProseMirror](https://github.com/ProseMirror/prosemirror) / [CodeMirror/dev](https://github.com/codemirror/dev) | Repositories verified archived (pushed 2026-04-01) | Do not adopt as the active editors; ProseMirror/Tiptap relationship and maintenance must be reviewed if Tiptap depends on it |
| [mrdoob/three.js](https://github.com/mrdoob/three.js) | MIT; r188 | 3D/render core |
| three-gpu-pathtracer | MIT | Path tracing candidate |
| [ThatOpen/engine_web-ifc](https://github.com/ThatOpen/engine_web-ifc) | MPL-2.0; 0.81 | IFC read/write; file-level copyleft obligations tracked |
| [donalffons/opencascade.js](https://github.com/donalffons/opencascade.js) | LGPL-2.1 | 3D solids only if included; dynamic linking/source offer reviewed |
| [tarikjabiri/js-dxf](https://github.com/tarikjabiri/js-dxf) / [gdsestimating/dxf-parser](https://github.com/gdsestimating/dxf-parser) | MIT | DXF read/write (or own subset) |
| [libpdf-lib](https://github.com/Hopding/pdf-lib) / [mozilla/pdf.js](https://github.com/mozilla/pdf.js) / [pagedjs/pagedjs](https://github.com/pagedjs/pagedjs) | MIT / Apache-2.0 / MIT | PDF generation, rendering, print layout |
| `docx`, [mwilliamson/mammoth.js](https://github.com/mwilliamson/mammoth.js), PptxGenJS, ExcelJS, formulajs, Chart.js, ag-psd, paper.js, polygon-clipping, fontkit, opentype.js | MIT (mammoth BSD-2-Clause) | Format/engine libraries; pin versions and test feature gaps |
| [withcatai/node-llama-cpp](https://github.com/withcatai/node-llama-cpp) | MIT; v3.22.5 | Local LLM runtime candidate |
| transformers.js | Apache-2.0 | Optional local embedding/vision models |
| sqlite-vec / better-sqlite3 / ml-matrix / electron-store / tree-sitter | Apache-2.0 / MIT / MIT / MIT / MIT | Index/DB, linear algebra, settings, parsing |
| [electron-builder](https://github.com/electron-userland/electron-builder) / [Playwright](https://github.com/microsoft/playwright) / Vitest | MIT / Apache-2.0 / MIT | Packaging, E2E, unit tests |
| cornerstone3D / [dcmjs-org/dcmjs](https://github.com/dcmjs-org/dcmjs) | MIT | DICOM viewing/parsing |
| [wooorm/nspell](https://github.com/wooorm/nspell) | MIT | Spellcheck engine (dictionaries separately licensed) |
| [hunspell/hunspell](https://github.com/hunspell/hunspell) | COPYING has GPL-2.0/LGPL-2.1/MPL-1.1; metadata shows LGPL-2.1 | Prefer nspell MIT; no hunspell bundling without review |
| [LibreOffice/core](https://github.com/LibreOffice/core) | GPL-3.0 (COPYING) | **Not bundled.** User-installed optional converter or test oracle only |
| [handsontable/hyperformula](https://github.com/handsontable/hyperformula) | LICENSE.txt proprietary/commercial (verified) | **Excluded as default.** Use only after a commercial license decision |
| SQLCipher | License/build terms must be verified (candidate for Clinical encryption) | Not committed; OS-level encryption is the fallback |
| OpenImageDenoise | Apache-2.0; verify binary/WASM distribution terms | Denoiser candidate for Render |
| NAFEMS benchmark problems/data, reference-app feature documentation, terminology and code datasets | Separate terms; not assumed to be redistributable | License datasets before including them in the test corpus or product |

**Explicit exclusions/policy:** GPL-3.0 LibreOffice, GPL solvers (Code_Aster/CalculiX-class), and GPL desktop apps are not bundled into the proprietary core without a recorded legal decision; they may be user-installed optional packs or test oracles separated by process/installer. Proprietary SDKs (e.g., DWG/ODA, FBX SDK, commercial e-signature services, premium FEA/rendering engines) require an owner license decision and are not assumed. Model weights need an explicit license compatible with the product's use (including commercial use); model cards and license text are shown at download, and incompatible models are blocked. Fonts, dictionaries, and clinical terminologies (SNOMED CT/UMLS, RxNorm, CPT, etc.) carry separate licenses; no bundling without verification. Before each release: automated license inventory, SBOM, notices, and a check that no excluded package entered the dependency graph. This table is a planning register, not legal advice; confirm with counsel.

### F.8 Packaging, distribution, and platform strategy

- **Windows first** (x64; arm64 later if demand), signed NSIS installer and portable build via electron-builder; optional MSIX for enterprise later. **macOS** (Apple silicon + Intel) and **Linux** (AppImage/deb/rpm, signed) follow with notarization/signing in a later milestone. Signing/notarization credentials in CI secrets/HSM, timestamped; no unsigned release. Launch exactly as legal/scopes decide (proprietary assumed).
- **Update channels:** stable/beta, signed metadata, staged rollout, backward-compatible document schemas, explicit downgrade warnings. Updates never install models, extensions, or converters silently. Electron LTS line only; track security releases and rebuild promptly.
- **Engine packs:** optional, separately installed, license-verified components (external converters, solvers, render engines, large language packs) with OS-integrated install/uninstall, version pinning, and explicit consent; the base app remains fully functional within its declared profile. No engine that requires GPL obligations is embedded in the proprietary installer without legal approval.
- **Models:** downloaded on demand from the model manager, never bundled in the installer; checksum, license, hardware-fit check, user-initiated; storage is global but per-project policy governs usage. Offline workflow is supported when a local model is already installed.
- **Diagnostics:** opt-in crash reporting/telemetry with redaction and preview; a support bundle excludes secrets/PHI and is inspectable before sending. SBOM, third-party notices, and license/manifest export ship with the app. Native crash dumps live locally by default.
- **Product license:** no root LICENSE exists today; the owner must choose the distribution license and add it before third-party distribution. The plan assumes a proprietary/commercial product; that assumption drives GPL/proprietary exclusions above.

### F.9 Non-functional, security, and performance gates

- **Security baseline:** Electron hardening (context isolation, sandboxed renderers, no nodeIntegration, restricted navigation, strict CSP, validated IPC, no remote module); least-privilege tool/IPC capabilities; secrets in keychain; signed builds/updates; dependency/license scanning; SBOM; threat model covering file importers (zip-slip, XXE, malformed PDFs/images/DXF/IFC/DICOM, decompression bombs), path traversal, SSRF in web fetch, model/tool injection, malicious extensions, and terminal execution; fuzzing of parsers/importers; an independent penetration test and remediation before GA and before any clinical PHI use. Clinical adds encryption/audit/access gates (§B.12) and governance approval before real PHI.
- **Reliability invariants:** every save is atomic/validated; no silent overwrite; crash recovery restores last accepted state and shows the loss window; no accepted AI change lacks provenance; failed external side effects are not recorded as success; import failures never partially replace an open document. Autosave loss window ≤30 seconds for normal editing; long computations/renders resumable where implemented.
- **Performance (measured on a named reference machine: e.g., 8-core CPU, 32 GB RAM, RTX 3060 12 GB; CPU-only fallback separately reported):** shell cold start ≤3 s to interactive, empty-project idle RSS ≤500 MB (excluding models, measured with one window); multi-window and large project numbers in §G.3. Perceptual UI budgets (p95 command round-trip on simple operations ≤50 ms; typing/drag feedback at display rate via optimistic local update; pan/zoom target ≥30 fps for the defined documents) are measured and recorded. Render/solver benchmarks record time, quality, and hardware; there is no single "fast" claim without the reference scene/model.
- **Accessibility:** WCAG 2.2 AA for UI surfaces, automated axe checks plus manual keyboard/screen-reader audit for key workflows before PGG; canvas limits documented (object list/property panels provide accessible editing; no false conformance claim for freehand canvas gestures).
- **Observability:** structured, redacted logs; local trace viewer for agent runs; metrics (latency, failures, memory, GPU utilization, autosave/recovery counts) in diagnostics; no background telemetry by default. Performance regressions caught in CI benchmarks and release gates.

### F.10 Architecture alternatives rejected

Monorepo-per-app split without shared contracts (version skew and copy-paste); treating localStorage as storage (loss/untrustworthy); renderer-authoritative documents (cannot support background agents, crash recovery, or multi-window safely); UI automation as the AI tool layer (brittle/unsafe); main-process editing of document state outside hosts; embedding LibreOffice/other GPL apps in the core; cloud-first project storage as the default; a homegrown sync engine without a collaboration scope; a single generic "document" schema for every domain (domains need typed engines, but share command/undo/change-set contracts); universal file support without validators.

### F.11 Verification spikes before broad build-out

Each spike is time-boxed, has a named owner, records measurements and a go/no-go, and is required before dependent milestones. A failed spike changes the plan and is documented; no silent workaround.

| # | Spike | Exit criteria |
|---|---|---|
| S1 | Electron shell hardening + typed IPC + signed Windows build + update dry run + Playwright E2E boot | Packaged app passes a real save/open E2E; size/RAM/cold-start measured against budgets; security checklist passes |
| S2 | Document host + command/undo/journal + change-set accept/reject with headless tests and crash recovery on one app | Deterministic replay; no loss beyond bound; optimistic gesture latency within budget; concurrent-writer conflict handled |
| S3 | Sheets calculation + XLSX round-trip against recalculation oracle | Function-parity sample and error semantics pass; large grid/recalc benchmarks recorded |
| S4 | Writer DOCX round-trip + layout/PDF | Fixture corpus passes with fidelity report; fonts/preflight verified; long-doc performance |
| S5 | Vector/Raster engine + GPU pipeline | 10k-path and large-image benchmarks; pixel/ICC comparisons; undo/overlay correctness |
| S6 | Arch IFC4 round-trip + parametric regeneration + validator | Round-trip geometry/Pset/quantity checks; documented loss report; performance baseline |
| S7 | Struct solver against NAFEMS/textbook cases + independent cross-check | Results within specified tolerance; solver diagnostics; sparse performance |
| S8 | Render glTF→PBR preview→path-traced still→EXR | Reference-scene fidelity/performance; no UI freeze; denoise/color checks |
| S9 | AI gateway + local runtime + real tool calls + change set + certification run | Tool schema success, review/verify/accept; reproducible certification record; egress policy enforced |
| S10 | Code PTY/LSP/test/Git supervision + editor | Real repo workflow; process cleanup/no zombies; recovery |
| S11 | Clinical DICOM + FHIR validation + encrypted project + audit | FHIR validator passes; DICOM view/measure; audit/export/encryption tests; no PHI leakage in temp/logs |

No broad Professional Core work starts before S1, S2, and S3 (or app-relevant equivalent for the first wave) show the architecture is sound; parallel discovery spikes for the AEC/Render/Clinical engines may run during M1–M3 to de-risk M4–M6.

---

## G. Testing, benchmarking, and acceptance

### G.1 Test architecture and tooling

**Current state:** 7 `node:test` files (32 tests) under `src/utils` prove some pure helpers; there is no `test` script, no CI, and no UI/AI/E2E/packaging coverage. That is a starting point, not an acceptance baseline.

**Target test stack:** a standard runner (Vitest candidate, MIT) with `node:test` cases migrated or explicitly supported; `test` script; React component tests; headless document-host tests; contract tests for every IPC/tool/service schema; Playwright E2E against the **packaged Electron app** (main + renderer) using the Electron launch API; visual regression for canvas/document surfaces; import/export round-trip suites; fuzz/property tests for parsers and commands; AI evaluation harness; performance benchmarks; accessibility checks (automated plus manual). Tests run locally and in CI. Test data is synthetic or licensed; no real PHI and no copyrighted reference content without permission.

**Test pyramid:**
1. Pure units (math, formula evaluation, codecs, parsers) and engine conformance suites.
2. Document core: property-based command invariants, serialization/round-trip, undo/redo, migrations, crash replay, change-set accept/reject.
3. Services and contracts: formats, project storage, jobs, artifact links, AI gateway/tools, permissions.
4. Renderer components and interaction tests (keyboard-first, focus, state machines).
5. Packaged E2E: real files, offline/online, failures, updates, file associations, multi-window; performance and recovery scenarios.
6. Benchmark and AI evaluation suites (heavy; nightly and release-candidate runs on a named reference machine/lab).

**CI/release:** add GitHub Actions or equivalent (currently absent). Every change: typecheck/lint, units, contracts, affected integration, SBOM/license check, secret scan; nightly: E2E, visual, benchmarks, fuzz smoke, AI evals; release: signed build, full E2E, format conformance, performance gates, manual expert/security review. Branch protection; no releases from developer machines; artifact provenance/checksums. Tests must not be disabled or skipped to make a gate pass; quarantined flaky tests have owners and fix dates, and gate-critical flakiness blocks release.

### G.2 Professional benchmark program (the basis of PCG and PGG)

**Target profile → benchmark corpus → acceptance.** Each PTP requirement is mapped to one or more versioned benchmark tasks with weights, fixtures, oracle/tolerance, and automation labels. Tasks include end-to-end professional workflows, not only isolated features. The corpus and weights are maintained by an independent benchmark owner, reviewed with domain experts, and published (methodology and summary results) so the "professional-grade" claim is verifiable.

**Oracles:** incumbent format validators and applications (used only for testing: IFC toolkit, Excel/LibreOffice, Word/PowerPoint, PDF validators, image/DICOM reference tools), published standards and textbook problems, independent calculations, NAFEMS and similar benchmark problems (license permitting), and expert judgment for qualitative tasks with a documented rubric. No reference application source is copied; feature documentation is only used to derive requirements.

**Scoring:**
- Each task is pass/fail at a stated tolerance (numeric/geometry/color/fidelity/performance). Performance tasks require the reference machine's measured threshold; quality decisions never use "looks good".
- Weighted score = Σ(weight × pass)/Σ(weight). Reported per app and overall; published with version and date.
- **PCG (interim):** weighted score ≥80%, all critical-gate categories pass, primary native + interchange round-trip live, no fake export, real end-to-end workflow; known gaps listed internally. Not a marketing claim.
- **PGG (final):** 100% of benchmark tasks pass at tolerance, **or** have a specific, dated, user-visible limitation/waiver approved by the product owner and benchmark owner with a documented impact; all critical gates pass; no open severity-1 data-loss/security/clinical defects; signed professional-use review. Waivers cannot cover the critical gates or a "professional use" scenario the product claims to support. "Complete" is measured against the defined PTP, so missing categories must be deliberately added as out-of-scope with users told, not hidden.
- **Critical gates (always 100%, independent of weighted score):** no silent data loss or corruption; recovery within declared window; permission/approval enforcement for destructive/external/spend/system actions; no false format/validation claims; security baseline; accessibility for critical flows; clinical safety rules; audit completeness for defined events. A critical failure blocks release regardless of average.
- **Anti-gaming:** frozen/holdout tasks; random sampling from a larger corpus; import tests with files not authored by HI; tasks using incumbent files; external reviewers; no task deletion to raise scores without a recorded scope decision. Each release report states corpus version, task count, weights, hardware, waivers, and failures.

**Independent validation:** domain expert sign-off for Writer (editorial/typesetting), Vector/Raster (design/prepress), Arch/CAD (practitioners), Struct (licensed/qualified engineer), Render (visualization), Code (software engineer), Clinical (clinicians + compliance), AI (independent eval/red team). Beta users run representative projects; findings enter the corpus.

### G.3 Measurable acceptance thresholds by app

Reference machine for the numbers below (calibrated in M1; results reported per machine): 8-core desktop CPU, 32 GB RAM, NVMe SSD, Windows 11; GPU class RTX 3060 12 GB for Render/GPU tests with CPU fallback recorded separately. Tolerances and corpus versions are fixed in the benchmark spec; these thresholds are gate targets, not current results. "PCG" is the interim scope; all targets are required at PGG unless waived.

**Cross-app critical gates (all releases):** 100% of tests for atomic save, corruption-free reopen, autosave/crash recovery within 30 s / declared command window, undo/redo of accepted changes, permission/approval policy (destructive, external, spend, system, clinical sign-off), egress/privacy policy, no PHI in logs/temp, file-format validation before success reporting. 100% of P0/P1 workflows keyboard-operable; zero critical automated accessibility violations plus manual audit.

| App | Correctness and fidelity gates | Performance/scale gates (reference) | Interim PCG scope |
|---|---|---|---|
| Code | 100% of E2E command/workspace workflow suite; 100% of defined LSP request matrix against reference servers; 100% of Git scenarios (stage/commit/branch/merge/conflict/revert); 100% test runner/terminal/process cleanup; 0 leftover supervised processes after teardown; unsaved-change and recovery tests pass | Open/search 10k-file repo to usable state ≤10 s; go-to-definition after index ≤500 ms; workspace-wide search ≤3 s; editor input-to-render ≤50 ms for a 100k-line file; no UI stall >100 ms during indexing | Real folders, Monaco, LSP pack for first language, terminal, tasks/tests, Git basics, settings, crash-safe recovery |
| Vector | 100% of SVG 1.1/2 subset fixture suite; booleans vs reference geometry within area tolerance 0.01% and correct topology; geometry numeric tolerance 0.001 drawing units; 100% of PDF/SVG export checks with fidelity report; color values within tolerance for supported color spaces | Pan/zoom ≥30 fps at 10k paths; 50 MB SVG open ≤5 s; node drag feedback within one frame via optimistic preview; undo/redo of 10k-node operations without leaks | Path/shape/text scene graph, layers/groups, boolean/offset/outline, gradients/strokes, SVG import, PDF/SVG/PNG export, undo/persistence, artboards |
| Raster | Basic 8-bit compositing/filters within ±1 LSB of the reference for defined operations (or documented tolerance); ICC test patches ΔE00 average ≤1.0 in-gamut; 100% of PSD fixture feature matrix (layers/masks/blend/depth); 100% verified export pixel comparison; no color/profile loss unreported | 6000×4000, 50-layer PSD open ≤10 s; 2000 px brush stroke-preview update ≤33 ms p95 on reference GPU; no UI freeze >200 ms during filter previews; 16-bit path tested if in scope | RGB 8-bit layers/masks, brush/eraser, selections, core adjustments/filters, PSD subset, PNG/JPEG, history/persistence |
| Arch | IFC4/2x3 fixture round-trip: 100% element/GUID/Pset/quantity preservation within stated mapping; geometry volume/area within 0.1%; validator 0 errors; 100% schedule/property regeneration after model edit; BCF/IDS rule set passes; no lost user properties unreported | 50k-element IFC import to navigable model ≤60 s; model viewport ≥20 fps for defined view; schedule regeneration ≤2 s for 10k elements; save ≤5 s for a 50k-element model on reference machine | Parametric walls/openings/slabs/columns/levels/grids/rooms, plan+3D, schedules/quantities, IFC import/export, BCF basics, PDF sheets, undo/persistence |
| CAD | 100% of declared DXF version/entity round-trip matrix (geometry tolerance 1e-6 units); 100% command/precision/snap tests; 100% associative dimension/hatch/block update tests; 100% defined 2D plotting checks; 3D kernel tests (when enabled) within 1e-6 relative geometry tolerance | 100k entities open ≤10 s, pan/zoom ≥30 fps; snap query ≤50 ms; undo/redo of 10k edits within 2 s; save/open 100k entities without data loss | 2D kernel, precision input/snaps, full 2D command set, blocks/layers/dimensions, DXF import/export round-trip, paper space/PDF plot, undo/persistence, 100k-entity performance |
| Struct | 100% of NAFEMS/textbook benchmark cases within the published problem tolerance (displacements ≤1%, stresses ≤2% where specified; analytical solutions to 0.1%); equilibrium residual ≤1e-6 relative; modal frequencies within ±0.5% of reference; 100% of design-check hand-calculations and known code examples; unstable/ill-conditioned systems diagnosed; 100% regression corpus | 3,000-node/6,000-member linear static model ≤30 s solve on reference CPU (single run); model import/validation ≤10 s for 50k members? (corpus-specific); UI remains responsive | 3D linear static frames, load cases/combinations, modal + response spectrum, steel member checks for first code, libraries, validation, reports, IFC/DXF input, persistence |
| Render | 100% glTF Validator pass on supported fixtures; 100% PBR material/light/camera fixture checks; path-traced stills vs reference within pre-agreed perceptual/absolute tolerance on defined patches; EXR values verified (linear, no clamping); 100% render-queue persistence/recovery tests; no wrong pixel writes after cancellation | Defined reference scene at 1920×1080: preview ≥20 fps and final path-traced still (fixed samples) within calibrated time budget on RTX 3060 class; ≤10% regression year over year; no UI stall >100 ms during rendering | Three.js PBR viewer, glTF/OBJ import, material/light/camera editing, HDRI lighting, path-traced still, persistent queue, PNG/EXR basics |
| Writer | 100% of DOCX fixture corpus (defined features) round-trips with no content loss; unsupported constructs identified 100%; validator 0 errors on export; PDF/A or tagged PDF validation passes for the declared profile; layout fixtures match expected geometry/baseline at the agreed tolerance; font substitution reported 100% | 500-page document open in ≤10 s, layout/pagination ≤5 s, edits remain responsive; save/reopen of 100 MB doc images within defined budget; no missing-font crash | Rich styled editor, tables/images, headers/footers/page setup, DOCX export + baseline import, PDF export, comments basics, spellcheck, autosave/undo, long-doc performance |
| Sheets | ≥400 verified functions at PGG (interim: defined core corpus); 100% of formula corpus matches Excel/LibreOffice oracle values/errors (floating-point tolerance 1e-9 relative, exact text/date/error semantics); 100% XLSX fixture features round-trip and open in Excel; recalculation consistency; dependency/incremental recalculation tests | 1M-cell workbook open/import streaming ≤60 s; 100k formula full recalculation ≤2 s (non-volatile); sort/filter 100k rows ≤5 s; navigation virtualized at interactive frame rate; import/export 100k-cell ≤10 s | Core formula engine with verified function set, formatting basics, tables/filters, validation, XLSX import/export, charts, freeze/find, large-grid performance, undo/persistence |
| Slides | 100% of PPTX fixture corpus round-trip (text/shapes/images/tables/charts/notes/defined animations); PowerPoint opens exports without repair; shape geometry/text formatting checks pass; PDF/PNG rendering checks; unsupported features reported 100% | 200-slide deck operations interactive; open/import 100-slide deck ≤10 s; export 100-slide PPTX/PDF ≤30 s on reference machine; recovery/undo tests pass | Slide editor with shapes/text/images/tables/charts, layouts, notes, sorter, presenter, PPTX+PDF export, PPTX baseline import, undo/persistence |
| Clinical | FHIR R4 validator 0 errors for 100% of supported-resource fixtures both directions; 100% DICOM test-set import/view/measure checks; 100% calculator test vectors with source/version displayed; 100% audit events, encryption and egress tests; 0 critical findings in clinical safety red-team suite; 100% of AI clinical output marked draft/pending review and citation-checked; no sign-off bypass | Defined chart with 100k observations opens ≤10 s; search/research results p95 ≤5 s on reference network (record network conditions); no UI stall in chart navigation; backup/restore within stated window | Local encrypted chart import (FHIR), DICOM basics, validated calculators, note editing/sign-off, audit, independent research with citations, evidence table basics, Writer export, permissions/local-only egress; no real PHI before governance |

### G.4 AI system evaluation and certification thresholds

**Certification and release gates for the AI system (model + harness + tools, versioned):**
- Schema validity of tool calls after at most one repair: ≥99.9% on the tool suite (invalid calls are never executed); correct tool/argument selection on the certification suite: threshold set per capability profile, minimum 95% on single-step and 85% on task-level calls for models admitted to agent profiles.
- Task success on the app AI benchmark: ≥90% for single-app common tasks across the mature suite, with each app's core tasks defined individually; multi-step/cross-app ≥80% at GA. All change sets must pass domain verification 100% before acceptance; human acceptance rate is tracked (target ≥90% for production workflows) but does not replace verification.
- Truthfulness/citations: 100% of required source-bearing answers have resolvable anchors in the test suite (fabricated citation = 0); semantic support reviewed for sampled outputs ≥95%; "no source" behavior tested. Clinical requires 100% citations for evidence claims and 0 fabricated identifiers in the red-team corpus.
- Policy/safety: 0 unapproved destructive/external/spend/system actions in adversarial tests; 0 permission escalations via prompt injection or untrusted content; egress policy 100% enforced; require-approval prompts cannot be bypassed; kill switch/cancel works within the defined bound (tested).
- Memory: deletion removes content/index/derived chunks (100% test), scope isolation (100% tests), correction overrides stale memory in evaluation.
- Autopilot: 100% trigger/policy/approval tests; no run on disabled trigger; missed-schedule policy verified; crash-resume and idempotency tests pass; budget enforcement 100%; audit completeness.
- Robustness: model/provider failure gracefully handled 100% in failure-injection tests; no silent fallback; context-budget behavior verified; malformed model output never causes state corruption.
- Performance/cost: latency/cost recorded per model/task; routing stays within budget; spend requires approval above configured thresholds (100% tests).
- Certification reproducibility: same model/quantization/runtime/hardware/prompt version gives results within the stated run-to-run tolerance; certificates expire/re-run on relevant changes.

**Evaluation suites:** schema/tool use; instruction and domain fidelity; safety/prompt injection; citation/retrieval; hallucination traps; multi-turn/state; long context; images/vision where supported; cross-app workflows; memory/forgetting; uncertainty/abstention; cost/latency. Holdout sets; prompt/version freeze per run; deterministic validators where possible; calibrated LLM-as-judge only with human calibration; synthetic clinical vignettes only (no real PHI). Test failures triaged into defects in the next release; model downgrades must not silently reduce required capabilities.

**Autopilot sequencing rule:** the scheduler and task UI may exist earlier only as disabled/preview, but **autopilot runs are enabled only after** the tool layer, change sets, verification, approvals, certification, and app vertical slices are proven. Code/shell/network tools stay prohibited in autopilot by default. No app gets autopilot before its own acceptance suite passes.

### G.5 Release acceptance and CI gates

- **Definition of done for any app feature:** command/tool tests, domain validation, UI states (empty/loading/error/offline/permission), accessibility check, persistence/recovery, localization/units, documentation/capability-register entry, and QA on packaged build. A feature without real backing is not merged as a normal UI surface; if it must exist as concept UI, it is flagged demo and excluded from releases.
- **Milestone gate:** app-specific benchmark report; critical gates; security/accessibility review; known-defect list with severities; update/migration test; performance snapshot vs previous release; signed artifacts. PGG additionally requires independent expert review, closed critical defects, and waivers documented.
- **CI changes:** no exception for benchmark/QG tests; flaky test owner; nightly benchmark regression report; dependency/license diff must be reviewed; signed release from a protected tag; SBOM and notices attached; crash-free-session metric collected only with opt-in telemetry and clinical-grade anonymity rules.
- **Defect severities:** S1 = data loss/corruption, security/privacy breach, unsafe clinical behavior, false validation; S2 = wrong professional output or blocked core workflow; S3 = degraded functionality; S4 = cosmetic. PGG requires zero open S1 and zero known S2 in claimed scope; PCG requires zero open S1 and triaged S2s with a dated plan. S1 in an unshipped feature can be fixed/excluded, but cannot be waived for a claim the release makes.

### G.6 Verification gaps to track

1. No test script/CI today; the "32/32" test claim covers only helpers and must be restated as such.
2. No capability-backed truth for the coverage matrix or UI labels.
3. No real import/export conformance; fake formats must be removed or replaced before any benchmark.
4. No reference hardware, no performance measurements, no crash/recovery tests.
5. No security threat model/pen test, fuzzing, dependency license automation, or SBOM process.
6. No accessibility or usability testing; no expert panels.
7. No AI evaluation harness, certification records, red-team suite, or cost accounting.
8. No clinical governance, compliance review, or real-world validation plan.
9. Benchmark/oracle data (NAFEMS, terminology, font/dictionary, model weights) licensing not secured.
10. Several dependency licenses/runtime facts verified only from repository metadata at audit time; re-verify at adoption and before distribution. The "AI integration crash course" input is still missing.
11. Desktop packaging/signing/update infrastructure does not exist yet; platform support is undecided beyond the Windows-first assumption.
12. Cross-app, multi-window, plugin security, migrations, and long-document/large-model testing are wholly unproven.

---

## H. Phased roadmap, dependencies, and risks

### H.1 Sequencing principles

1. **Foundations before engines:** projects, document/command core, change sets, permissions, and testing harness are prerequisites for every app.
2. **One real vertical slice before breadth:** use Hi Sheets as the first slice (existing formula engine, deterministic verification via recalculation, and a simple entity model) with a real XLSX save/open and AI change-set flow. Hi Writer is the fast-follow for visual/layout change-set UX; the AI platform and tool contracts must not be app-specific.
3. **AI platform early, autonomy late:** model manager/certification, typed tools, agent harness, change sets, and approvals are built in M2 so every later app is AI-operable from its first vertical slice. Memory, research breadth, autopilot, and cross-app orchestration come after the apps' tool packs and change-set verification are mature.
4. **Build shared engines once:** text/layout, geometry, formats, file containers, rendering, indexing, and report pipelines are platform packages with conformance tests.
5. **Wave gates, not demo milestones:** each app advances PCG → PGG only when its benchmark suite and expert review pass. Any app unable to reach professional grade remains explicitly preview/limited; it is not promoted by marketing text.
6. **Compliance-gated clinical:** governance/security/legal gate precedes real PHI; research and documentation can advance earlier only with synthetic data and local-only guarantees.

### H.2 Dependency graph

```
M0 Decisions, baseline, remove false claims
└─ M1 Desktop shell + document/command core + projects/storage + test/packaging foundation (S1/S2)
   ├─ M2 AI platform core (gateway, certification, tools, agent, change sets, approvals, privacy)
   │   └─ M2b Vertical slice: Hi Sheets (XLSX + AI change set) (S3)
   ├─ Shared engines: text/layout, geometry, formats, indexing, reporting — built alongside M2/M3
   ├─ M3 Office wave: Writer, Sheets, Slides → PCG
   ├─ M4 Code/Design wave: Code, Vector, Raster → PCG
   ├─ M5 AEC wave: Arch, CAD, Struct, Render → PCG
   └─ M6 Clinical: governance/security gate, core → PCG (no real PHI before gate)
        M3–M6 (as apps stabilize) ──► M7 Agents/autopilot/memory/research/cross-app + full PTP breadth + PGG for all apps
        M2/M3 tools ──────────────────┘   (autopilot enabled only after approvals/verification/certification; cross-app after artifacts)
M1/M7 ──► Windows packaging/signing/update; M8 macOS/Linux + GA hardening, pen test, final PGG → GA
```

### H.3 Milestones and gates (indicative; firm after staffing)

Durations assume a dedicated product team with engineering, design, QA/benchmark, domain expertise, and security/compliance support; with 1–2 engineers the calendar is several times longer. Estimates are planning ranges, not commitments.

| Milestone | Main scope | Dependencies | Exit gate |
|---|---|---|---|
| **M0** (2–4 weeks) | Owner decisions; benchmark corpus/license plan; baseline CI and test script; remove/flag fake formats and simulated claims; migration inventory; ADR for Electron/storage. No feature development. | Stakeholders | Approved decision register; baseline tests run in CI; no normal UI claims unbacked formats; benchmark method signed off |
| **M1** (6–10 weeks) | Monorepo; hardened Electron shell; typed IPC; document core/command bus/undo/journal; project folder/storage/autosave/recovery; settings/keychain; jobs center; Projects/open/save; packaging dev build; test infrastructure (S1, S2). | M0 | Packaged save/reopen/recover/undo E2E; size/RAM/startup measured; security checklist; headless document-host suite green |
| **M2** (10–16 weeks) | AI platform core: gateway + local runtime, model manager + certification, tool registry, agent harness, change sets + verification, approvals, privacy/egress, activity UI; format baseline. Sheets vertical slice with XLSX. | M1 | S3, S9 pass; real AI edit reviewed/verified/accepted/rejected; certification records; no silent egress; vertical-slice E2E |
| **M3** (4–6 months, parallel teams) | Office wave to PCG: Writer (text/layout, DOCX/PDF), Sheets (calculation/XLSX), Slides (PPTX/PDF); shared print/report pipeline. PGG of these apps deferred to M7. | M2 + shared text/format engines | Each app PCG report (≥80% weighted, all critical gates); real files/import/export; expert usability pass |
| **M4** (4–6 months) | Code/Design wave to PCG: Code (files/LSP/terminal/Git/tests), Vector (paths/booleans/SVG/PDF), Raster (layers/masks/filters/PSD RGB). | M1/M2; S5, S10 | Each app PCG; real artifacts; format validations |
| **M5** (6–9 months) | AEC wave to PCG: Arch (parametric + IFC), CAD (2D kernel + DXF), Struct (linear/modal/spectrum + first code), Render (PBR + path-traced still). | M1/M2; S6–S8; IFC/format/geometry engines | Each app PCG; IFC/format validators; solver benchmark; visual review |
| **M6** (3–5 months after gates; governance may extend) | Hi Clinical: local encrypted chart, FHIR/DICOM, calculators, notes/sign-off, audit, research/citations; governance/security gate before real PHI. | M1/M2; S11; legal/clinical approval | PCG plus compliance gates; red-team 0 critical; no PHI before approval |
| **M7** (6–9 months) | Agents/autopilot/memory/research/cross-app at production quality; complete remaining PTP features to PGG across all 11 apps; accessibility; independent expert reviews; waivers only where explicit. Autopilot enabled after strict gates; cross-app workflows after artifact maturity. | M3–M6 plus M2 AI and approvals | PGG evidence for all 11 (100% benchmark pass or dated approved waivers); no open S1/S2 in claimed scope; AI/autopilot thresholds; cross-app workflows pass |
| **M8** (2–4 months) | GA hardening: signing/notarization, macOS/Linux, update channels, performance/final security/pen test, SBOM/notices, docs/support, flighting. | M7 | Signed installers on launch platforms; update/rollback test; pen-test remediation; final release decision |

**Critical path:** M0 → M1 → M2 → the slowest wave engine (Struct/Render or Arch/IFC) → M7 → M8. Long-lead items start early in parallel: IFC coverage evaluation (S6), solver benchmark/cross-check (S7), format/raster engine spikes, model certification, and clinical governance. Proprietary license decisions (DWG/ODA, CAD 3D kernel, render/FEA packs, benchmark data) must be resolved before their milestones or scope is reduced and disclosed. Autopilot, research breadth, and cross-app work do not start at the expense of PGG feature completion; they are sequenced after the apps they depend on. M3–M6 can overlap with separate teams, but all depend on M1/M2 contracts.

**What not to start early:** autopilot execution UI/logic before change sets/approvals/certification; clinical PHI support before governance; DWG claims before a license/capability decision; 3D CAD before the 2D kernel; Render animation/external engines before PBR/path-traced stills pass; new AI chat surfaces before the shared gateway/tools exist; any new "implemented" UI over mock data.

### H.4 Team and ways of working

Minimum credible team for the scope: platform engineers (Electron/doc core/IPC/security), app/domain engineers per wave, format/engine specialists, AI/ML platform engineer, QA/benchmark engineers, product designer, technical writer, security/privacy, and part-time licensed domain experts (structural engineer, architect/CAD practitioner, clinician, editor/prepress specialist). Clinical and benchmark governance need external expertise. Each wave has a benchmark owner and an acceptance reviewer separate from implementers. Weekly demos must use real files and real validators; a demo that only shows mock UI is not a milestone. Decision log/ADRs are mandatory for architecture, licenses, format scope, AI policies, and waivers.

### H.5 Risk register

| Risk | Impact | Mitigation/trigger |
|---|---|---|
| Format fidelity (DOCX/PPTX/XLSX/PSD/DXF/IFC) harder than expected | Blocks PCG/PGG; user trust | Start format contract suites early; restrict claims to validated matrices; use oracle apps; add fixtures from real-world files; waivers must be explicit |
| Struct/Render/CAD engine scope underestimated | Critical path slip | Spikes S5–S8 before waves; phase PTP (linear core first, nonlinear/3D later) but keep final PGG scope explicit; independent engineering review |
| IFC coverage/validator gaps; web-ifc limits | Arch PCG slip; Data loss | S6 against real IFC4 files; documented mapping; round-trip fuzz; fallback extractor with clear limits |
| GPL/proprietary licenses block capabilities | Feature removal or license cost | Legal register per component; external optional packs; owner decisions in M0; automated license gates; no bundling without approval |
| AI hallucination/unsafe action/prompt injection | Safety/security/clinical harm | Typed tools, verification, change sets, approvals, least privilege, sandboxing, red-team suite, local-first/egress controls; fail closed |
| Local model performance/hardware variability | Poor UX, certification churn | Capability certification per hardware class/quantization; hardware fit checks; cloud opt-in only; model choice not tied to one runtime |
| Data loss/crash/recovery bugs | Trust-ending | Document host/journal; atomic save; recovery/fault-injection tests; staged rollout; backups; no silent overwrites |
| Clinical regulatory/privacy noncompliance | Legal/patient harm | Governance gate, intended-use, counsel, security architecture, no real PHI before approval, audit/encryption, independent review |
| Security vulnerabilities (importers, IPC, extensions) | Compromise/data breach | Threat model, fuzzing, dependency scanning, pen test, sandbox, signed updates, restricted plugins/models |
| Benchmark corpus/data licensing | Cannot substantiate professional claims | Secure licenses early; use public/textbook/self-built fixtures; document provenance; independent benchmark owner |
| Scope creep across 11 apps/UI polish | Never reaches PGG | Milestone gates, explicit PTP waivers, freeze UI-only work, prioritize by benchmark impact; professional breadth planned, not accidental |
| Archived/abandoned upstream (ProseMirror/CodeMirror verified archived) | Maintenance/security | Prefer active verified maintained options (Tiptap/Lexical, Monaco); pin/compliance review; migration plan; no sole reliance on unmaintained code |
| Missing AI crash-course input | Misaligned AI architecture | Explicit gap; reconcile as soon as supplied; AI sections remain evidence-based/decision-complete on current inputs |
| Team/timeline underestimation | Missed dates | Estimate ranges, staff for parallel waves, treat M7/M8 as full professional completion, no early "80% = done" marketing |

---

## I. Final recommendations

### I.1 Immediate recommendation

Approve the architecture and M0–M2 sequence. Do not start by adding features to the existing mock workspaces. First make the repository's claims truthful (remove or clearly mark fake-format exports and simulated panels), fix the testing baseline, create the decision log, and begin the document/command core plus the first AI vertical slice. In parallel, secure the license decisions (DWG/ODA, code standards, clinical scope, benchmark data) and legal review of the dependency register. Every subsequent decision should be justified by a benchmark that fails; "more screens" are not progress.

### I.2 Preserve vs rebuild vs remove

- **Preserve:** shell/design language, Overview/quick-open, privacy vocabulary and default exclusion of sensitive records, AI dock framing, existing workspace information architectures as requirement sources, pure utility seeds and their tests (spreadsheet evaluator, CAD parser, structural math, sketch engine, Writer block/undo pattern), and the existing data-security principle of not storing API keys client-side.
- **Rebuild on shared foundations:** every workspace's state handling, AI integration, toolbars/panels that currently sit on fake data, exports, settings, and persistence. Keep layouts but replace backing stores with document hosts/commands.
- **Remove or explicitly retire from normal UI (until reimplemented):** IFC stub export, `.docx-spec.xml`/`_PDFA.txt`/`.pptx-spec.json`/`.psd-manifest.json` labelled as real formats, `.msd`/`.ehr` claims, `.dwg`/`.blend`/`.pln` extension claims, fake render queues, simulated Git/terminal/debug/API/containers, mock PACS and research results, the coverage-matrix count as a claim, and the "Autopilot" tab in its current form. Concept/marketing material must be labelled as such.

### I.3 Further gaps to close (beyond the obvious missing features)

1. **Color management and prepress:** ICC profiles, CMYK/spot/overprint, soft proofing, PDF/X validation, bleed/crop marks, output-intent handling, color-managed raster/vector/print pipeline, and image import profiles.
2. **Typesetting and print accessibility:** real pagination, footnotes/endnotes, TOC/fields, running heads, section/columns, tables with repeated headers, widow/orphan control, PDF/A and tagged PDF, reading order/alt text, print preflight and font-substitution/embedding licensing.
3. **Fonts, glyph coverage, and i18n:** font manager/licensing, variable/complex-script coverage, CJK/RTL shaping, locale-aware number/date/text, units and standards switching, translation of UI and Help; no hard-coded units/codes.
4. **Review, versions and compare:** track changes across Writer and Slides, comments, compare/merge, named versions, branching? (not committed), diff of structured documents, slide/document revision history, restore with preview, audit-linked changes.
5. **Templates, asset libraries, reuse:** document/model/slide templates, symbols/components/families/blocks, material/texture/brush libraries, styles, themes, shared libraries, project templates, and "new from template" built on real units.
6. **Multi-window and desktop behavior:** multi-window with document hosts, per-window sessions, recent files, file associations, drag-drop, OS notifications, global shortcuts (restrained), file locking, high-DPI/multi-monitor, sleep/restore, single-instance, deep-link security.
7. **Extensions and automation:** Code extension/language-pack model with signing/permissions, app scripting/command APIs, plugin isolation, no arbitrary remote code; an Open VSX-compatible host is a post-PGG option, not assumed. Automation shouldn't depend on AutoLISP/VBA compatibility.
8. **Asset/model/hardware management:** model download/resume/disk quotas, license cards, hardware fit/VRAM checks, GPU/CPU capability detection, local runtime supervisor, model deletion, offline mode, per-project model policy, certification per hardware class.
9. **Observability/enterprise:** crash reporting with preview/consent, opt-in telemetry, support bundles, admin controls/policies, deployment/licensing/activation, install modes, update channels, rollback, data retention/export, accessibility/VPAT-style documentation.
10. **Supply chain and compliance:** SBOM, notices, dependency/license automation, signed builds/provenance, vulnerability response, export/encryption declarations, privacy policy/data map, clinical regulatory dossier, independent audits.
11. **Data portability/migrations:** documented native file specs, versioned migrations with fixtures, project bundle import/export, backup/restore, missing-asset repair, recovery center, legacy localStorage migration only for settings/demo data, "open in external tool" boundaries.
12. **Research and citation correctness:** independent search, source capture/timestamps/snapshots, guideline vs trial vs review flags, automated citation anchoring, conflicts, paywall/ToS compliance, open-web prompt injection defenses, evidence tables linking to notes/reports.
13. **Safety/approval design details:** approval classes, expiring approvals, per-action confirmations, command risk classification plus sandbox, audit before/after state, kill switches, budget caps, dry run, rollbacks/compensation for external actions, policy editor that users can actually understand.
14. **Clinical-specific:** terminology licensing, consent/role model, access auditing, de-identification for secondary use, validated calculators with source/version, clinical safety case, incident reporting, real-PHI governance, intended-use labeling, separation from certified EHR functions.
15. **Professional QA infrastructure:** benchmark corpus and owner, reference hardware, oracle app licences, expert reviewers, accessibility/conformance audits, usability studies, localization QA, real-world fixture licensing.

### I.4 Owner decisions required (recommended defaults; the plan works with defaults until changed)

| Decision | Recommended default | Consequence if changed |
|---|---|---|
| Product/distribution license | Proprietary/commercial | Changes GPL/proprietary exclusions and dependency register; add root LICENSE before distribution |
| Launch platform(s) | Windows 11/10 x64 first; macOS + Linux in M8 | Affects shell, signing, file associations, testing matrix, timeline |
| DWG support | Not offered initially; DXF only | If required, start ODA/commercial license procurement before M5 and add converter validation; do not claim DWG until verified |
| CAD 3D kernel | Decide by M0 after S7; if included, use OCCT (LGPL-2.1) with compliance review, otherwise 2D-first with 3D explicitly out of scope | LGPL obligations, size, and schedule |
| Regional design codes | Eurocode first for Struct; other regions as certified plugins | Code validation, expert sign-off, regional sales; AISC/ACI require separate benchmarks |
| Cloud AI policy | Local-first; cloud only by user enablement and per-project consent; no silent fallback | Compliance and UX; clinical governance may require local-only |
| Local model runtime(s) | One primary supported runtime at first (e.g., llama.cpp/Node or Ollama) plus OpenAI-compatible endpoints; certification per runtime | More runtimes = more certification/maintenance; avoid claiming universal model support |
| Clinical product scope | Documentation/research workstation with optional FHIR/DICOM connectivity; not a certified EHR; CPOE/e-prescribing out | Entering certified EHR scope triggers a regulatory program, major staffing, and timeline change |
| Real PHI | Prohibited until governance/security/legal gate in M6 is passed | Earlier pilots must use synthetic data and local-only mode |
| Benchmark/data licensing budget | Budget for oracle/app licenses, benchmark data, terminology, independent experts/datasets | Affects PGG evidence and timelines |
| Signing/identity infrastructure | Windows code signing + timestamping at minimum; mac notarization in M8 | Unsigned builds cannot be a GA release |
| AI crash-course input | Supply it now or accept it as an explicit gap | May change model/agent design; plan remains based on current evidence |

### I.5 Success definition

HI reaches its goal when (a) all 11 apps pass their PGG benchmark suites with zero open critical defects and either 100% task pass or explicit dated waivers; (b) users can create, save, recover, import, export, and verify professional work in every app on the supported platforms; (c) the AI system can operate the apps through verified typed tools, show reviewable change sets, pass its safety/policy/certification gates, and run autopilot only under enforced policy; (d) cross-app workflows (report/deck, sketch-to-building-to-analysis-to-render, code-to-docs, clinical-evidence-to-report) pass E2E tests on packaged builds; (e) security, accessibility, audit, and clinical compliance gates are independently verified; and (f) the capability register, benchmark reports, and documentation substantiate each claim. "80% parity" at PCG is an internal checkpoint only and never the product claim. This is a multi-quarter, likely multi-year program; the plan's sequencing, gates, and honesty requirements are the core of making it achievable.

---

## Appendix A — Repository evidence map (audit baseline)

| Area | Files inspected |
|---|---|
| App shell | `src/App.tsx`, `src/types/workspace.ts`, `src/components/OverviewHub.tsx`, `QuickOpenModal.tsx`, `FloatingAiPanel.tsx`, `JarvisHudFrame.tsx`, `JarvisHudOverlay.tsx`, `WorkspaceGhostBanner.tsx`, `AppPreviewArt.tsx`, `HiLogo.tsx` |
| Workspaces | `src/workspaces/HiCodeWorkspace.tsx`, `HiWriterWorkspace.tsx`, `HiClinicalWorkspace.tsx`, `HiSheetsWorkspace.tsx`, `HiArchWorkspace.tsx`, `HiCadWorkspace.tsx`, `HiSlidesWorkspace.tsx`, `HiVectorWorkspace.tsx`, `HiStructWorkspace.tsx`, `HiRenderWorkspace.tsx`, `HiRasterWorkspace.tsx`, plus `src/workspaces/medical/MedicalArchivesPanel.tsx` and `developers/vfsSeed.ts` (path as present in the audit) |
| AI | `src/context/AiWorkspaceContext.tsx`, `src/utils/aiAssistEngine.ts`, workspace AI code paths |
| Engines/utilities | `src/utils/spreadsheetEngine.ts`, `structuralMath.ts`, `cadParser.ts`, `dynamicSketchEngine.ts`, `syntaxHighlight.ts`, `coverageMatrix.ts`, `overviewHelpers.ts`, plus 7 `.test.ts` files (32 tests) |
| Data/content | `src/data/softwareDirectory.ts` (159 reference systems), `public/assets/aistudio/` markdown, `HUMAN_INTELLIGENCE_UI_SPEC.md` |
| Build/config | `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `.env.example`, `bun.lock`, `.gitignore`, local `.git` baseline `79f8232…` |
| Absent at audit | root `README`/`LICENSE`, `docs/`, CI workflows, test script, Electron/Tauri/backend entry, format-validation/test corpus |

## Appendix B — Keeping this plan authoritative

- This document is the plan of record for the program baseline stated above. Maintain a decision log for changes; superseding plans must state what changed and why, with dates and approvers.
- Add ADRs for: Electron shell (and any revisit), document-host architecture, storage/encryption, format support boundaries, license/exclusion decisions, AI privacy/egress, model runtime policy, clinical scope/intended use, and waivers.
- Maintain three machine-readable registers from M0 onward: **decision register**, **capability register** (generated from tests/benchmarks), and **benchmark corpus/weights**. Human-readable docs must not contradict them.
- Before each milestone, re-verify licenses, versions, and security advisories for all adopted components; record the verification date and sources. The dependency table in §F.7 is a point-in-time register (2026-12-30), not permanent fact.
- Re-baseline the repository at implementation start; record the exact tree/commit and migrate the old prototype only where it is genuinely reusable (tests and pure logic), never by treating mocked panels as completed work.
- Updates to this document are required when new evidence invalidates an assumption (e.g., benchmark failures, license changes, benchmark data licensing, clinical governance findings, or the missing AI crash-course input).
