# HI — Unified Professional Workspace

HI brings the open-source projects from `ecosystem.json` into one multi-root
workspace, grouped by capability, and adds a unified Tauri + React desktop
application that turns their engines into seven connected professional
environments. Each upstream project is tracked as a Git submodule, so the HI
repository records the exact upstream commit while the project keeps its own
history and license.

The catalog contains 35 workspace entries across seven groups and 34 unique
repositories. Nextcloud appears in both Office and Shared Infrastructure and is
checked out once at `projects/shared-infrastructure/nextcloud`.

## The HI desktop app

The application lives in [`app/`](app). It keeps user work separate from
upstream source code: each workspace has its own folder in the OS app-data
directory (on Windows:
`%APPDATA%\com.hi.workspace\HI\workspaces\<workspace>`).

| Workspace | What HI provides now | Upstream engines |
| --- | --- | --- |
| Office | Documents (Markdown/text with live preview), Sheets (CSV with formula bar and evaluated formulas), PDF reader, draw.io diagrams with autosave | draw.io webapp (embedded), PDF.js; ONLYOFFICE/Grist/Nextcloud service checks |
| Code | Project explorer, Monaco editor tabs with Ctrl+S save, integrated terminal, Git status/history | Monaco (VS Code editor component); .NET SDK/Gitea detection |
| Design | Asset library, image/SVG preview, dominant-colour palette, export, handoff to installed creative suites | GIMP/Krita/Inkscape sidecars when installed |
| Architecture Drawing | IFC/3DM/DXF model review: schema, units, storeys, spaces, layers, element counts | IfcOpenShell and rhino3dm via Python; LibreCAD/FreeCAD handoff |
| Research | BibTeX reference library with APA/Vancouver/in-text citations, PDF reader with page-pinned annotations, Markdown writing with citation insert and HTML export | PDF.js; Quarto CLI when installed |
| Clinical | Synthetic patient training environment: Synthea generation, patient charts (encounters, diagnoses, medications, allergies, observations, procedures), clinical notes, audit trail | Synthea jar (built from the pinned submodule); training-notice gate |
| Shared Infrastructure | Local service registry with editable addresses and real HTTP status checks; detected infrastructure tools | Syncthing, Restic, Node-RED detection; Nextcloud/Keycloak/Orthanc/Gitea/ONLYOFFICE/Grist checks |

All workspaces share the HI Folio design system with Morning, Afternoon,
Evening and Night themes, a workspace rail, global command palette (`Ctrl+K`),
contextual help (`F1`), notifications, file import/export, full-text file
search, and saved-version history with restore (`.history` per workspace file).

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the integration
architecture and command reference, and
[`docs/INTEGRATION_MATRIX.md`](docs/INTEGRATION_MATRIX.md) for the full
capability/compatibility matrix of all 34 projects with pinned commits,
licenses, integration approach and current limits. Current status, verified
results and exact next steps are in [`HANDOFF.md`](HANDOFF.md).

### Run the app

Requirements: Node.js 20+ (tested with 22), Rust stable with the MSVC toolchain
on Windows, WebView2 runtime (Windows 11), and PowerShell 7 or Windows
PowerShell.

```powershell
cd app
npm install
npm run tauri dev      # desktop app (starts Vite dev server automatically)
```

Browser preview (same React UI with a clearly marked local simulation, no
native files/terminal/Synthea):

```powershell
cd app
npm run dev            # http://127.0.0.1:1420
npm run build          # type-check + production frontend build
```

Desktop build:

```powershell
cd app
npm run tauri build
```

Optional engines (the app detects them and states clearly when missing):

```powershell
# Model inspection in Architecture Drawing
python -m pip install ifcopenshell rhino3dm

# Synthetic patients in Clinical (Java 17+ needed)
cd projects/clinical/synthea
./gradlew shadowJar    # creates build/libs/synthea-with-dependencies.jar
```

Engine readiness is visible in the top bar (**Engines**) at any time.

## Workspaces

| Workspace | Projects |
| --- | --- |
| Office | LibreOffice, ONLYOFFICE, Grist, Nextcloud, draw.io |
| Code | VS Code, Eclipse Theia, IntelliJ IDEA Community, .NET SDK, Gitea |
| Design | GIMP, Krita, Inkscape, Scribus, Penpot |
| Architecture Drawing | LibreCAD, FreeCAD, IfcOpenShell, Dynamo, rhino3dm |
| Research | Zotero, JabRef, PDF.js, Hypothesis, Quarto |
| Clinical | OpenEMR, OpenMRS, Synthea, OpenELIS Global, Orthanc |
| Shared Infrastructure | Nextcloud, Keycloak, Syncthing, Node-RED, Restic |

Open `HI.code-workspace` in VS Code to work across the seven groups. Repository
URLs and short descriptions are in [`ecosystem.json`](ecosystem.json); the
original shortlist is preserved in [`workspace.txt`](workspace.txt). Orthanc is
tracked through its developer-maintained GitHub mirror because the official
source repository uses Mercurial.

## Get the projects

Requirements: Git and PowerShell 7 or Windows PowerShell.

From the HI repository, run:

```powershell
./sync.ps1
```

The first run adds and shallow-clones each unique upstream repository. To
initialize submodules after cloning HI on another machine, run:

```powershell
git submodule update --init --recursive --depth 1
```

To move the pinned submodules to the latest commits on their upstream default
branches, run:

```powershell
./sync.ps1 -Update
```

Review the resulting submodule changes and commit them in HI to record the new
upstream revisions.

## Upstream projects and licensing

HI stores submodule references, not copies of upstream source files. Each
project remains under its upstream repository and license. Check the current
license and dependency terms for a project before redistributing or deploying
it. The HI app embeds or connects to upstream engines as described in
[`docs/INTEGRATION_MATRIX.md`](docs/INTEGRATION_MATRIX.md); heavy upstream
applications remain separate sidecars or services and are not redistributed in
the HI frontend bundle. draw.io is served at runtime from its pinned submodule.
