# HI Capability and Compatibility Matrix (Historical Prototype Baseline)

**Status:** Historical record of the prototype's use of reference repositories. **Owner:** HI lead engineering agent. **Compliance notice:** the integrations marked Integrated/Sidecar/Service below are not approved under the independent-engineering strategy. Prohibited library/engine dependencies (PDF.js, Monaco, draw.io, IfcOpenShell, rhino3dm, Synthea, Quarto, Sculta) must be removed or replaced in Sprint S0. "Planned" sidecar, handoff, reuse, or service-editor routes in this historical file are cancelled: the target has no professional-application handoff, no embedded upstream editor or WebView surface, and no service conversion engine. Reference repositories are study material only. See `docs/INTEGRATION_ROADMAP.md`, `docs/ORIGINALITY_DEPENDENCY_AUDIT.md`, and `docs/PLATFORM_ARCHITECTURE_PLAN.md`.

This matrix covers all 35 unique upstream repositories in the HI ecosystem
(36 workspace entries; Nextcloud is shared by Office and Shared Infrastructure;
Sculta was added as a separate submodule under `projects/design/sculta`).
All pins are the submodule commits recorded in HI at the time of the
`feature/unified-workspaces` implementation. Licenses were read from the
checked-out license files; **always re-check the license files at the pinned
commit before distributing binaries or bundled assets.**

Status words used below:

- **Integrated** — HI calls the upstream engine or library in real workflows,
  with results verified on this machine.
- **Sidecar** — HI detects the installed application and can hand a workspace
  file to it. HI does not embed or rebuild its editor.
- **Service** — HI stores the service address and checks it over HTTP. HI does
  not host the service.
- **Planned** — listed in the workspace definition but not yet connected in HI.

## Sprint 01 — HI adapter boundary

HI now has typed `WorkspaceStore`, `EngineAdapter` and `ServiceAdapter`
contracts, structured integration failures, an engine capability/readiness/
version registry, and a controlled sidecar registry. Workspace UI file calls
and selected engine/service calls route through these HI-owned adapters. The
Rust side validates sidecar IDs and workspace file paths; Synthea and Sculta
processes have capped output, timeouts and cancellation IDs.

Verification is limited. The TypeScript production build passed, five Rust
platform tests passed, and the Windows Tauri executable launched. The browser
preview completed a Markdown create/edit/save/reopen/export/import round-trip
using browser-local storage. Native file storage and OS dialogs, Tauri-side
cancellation from the UI, and launching an installed sidecar were not driven
end to end. Treat these adapter integrations as **Partial** until those native
workflows pass. No dependency or reused upstream source changed in Sprint 01;
`THIRD_PARTY_NOTICES.md` did not need an update.

## 1. Office

| Project | Pin | License | Stack / runtime | Integration approach | Used in HI now | Limits / next work |
| --- | --- | --- | --- | --- | --- | --- |
| LibreOffice (`LibreOffice/core`) | `0ba4b2507a60` | MPL-2.0 / LGPL-3.0+ files (`COPYING.MPL`, `COPYING.LGPL`; `COPYING` is GPLv3) | C++, large native desktop build | Sidecar | Detected as `soffice`; no source copied or process launched in this increment | LibreOffice is not installed here. HI's DOCX/ODT workflow uses separate npm libraries and the Folio editor; UNO, conversion and full-suite handoff remain future work. |
| ONLYOFFICE DocumentServer (`ONLYOFFICE/DocumentServer`) | `9d8ece172a23` | AGPL-3.0 with additional attribution and trademark terms in the upstream `LICENSE` | Node.js + C++ document server, Docker in practice | Service | Address field and HTTP check in Shared Infrastructure only; service is offline here | No source or editor is embedded. A future hosted or modified service must meet AGPL network-source obligations and preserve the upstream additional terms. |
| Grist (`gristlabs/grist-core`) | `a07c162b468e` | Apache-2.0 | Node.js / TypeScript + Python, SQLite | Service | Address field and HTTP check; relational sheets noted in Office | Forms, relational reporting and database workflows are planned connectors. |
| Nextcloud (`nextcloud/server`) | `a8eaa3f0bf27` | AGPL-3.0 | PHP + database | Service | Address field and HTTP check; shared with Shared Infrastructure | Files, mail, calendar and contacts sync are planned WebDAV/CalDAV connectors. |
| HI Folio DOCX/ODT adapters (`docx`, `mammoth`, `jszip`) | npm 9.19.0 / 1.13.1 / 3.10.2 | MIT / BSD-2-Clause / MIT option | TypeScript libraries | HI-owned adapters over separate libraries | **Integrated (browser workflow verified).** Folio creates/imports, edits, saves, reopens and exports DOCX/ODT using the HI workspace file API. | Native Tauri storage and OS dialogs are wired but not driven end to end. Complex page layout, embedded media, comments and tracked changes may not round-trip. No ONLYOFFICE or LibreOffice source is copied. |
| draw.io (`jgraph/drawio`) | `1c1cfd357f2c` | Apache-2.0 | JavaScript web app (prebuilt webapp present in submodule) | Native embedded component | **Integrated.** Rust static server (`tiny_http`) serves the pinned webapp from the submodule; Office Diagrams embeds it with the draw.io embed protocol and autosaves `.drawio` files into the workspace. | Embed mode uses the upstream minimal chrome. Offline use works; no account or cloud is used. |

## 2. Code

| Project | Pin | License | Stack / runtime | Integration approach | Used in HI now | Limits / next work |
| --- | --- | --- | --- | --- | --- | --- |
| VS Code (`microsoft/vscode`) | `374cee6a2d78` | MIT | TypeScript / Electron | Reusable editor library | **Integrated.** Monaco Editor (`monaco-editor` 0.58.0, the editor component from the VS Code codebase) runs in HI Code with syntax highlighting, TS/JSON/CSS/HTML language services and Ctrl+S save. | Full Code-OSS shell, extensions and debug adapters are not embedded. |
| Eclipse Theia (`eclipse-theia/theia`) | `a2d8aff7d209` | EPL-2.0 / GPL-2.0 (see `LICENSE-EPL`, `LICENSE-GPL`) | TypeScript / Node.js | Planned platform/sidecar | Not embedded; project notes only | A Theia-based IDE platform could be launched as a local sidecar if a packaged build is supplied. |
| IntelliJ IDEA Community (`JetBrains/intellij-community`) | `36203713a836` | Apache-2.0 (see `LICENSE.txt`; third-party notices in `license/`) | Java / Kotlin | Sidecar (planned) | Not embedded | Too large to embed; launch as local IDE sidecar in a later increment. |
| .NET SDK (`dotnet/sdk`) | `e0fd7ebdbe75` | MIT | C# / .NET CLI | CLI engine | Detected (`dotnet --version`); terminal runs `dotnet` commands in the project folder | Project templates, build/test UI and solution explorer are planned. |
| Gitea (`go-gitea/gitea`) | `07a051fab061` | MIT | Go single binary | Service | Detected (`gitea --version`); service address and HTTP check | Repository browser, issues and pull-request review are planned. |

## 3. Design

| Project | Pin | License | Stack / runtime | Integration approach | Used in HI now | Limits / next work |
| --- | --- | --- | --- | --- | --- | --- |
| GIMP (`GNOME/gimp`) | `4280a63c53a0` | GPL-3.0-or-later | C / GTK native app | Sidecar | Detected; HI Design can open the selected raster asset in GIMP | No GIMP plugin or embedded canvas; large-image round-trips use files. |
| Krita (`KDE/krita`) | `eac2e5e383a1` | GPL-3.0-or-later | C++ / Qt native app | Sidecar | Detected; HI Design can open the selected raster asset in Krita | Same sidecar limit as GIMP. |
| Inkscape (`inkscape/inkscape`) | `1232eac68aff` | GPL-3.0-or-later (upstream); pinned submodule HEAD contains only `README.md` | C++ / GTK native app | Sidecar | Detected; HI Design can open SVG assets in Inkscape | The pinned commit does not contain the Inkscape source tree; treat this entry as a launcher/sidecar and re-pin when needed. |
| Scribus (`scribusproject/scribus`) | `cf76f4928d10` | GPL-2.0-or-later (see `COPYING`) | C++ / Qt native app | Sidecar (detection only today) | Detected in engine check; page-layout handoff is next | Page layout and print publishing are planned. |
| Penpot (`penpot/penpot`) | `a8ac4ae6f8c7` | MPL-2.0 | Clojure/ClojureScript + Node.js web app | Service (planned) | Not connected | Interface design and prototyping are planned as a local service entry. |
| Sculta (`wrong-nebula/sculta`) | `9e02c2abf1d3` | GPL-3.0-or-later | Rust CLI (`sculta`, `sculta-cad`, `sculta-mcp`) + WASM (`sculta-3d`) | Local engine (CLI process) | **Integrated (3D studio).** Design → 3D studio edits `.sculta` scripts and runs `sculta eval --strict --out <stem>.glb --render <stem>.png`; engine detection checks `HI_SCULTA_BIN`, PATH and the built submodule binary. Verified by CLI run (v0.5.0); desktop UI flow not yet driven. | Conversion, inspect, blueprints, lint and native 3D viewer remain candidates. Upstream MCP/agent tools are intentionally excluded from HI. GPL binary is invoked as a separate process, not linked or copied. |

## 4. Architecture Drawing

| Project | Pin | License | Stack / runtime | Integration approach | Used in HI now | Limits / next work |
| --- | --- | --- | --- | --- | --- | --- |
| LibreCAD (`LibreCAD/LibreCAD`) | `947d616173b6` | GPL-2.0 | C++ / Qt | Sidecar | Detected; HI Architecture Drawing can open the selected DXF in LibreCAD | 2D drafting stays in LibreCAD. |
| FreeCAD (`FreeCAD/FreeCAD`) | `8936841b0603` | LGPL-2.1-or-later | C++ / Qt; Python console | Sidecar | Detected; HI can open the selected model in FreeCAD | Parametric modelling, 3D viewport and editing stay in FreeCAD. |
| IfcOpenShell / Bonsai (`IfcOpenShell/IfcOpenShell`) | `732c956fc852` | LGPL-3.0 core (`COPYING.LESSER`); GPL-3.0 in `COPYING` for other parts | C++ core + Python wheels (`ifcopenshell`) | Reusable library via Python engine script | **Integrated.** `app/engines/inspect_model.py` uses `ifcopenshell` (tested with 0.9.0.post1) to read schema, project, storeys, spaces, entity counts and products from workspace `.ifc` files. | Model authoring, clash detection and IFC editing are planned; engine requires `pip install ifcopenshell`. |
| Dynamo (`DynamoDS/Dynamo`) | `214bdfb6dcac` | Apache-2.0 | C# / .NET, Windows-first | Planned | Not connected | Visual programming and computational design are planned as a sidecar/new module. |
| rhino3dm (`mcneel/rhino3dm`) | `0fee4d891475` | MIT | C++ with Python bindings (wheels) | Reusable library via Python engine script | **Integrated.** The same engine script uses `rhino3dm` (tested with 9.2.0) to read `.3dm` units, layers, object type counts and named objects. | Geometry editing and 3DM writing are planned. `.dxf` is summarised by a built-in group-code reader, not rhino3dm. |

## 5. Research

| Project | Pin | License | Stack / runtime | Integration approach | Used in HI now | Limits / next work |
| --- | --- | --- | --- | --- | --- | --- |
| Zotero (`zotero/zotero`) | `9007b363d8f6` | AGPL-3.0 | JavaScript (XUL/Electron) desktop app | Sidecar (planned) | Detected locally; not embedded | HI's reference library is local; Zotero sync/connector integration is planned. |
| JabRef (`JabRef/jabref`) | `984c192333a7` | MIT | Java / JavaFX | Sidecar (planned) | Detected locally; not embedded | HI imports/exports BibTeX directly; JabRef library handoff is planned. |
| PDF.js (`mozilla/pdf.js`) | `fee7cd0a70f9` | Apache-2.0 | JavaScript library | Reusable library | **Integrated.** `pdfjs-dist` 6.5.438 renders PDF pages in Office and Research with page/jump/zoom controls; tested with a real PDF in the UI. | Text layer selection/search and in-canvas highlights are planned; the packaged worker is bundled offline. |
| Hypothesis (`hypothesis/client`) | `1c9d82c8beed` | BSD-2-Clause (see `LICENSE`) | JavaScript browser client | Reusable pattern (local reimplementation of workflow) | Page-anchored annotations stored in `annotations.json` in Research | No Hypothesis web service sync or group annotations; local page notes only. |
| Quarto (`quarto-dev/quarto-cli`) | `37ceb0860159` | MIT | TypeScript/Deno CLI + Pandoc | CLI engine | Detected (`quarto --version`); Research Writing can run `quarto render` when installed | Rendering is disabled with a clear message when the CLI is absent. No bundled Quarto runtime. |

## 6. Clinical

| Project | Pin | License | Stack / runtime | Integration approach | Used in HI now | Limits / next work |
| --- | --- | --- | --- | --- | --- | --- |
| OpenEMR (`openemr/openemr`) | `e8b9af7f6351` | GPL-3.0 | PHP + MySQL/MariaDB | Service (planned) | Not connected | Full EHR integration is planned as a local training service. HI Clinical is a training-only record view. |
| OpenMRS (`openmrs/openmrs-core`) | `29ee09c12267` | MPL-2.0 | Java / Spring | Service (planned) | Not connected | Medical records interoperability is planned via documented APIs. |
| Synthea (`synthetichealth/synthea`) | `42693e94610b` | Apache-2.0 | Java 17+; `shadowJar` build | Local sidecar engine (jar executed by Rust) | **Integrated.** HI Clinical generates fictional patients with Synthea's jar into the workspace, reads the CSV output (`patients`, `encounters`, `conditions`, `medications`, `allergies`, `observations`, `procedures`) and shows charts, notes and an audit trail. Verified end-to-end on Windows. | Jar is built locally (`./gradlew shadowJar`, not committed). DICOM/labs/other Synthea exporters are not loaded yet. |
| OpenELIS Global (`DIGI-UW/OpenELIS-Global-2`) | `39dc71006b57` | MPL-2.0 | Java / React + database | Service (planned) | Not connected | Laboratory workflows are planned. |
| Orthanc (`jodogne/OrthancMirror`) | `3aa5148df4ce` | GPL-3.0 | C++ (official repo is Mercurial; GitHub mirror) | Service / sidecar (planned) | Service address and HTTP check in Shared Infrastructure | DICOM viewer and imaging workflows are planned. |

## 7. Shared Infrastructure

| Project | Pin | License | Stack / runtime | Integration approach | Used in HI now | Limits / next work |
| --- | --- | --- | --- | --- | --- | --- |
| Nextcloud (`nextcloud/server`) | `a8eaa3f0bf27` | AGPL-3.0 | PHP + database | Service | Address field and HTTP check (shared with Office) | Sync and file-provider connectors are planned. |
| Keycloak (`keycloak/keycloak`) | `7557281e499c` | Apache-2.0 | Java / Quarkus | Service | Address field and HTTP check | Account roles and SSO integration are planned. |
| Syncthing (`syncthing/syncthing`) | `3875bc41607e` | MPL-2.0 | Go single binary | Service / sidecar | Detected (`syncthing --version`); address field and HTTP check | Device sync management from HI is planned. |
| Node-RED (`node-red/node-red`) | `3d7a7c4b7432` | Apache-2.0 | Node.js | Service / sidecar | Detected (`node-red --version`); address field and HTTP check | Workflow authoring and triggers from HI are planned. |
| Restic (`restic/restic`) | `db9af87d5aa5` | BSD-2-Clause | Go single binary | CLI engine (planned) | Detected (`restic version`) | Backup repository setup and scheduled runs from HI are planned. |

## Bundled runtime libraries and versions

| Component | Version | Source | Role |
| --- | --- | --- | --- |
| Tauri | 2.13.1 (CLI), tauri crate 2.13.1 | `tauri-apps/tauri` | Native desktop shell (Rust backend + WebView2 on Windows) |
| React | 18.3.1 | npm | UI layer |
| Vite | 6.4.6 | npm | Frontend dev server and build |
| Monaco Editor | 0.58.0 | npm (`monaco-editor`, from `microsoft/vscode`) | Code workspace editor |
| PDF.js | `pdfjs-dist` 6.5.438 | npm (`mozilla/pdf.js`) | PDF rendering in Office and Research |
| DOCX and ODT adapters | `docx` 9.19.0, `mammoth` 1.13.1, `jszip` 3.10.2 | npm (`dolanmiu/docx`, `mwilliamson/mammoth.js`, `Stuk/jszip`) | DOCX/ODT conversion for the HI Folio document editor; not copied from ONLYOFFICE or LibreOffice |
| draw.io webapp | pinned submodule `1c1cfd357f2c` | `jgraph/drawio` prebuilt `src/main/webapp` | Office Diagrams editor |
| IfcOpenShell | Python 0.9.0.post1 (local install) | PyPI release of `IfcOpenShell/IfcOpenShell` | `.ifc` inspection |
| rhino3dm | Python 9.2.0 (local install) | PyPI release of `mcneel/rhino3dm` | `.3dm` inspection |
| Sculta CLI | 0.5.0 (built from pinned submodule) | `wrong-nebula/sculta` (`cargo build --release -p sculta-cli`) | 3D modelling, render previews, GLB output |
| Synthea | jar built from pinned submodule | `synthetichealth/synthea` (`./gradlew shadowJar`) | Synthetic patient generation |

## Engineering notes

### Licensing obligations

- GPL/AGPL projects currently remain external applications, services or a
  separate CLI process. That architecture does not by itself settle whether a
  particular integration forms a covered combined work or what source and
  network obligations apply. Review the exact code relationship, packaging,
  modifications, distribution and deployment model before shipping or hosting.
- LGPL components need a separate review of the exact version, linking,
  replacement/relinking, modification and source obligations. IfcOpenShell's
  core is recorded as LGPL-3.0; other components in its repository may be GPL-3.0.
- IfcOpenShell (LGPL) and rhino3dm (MIT) are used through Python packages
  installed by the user. HI's own code does not link them statically.
- draw.io is served from the pinned submodule, not copied into `app/dist`.
  The webapp remains under Apache-2.0 with its own notices in the submodule.
- `THIRD_PARTY_NOTICES.md` records reused app dependencies, versions, licenses
  and their HI use. It is an initial register, not a complete transitive
  installer audit. Keep upstream notices with shipped dependencies and audit
  npm, Cargo, Python and bundled assets before release.

### Platform, offline and security notes

- Primary target verified here: Windows 11, WebView2 runtime, Node 22, Rust
  1.100, Python 3.10, JDK 17. The Tauri code avoids Windows-only APIs except
  path stripping and executable lookup, so Linux/macOS builds should follow
  after CI is added (not verified yet).
- Offline: all seven workspaces open and work without internet. Engines that
  need a jar or Python modules run locally. Services are probed only after the
  user presses Check.
- Process isolation: sidecar launches use `Command::spawn`; Synthea and model
  inspection use child processes; service checks have 3-second timeouts.
- Workspace file access is confined to the HI data folder for workspace tools.
  The Code workspace intentionally edits user-selected folders directly.
- Security boundary: HI Clinical is a training workspace using synthetic data
  only. Its notice and audit trail are not a clinical security control.
- Memory/performance: Monaco, PDF.js and the draw.io webapp load in the
  renderer; draw.io is served on a loopback-only port. The production frontend
  bundle is large because Monaco ships language workers; lazy-loading
  workspaces is a next step.
- File formats: Markdown, text, CSV (formulas), `.drawio`, PDF, BibTeX/JSON,
  `.ifc`, `.3dm`, `.dxf` (summary), images/SVG, and Synthea CSV records.

---

## Sprint S0 addendum � integration status after prohibited-dependency removal

**Added:** Sprint S0. This section records which integrations listed above remain active, which were removed, and which are retained as standard-library prototypes. The historical table rows above are preserved unchanged as a record of the pre-S0 prototype. Where a row says "Integrated", the current status is in this section.

### Removed integrations (no longer active in the application)

| Project | Pre-S0 status | Post-S0 status | Evidence of removal |
| --- | --- | --- | --- |
| draw.io (`jgraph/drawio`) | Integrated � Rust `tiny_http` static server + iframe embed | **Removed** | `tiny_http` removed from `Cargo.toml`/`Cargo.lock`; `start_drawio_server` Tauri command deleted; Vite dev middleware deleted; `DrawioEmbed` iframe component replaced by `DiagramUnavailable` |
| VS Code / Monaco (`microsoft/vscode`) | Integrated � `monaco-editor` 0.58.0 | **Removed** | `monaco-editor` removed from `package.json`/`package-lock.json`; `CodeEditor`/`DiffEditor` components replaced by honest unavailable states with plain-textarea fallback |
| PDF.js (`mozilla/pdf.js`) | Integrated � `pdfjs-dist` 6.5.438 | **Removed** | `pdfjs-dist` removed from `package.json`/`package-lock.json`; `PdfViewer` component replaced by honest unavailable state |
| IfcOpenShell (`IfcOpenShell/IfcOpenShell`) | Integrated � Python `ifcopenshell` via engine script | **Removed** | `inspect_model` and `create_model` Tauri commands deleted; engine script now returns honest error for IFC; no `ifcopenshell` import anywhere in active code |
| rhino3dm (`mcneel/rhino3dm`) | Integrated � Python `rhino3dm` via engine script | **Removed** | Same as above; script returns honest error for 3DM; no `rhino3dm` import anywhere in active code |
| Synthea (`synthetichealth/synthea`) | Integrated � Rust `run_synthea` command invoked Java jar | **Removed** | `run_synthea` Tauri command deleted; Clinical generation UI replaced by honest unavailable state |
| Sculta (`wrong-nebula/sculta`) | Integrated (partial) � Rust `run_sculta` command invoked CLI | **Removed** | `run_sculta` Tauri command deleted; Design studio build/render UI replaced by honest unavailable state |
| Quarto (`quarto-dev/quarto-cli`) | Partial � `quarto render` invoked from Research Writing | **Removed** | Render button and `renderQuarto` function deleted; Research Writing shows honest unavailable state |
| GIMP, Krita, Inkscape, Scribus (sidecar) | Sidecar � `launch_app` via sidecar registry | **Removed** | `launch_app` Tauri command and sidecar registry deleted; all detection entries for sidecar apps removed from `detect_engines` |
| LibreCAD, FreeCAD (sidecar) | Sidecar � Architecture Drawing handoff | **Removed** | Same as above; Architecture workspace shows static model list with honest unavailable state |
| Zotero, JabRef (sidecar) | Sidecar � Research detection and launch | **Removed** | Same as above |

### Retained as dependency-free prototype (standard library only)

| Component | Location | What is retained | Limitations |
| --- | --- | --- | --- |
| DXF group-code reader | `app/engines/dxf_prototype.py` | `inspect_dxf`, `read_dxf_entities`, `takeoff_dxf` � HI-authored, no external library | Prototype only; `inspect_model` Tauri command is removed; script is a standalone CLI |
| DXF R12 ASCII writer | `app/engines/dxf_prototype.py` | `create_dxf` � HI-authored, no external library | Zero-length line defect in wall panels (D-11); `create_model` Tauri command is removed |

### Integrations confirmed unchanged

| Project | Status | Notes |
| --- | --- | --- |
| HI Folio DOCX/ODT adapters (`docx`, `mammoth`, `jszip`) | **Active** | All three npm packages remain; DOCX/ODT create, import, edit, save, reopen and export continue to work |
| Tauri 2 / React 18 / Vite 6 | **Active** | Core shell unchanged |
| .NET SDK detection | **Active — binary detection retained** | `detect_engines` calls `dotnet --version` via PATH; this is the sole remaining `engine_from_binary` entry in S0 |
| Gitea | **Service only — binary detection removed** | `gitea --version` binary detection was removed in S0 along with the other sidecar-binary entries; Gitea remains a URL-based service entry in `SERVICE_CAPABILITIES` (`repository` capability); address field and HTTP probe in Shared Infrastructure are unchanged |
| Syncthing | **Service only — binary detection removed** | `syncthing --version` binary detection removed in S0; remains a URL-based service entry in `SERVICE_CAPABILITIES` (`device-sync` capability); address field and HTTP probe unchanged |
| Node-RED | **Service only — binary detection removed** | `node-red --version` binary detection removed in S0; remains a URL-based service entry in `SERVICE_CAPABILITIES` (`workflow` capability); address field and HTTP probe unchanged |
| Restic | **Permanently excluded** | Both `restic version` binary detection and the Infrastructure UI panel entry were removed in S0 and will not return. Restic is excluded as an integration. Backup capability will be implemented using an HI-owned engine; no dependency on Restic or its source is planned. |
| All other service checks (ONLYOFFICE, Grist, Nextcloud, Keycloak, Orthanc, etc.) | **Active** | `probe_url`/`http_request` commands unchanged; Infrastructure service registry unchanged |
| Git commands (info, stage, commit, diff, branches, switch) | **Active** | Unchanged |
| Terminal `run_command` | **Active** | Unchanged |
| Workspace file API (list, read, write, history, restore, import, export, transfer, backup) | **Active** | Unchanged |

### Bundled runtime libraries � post-S0 state

| Component | Pre-S0 status | Post-S0 status |
| --- | --- | --- |
| `monaco-editor` 0.58.0 | Bundled npm dependency | **Removed** |
| `pdfjs-dist` 6.5.438 | Bundled npm dependency | **Removed** |
| `tiny_http` 0.12 | Direct Rust crate | **Removed** |
| draw.io webapp (submodule) | Served at runtime | **Not served** (submodule still present on disk as historical record; not accessed by the application) |
| IfcOpenShell (Python, user-installed) | Called via engine script | **Not called** |
| rhino3dm (Python, user-installed) | Called via engine script | **Not called** |
| Synthea jar (user-built) | Invoked via Rust command | **Not invoked** |
| Sculta CLI (user-built) | Invoked via Rust command | **Not invoked** |
| `docx` 9.19.0, `mammoth` 1.13.1, `jszip` 3.10.2 | Active npm dependencies | **Unchanged � still active** |
