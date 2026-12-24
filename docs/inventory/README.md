# HI Functional Inventory

This folder is the feature-by-feature baseline for HI. It records what each
upstream application can do. HI combines those capabilities behind its own
React/TypeScript interface, Rust backend and shared infrastructure. Existing
upstream code is reused where its license permits, with attribution; see
[`../STRATEGY.md`](../STRATEGY.md).

## Method

1. Each repository was studied from its own documentation (README, manual,
   format and shortcut references) in the pinned submodule, plus the public
   Sculta repository. Nothing in this inventory is copied source; it is a
   description of visible behaviour and accepted files.
2. Every application is split into the same six lenses:
   **capabilities**, **editing operations and workflows**, **file formats**,
   **shortcuts and configuration**, **edge cases and limits**, and the
   **HI rebuild target** (what HI will build and how it is tested).
3. Capabilities are ranked for rebuild order:
   - **P0** — daily core that most users need; must be in the first complete
     pass of the workspace.
   - **P1** — advanced professional work; required for parity.
   - **P2** — specialist or heavy workflows (large CAD kernels, lab systems,
     server administration); rebuilt as a light HI workflow plus sidecar or
     service where the full engine is out of scope.
   - **P3** — niche or third-party dependent features; documented, with the
     dependency and the workaround named.
4. A capability is only marked **verified** in
   [`../COMPLETION_MATRIX.md`](../COMPLETION_MATRIX.md) after a real test in
   HI. An inventory entry is a requirement, not a completion claim.

## Scope and counts

| Workspace | Applications | Inventory file |
| --- | --- | --- |
| Office | LibreOffice, ONLYOFFICE DocumentServer, Grist, Nextcloud (shared), draw.io | [office.md](office.md) |
| Code | VS Code, Eclipse Theia, IntelliJ IDEA Community, .NET SDK, Gitea | [code.md](code.md) |
| Design | GIMP, Krita, Inkscape, Scribus, Penpot, **Sculta** | [design.md](design.md) |
| Architecture Drawing | LibreCAD, FreeCAD, IfcOpenShell/Bonsai, Dynamo, rhino3dm | [architecture-drawing.md](architecture-drawing.md) |
| Research | Zotero, JabRef, PDF.js, Hypothesis, Quarto | [research.md](research.md) |
| Clinical (synthetic training only) | OpenEMR, OpenMRS, Synthea, OpenELIS Global, Orthanc | [clinical.md](clinical.md) |
| Shared Infrastructure | Nextcloud (shared), Keycloak, Syncthing, Node-RED, Restic | [shared-infrastructure.md](shared-infrastructure.md) |

Totals: **36 workspace entries**, **35 unique repositories** (Nextcloud is
counted once), plus 5 heavy supporting runtimes that HI uses as engines
(Python/IfcOpenShell, rhino3dm, Java/Synthea, Quarto CLI, Sculta CLI).

### Sculta

Sculta (`https://github.com/wrong-nebula/sculta`, pin `9e02c2abf1d3`,
GPL-3.0-or-later) was not part of the original 34 submodules. It is now a
submodule at `projects/design/sculta`. See the final section of
[design.md](design.md). It is a pure-Rust headless 3D polyhedral modelling
engine with a declarative pipe language, a studio renderer, a 20-format
converter, a CAD export path and an MCP server for agents.

## HI development rules

- **Reuse with obligations**: permissive upstream code (MIT, Apache-2.0, BSD)
  may be adapted into HI. MPL/LGPL code stays at a file, library or process
  boundary. GPL/AGPL code is never copied or linked into HI; it runs as a
  separate process or service. Reused code goes in `app/src/vendor/<repo>/`
  with its license and attribution in `THIRD_PARTY_NOTICES.md`.
- **HI interface**: replace upstream user interfaces with the HI Folio
  interface. Keep upstream branding out of normal screens; keep legal notices.
- **Capability parity first**: deliver the user-visible operation and improve
  its workflow, not the internal design of the upstream program.
- **Registry of formats**: every format in this inventory has a reader,
  writer or explicit "not supported" state in HI.
- **Test against the inventory**: each capability gets a parity check in
  `docs/COMPLETION_MATRIX.md` before it is called complete.
- **Sidecars and services are honest**: when an operation stays in an
  upstream app, HI says so and never shows a fake editor.

## Cross-application capability themes

The same capability appears in several applications. HI builds it once as a
shared service and reuses it in every workspace:

| Theme | Seen in | HI shared service |
| --- | --- | --- |
| Rich text and page layout | LibreOffice Writer, ONLYOFFICE Docs, Scribus, Penpot | `office-docs`, HTML-native document model |
| Spreadsheet grid and formula evaluation | LibreOffice Calc, ONLYOFFICE Sheets, Grist | `csv` formula engine + `office-sheets` workbook model |
| Vector editing | Inkscape, Penpot, LibreCAD, draw.io | SVG document model, shared canvas helpers |
| Image editing | GIMP, Krita, Penpot | Canvas pixel pipeline in Design |
| Reference management and citations | Zotero, JabRef | `bibtex` library + citation styles |
| PDF reading and annotation | PDF.js, Hypothesis, Zotero | `PdfViewer` + `pdf-annotate` |
| Clinical records | OpenEMR, OpenMRS, OpenELIS | Synthetic record model in Clinical |
| Identity and roles | Keycloak, Nextcloud, Gitea | Local role model + service checks |
| Files, sync and backup | Nextcloud, Syncthing, Restic | Workspace store, backup/restore, transfer |
| Automation | Node-RED, Dynamo, Quarto | Local workflow runner, report/rebuild flows |
| 3D modelling | Sculta, FreeCAD, IfcOpenShell, rhino3dm, Dynamo | Scripted models, mesh inspection, CAD exchange |

## Next work

This inventory is complete as a baseline. The rebuild order is tracked in
[`../COMPLETION_MATRIX.md`](../COMPLETION_MATRIX.md); the matrix is the single
truth for what is built and verified in HI today.
