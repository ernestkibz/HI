# HI Workspace Feature Inventory (Summary)

**Status:** Summary only. **Owner:** HI lead engineering agent. **Authoritative inventory:** `.kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md` wins for every capability ID, backend requirement, acceptance test, and limitation. **Scope:** Workspace-level summaries mapped to the 35 reference repositories (36 workspace entries because Nextcloud is shared). **Rule:** reference projects are study material only; their code, libraries, engines, and interfaces are not reused. The "Existing project contribution" columns below describe which reference projects informed the requirement, not what HI will embed.

This document summarizes the professional workflows HI intends to deliver. It is a target inventory, not evidence that a feature is already implemented. For source research, file formats, and constraints of each reference project, see [`docs/inventory/`](inventory/README.md). For observed prototype status, see [INTEGRATION_MATRIX.md](INTEGRATION_MATRIX.md) and [COMPLETION_MATRIX.md](COMPLETION_MATRIX.md).

Priority follows the existing inventory convention: **P0** is required to make a workspace reliably useful and safe at its basic professional level; **P1** is advanced professional workflows; **P2** is broad parity, collaboration or specialist features. Work is still dependency ordered in [SPRINT_ROADMAP.md](SPRINT_ROADMAP.md).

## Cross-workspace capabilities

| Capability | P0 target | P1/P2 growth | Shared owner |
| --- | --- | --- | --- |
| Projects and files | Create/open, safe path handling, import/export, save state, history, transfer, recover | Templates, batch operations, external providers | Shared Infrastructure contracts, consumed by every workspace |
| Identity and access | Named local profile, locked sessions, least-privilege roles, auditable sensitive actions | Facility teams and optional identity federation | Shared Infrastructure; clinical policy enforced in Clinical backend |
| Search | Indexed metadata and file content where permitted; workspace and project filters | Cross-workspace saved queries and optional remote indexes | Shared search service with per-record access checks |
| Engines/services | Detect, explain capabilities and prerequisites, preflight, launch, status, cancellation and logs | Managed install/update and profiles | Shared adapter registry |
| Preferences | Theme, workspace layout, shortcuts, autosave and accessibility preferences | Synced preferences with explicit opt-in | Folio shell |
| Privacy and recovery | Data classification, backup/restore, retention-aware deletion, diagnostics that exclude sensitive content | Optional encrypted sync and organization policy | Shared Infrastructure; stricter Clinical profile |

## Office

### Professional workflow target

Folio Office should cover document creation and editing, spreadsheets, presentations, PDFs, diagrams and structured business data from one workspace. Native HI navigation and file operations wrap the appropriate editor or service, and users can open, save, reopen, import and export through the HI store. Supported formats and round-trip limitations must be visible before a user depends on them.

| Capability group | Target features | Existing project contribution | Priority |
| --- | --- | --- | --- |
| Documents | Rich text, styles, headings, lists, tables, images, page setup, headers/footers, comments and review where supported; templates; DOCX/ODT/PDF export | LibreOffice Writer and ONLYOFFICE Docs as mature format/feature reference or optional engine/service; HI Folio adapters for owned core surface | P0 editing and round-trip; P1 review/page-layout depth |
| Sheets and data | Grid navigation, typed cells, formulas, ranges, sorting/filtering, import/export, tables, charts and relational forms/reports | LibreOffice Calc, ONLYOFFICE Sheets and Grist | P0 CSV/open/save; P1 formulas/charts; P2 relational workflows |
| Presentations | Slide list/canvas, layouts, text/image/shape placement, speaker notes, presentation view and export | LibreOffice Impress and ONLYOFFICE presentations | P1; do not claim parity until edit and export paths pass |
| PDF | Read, page navigation, zoom, text selection/search, annotations and export/print flows | PDF.js is currently in Research and should be shared; LibreOffice PDF handling informs conversion | P0 reliable viewing; P1 annotation and document actions |
| Diagrams | Flowcharts, process maps, connectors, layers, import/export and reusable diagram templates | draw.io is currently embedded and autosaves `.drawio`; keep its protocol behind a HI diagram adapter | P0 create/edit/save/reopen |
| Shared documents | File provider, collaboration, sharing and external calendar/contact integrations only when configured | Nextcloud and ONLYOFFICE service paths | P2 optional services; local files remain available offline |
| Database/reporting | Relational tables, forms, joins/reports and CSV exchange | Grist; selected LibreOffice Base workflows | P2; service and data model boundary required |

**Current evidence:** DOCX/ODT Folio and draw.io workflows exist at the status recorded in the matrices. Native end-to-end verification and complex-format round-tripping remain incomplete. PDF viewing is already shared through PDF.js; spreadsheet and presentation coverage is partial. Do not mark all of Office complete based on the existing document surface.

## Code

| Capability group | Target features | Existing project contribution | Priority |
| --- | --- | --- | --- |
| Project shell | Workspace/project open, multi-root tree, file filters, recent projects, task profiles and project settings | VS Code workbench patterns and Theia platform patterns | P0 |
| Editing | Monaco editing, language-aware syntax, diagnostics, formatting, find/replace, multiple tabs, split views, diff, autosave and undo history | Monaco from VS Code is already integrated; evaluate Theia and IntelliJ language-specific components case by case | P0 editor; P1 advanced editing |
| Language intelligence | LSP discovery/configuration, diagnostics, completion, symbols, references and rename | VS Code/Monaco, Theia, IntelliJ Community; protocol integrations should remain replaceable | P1 |
| Build and test | Task explorer, .NET solution/project discovery, build/test/debug launch profiles, logs and result navigation | .NET SDK provides actual CLI/build/test engines | P0 terminal command path; P1 task UI |
| Debugging | Debug adapter lifecycle, breakpoints, variables, call stack, evaluate, attach and launch profiles | VS Code/Code-OSS and Theia capabilities; reuse only reviewed modules and adapters | P1 |
| Version control | Git status, diff, stage/unstage, commit, branch, history and conflict resolution; Gitea repository/issue/review integration when configured | Local Git already exists; Gitea is an optional service | P0 local Git; P1 service integration |
| Terminal | Multiple local terminals, project-scoped working directories, environment/task execution and process management | Existing shell/process integration plus .NET CLI | P0 |
| Extensions | Curated, signed/verified extension catalog and isolated enable/disable controls after security design | VS Code and Theia ecosystems as references | P2; no arbitrary extension execution in first professional release |

**Current evidence:** Monaco editing, local terminal and basic Git exist; broad language-server, debug-adapter, extension and service workflows are missing or partial. Monaco is an editor surface, not a complete VS Code or IDE integration.

## Design

| Capability group | Target features | Existing project contribution | Priority |
| --- | --- | --- | --- |
| Asset workspace | Projects, linked assets, metadata, tags, versions, preview, import/export and safe handoff | HI asset library plus file handling | P0 |
| Raster and photo | Layers, masks, selections, transforms, color controls, filters, compositing and common raster formats | GIMP, with optional native sidecar handoff | P1 |
| Painting and animation | Brushes, stabilizers, palettes, layers, frames, onion skin, timeline and export | Krita, optional sidecar; do not imply the existing asset browser provides these tools | P1/P2 |
| Vector and typography | Paths, nodes, shapes, text, alignment, page/artboard management and SVG/PDF export | Inkscape; current pinned submodule source needs correction before deeper integration | P1 |
| Page layout | Pages, master pages, text/image frames, styles, preflight, bleed and print-ready export | Scribus | P1/P2 |
| Interface design | Components, constraints, tokens, reusable libraries, prototypes, flows and inspect/export | Penpot service/API or selected MPL files | P1 |
| 3D | Script-based solid/polyhedral modelling, camera/render, inspection, GLB exchange and model versioning | Sculta is an existing CLI workflow; future native viewer/authoring depends on validation and licensing | P1 |

**Current evidence:** asset inspection and a Sculta studio path are present, while full raster, painting, vector, page layout and interface-design work remains in upstream sidecars or services. Launch/handoff counts as partial integration; it does not turn a sidecar editor into a Folio-native canvas.

## Architecture Drawing

| Capability group | Target features | Existing project contribution | Priority |
| --- | --- | --- | --- |
| 2D CAD | Units, layers, snaps, coordinate entry, blocks, dimensions, layouts, plotting and DXF import/export | LibreCAD sidecar and DXF workflows | P1 |
| Parametric/3D CAD | Feature tree, constraints, sketches, solids, assemblies, materials, camera, drawings and native project files | FreeCAD sidecar/API | P1/P2 |
| BIM/IFC | IFC project hierarchy, storeys/spaces, properties, classifications, quantities, validation, relationships, model view and IFC round-trip | IfcOpenShell/Bonsai | P0 inspection; P1 authoring and exchange |
| Computational design | Node/graph editor, parameterized runs, inputs/outputs, reproducible graph versions and result inspection | Dynamo | P2; Windows-first engine/package review |
| 3DM | Units, layers, object metadata, model inspection, selected geometry edits and save/export | rhino3dm currently supports inspection and some creation helpers; expand only through tested operations | P0 inspect; P1 edit |
| Construction workflows | Quantities, drawing/model coordination, clash review and issue links | IfcOpenShell/Bonsai plus project/file services | P1/P2 after model authoring |

**Current evidence:** IFC and 3DM inspection, simple 3DM generation and DXF summary paths exist; sidecars can open selected files. There is no complete HI-native CAD/BIM editing surface, and inspection results must not be represented as model authoring.

## Research

| Capability group | Target features | Existing project contribution | Priority |
| --- | --- | --- | --- |
| Reference library | BibTeX/RIS import/export, duplicate detection, metadata repair, tags/collections, attachments and stable identifiers | Zotero and JabRef; current local BibTeX/JSON library | P0 library and interchange; P1 managed sync |
| PDF reading | Offline viewer, search, selection, page labels, bookmarks, notes and stable page anchors | PDF.js; shared with Office | P0 viewing/search; P1 annotations |
| Annotation | Highlight/quote anchors, notes, tags, resolution and source context | Hypothesis anchoring patterns; local HI storage today | P0 local notes; P1 robust anchoring/sync |
| Academic writing | Citation insertion, bibliography styles, document linking, Markdown/Quarto authoring and reproducible render | Quarto plus HI document adapters | P1 |
| Literature workflows | Saved searches, reading queues, evidence tables, collections and citation graph inspection | Zotero/JabRef capabilities; HI-owned orchestration | P1/P2 |
| Publishing/data | Reproducible render profiles, figures/data references, outputs and export validation | Quarto | P1 |

**Current evidence:** local references, PDF rendering, page notes and Quarto CLI rendering are partially integrated. Zotero/JabRef synchronization, text-layer search, robust anchors and integrated citation writing remain future work.

## Clinical

Clinical is a real professional EHR/laboratory product target with synthetic training kept clearly separated. PHI is allowed only after the gates in the Master Product and Platform Architecture plans pass. This is not an assertion of current clinical readiness.

| Capability group | Target features | Existing project contribution | Priority |
| --- | --- | --- | --- |
| Patient identity and chart | Patient registration, demographic/identifier management, duplicate resolution, chart summary, history, encounters, allergies, conditions, medications, observations and provenance | OpenEMR/OpenMRS provide mature EHR reference/service candidates; HI domain model must preserve Uganda interoperability and audit needs | P0 before any PHI |
| Workflow and encounters | Scheduling/check-in, clinician assignment, configurable encounter templates, notes, review/sign/close, referrals and follow-up | OpenEMR/OpenMRS workflows; HI-native shell and policy layer | P0/P1 |
| Orders and medication | Human-authorized orders, medication reconciliation, prescription/dispense records, contraindication visibility and change history | OpenEMR/OpenMRS; local workflow and safety rules | P1, subject to scope and validation |
| Laboratory | Order collection, specimen identifiers, accession, processing, result entry/verification, reference ranges, abnormal flags, result release and audit | OpenELIS Global; FHIR/HL7 integration boundary | P1 |
| Imaging | Study/order link, DICOM metadata, retrieval, viewer handoff, report linkage and access audit | Orthanc; DICOM standards | P1/P2 |
| Human decision support | Versioned deterministic rules, evidence/source, input provenance, explanation, clinician acknowledgement/override, validation dataset and safe disable path | HI-owned rules engine; upstream sources inform workflows but do not supply validated HI rules | P2 and regulatory gate |
| Training | Explicit synthetic tenant/profile, Synthea-generated records, resettable exercises and synthetic-only indicators | Synthea currently generates fictional records and feeds the training view | P0 for training; strictly separated from PHI |
| Data exchange | Patient and facility identity, encounters, observations, medication, orders/results, referral and imaging exchange using approved local profiles | OpenMRS/OpenELIS/Orthanc APIs; Uganda HIE guidance and standards | P1 |
| Governance | Facility and staff identity, least privilege, consent/privacy notices as applicable, audit, retention/archiving, corrections, breach response and export | HI-owned controls; Keycloak optional later, not a substitute for domain authorization | P0 before PHI |

**Current evidence:** Clinical is explicitly synthetic-only. It can generate/view synthetic records and has local notes/audit behaviors; OpenEMR, OpenMRS and OpenELIS are not integrated. The current app has no PHI-grade local identity, authorization, encryption, retention or incident workflow. Do not use real records in the current build.

## Shared Infrastructure

| Capability group | Target features | Existing project contribution | Priority |
| --- | --- | --- | --- |
| Local identity | Local profiles, credentials/session locking, roles, capability policy, account recovery and audit | HI-owned local policy; Keycloak for optional federation/service identity | P0 |
| File/project services | One path-safe API for list/read/write/import/export/transfer/history/restore and provider adapters | Existing Rust workspace store; Nextcloud provider integration is optional | P0 |
| Backup and sync | Versioned backup/restore, recovery, optional Restic repository support, optional Syncthing or Nextcloud sync with conflict handling | Restic, Syncthing, Nextcloud | P0 local backup; P1 sync |
| Service management | Registered connectors, credentials, health, capability checks, logs and lifecycle actions | Existing service registry; Node-RED, Gitea, Nextcloud, Keycloak and other service candidates | P0 checks; P1 lifecycle |
| Automation | Permission-scoped triggers and actions, dry run, history and safe disable | Node-RED; HI action registry | P2 |
| Notifications and settings | Shared preferences, toast/inbox state, task status, service/engine diagnostics and accessibility options | Folio shell and Rust commands | P0 |
| Search and templates | Cross-workspace index that respects access policy; template catalog and import/export profiles | HI-owned local index; project formats feed the index | P1 |

**Current evidence:** workspace file operations, transfer, engine checks and service health checks exist. Account and role controls, global search, verified restore, provider management and workflow authoring are incomplete.

## Source-to-feature coverage

The inventory below is intentionally tied to the checked-in project set. A change in `ecosystem.json` or `.gitmodules` must update this table and the licensing/integration documents.

| Workspace | Upstream projects in scope |
| --- | --- |
| Office | LibreOffice; ONLYOFFICE DocumentServer; Grist; Nextcloud (shared); draw.io |
| Code | VS Code/Monaco; Eclipse Theia; IntelliJ IDEA Community; .NET SDK; Gitea |
| Design | GIMP; Krita; Inkscape; Scribus; Penpot; Sculta |
| Architecture Drawing | LibreCAD; FreeCAD; IfcOpenShell/Bonsai; Dynamo; rhino3dm |
| Research | Zotero; JabRef; PDF.js; Hypothesis; Quarto |
| Clinical | OpenEMR; OpenMRS; Synthea; OpenELIS Global; Orthanc |
| Shared Infrastructure | Nextcloud (shared); Keycloak; Syncthing; Node-RED; Restic |

