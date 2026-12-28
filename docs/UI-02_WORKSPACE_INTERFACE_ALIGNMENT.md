# UI-02 — Full Workspace Interface Alignment and Recomposition

**Status:** Implemented and verified on branch `freepi/ui-02-workspace-interface-alignment`.
**Owner:** HI lead engineering agent. **Sprint:** UI-02 (cross-cutting, does not renumber S0–S20).
**Depends on:** UI-01 shell, S3 Folio navigation, S5 spreadsheet work.
**Capability IDs touched:** none are re-statused. UI-02 changes presentation and navigation only.

## Objective

Give all six professional workspaces a complete, navigable interface structure inside the unified Folio shell, preserve each discipline's own working surface, and make every capability that has no interface visibly honest instead of simulated.

Shared Infrastructure was a seventh topbar destination. It is now the platform-services and administration layer: a services control in the shell opens the existing infrastructure screen as an overlay, and it is no longer a workspace id or a nav destination.

## Product model (reconciled)

- Exactly six workspaces: Office, Code, Design, Architecture Drawing, Research, Clinical.
- `WorkspaceId` in `app/src/lib/types.ts` contains only those six. `SHARED_INFRASTRUCTURE` is a `ServiceScope`, not a workspace.
- The topbar renders Home plus the six workspaces, then a separate **Shared services** control, search, engine readiness, theme and help.
- `features` and help text that said "seven workspaces" were corrected.

## What changed

| Area | File | Change |
| --- | --- | --- |
| Module registry | `app/src/lib/workspaceModules.ts` | New. Per-workspace module lists with label, summary, icon, capability IDs and an explicit `surface: available \| partial \| none`. Maps open-file tool ids to modules. |
| Module frame | `app/src/components/WorkspaceFrame.tsx` | New. `useWorkspaceModule` persisted selection, keyboard-navigable `WorkspaceModuleBar` (arrow/Home/End), status dots and legend, and `ModulePlaceholder` that renders the manifest's capability record. |
| Shared services | `app/src/components/ServicesPanel.tsx`, `app/src/components/AppShell.tsx` | New overlay that hosts the existing `Infrastructure` screen. Removed the infrastructure nav destination and `workspace === 'shared-infrastructure'` branch. Added the topbar services control. |
| Shared context | `app/src/lib/context.tsx` | `OverlayName` gains `'services'`. |
| Styles | `app/src/styles/ui-02.css` (imported in `main.tsx`) | Module bar, tabs, dots, placeholder, capability chips, services modal, responsive rules. |
| Types and help | `app/src/lib/types.ts`, `app/src/lib/help.ts`, `app/src/workspaces/Home.tsx`, `app/src/components/Overlays.tsx`, `app/src/styles/app.css` | Six-workspace wording; services layer description. |
| Office | `app/src/workspaces/Office.tsx` | Module bar for its eight modules. Documents, Spreadsheets and Relational data keep their working surfaces; Presentations, PDF, Diagrams, Calendar and Tasks show the manifest-backed placeholder. Removed the now-unused PDF/diagram tool code and the PdfViewer import. |
| Code | `app/src/workspaces/Code.tsx` | Module bar with eleven modules. Editor, Project, Terminal and Git remain operational (terminal/Git are now peer modules, not a temporary dock). `.NET` shows detected SDK state; Language, Debug, Runner, Tests, HTTP and Notebooks show placeholders. |
| Design | `app/src/workspaces/Design.tsx` | Module bar with eight modules. Assets and 3D modeling keep their surfaces; Raster, Paint, Vector, Layout, Interface and Animation show placeholders. |
| Architecture Drawing | `app/src/workspaces/Architecture.tsx` | Module bar with six modules. Models keeps the stored-file list and the honest "engine not built" note; the other five show placeholders. |
| Research | `app/src/workspaces/Research.tsx` | Module bar with seven modules. References, PDF and Writing keep their surfaces; Citations, Publishing, Literature review and Data analysis show placeholders. |
| Clinical | `app/src/workspaces/Clinical.tsx` | Module bar with seven modules. The training gate still comes first. Patients, Chart and Notes use the existing synthetic chart; Audit shows the local audit trail; Orders, Imaging and Reports show placeholders. |

## Honest-state rules

1. Capability status always comes from the generated manifest; UI-02 never edits a capability status.
2. A module with `surface: 'none'` shows a **Not available in this build** panel: module summary, capability table (ID, title, manifest status, evidence), and the build boundary. It creates no documents, records or success states.
3. Existing working tools keep their real behaviour. Where a module has an interface but not the engine (for example `.NET SDK detected`), the text states exactly what is and is not present.
4. Clinical shows the synthetic-data gate before any chart surface and names the planned sprint for the synthetic generator.
5. Shared Infrastructure is labelled an administration layer in the overlay heading and description.

## Modules per workspace

| Workspace | Modules |
| --- | --- |
| Office | documents, sheets, presentations, pdf, diagrams, data, calendar, tasks |
| Code | editor, project, terminal, git, language, debug, runner, tests, dotnet, http, notebooks |
| Design | assets, raster, paint, vector, layout, interface, animation, modeling |
| Architecture Drawing | models, cad, ifc, coordination, parametric, documentation |
| Research | references, pdf, writing, citations, publishing, review, analysis |
| Clinical | patients, chart, notes, orders, imaging, reports, audit |

## Accessibility and desktop behaviour

- The module bar is `role="tablist"` with `role="tab"` buttons; the active tab is the only tab stop (roving tabIndex). ArrowLeft/ArrowRight cycle and focus the selected tab; Home/End jump to the ends.
- Each tab's `aria-controls` points to the id of its panel; `ModulePlaceholder` renders `role="tabpanel"` with `aria-labelledby` to its own heading.
- Status is not colour-only: the dot is accompanied by a per-tab `title` naming the surface state and the capability status, and the legend names the three dot states.
- The bar scrolls horizontally when needed and the meta/legend drop out below 1180px/900px so the working area keeps its width.
- Focus rings come from the existing `--focus` token.

## Verification

Run on Windows, 2026-12-28, branch `freepi/ui-02-workspace-interface-alignment`.

| Check | Command | Result |
| --- | --- | --- |
| TypeScript | `npx tsc --noEmit` (in `app/`) | Pass |
| Frontend tests | `npm test` | 93 passed, 0 failed (adds `tests/workspace-modules.test.ts`, 6 cases) |
| Production build | `npm run build` | Pass, 606 modules |
| Rust tests | `cargo test` (in `app/src-tauri/`, workspace-local `TEMP`) | 63 passed, 0 failed |
| Spec verification | `python scripts/verify_specs.py` | ALL STRUCTURAL CHECKS PASSED |
| Capability manifest | `python scripts/generate_capability_manifest.py` | 153 IDs, unchanged statuses: 0 implemented, 62 partial, 70 planned, 15 unavailable, 6 withdrawn |

Build note: a system-TEMP denial in esbuild and in the Rust test harness was resolved by pointing `TEMP`/`TMP` at a workspace-local folder for those runs. No source change was needed.

## Screenshots

Saved under `docs/screenshots/ui-02/` (1600×1000, Obsidian theme, production build with relative base for file preview):

- `00-home.png` — Folio shell, six workspace atlas entries, six topbar destinations
- `01-office.png` — Office module bar and document start surface
- `01b-office-pdf-not-built.png` — PDF module placeholder with capability record
- `02-code.png` — Code module bar with editor surface
- `03-design.png` — Design assets and inspector
- `04-architecture-drawing.png` — Architecture model review with not-built note
- `05-research.png` — Research references surface
- `06a-clinical-training-gate.png` — Clinical synthetic-data gate
- `06-clinical.png` — Clinical module bar after accepting the gate
- `06b-clinical-imaging-planned.png` — Clinical imaging placeholder
- `07-shared-services.png` — Shared services overlay

## Limitations and remaining work

- Most module capabilities remain `partial`, `planned` or `unavailable` in the inventory. UI-02 adds navigation and honest empty states, not engines.
- Office presentations, PDF, diagrams, calendar and tasks; Code language/debug/runner/tests/http/notebooks; Design raster/paint/vector/layout/interface/animation; Architecture CAD/IFC/coordination/parametric/documentation; Research citations/publishing/review/analysis; Clinical orders/imaging/reports each still need their own sprint.
- Command palette entries for individual modules are not added; the palette currently covers workspaces and existing actions.
- Screenshots were captured from the browser build (Tauri IPC absent), so file lists come from the preview fallback. The same layout is asserted by tests and the build, but a packaged-window screenshot pass is still recommended at release hardening.
- The Visual Studio Code-like split (editor + docked terminal) is now a full module switch. A future editor sprint may restore a split layout when the task runner exists.

## Next

After UI-02, return to the dependency-ordered roadmap and finish the outstanding S6 acceptance criteria before starting S7. See `docs/SPRINT_ROADMAP.md` and `HANDOFF.md`.
