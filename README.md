# HI — Unified Professional Workspace

HI is one independently engineered desktop ecosystem containing seven fully
integrated professional environments: Office, Code, Design, Architecture
Drawing, Research, Clinical, and Shared Infrastructure. The product uses a
Tauri 2 shell, a React/TypeScript renderer, and a Rust backend.

The 35 repositories under `projects/` are **functional and workflow references
only**. HI does not copy, embed, link, bundle, or depend on their source code,
binaries, libraries, engines, or user interfaces. Every editing engine,
processing engine, data model, and workflow is implemented by HI. As a result,
the current prototype in `app/` is a **non-compliant baseline**: it still uses
several prohibited dependencies, which are scheduled for removal in Sprint S0
of [`docs/SPRINT_ROADMAP.md`](docs/SPRINT_ROADMAP.md). It is not approved for
distribution.

Normative sources:

- [`.kiro/specs/hi-unified-ecosystem/requirements.md`](.kiro/specs/hi-unified-ecosystem/requirements.md) — product requirements.
- [`.kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md`](.kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md) — authoritative capability inventory.
- [`docs/PLATFORM_ARCHITECTURE_PLAN.md`](docs/PLATFORM_ARCHITECTURE_PLAN.md) — backend, persistence, security, isolation, encryption, backup, recovery, consistency.
- [`docs/STRATEGY.md`](docs/STRATEGY.md) — originality and dependency policy.
- [`docs/SPRINT_ROADMAP.md`](docs/SPRINT_ROADMAP.md) — dependency-ordered implementation roadmap.
- [`docs/DOCUMENT_SCOPE_AND_OWNERSHIP.md`](docs/DOCUMENT_SCOPE_AND_OWNERSHIP.md) — document control and deliverable acceptance.
- [`docs/ORIGINALITY_DEPENDENCY_AUDIT.md`](docs/ORIGINALITY_DEPENDENCY_AUDIT.md) — dependency audit.
- [`docs/REQUIREMENTS_TRACEABILITY_AUDIT.md`](docs/REQUIREMENTS_TRACEABILITY_AUDIT.md) — traceability audit.
- [`docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md`](docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md) — limitations and open decisions.

The catalog contains 35 unique repositories across seven groups (36 workspace
entries because Nextcloud serves Office and Shared Infrastructure). Sculta is
tracked as a Design submodule at `projects/design/sculta`. Submodules are
preserved for study and provenance; they are not runtime dependencies.

## The HI desktop app

The application lives in [`app/`](app). User data is stored under the OS
app-data directory (`%APPDATA%\com.hi.workspace` on Windows). The target
architecture defines per-profile encrypted partitions; the current prototype
uses the older per-workspace layout and must be migrated.

| Environment | Current prototype status | Target capability IDs |
| --- | --- | --- |
| Office | Documents (Markdown/text, DOCX/ODT via third-party libraries), CSV sheets with basic formulas, PDF reader, draw.io embedded diagrams. **Non-compliant dependencies to remove.** | OF-1..OF-35 |
| Code | Project explorer, Monaco editor tabs, terminal, Git status. **Monaco is prohibited and must be replaced.** | CD-1..CD-15 |
| Design | Asset library, image/SVG preview, palette extraction, Sculta studio, non-compliant sidecar launches. **Sculta and sidecars are removed from the target product interface; HI-owned Design engines are required.** | DS-1..DS-19 |
| Architecture Drawing | IFC/3DM/DXF inspection through ifcopenshell and rhino3dm. **Both libraries are prohibited and must be replaced.** | AR-1..AR-16 |
| Research | BibTeX library, PDF reader, page notes, Markdown writing, Quarto CLI. **PDF.js and Quarto are prohibited as dependencies.** | RS-1..RS-12 |
| Clinical | Synthetic training via Synthea jar, patient chart view, notes, audit trail. **Synthea is prohibited; train remains synthetic-only.** | CL-1..CL-14 |
| Shared Infrastructure | Service registry with HTTP probes, engine detection, file management, partial backup. | SI-1..SI-12, IC-1..IC-5 |

The current prototype shares the Folio shell with Morning, Afternoon, Evening
and Night themes, a workspace rail, command palette (`Ctrl+K`), contextual help
(`F1`), notifications, file import/export, and `.history` snapshots. It is an
early shell, not a professional release.

Current prototype evidence is recorded in [`docs/COMPLETION_MATRIX.md`](docs/COMPLETION_MATRIX.md),
[`docs/INTEGRATION_MATRIX.md`](docs/INTEGRATION_MATRIX.md), and [`HANDOFF.md`](HANDOFF.md).
Those documents describe the old baseline and have been annotated as such.

### Run the current prototype

Requirements: Node.js 20+ (tested with 22), Rust stable with the MSVC toolchain
on Windows, WebView2 runtime (Windows 11), and PowerShell 7 or Windows
PowerShell.

```powershell
cd app
npm install
npm run tauri dev      # desktop app (starts Vite dev server automatically)
```

Browser preview (same React UI with a clearly marked local simulation, no
native files/terminal):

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

Optional external tools currently detected by the prototype (none is an HI
capability; they are removed as dependencies during S0):

- Python `ifcopenshell` and `rhino3dm` — prohibited; remove.
- Synthea jar — prohibited for CL-1; replace with the HI generator.
- Sculta CLI — prohibited; removed with the prototype in Sprint S0. DS-18 is
  withdrawn with no external launch; the HI solid modeller is DS-15.

Engine readiness is visible in the top bar (**Engines**) at any time.

## Reference repositories

| Environment | Reference repositories |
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

The first run adds and shallow-clones each unique reference repository. To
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
reference revisions.

## Licensing

Reference repositories remain in the repository as study material with their
own licenses and histories. HI does not use their code as a runtime dependency.
General-purpose third-party libraries outside the reference list are governed
by [`docs/LICENSING_AND_REUSE_PLAN.md`](docs/LICENSING_AND_REUSE_PLAN.md),
[`docs/ORIGINALITY_DEPENDENCY_AUDIT.md`](docs/ORIGINALITY_DEPENDENCY_AUDIT.md),
and [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

Clinical remains synthetic-only until the Uganda-specific privacy, security,
clinical-safety and regulatory gates pass.
