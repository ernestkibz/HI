# HI — Unified Professional Workspace

HI combines suitable open-source applications, libraries, components and
engines into seven connected professional workspaces, presented through one
Tauri + React desktop product. Development follows **COMBINE → REFACTOR →
IMPROVE → UNIFY**: reuse and adapt existing capabilities where technically
suitable and legally permitted, then build HI-owned interfaces, integration,
shared services and workflows around them. Each full upstream project remains
tracked at a pinned commit where appropriate, preserving its own history and
license.

The catalog contains 36 workspace entries across seven groups and 35 unique
repositories. Nextcloud appears in both Office and Shared Infrastructure and is
checked out once at `projects/shared-infrastructure/nextcloud`. Sculta
(`wrong-nebula/sculta`) is tracked as a Design submodule at
`projects/design/sculta`.

## The HI desktop app

The application lives in [`app/`](app). It keeps user work separate from
upstream source code: each workspace has its own folder in the OS app-data
directory (on Windows:
`%APPDATA%\com.hi.workspace\HI\workspaces\<workspace>`).

| Workspace | What HI provides now | Upstream engines |
| --- | --- | --- |
| Office | Documents (Markdown/text plus DOCX/ODT creation, import, Folio editing, save, reopen and export; verified in browser preview), Sheets (CSV with formula bar and evaluated formulas), PDF reader, draw.io diagrams with autosave | DOCX/ODT adapters use docx, Mammoth and JSZip; native Tauri file workflow still needs end-to-end verification; draw.io webapp (embedded), PDF.js; ONLYOFFICE/Grist/Nextcloud service checks |
| Code | Project explorer, Monaco editor tabs with Ctrl+S save, integrated terminal, Git status/history | Monaco (VS Code editor component); .NET SDK/Gitea detection |
| Design | Asset library, image/SVG preview, dominant-colour palette, export, Sculta 3D studio, handoff to installed creative suites | Sculta CLI; GIMP/Krita/Inkscape sidecars when installed |
| Architecture Drawing | IFC/3DM/DXF model review: schema, units, storeys, spaces, layers, element counts | IfcOpenShell and rhino3dm via Python; LibreCAD/FreeCAD handoff |
| Research | BibTeX reference library with APA/Vancouver/in-text citations, PDF reader with page-pinned annotations, Markdown writing with citation insert and HTML export | PDF.js; Quarto CLI when installed |
| Clinical | Synthetic patient training environment: Synthea generation, patient charts (encounters, diagnoses, medications, allergies, observations, procedures), clinical notes, audit trail | Synthea jar (built from the pinned submodule); training-notice gate |
| Shared Infrastructure | Local service registry with editable addresses and real HTTP status checks; detected infrastructure tools | Syncthing, Restic, Node-RED detection; Nextcloud/Keycloak/Orthanc/Gitea/ONLYOFFICE/Grist checks |

All workspaces share the HI Folio design system with Morning, Afternoon,
Evening and Night themes, a workspace rail, global command palette (`Ctrl+K`),
contextual help (`F1`), notifications, file import/export, full-text file
search, and saved-version history with restore (`.history` per workspace file).

See [`docs/STRATEGY.md`](docs/STRATEGY.md) for the reuse policy and
project-by-project integration direction,
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the desktop architecture,
and [`docs/INTEGRATION_MATRIX.md`](docs/INTEGRATION_MATRIX.md) for pinned
commits, licenses, integration status and current limits. Initial attribution
records are in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md). Current
verification and next steps are in [`HANDOFF.md`](HANDOFF.md). Functional
coverage is tracked in [`docs/COMPLETION_MATRIX.md`](docs/COMPLETION_MATRIX.md),
with the feature inventories under [`docs/inventory/`](docs/inventory/).

The product target and ordered roadmap are documented in
[`docs/MASTER_PRODUCT_PLAN.md`](docs/MASTER_PRODUCT_PLAN.md), with detailed
workspace features, platform architecture, UX, licensing, gaps and relative
sprints linked from that plan. Clinical remains synthetic-only until its
Uganda-specific privacy, security, clinical-safety and regulatory gates pass.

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

# 3D studio in Design (Rust toolchain required)
cd projects/design/sculta
cargo build --release -p sculta-cli
```

Engine readiness is visible in the top bar (**Engines**) at any time.

## Workspaces

| Workspace | Projects |
| --- | --- |
| Office | LibreOffice, ONLYOFFICE, Grist, Nextcloud, draw.io |
| Code | VS Code, Eclipse Theia, IntelliJ IDEA Community, .NET SDK, Gitea |
| Design | GIMP, Krita, Inkscape, Scribus, Penpot, Sculta |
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

HI keeps full upstream projects as submodules where that is the best
integration method, but selective reuse of source code, libraries, assets and
components is also part of the strategy. Reuse is governed by the exact
component license, pinned revision, dependencies and intended distribution or
deployment model. Preserve required copyright, license, NOTICE and source
availability obligations; do not present third-party code as HI-owned.

Permissively licensed components may be reused when their conditions are met.
MPL and LGPL components require their applicable file/library obligations to
be followed. GPL/AGPL integration requires review of the specific combined
work, packaging and network-use model; a sidecar or service boundary is not an
automatic exemption. Where obligations do not fit the intended release, keep
the component optional, obtain appropriate permission or replace that specific
component. See [`docs/STRATEGY.md`](docs/STRATEGY.md),
[`docs/INTEGRATION_MATRIX.md`](docs/INTEGRATION_MATRIX.md) and
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
