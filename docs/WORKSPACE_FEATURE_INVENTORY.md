# HI Workspace Feature Inventory (Summary)

**Status:** Summary only. **Owner:** HI lead engineering agent. **Authoritative inventory:** `.kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md` wins for every capability ID, backend requirement, acceptance test, and limitation. **Scope:** Workspace-level summaries mapped to the 35 reference repositories (36 workspace entries because Nextcloud is shared). **Rule:** reference projects are study material only; their code, libraries, engines, and interfaces are not reused. The "Existing project contribution" columns below describe which reference projects informed the requirement, not what HI will embed.

This document summarizes the professional workflows HI intends to deliver. It is a target inventory, not evidence that a feature is already implemented. All professional editing happens inside HI-owned surfaces. HI provides no "Open in [App]" handoff actions for third-party professional applications. Optional service connectors never embed third-party editors; any third-party service UI opens in the system browser and is labelled external, and no service conversion engine delivers an HI capability. For source research, file formats, and constraints of each reference project, see [`docs/inventory/`](inventory/README.md). For observed prototype status, see [INTEGRATION_MATRIX.md](INTEGRATION_MATRIX.md) and [COMPLETION_MATRIX.md](COMPLETION_MATRIX.md); prototype embeddings and handoffs are non-compliant history.

Priority follows the existing inventory convention: **P0** is required to make a workspace reliably useful and safe at its basic professional level; **P1** is advanced professional workflows; **P2** is broad parity, collaboration or specialist features. Work is still dependency ordered in [SPRINT_ROADMAP.md](SPRINT_ROADMAP.md).

## Cross-workspace capabilities

| Capability | P0 target | P1/P2 growth | Shared owner |
| --- | --- | --- | --- |
| Projects and files | Create/open, safe path handling, import/export, save state, history, transfer, recover | Templates, batch operations, external providers | Shared Infrastructure contracts, consumed by every workspace |
| Identity and access | Named local profile, locked sessions, least-privilege roles, auditable sensitive actions | Facility teams and optional identity federation | Shared Infrastructure; clinical policy enforced in Clinical backend |
| Search | Indexed metadata and file content where permitted; workspace and project filters | Cross-workspace saved queries and optional remote indexes | Shared search service with per-record access checks |
| Engines/services | Detect, explain capabilities and prerequisites, preflight, launch, status, cancellation and logs | Managed install/update and profiles | Shared adapter registry |
| Unified shell and workspace atlas | Topbar navigation, Obsidian design language, reference-aligned home atlas, flip cards, inspector, saved theme choice | Deep per-workspace recomposition, pinned-work deck and real task checklists | Folio shell |
| Preferences | Theme, workspace layout, shortcuts, autosave and accessibility preferences | Synced preferences with explicit opt-in | Folio shell |
| Privacy and recovery | Data classification, backup/restore, retention-aware deletion, diagnostics that exclude sensitive content | Optional encrypted sync and organization policy | Shared Infrastructure; stricter Clinical profile |

## Office

### Professional workflow target

Folio Office should cover document creation and editing, spreadsheets, presentations, PDFs, diagrams and structured business data from one workspace. Native HI navigation and file operations host HI-owned editors, and users can open, save, reopen, import and export through the HI store. Optional services are external system-browser links for exchange only and are never editing surfaces. Supported formats and round-trip limitations must be visible before a user depends on them.

| Capability group | Target features | Existing project contribution | Priority |
| --- | --- | --- | --- |
| Documents | Rich text, styles, headings, lists, tables, images, page setup, headers/footers, comments and review where supported; templates; DOCX/ODT/PDF export | Reference study only: LibreOffice Writer and ONLYOFFICE Docs. No engine or service delivers HI editing. | P0 editing and round-trip; P1 review/page-layout depth |
| Sheets and data | Grid navigation, typed cells, formulas, ranges, sorting/filtering, import/export, tables, charts and relational forms/reports | Reference study only: LibreOffice Calc, ONLYOFFICE Sheets and Grist. HI owns the formula and relational engines. | P0 CSV/open/save; P1 formulas/charts; P2 relational workflows |
| Presentations | Slide list/canvas, layouts, text/image/shape placement, speaker notes, presentation view and export | Reference study only: LibreOffice Impress and ONLYOFFICE presentations | P1; do not claim parity until edit and export paths pass |
| PDF | Read, page navigation, zoom, text selection/search, annotations and export/print flows | Reference study only: PDF.js and LibreOffice PDF handling. HI-owned PDF engine is shared across environments. | P0 reliable viewing; P1 annotation and document actions |
| Diagrams | Flowcharts, process maps, connectors, layers, import/export and reusable diagram templates | Reference study only: draw.io. HI-owned diagram engine with `.drawio` import as migration only; no embedded webapp. | P0 create/edit/save/reopen |
| Shared documents | File provider, external file/data collaboration, sharing and external calendar/contact connectors only when configured | Optional Nextcloud/ONLYOFFICE external connectors; third-party UI opens in system browser labelled external, never embedded | P2 optional services; local files remain available offline |
| Database/reporting | Relational tables, forms, joins/reports and CSV exchange | Reference study only: Grist and selected LibreOffice Base workflows. HI relational engine is OF-27..29 with optional Grist external exchange. | P2; service and data model boundary required |

**Current evidence:** The prototype has DOCX/ODT Folio work, a PDF.js viewer, and an embedded draw.io editor; these are non-compliant prototype states recorded in the matrices. Target Office uses HI-owned engines, with native end-to-end verification and complex-format round-tripping still incomplete. Do not mark all of Office complete based on the existing surface.

## Code

| Capability group | Target features | Existing project contribution | Priority |
| --- | --- | --- | --- |
| Project shell | Workspace/project open, multi-root tree, file filters, recent projects, task profiles and project settings | VS Code workbench patterns and Theia platform patterns | P0 |
| Editing | HI-owned editor, language-aware syntax, diagnostics, formatting, find/replace, multiple tabs, split views, diff, autosave and undo history | Reference study only: VS Code/Monaco, Theia, IntelliJ. Monaco is prohibited; HI-owned editor is required. | P0 editor; P1 advanced editing |
| Language intelligence | LSP discovery/configuration, diagnostics, completion, symbols, references and rename | VS Code/Monaco, Theia, IntelliJ Community; protocol integrations should remain replaceable | P1 |
| Build and test | Task explorer, .NET solution/project discovery, build/test/debug launch profiles, logs and result navigation | .NET SDK provides actual CLI/build/test engines | P0 terminal command path; P1 task UI |
| Debugging | Debug adapter lifecycle, breakpoints, variables, call stack, evaluate, attach and launch profiles | Reference study only: VS Code and Theia patterns. HI-owned DAP client; user-installed debug adapters only. | P1 |
| Version control | Git status, diff, stage/unstage, commit, branch, history and conflict resolution; Gitea repository/issue/review integration when configured | Local Git already exists; Gitea is an optional service | P0 local Git; P1 service integration |
| Terminal | Multiple local terminals, project-scoped working directories, environment/task execution and process management | Existing shell/process integration plus .NET CLI | P0 |
| Extensions | Curated, signed/verified extension catalog and isolated enable/disable controls after security design | VS Code and Theia ecosystems as references | P2; no arbitrary extension execution in first professional release |

**Current evidence:** The prototype uses Monaco (non-compliant baseline), a local terminal and basic Git; broad language-server, debug-adapter, extension and service workflows are missing or partial. Target Code uses the HI-owned editor component.

## Design

| Capability group | Target features | Existing project contribution | Priority |
| --- | --- | --- | --- |
| Asset workspace | Projects, linked assets, metadata, tags, versions, preview, import/export and cross-environment transfer through the WorkspaceStore | HI asset library plus file handling; no external application handoff | P0 |
| Raster and photo | Layers, masks, selections, transforms, color controls, filters, compositing and common raster formats | Reference study only: GIMP. HI-owned raster engine; no sidecar or handoff. | P1 |
| Painting and animation | Brushes, stabilizers, palettes, layers, frames, onion skin, timeline and export | Reference study only: Krita. HI-owned paint engine; no sidecar or handoff. | P1/P2 |
| Vector and typography | Paths, nodes, shapes, text, alignment, page/artboard management and SVG/PDF export | Reference study only: Inkscape; pinned submodule source needs correction before any further study use | P1 |
| Page layout | Pages, master pages, text/image frames, styles, preflight, bleed and print-ready export | Reference study only: Scribus; HI-owned layout engine | P1/P2 |
| Interface design | Components, constraints, tokens, reusable libraries, prototypes, flows and inspect/export | Reference study only: Penpot. HI interface-design engine; optional Penpot connector is an external browser link only. | P1 |
| 3D | Script-based solid/polyhedral modelling, camera/render, inspection, GLB exchange and model versioning | Reference study only: Sculta. HI solid modeller DS-15; no external CLI or handoff. | P1 |

**Current evidence:** The prototype has asset inspection and sidecar launches (non-compliant baseline); full raster, painting, vector, page layout and interface-design engines remain planned HI-owned work. No sidecar handoff is part of the target product.

## Architecture Drawing

| Capability group | Target features | Existing project contribution | Priority |
| --- | --- | --- | --- |
| 2D CAD | Units, layers, snaps, coordinate entry, blocks, dimensions, layouts, plotting and DXF import/export | Reference study only: LibreCAD and DXF workflows; HI-owned CAD kernel, no sidecar | P1 |
| Parametric/3D CAD | Feature tree, constraints, sketches, solids, assemblies, materials, camera, drawings and native project files | Reference study only: FreeCAD; HI-owned parametric kernel, no sidecar | P1/P2 |
| BIM/IFC | IFC project hierarchy, storeys/spaces, properties, classifications, quantities, validation, relationships, model view and IFC round-trip | Reference study only: IfcOpenShell/Bonsai; HI-owned STEP parser/writer | P0 inspection; P1 authoring and exchange |
| Computational design | Node/graph editor, parameterized runs, inputs/outputs, reproducible graph versions and result inspection | Reference study only: Dynamo; HI-owned node graph engine AR-12 | P2; Windows-first engine/package review |
| 3DM | Units, layers, object metadata, model inspection, selected geometry edits and save/export | Reference study only: rhino3dm (prohibited). HI-owned 3DM codec AR-9. | P0 inspect; P1 edit |
| Construction workflows | Quantities, drawing/model coordination, clash review and issue links | Reference study only: IfcOpenShell/Bonsai plus HI project/file services | P1/P2 after model authoring |

**Current evidence:** The prototype has IFC/3DM inspection (using prohibited libraries), simple 3DM generation, DXF summary, and LibreCAD/FreeCAD handoff (non-compliant baseline). There is no complete HI-native CAD/BIM editing surface in the prototype, and inspection results must not be represented as model authoring.

## Research

| Capability group | Target features | Existing project contribution | Priority |
| --- | --- | --- | --- |
| Reference library | BibTeX/RIS import/export, duplicate detection, metadata repair, tags/collections, attachments and stable identifiers | Zotero and JabRef; current local BibTeX/JSON library | P0 library and interchange; P1 managed sync |
| PDF reading | Offline viewer, search, selection, page labels, bookmarks, notes and stable page anchors | Reference study only: PDF.js (prohibited); HI-owned PDF engine shared with Office | P0 viewing/search; P1 annotations |
| Annotation | Highlight/quote anchors, notes, tags, resolution and source context | Reference study only: Hypothesis anchoring concepts; HI-owned RS-11 engine and local HI storage; no source copying | P0 local notes; P1 robust anchoring/sync |
| Academic writing | Citation insertion, bibliography styles, document linking, Markdown/HI authoring and reproducible render | Reference study only: Quarto; HI document renderer RS-8, no Quarto CLI | P1 |
| Literature workflows | Saved searches, reading queues, evidence tables, collections and citation graph inspection | Reference study only: Zotero/JabRef; HI-owned orchestration; no handoff | P1/P2 |
| Publishing/data | Reproducible render profiles, figures/data references, outputs and export validation | Reference study only: Quarto; HI document renderer | P1 |

**Current evidence:** The prototype has local references, PDF.js rendering, page notes and Quarto CLI rendering (non-compliant baseline); Zotero/JabRef handoff is not part of the target. Text-layer search, robust anchors and integrated citation writing remain planned HI work.

## Clinical

Clinical is a real professional EHR/laboratory product target with synthetic training kept clearly separated. PHI is allowed only after the gates in the Master Product and Platform Architecture plans pass. This is not an assertion of current clinical readiness.

| Capability group | Target features | Existing project contribution | Priority |
| --- | --- | --- | --- |
| Patient identity and chart | Patient registration, demographic/identifier management, duplicate resolution, chart summary, history, encounters, allergies, conditions, medications, observations and provenance | OpenEMR/OpenMRS provide mature EHR reference/service candidates; HI domain model must preserve Uganda interoperability and audit needs | P0 before any PHI |
| Workflow and encounters | Scheduling/check-in, clinician assignment, configurable encounter templates, notes, review/sign/close, referrals and follow-up | OpenEMR/OpenMRS workflows; HI-native shell and policy layer | P0/P1 |
| Orders and medication | Human-authorized orders, medication reconciliation, prescription/dispense records, contraindication visibility and change history | OpenEMR/OpenMRS; local workflow and safety rules | P1, subject to scope and validation |
| Laboratory | Order collection, specimen identifiers, accession, processing, result entry/verification, reference ranges, abnormal flags, result release and audit | OpenELIS Global; FHIR/HL7 integration boundary | P1 |
| Imaging | Study/order link, DICOM metadata, retrieval, opening studies in the HI DICOM viewer, report linkage and access audit | Orthanc external link only; DICOM standards | P1/P2 |
| Human decision support | Versioned deterministic rules, evidence/source, input provenance, explanation, clinician acknowledgement/override, validation dataset and safe disable path | HI-owned rules engine; upstream sources inform workflows but do not supply validated HI rules | P2 and regulatory gate |
| Training | Explicit synthetic tenant/profile, HI-generated synthetic records, resettable exercises and synthetic-only indicators | Reference study only: Synthea; HI simulation engine CL-1 generates synthetic records | P0 for training; strictly separated from PHI |
| Data exchange | Patient and facility identity, encounters, observations, medication, orders/results, referral and imaging exchange using approved local profiles | OpenMRS/OpenELIS/Orthanc APIs; Uganda HIE guidance and standards | P1 |
| Governance | Facility and staff identity, least privilege, consent/privacy notices as applicable, audit, retention/archiving, corrections, breach response and export | HI-owned controls; Keycloak optional later, not a substitute for domain authorization | P0 before PHI |

**Current evidence:** Clinical is explicitly synthetic-only. The prototype generates records with the Synthea jar (non-compliant baseline) and has local notes/audit behavior; OpenEMR, OpenMRS and OpenELIS are not integrated. The current app has no PHI-grade local identity, authorization, encryption, retention or incident workflow. Do not use real records in the current build.

## Shared Infrastructure

| Capability group | Target features | Existing project contribution | Priority |
| --- | --- | --- | --- |
| Local identity | Local profiles, credentials/session locking, roles, capability policy, account recovery and audit | HI-owned local policy; Keycloak for optional federation/service identity | P0 |
| File/project services | One path-safe API for list/read/write/import/export/transfer/history/restore and provider adapters | Existing Rust workspace store; Nextcloud provider integration is optional | P0 |
| Backup and sync | Versioned backup/restore, recovery, optional Syncthing or Nextcloud sync with conflict handling | Reference study only: Restic (no binary). HI backup engine SI-3/SI-9; optional Syncthing/Nextcloud external connectors only. | P0 local backup; P1 sync |
| Service management | Registered connectors, credentials, health, capability checks, logs and lifecycle actions | Reference study only: Node-RED, Gitea, Nextcloud, Keycloak. Optional external connectors only; third-party UI opens in system browser labelled external. | P0 checks; P1 lifecycle |
| Automation | Permission-scoped triggers and actions, dry run, history and safe disable | Reference study only: Node-RED; HI automation engine SI-8; optional Node-RED connector is external browser link only | P2 |
| Notifications and settings | Shared preferences, toast/inbox state, task status, service/engine diagnostics and accessibility options | Folio shell and Rust commands | P0 |
| Search and templates | Cross-workspace index that respects access policy; template catalog and import/export profiles | HI-owned local index; project formats feed the index | P1 |

**Current evidence:** workspace file operations, transfer, engine checks and service health checks exist. Account and role controls, global search, verified restore, provider management and workflow authoring are incomplete.

## Source-to-feature coverage (reference study only)

The inventory below lists the checked-in reference projects studied for requirements. They are not runtime dependencies. A change in `ecosystem.json` or `.gitmodules` must update this table and the licensing/integration documents.

| Workspace | Upstream projects in scope |
| --- | --- |
| Office | LibreOffice; ONLYOFFICE DocumentServer; Grist; Nextcloud (shared); draw.io |
| Code | VS Code/Monaco; Eclipse Theia; IntelliJ IDEA Community; .NET SDK; Gitea |
| Design | GIMP; Krita; Inkscape; Scribus; Penpot; Sculta |
| Architecture Drawing | LibreCAD; FreeCAD; IfcOpenShell/Bonsai; Dynamo; rhino3dm |
| Research | Zotero; JabRef; PDF.js; Hypothesis; Quarto |
| Clinical | OpenEMR; OpenMRS; Synthea; OpenELIS Global; Orthanc |
| Shared Infrastructure | Nextcloud (shared); Keycloak; Syncthing; Node-RED; Restic |

