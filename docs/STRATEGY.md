# HI Development Strategy

## Direction

HI follows **COMBINE → REFACTOR → IMPROVE → UNIFY**.

The goal is seven coherent professional workspaces built by bringing suitable existing tools and capabilities together—not by independently rebuilding every application.

The seven workspaces are Office, Code, Design, Architecture Drawing, Research, Clinical and Shared Infrastructure.

The complete product target and ordered delivery plan are in [MASTER_PRODUCT_PLAN.md](MASTER_PRODUCT_PLAN.md). It extends this strategy with the local-first Windows-first platform decision, workspace outcomes, clinical release gates and relative-size roadmap. Current implementation status remains in [COMPLETION_MATRIX.md](COMPLETION_MATRIX.md) and [INTEGRATION_MATRIX.md](INTEGRATION_MATRIX.md).

## The four stages

1. **Combine** — identify useful existing applications, libraries, engines, components and workflows. Connect or reuse them where technically suitable and legally permitted.
2. **Refactor** — adapt selected components behind HI-owned interfaces and adapters. Keep upstream projects and their histories as pinned submodules when a full project is still useful.
3. **Improve** — remove friction between tools, close workflow gaps, improve reliability and add capabilities that the combined tools do not provide.
4. **Unify** — deliver the result through one HI desktop shell, navigation model, Folio design system, file experience, preferences and shared services.

Do not recreate a capability merely because it comes from another project. First check whether an existing component can be reused or integrated. Replace a component only when it cannot be integrated appropriately, is unsuitable for the product, or its license terms are incompatible with the intended distribution.

## What HI owns

HI owns its original product identity and the work created specifically for HI:

- the HI name, visual identity, Folio interface, navigation and workspace layouts;
- the desktop shell, integration adapters, orchestration, shared file handling and cross-workspace workflows;
- original backend services, original business logic and independently written code;
- modifications that are original HI work, subject to any upstream license that covers modified files.

Third-party code remains third-party code and retains its applicable license and notices. HI must not present reused upstream work as HI-authored or remove required copyright, license or attribution notices.

## Reuse and license handling

License decisions are made against the exact pinned source and relevant dependencies—not just a repository's top-level license label.

| License family | Working approach |
| --- | --- |
| MIT, BSD and Apache-2.0 | May be reused, adapted or distributed when the applicable copyright, license, NOTICE, patent and attribution conditions are met. Check bundled dependencies separately. |
| MPL-2.0 | File-level copyleft. Keep covered files and modifications under MPL terms, preserve notices, and provide source for covered files when required. Separate proprietary files may be combined subject to the license. |
| LGPL | Library reuse may be possible, subject to the specific LGPL version and conditions such as relinking/replacement, notices and source availability for covered modifications. Prefer a clear library or process boundary, but do not treat that boundary as a substitute for compliance. |
| GPL and AGPL | Copying, modifying, linking, bundling or distributing covered code can trigger source and licensing obligations for a covered combined work. AGPL also addresses remote network interaction. A sidecar or service boundary is an architectural choice, not an automatic legal safe harbour. Do not incorporate or distribute covered components until the exact integration and deployment model has been reviewed. |
| Dual, mixed or project-specific terms | Identify the exact component and chosen license option. Review bundled assets, plugins, fonts, codecs and dependencies separately. |

This document is an engineering policy, not a legal opinion. Before packaging or hosting a component, review the pinned license text, dependency licenses, modifications, linking model, distribution model and—where relevant—network access. If the obligations do not fit the intended HI release, keep the component optional and separate where appropriate, obtain suitable permission, or replace that component with an independently developed alternative.

## Current project integration ledger

The source of truth for pinned revisions, license evidence and current integration status is [INTEGRATION_MATRIX.md](INTEGRATION_MATRIX.md). The table below records the intended direction for each unique repository in the current 35-repository catalog.

| Workspace | Project | License recorded in integration matrix | Intended reuse/integration path |
| --- | --- | --- | --- |
| Office | LibreOffice | MPL-2.0 / LGPL-3.0+ files; mixed tree also contains GPL-3.0 material | Optional desktop/CLI or UNO integration. Selective file/library reuse only after component-level review. |
| Office | ONLYOFFICE DocumentServer | AGPL-3.0 plus additional attribution and trademark terms in the pinned `LICENSE` | Optional service/API integration; review AGPL network and distribution obligations before hosting or embedding. |
| Office | Grist | Apache-2.0 | Service/API integration first; reuse selected client or data components where useful and notices are retained. |
| Office / Shared Infrastructure | Nextcloud | AGPL-3.0 | Shared service/API integration; assess deployment and AGPL obligations. |
| Office | draw.io | Apache-2.0 | Existing embedded web application from its pinned submodule; preserve its license and bundled third-party notices. |
| Code | VS Code / Monaco | MIT | Monaco is already used as the editor component. Other VS Code source modules may be reused selectively with required notices and dependency review. |
| Code | Eclipse Theia | EPL-2.0 / GPL-2.0 | Keep as an optional IDE platform or assess specific EPL-covered components; do not assume the dual-license choice or compatibility without review. |
| Code | IntelliJ IDEA Community | Apache-2.0 | Optional IDE integration; selected libraries may be reused where technically appropriate and notices are kept. |
| Code | .NET SDK | MIT | Use the CLI/build engine and reuse selected SDK components where appropriate. |
| Code | Gitea | MIT | Service/API integration; selected modules may be reused with notices and dependency review. |
| Design | GIMP | GPL-3.0-or-later | Optional sidecar workflow. Do not copy or bundle its code without reviewing GPL obligations. |
| Design | Krita | GPL-3.0-or-later | Optional sidecar workflow. Do not copy or bundle its code without reviewing GPL obligations. |
| Design | Inkscape | GPL-3.0-or-later | Optional sidecar workflow; current pin limitation is recorded in the integration matrix. |
| Design | Scribus | GPL-2.0-or-later | Optional page-layout sidecar; assess GPL obligations before distribution or code integration. |
| Design | Penpot | MPL-2.0 | Service/API integration; selected MPL files may be reused with file-level compliance. |
| Design | Sculta | GPL-3.0-or-later | Optional CLI engine; the current integration invokes a separate process. Review the exact build and distribution model before bundling or modifying it. |
| Architecture Drawing | LibreCAD | GPL-2.0 | Optional CAD sidecar; assess GPL obligations before distribution or code integration. |
| Architecture Drawing | FreeCAD | LGPL-2.1-or-later | Optional CAD sidecar or carefully reviewed library integration under LGPL conditions. |
| Architecture Drawing | IfcOpenShell / Bonsai | LGPL-3.0 core; GPL-3.0 components also exist | Continue using the eligible Python library path; identify and exclude GPL-only components unless their terms are intentionally met. |
| Architecture Drawing | Dynamo | Apache-2.0 | Optional engine/sidecar integration; selected libraries can be reused with notices. |
| Architecture Drawing | rhino3dm | MIT | Existing Python library integration; suitable modules may be reused with notices. |
| Research | Zotero | AGPL-3.0 | Optional sidecar/API integration; review obligations before hosting, embedding or distributing. |
| Research | JabRef | MIT | Sidecar or selected Java/library reuse where practical, with notices. |
| Research | PDF.js | Apache-2.0 | Existing PDF rendering library integration through pdfjs-dist; preserve notices. |
| Research | Hypothesis | BSD-2-Clause | Reuse selected annotation/anchoring modules where dependencies and notices are verified. |
| Research | Quarto | MIT | CLI rendering engine; selected components or templates may be reused with notices. |
| Clinical | OpenEMR | GPL-3.0 | Optional service integration; review GPL obligations for the specific deployment and distribution model. |
| Clinical | OpenMRS | MPL-2.0 | Service/API integration; selected covered files may be reused with MPL obligations. |
| Clinical | Synthea | Apache-2.0 | Existing local synthetic-data engine integration; preserve license and third-party notices. |
| Clinical | OpenELIS Global | MPL-2.0 | Service/API integration; selected covered files may be reused with MPL obligations. |
| Clinical | Orthanc | GPL-3.0 | Optional imaging service/sidecar; review GPL obligations before distribution or code integration. |
| Shared Infrastructure | Keycloak | Apache-2.0 | Identity service/API integration; selected libraries may be reused with notices. |
| Shared Infrastructure | Syncthing | MPL-2.0 | Optional sidecar/service integration; selected files may be reused with file-level obligations. |
| Shared Infrastructure | Node-RED | Apache-2.0 | Service/sidecar integration; selected modules may be reused with notices. |
| Shared Infrastructure | Restic | BSD-2-Clause | CLI backup engine; selected code may be reused with notices where practical. |

The ledger is a planning guide. Confirm license text, dependency terms and exact pinned revision before each reuse decision. It is not permission to copy an entire repository into HI.

## Integration rules

- Keep full upstream applications as submodules when their source history and standalone build remain useful. Reuse a focused library or component when that produces a cleaner integration.
- Keep each upstream project in its strongest language and runtime. A single programming language is not a goal. Connect components through documented APIs, local IPC, command-line interfaces, shared file formats or service adapters.
- Make HI the consistent user-facing product. Upstream application names and branding should not dominate ordinary workspace navigation. Keep legally required attributions, notices, license texts and source references in an accessible Legal Notices/About area and in distribution materials.
- Do not remove attribution, license headers, trademarks or other notices merely to make the interface look unified.
- Build HI-owned adapters and workflow logic rather than forking whole upstream applications without a clear need.
- Record the upstream repository, pinned commit, license version, reused paths, modifications, dependency licenses, integration method and required notices for every copied or bundled component.
- Keep the current Clinical training data clearly synthetic. Identifiable patient records are a target for the first professional Clinical release, but they must remain blocked until the Uganda-specific privacy, security, clinical-safety, interoperability and regulatory gates in the master and platform plans pass. A roadmap entry is not authorization to process PHI.

## AI

No AI functionality is in scope for any HI workspace or roadmap phase. Do not add AI buttons, model calls, agents, generated content or AI-dependent workflows.
