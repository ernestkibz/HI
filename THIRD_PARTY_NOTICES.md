# HI Third-Party Notices

**Status:** Dependency notice register. **Owner:** HI lead engineering agent. **Scope:** Third-party general-purpose libraries and optional user tools; reference repositories are study material only and are not runtime dependencies (see `docs/ORIGINALITY_DEPENDENCY_AUDIT.md`).

This file records the attribution and license obligations of third-party
libraries and components used by HI. It is updated whenever a dependency is
added or removed. The current prototype still includes prohibited
reference-project dependencies (`pdfjs-dist`, `monaco-editor`, `ifcopenshell`,
`rhino3dm`, draw.io webapp, Synthea jar, Sculta output) that are scheduled for
removal under Sprint S0; this register does not approve them.

The governing policy is in [`docs/LICENSING_AND_REUSE_PLAN.md`](docs/LICENSING_AND_REUSE_PLAN.md) and [`docs/STRATEGY.md`](docs/STRATEGY.md).

This register is not a complete installer notice bundle. Before distributing
an app or service, audit the exact npm, Cargo, Python and bundled upstream
dependency trees and review the applicable licenses against the actual
modification, linking, packaging, distribution and network-use model. A
separate process or service is not, on its own, proof of license compatibility.

## Copyleft boundary

GPL, AGPL and LGPL projects are not copied into HI's code. They run as
separate applications, CLI processes, Python packages or user-run services:

| Project | License | How HI uses it |
| --- | --- | --- |
| LibreOffice | MPL-2.0 / LGPL-3.0+ files; GPL-3.0 parts | Optional sidecar detection; it is not installed here. No code is copied. |
| ONLYOFFICE DocumentServer | AGPL-3.0 plus additional terms in its upstream `LICENSE` | HI does not copy or embed this source. Current use is a service address and HTTP check only; preserve attribution, modification notices and trademark restrictions if a future integration distributes or modifies it. |
| Nextcloud | AGPL-3.0 | User-run service; address and HTTP check only. |
| GIMP | GPL-3.0+ | Installed sidecar; HI passes a workspace file path. |
| Krita | GPL-3.0+ | Installed sidecar; HI passes a workspace file path. |
| Inkscape | GPL-3.0+ | Installed sidecar; HI passes a workspace file path. |
| Scribus | GPL-2.0+ | Detected sidecar. |
| Sculta | GPL-3.0+ | Separate CLI process built from the pinned submodule (`sculta eval ...`). |
| LibreCAD | GPL-2.0 | Installed sidecar. |
| FreeCAD | LGPL-2.1+ | Installed sidecar. |
| IfcOpenShell / Bonsai | LGPL-3.0 core; GPL-3.0 parts | Python package installed by the user; HI calls it in a child process. |
| Zotero | AGPL-3.0 | Detected sidecar; not embedded. |
| OpenEMR | GPL-3.0 | User-run service (planned); not copied. |
| Orthanc | GPL-3.0 | User-run service; address and HTTP check only. |

## Reused libraries and engines

| Component | Upstream project | Version / pin | License | Use in HI |
| --- | --- | --- | --- | --- |
| Monaco Editor | VS Code (`microsoft/vscode`) | npm `monaco-editor` 0.58.0 | MIT | Code workspace editor and diff view. Copyright (c) Microsoft Corporation. |
| PDF.js | `mozilla/pdf.js` | npm `pdfjs-dist` 6.5.438 | Apache-2.0 | PDF rendering in Office and Research. |
| draw.io webapp | `jgraph/drawio` | pinned submodule `1c1cfd357f2c` | Apache-2.0 | Served at runtime from the pinned submodule; not copied into `app/dist`. |
| pdf-lib | `Hopding/pdf-lib` | npm `pdf-lib` 1.17.1 | MIT | PDF annotation export helper. |
| docx | `dolanmiu/docx` | npm `docx` 9.19.0 | MIT | Generates DOCX content from the HI Folio editor. Full notice: [`docx-MIT.txt`](app/public/licenses/docx-MIT.txt). |
| mammoth | `mwilliamson/mammoth.js` | npm `mammoth` 1.13.1 | BSD-2-Clause | Imports DOCX content into the HI Folio editor. Full notice: [`mammoth-BSD-2-Clause.txt`](app/public/licenses/mammoth-BSD-2-Clause.txt). |
| JSZip | `Stuk/jszip` | npm `jszip` 3.10.2 | MIT (or GPL-3.0 dual) | Reads and writes ODT packages. HI uses its MIT option; full upstream notice: [`jszip-LICENSE.markdown`](app/public/licenses/jszip-LICENSE.markdown). |
| SheetJS | `SheetJS/sheetjs` | npm `xlsx` 0.18.5 | Apache-2.0 | XLSX/ODS workbook helper. |
| pptxgenjs | `gitbrent/PptxGenJS` | npm `pptxgenjs` 4.0.1 | MIT | PPTX export helper. |
| React | Meta | npm `react` 18.3.1 | MIT | HI user interface. |
| Tauri | `tauri-apps/tauri` | 2.13.1 | MIT / Apache-2.0 | Native desktop shell. |
| IfcOpenShell | `IfcOpenShell/IfcOpenShell` | Python package 0.9.0.post1 (user install) | LGPL-3.0 core | IFC inspection in `app/engines/inspect_model.py`. |
| rhino3dm | `mcneel/rhino3dm` | Python package 9.2.0 (user install) | MIT | 3DM inspection in `app/engines/inspect_model.py`. |
| Synthea | `synthetichealth/synthea` | jar built from pinned submodule | Apache-2.0 | Synthetic patient generation. |
| Sculta CLI | `wrong-nebula/sculta` | 0.5.0 built from pinned submodule | GPL-3.0+ | Separate process for 3D builds. |

Full license texts for the document libraries are also included under
`app/public/licenses/` and copied into the production frontend bundle. HI uses
JSZip under the MIT option; its upstream file includes both offered license
texts.

## Planned first reuse

| Component | Upstream | License | Planned use |
| --- | --- | --- | --- |
| Text-quote anchoring | Hypothesis (`hypothesis/client`) | BSD-2-Clause (annotator subcomponent: MIT) | Copied to `app/src/vendor/hypothesis/` with both notices; used for robust document and PDF highlights. |
| LibreOffice headless conversion | LibreOffice | MPL-2.0 / LGPL-3.0+ | Sidecar process only for document conversion. |
| Restic CLI | `restic/restic` | BSD-2-Clause | Backup and restore through its command line. |

## Maintaining this file

When you reuse a component:

1. Add a row with project, version or pin, license and use.
2. Keep the upstream copyright and license text with the component in
   `app/src/vendor/<repo>/` or in the package dependency.
3. Do not remove upstream notices from the submodule or package.
4. Do not use upstream names or logos as HI product branding. Name them only
   in notices, help or engine status.
