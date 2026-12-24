# Third-Party Notices

This is the initial notice index for the HI feature branch. It identifies the upstream components explicitly used by the current integration. It is not yet a complete notice bundle for a redistributable installer: the full npm, Rust, Python and upstream application dependency trees still need to be audited for the exact release.

HI's interface, navigation, orchestration and original integration code are HI work. The following components remain subject to their own licenses. Reuse does not transfer ownership of upstream code to HI.

## Components currently used by HI

| Component | Source / package | License recorded for the source | Use in HI | Required handling |
| --- | --- | --- | --- | --- |
| Monaco Editor | `monaco-editor` from Microsoft VS Code | MIT | Code workspace editor | Include the MIT license and copyright notice for distributed copies. |
| PDF.js | `pdfjs-dist` from Mozilla PDF.js | Apache-2.0 | PDF rendering in Office and Research | Include Apache-2.0 license and applicable NOTICE/attribution material; preserve upstream notices. |
| draw.io web application | Pinned `jgraph/drawio` Git submodule | Apache-2.0 | Served locally and embedded in Office Diagrams | Keep the upstream license and all notices that accompany the web application and its bundled assets. |
| IfcOpenShell | Python package from `IfcOpenShell/IfcOpenShell` | LGPL-3.0 core; GPL-3.0 applies to other components | IFC model inspection through the Python engine | Identify the exact package/components used; comply with LGPL terms and do not include GPL-only components unless their terms are met. |
| rhino3dm | Python package from `mcneel/rhino3dm` | MIT | 3DM model inspection through the Python engine | Include the MIT license and copyright notice for distributed copies. |
| Synthea | Jar built from pinned `synthetichealth/synthea` submodule | Apache-2.0 | Synthetic patient generation in Clinical | Include Apache-2.0 license and applicable NOTICE/attribution material with any distributed jar. |

## Source catalog and license evidence

The complete upstream repository list, pinned revisions and license evidence are recorded in [docs/INTEGRATION_MATRIX.md](docs/INTEGRATION_MATRIX.md). The project catalog is [ecosystem.json](ecosystem.json).

The current catalog has 35 workspace entries across 34 unique upstream repositories; Nextcloud is referenced by both Office and Shared Infrastructure but checked out once. The integration matrix records mixed-license repositories and per-project integration status. Re-check the exact pinned license files before every release.

## Release checklist

Before distributing an HI installer, portable build, bundled service or offline package:

1. Generate a license inventory from the exact `package-lock.json`, `Cargo.lock`, Python environment/build inputs and any bundled upstream outputs.
2. Include the full license text and applicable copyright/NOTICE files for every distributed component.
3. Record source repositories, exact commits, local modifications and the location of corresponding source for components whose licenses require it.
4. Review MPL, LGPL, GPL and AGPL components against the exact linking, packaging, modification, distribution and network-use model. A separate process or service is not, by itself, proof of license compatibility.
5. Confirm that the product's About/Legal Notices area and any package-level notices provide required attribution without presenting upstream work as HI-authored.
6. Re-run the audit whenever an upstream submodule pin, package version, build output or deployment architecture changes.

This file is a starting register, not legal advice or a declaration that every transitive dependency has already been audited.
