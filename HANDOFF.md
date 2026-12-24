# HI Handoff — Unified Professional Workspace Integration

## Branch and commit

- Branch: `feature/unified-workspaces` (created from `main` at
  `e805c1bd6ce4ff8a4c3e8474c39b5db599082a7a`)
- Implementation commit: `fc806551dae83b2c9524bc75741d48fe82316255` — *Add HI
  desktop app with seven integrated workspaces* (51 files; app, docs, README,
  `.gitignore`)
- This handoff file is committed separately after that commit.
- Remote: `origin` → `https://github.com/ernestkibz/HI`. Feature branch is
  pushed to `origin/feature/unified-workspaces`; `main` is unchanged.
- Submodule pins are untouched. All 34 unique upstream repositories remain
  Git submodules at their recorded commits.

## Strategy update

The branch now follows **COMBINE → REFACTOR → IMPROVE → UNIFY** rather than
requiring independent rebuilds. The update adds `docs/STRATEGY.md`, records
license and reuse guidance in `ecosystem.json`, updates the architecture,
README and integration matrix, and adds the initial `THIRD_PARTY_NOTICES.md`.
The catalog remains 35 workspace entries across 34 unique repositories.
`main` is unchanged.

The notice file is an initial register, not a completed installer audit.
Before distribution, audit the exact npm, Cargo, Python and bundled upstream
dependency trees and review each copyleft integration against its actual
packaging and deployment model.

## Starting state and what was built

The repository had no HI application code before this increment — only the
workspace catalog (`workspace.txt`, `ecosystem.json`), `HI.code-workspace`,
`sync.ps1`, README and 34 submodules. The new app lives in `app/`:

- **Tauri 2.13 + React 18.3 + TypeScript + Vite 6** desktop shell with a Rust
  backend (`app/src-tauri/src/lib.rs`).
- Seven workspaces with the original definitions preserved from
  `workspace.txt`: Office, Code, Design, Architecture Drawing, Research,
  Clinical, Shared Infrastructure, plus a Home overview.
- HI Folio design system with four themes (Morning, Afternoon, Evening, Night)
  and shared components: workspace rail, global command palette (`Ctrl+K`),
  contextual help (`F1`), settings, engine readiness panel, toasts, file
  explorer with import/export, full-text file search, version history with
  restore, PDF viewer, Monaco editor.

### Completed functionality

| Workspace | Delivered now |
| --- | --- |
| Office | Documents (Markdown/text editor with split preview, save, history), Sheets (CSV grid, formula bar, evaluated SUM/AVERAGE/MIN/MAX/COUNT/ROUND), PDF (PDF.js page/jump/zoom), Diagrams (draw.io embedded editor served from the pinned submodule, autosave to `.drawio`), file creation/rename/delete/import/export. |
| Code | Folder picker (defaults to HI repo in desktop), project tree, Monaco tabs with syntax highlighting and TS/JSON/CSS/HTML language services, dirty tracking, `Ctrl+S` save, terminal (`run_command`), Source control panel (branch, changes, commits via real git). `.NET SDK` and Gitea engine detection. |
| Design | Asset library from the workspace (raster + SVG), image preview with dimensions/size, dominant-colour palette from raster images (click to copy hex), export asset, handoff to GIMP/Krita (raster) or Inkscape (SVG) when installed. |
| Architecture Drawing | Lists `.ifc`, `.3dm`, `.dxf` review files; runs `app/engines/inspect_model.py` with real IfcOpenShell/rhino3dm and a built-in DXF group-code reader; shows schema, units, storeys, spaces, layers, named objects and entity counts; handoff to FreeCAD/LibreCAD when detected. Includes a clear note that editing stays in the upstream app. |
| Research | BibTeX reference library import/export, manual add/edit, APA and Vancouver formatting, in-text citation copying; PDF library with PDF.js and page-pinned notes saved to `annotations.json` (click to jump to page); Writing Markdown with citation insertion, HTML export, and `quarto render` when the Quarto CLI is installed. |
| Clinical | Synthetic-data training gate, Synthea generation (count + optional seed) running the real jar in `projects/clinical/synthea/build/libs`, CSV cohort loader, patient search/list, chart tabs (overview, encounters, diagnoses, medications, allergies, observations, procedures), clinical notes saved to `clinical/notes.json`, audit trail in `clinical/audit.jsonl`. Training-only notice repeated in the workspace header. |
| Shared Infrastructure | Editable local service registry (`services.json`) for Nextcloud, Keycloak, Syncthing, Node-RED, Restic, Orthanc, Gitea, ONLYOFFICE, Grist; real HTTP probes with per-service Check and Check all; add/remove custom services; detected infrastructure tools. |

### Real integration choices (not faked)

- **Embedded/run locally**: draw.io webapp from the submodule (Rust loopback
  static server), PDF.js (`pdfjs-dist` 6.5.438), Monaco (`monaco-editor`
  0.58.0), IfcOpenShell + rhino3dm via Python, Synthea jar, git, OS file
  dialogs.
- **Sidecars**: LibreOffice, GIMP, Krita, Inkscape, FreeCAD, LibreCAD,
  Scribus, Zotero, JabRef, Syncthing, Node-RED and others are only shown as
  available when real detection succeeds; HI never fakes their UI. Clinical
  is the only workspace limited to synthetic training records, and it states
  this.
- **Services**: shown as Offline/Online only from a real HTTP probe; no
  simulated “connected” states.

## Verification performed

| Check | Result |
| --- | --- |
| `cd app && npx tsc --noEmit` | Passed |
| `cd app && npm run build` (type-check + Vite production build) | Passed |
| `cd app/src-tauri && cargo check` and `cargo build` | Passed (`target/debug/hi-desktop.exe` built) |
| Model engine CLI: sample `.ifc`, `.3dm`, `.dxf` via `engines/inspect_model.py` | Passed (IFC4 walls/doors/spaces/storeys; rhino3dm 9.2.0 layers/curves; DXF entities + layers) |
| Synthea CLI direct run (2 patients, seed 42) | Passed; CSVs created with expected headers |
| Desktop app — engine detection | Passed: 6/21 engines available on this machine (drawio, pdfjs, monaco, synthea, ifcopenshell, rhino3dm) |
| Desktop app — Office document save + history | Passed: file written to `%APPDATA%/com.hi.workspace/HI/workspaces/office`, `.history/Untitled.md/<timestamp>` created |
| Desktop app — draw.io Diagrams | Passed: embedded editor loaded from `http://127.0.0.1:<port>/index.html?...embed=1...` and rendered (screenshot reviewed) |
| Desktop app — Code terminal and Source control | Passed: `git log -1 --oneline` returned `e805c1b`; panel showed branch, one submodule state entry, commits |
| Desktop app — Architecture Drawing | Passed: `.ifc`, `.3dm`, `.dxf` inspected in the desktop workspace via IfcOpenShell 0.9.0.post1, rhino3dm 9.2.0 and DXF reader |
| Desktop app — Clinical Synthea generation + chart + notes + audit | Passed after fixing the Windows `\\?\` path bug: 2 patients generated from seed 42 into `synthea/run-.../csv`, encounters/diagnoses loaded, note saved, audit entries written (`generate_cohort`, `save_note`) |
| Desktop app — Shared Infrastructure probe | Passed: real check against `http://localhost:8080/` showed **Offline** with connection error (no service running here) |
| Browser preview — all seven workspaces UI (screenshots reviewed) | Passed: Home, Office docs/sheets/PDF/diagrams, Research refs/citations/writing, Code editor, Design asset preview, Clinical gate |
| UI fixes found during verification | BibTeX entry-body brace scanner fixed; Monaco workers + Node heap limit fixed; Windows verbatim path stripped for JVM engines; dead filter in Infrastructure save fixed |

### What was NOT verified (and why)

- **Native desktop visual layout beyond CDP screenshots**: OS-level screen
  capture returned black in this session, so the app window was checked with
  Chromium DevTools screenshots via the WebView2 remote debugging port. The
  reviewed desktop screenshots covered Home, draw.io diagrams and Clinical
  charts; other desktop screens were checked through DOM state, not visually.
- **Native OS import/export dialogs** (`dialog` plugin) were not driven
  interactively. The Rust import/export logic and UI wiring exist, but the
  modal Windows file picker was not clicked in this session.
- **Desktop Research PDF + annotations flow** was verified in browser preview
  on a real PDF, and the workspace binary read/write backend was exercised by
  the document path; the desktop PDF+annotation UI flow was not separately
  replayed end-to-end.
- **Desktop Design palette/export/sidecar launch** was verified in browser
  preview (palette/export) and engine detection; sidecar launch was not
  triggered because no GIMP/Krita/Inkscape/LibreOffice/FreeCAD executable was
  installed on this machine.
- **Desktop service Online state**: all probed services were offline on this
  machine; only the real Offline path was observed.
- **`npm run tauri build` (installer/bundle)** was not run. Only the debug
  desktop executable was built. Code signing, installer packaging and icons
  beyond the generated defaults are next.
- **Cross-platform**: only Windows 11 was tested. Linux/macOS builds, CI and
  packaging were not tested.
- **Sidecar GUI handoff on machines with installed apps** and Gitea/Quarto
  renderer/`.NET` workflows were not exercised beyond engine detection.

## Blockers and limitations

1. **Synthea jar is not committed** — it is built from the pinned submodule
   (`cd projects/clinical/synthea && ./gradlew shadowJar`, ~197 MB) and ignored
   by upstream git. A fresh clone must run that command before clinical
   generation works; the UI disables generation and states the reason when the
   jar is absent.
2. **Python engines are installed globally on this machine** (`ifcopenshell
   0.9.0.post1`, `rhino3dm 9.2.0`). A fresh machine must run
   `python -m pip install ifcopenshell rhino3dm`. The app reports them as
   unavailable until then.
3. **Large installer projects stay external** (LibreOffice, ONLYOFFICE, Grist,
   Nextcloud, OpenEMR, OpenMRS, OpenELIS, Orthanc, Penpot, Theia, IntelliJ,
   FreeCAD, Dynamo, Krita, GIMP, Scribus, Zotero, JabRef, Hypothesis,
   Keycloak, Syncthing, Node-RED, Restic). They are detected/sidecar/service
   entries, not embedded editors. This is deliberate and documented in
   `docs/INTEGRATION_MATRIX.md`.
4. **Inkscape submodule pin** (`1232eac68aff`) contains only `README.md` in
   its current pinned tree; it works only as sidecar detection/launch and must
   be re-pinned to a full source commit if Inkscape source is needed.
5. **Pre-existing untracked files left untouched**: `.vscode/` and
   `merge-workspace-sources.ps1` were untracked before this work and are not
   part of the commit. Decide whether to keep or remove them.
6. **Monaco bundle size**: the production JS bundle is ~4 MB (~1 MB gzip)
   because language workers load eagerly. Lazy workspace loading is a
   performance follow-up.
7. **Desktop coordinates/DPI**: UI automation clicks were done with DOM events
   because the WebView2 window's screen coordinates were offset at this DPI.
   This is a test-tooling issue, not an app bug.
8. **No AI features are active**; the architecture doc defines the proposal
   and context-transparency conventions for a future increment. No context is
   sent anywhere.

## Environment used for this verification

Windows 11, Git Bash; Node 22.18.0, npm 10.9.3; Rust/cargo 1.100.1; Java 17
(Adoptium); Python 3.10 with `ifcopenshell 0.9.0.post1` and `rhino3dm 9.2.0`;
WebView2 runtime; Chrome + agent-browser 0.27.0 for UI checks. No Docker, no
LibreOffice/GIMP/Krita/Inkscape/FreeCAD/Quarto/Zotero/Node-RED/Restic on this
machine, which is why the engine panel showed 6/21.

## Next steps (priority order)

1. Push this branch (done with handoff commit) and open a pull request to
   `main`; review `docs/INTEGRATION_MATRIX.md` with the team.
2. Run `cd app && npm run tauri build` on Windows and Linux/macOS to produce
   installers; complete the dependency-wide notice/license audit described in
   `THIRD_PARTY_NOTICES.md`, then verify icons and signing.
3. Manually test native import/export dialogs and sidecar handoff on a machine
   with installed apps; test Research PDF annotations in the desktop app.
4. Decide where engine prerequisites are documented in-app (an onboarding
   check could link to `pip install` and `gradlew shadowJar` steps).
5. Add real service connectors in priority order: ONLYOFFICE/Grist/Nextcloud
   in Office, Gitea repository view in Code, Quarto render flow in Research.
6. Re-pin or replace the Inkscape submodule with a full-source commit; review
   LibreOffice/AGPL project distribution policy before any bundling.
7. Lazy-load workspaces and Monaco workers to cut startup time and bundle size.
8. Add CI (type-check, cargo check, frontend build) and a small smoke test
   checklist for the desktop flows listed under “not verified”.
