# HI Master Product Plan

**Repository:** `ernestkibz/HI`  
**Target branch:** `feature/unified-workspaces`  
**Product strategy:** **COMBINE → REFACTOR → IMPROVE → UNIFY**  
**Planning baseline:** repository state inspected 24 December 2026

## Purpose and status

This is the product direction and implementation control document for HI's seven-workspace desktop ecosystem. It describes the target and the ordered work needed to reach it. It does not change the status of a feature: current implementation evidence remains in [COMPLETION_MATRIX.md](COMPLETION_MATRIX.md), while pinned source, license records and present integration paths remain in [INTEGRATION_MATRIX.md](INTEGRATION_MATRIX.md). The detailed upstream capability research remains in [`docs/inventory/`](inventory/README.md).

The roadmap uses relative effort (S/M/L/XL), dependencies and release gates. It does not assume a staffing level or calendar schedule. Windows is the first supported desktop platform. macOS and Linux follow the core Windows workflows and security baseline.

## Product direction

HI is a local-first desktop product for individual professionals. It brings seven profession-specific workspaces into one Folio shell and gives them shared file, project, settings, search, backup and engine services. A workspace should be useful on its own, while shared contracts make projects and files move cleanly across workspaces.

HI will combine compatible existing capabilities instead of recreating mature applications. HI owns the Folio interface, navigation, integration contracts, adapters, local workflows and original business logic. Upstream projects remain attributable to their authors and retain the licenses that cover their code and assets.

### Product decisions

| Decision | Direction |
| --- | --- |
| Product model | Local-first desktop for individual professionals; optional services and collaboration can be connected later. |
| First desktop platform | Windows; verify packaged workflows on Windows before expanding platform support. |
| Workspace UI | HI-native Folio navigation and workspace surfaces; professional layouts can differ by workspace. |
| Upstream integration | Reuse compatible code and libraries, or integrate mature projects as engines/services when that is the sounder boundary. Reimplement only gaps HI must own. |
| Clinical data | Identifiable patient data is in scope for the first professional Clinical release. No PHI enters the current synthetic-only workflow before its security and privacy gates pass. |
| Clinical jurisdiction | Uganda only for the first PHI-capable release. Confirm applicable law, regulator requirements, facility responsibilities and data flows before go-live. |
| Clinical intended use | End state includes records, laboratory and diagnostic workflows, plus non-AI decision support. Intended use and software/device classification must be confirmed with Ugandan regulatory counsel and the regulator before enabling decision-support functions. |
| AI | No AI assistants, agents, LLMs, generated content, AI coding tools or AI-dependent workflows in any workspace. |
| Estimates | Relative size only; no dates or staffing claims. |

## The seven HI workspaces

| Workspace | HI product outcome | Existing capability base |
| --- | --- | --- |
| **Office** | Folio documents, spreadsheets, presentations, PDF, diagrams, forms and structured data work. | LibreOffice, ONLYOFFICE, Grist, Nextcloud, draw.io; existing DOCX/ODT adapters and PDF.js. |
| **Code** | Project-aware editing, language services, build/test tasks, debugging, terminals, Git and repository workflows. | VS Code/Monaco, Theia, IntelliJ Community, .NET SDK and Gitea. |
| **Design** | Raster, painting, vector, page-layout, interface-prototyping and 3D creation workflows with managed assets. | GIMP, Krita, Inkscape, Scribus, Penpot and Sculta. |
| **Architecture Drawing** | 2D drafting, parametric and 3D modelling, BIM/IFC, computational design and quantity/model inspection. | LibreCAD, FreeCAD, IfcOpenShell/Bonsai, Dynamo and rhino3dm. |
| **Research** | References, PDFs, notes, citations, literature collections, academic writing and reproducible publishing. | Zotero, JabRef, PDF.js, Hypothesis and Quarto. |
| **Clinical** | Uganda-focused patient records and encounters, orders, laboratory and imaging flows, audit and human-reviewed decision support; synthetic training remains separate. | OpenEMR, OpenMRS, Synthea, OpenELIS Global and Orthanc. |
| **Shared Infrastructure** | Common local files, identity, access control, search, backups, service management, optional sync and automation. | Nextcloud (shared with Office), Keycloak, Syncthing, Node-RED and Restic. |

Each workspace has a profession-specific navigation model, toolbars, inspectors, work surfaces, command shortcuts and settings. Shared Folio elements provide visual and interaction consistency without forcing a generic one-layout interface on all seven.

## Integration principles

1. **Make the user workflow the unit of completion.** A detected executable or reachable service is not an integrated workflow.
2. **Choose the smallest useful reuse boundary.** Prefer a library for a contained capability, a service for a full application with a stable API, and a sidecar for a mature native editor whose UI remains upstream.
3. **Keep source provenance explicit.** Record repository, pinned commit, component, license evidence, modifications, notices and distribution model for every reused artifact.
4. **Preserve the source stack.** Use adapters and process/API boundaries where useful; do not port mature C++, Java, Go, PHP, C# or Rust projects to TypeScript merely to make the repository look uniform.
5. **Keep ordinary navigation HI-branded.** Show upstream names in engine status, handoff, settings and legal information where useful, not as the everyday workspace identity.
6. **Avoid duplicate system-of-record data.** Ordinary documents remain files; structured domain records use domain repositories with versioned schemas and explicit export paths.
7. **Ship offline-capable core workflows.** Optional cloud services must not be required for local creation, save, reopen, export or recovery.
8. **Exclude AI across the whole product.** This includes bundled engines, hidden menus, future sprint scope and third-party product routes that would create an AI workflow inside HI.

## Target architecture at a glance

```mermaid
flowchart TB
  U[HI Folio desktop shell] --> W[Seven workspace experiences]
  W --> A[HI-owned adapters and domain workflows]
  A --> C[Stable local contracts]
  C --> F[Workspace file and project store]
  C --> D[Local domain repositories]
  C --> E[Engine adapters and sidecars]
  C --> S[Optional service adapters]
  F --> O[Import, export, history, backup and restore]
  D --> P[Identity, roles, audit and policy]
  S --> X[Optional external services]
```

See [PLATFORM_ARCHITECTURE_PLAN.md](PLATFORM_ARCHITECTURE_PLAN.md) for service contracts, data boundaries and the PHI security plan.

## Shared product services

All workspaces should converge on common interfaces for:

- workspace and project lifecycle;
- safe file list/read/write/import/export/transfer/history/restore;
- engine discovery, capability reporting, preflight, run/cancel, outputs and logs;
- optional service connection, health and credential references;
- settings, themes, keyboard map, command palette, notifications and accessibility;
- indexing and search with data-classification filters;
- backup, recovery, diagnostics and exportable support bundles;
- identity, roles, session lifecycle and audit, with stronger clinical policy enforcement.

The detailed contracts and migration sequence live in the platform and sprint documents. Contracts are proposals until an implementation sprint adds types, migrations and verification.

## Clinical release policy

Clinical is not eligible for real-patient use merely because a record screen or encrypted database exists. The first PHI-capable release requires a documented intended-use statement; a Uganda-specific privacy and security assessment; lawful basis, notices and consent/rights workflows as applicable; named controller/processor responsibilities; role and facility scoping; access and change audit; retention and disposal policy; encrypted storage, backups and recovery; incident handling; operational training; interoperability review; clinical safety validation; and formal determination of whether any feature is regulated medical-device software.

The Ministry of Health's health data guidelines describe privacy and confidentiality expectations for health data, and its EMR implementation and digital-health interoperability materials set local implementation context. NDHPA materials define medical-device software scope and classification; counsel and the regulator must confirm the applicable route for HI's actual intended use. These references inform engineering gates and are not a legal clearance: [MoH health data guidelines](https://library.health.go.ug/health-information-systems/digital-health/uganda-health-data-protection-privacy-and-confidentiality), [MoH EMR implementation guidelines](https://library.health.go.ug/sites/default/files/resources/EMR%20System%20Implementation%20Guidelines.pdf), [Uganda HIE and interoperability guidelines](https://library.health.go.ug/node/1671), [NDHPA software/device scope](https://www.nda.or.ug/is-it-a-medical-device/), [NDHPA classification guidance](https://www.nda.or.ug/classify-your-medical-device/), and the [National Drug and Health Products Authority Act, 2026](https://www.nda.or.ug/wp-content/uploads/2026/12/The-National-Drug-and-Health-Products-Authority-Act-2026.pdf).

Non-AI decision support is treated as a clinical safety and regulatory workstream. Rules must be authored, versioned, evidence-linked, tested, explainable, reviewed by qualified clinicians, and safe to disable. It must not diagnose autonomously, prescribe autonomously or hide uncertainty. The intended use and regulatory status are a release gate, not a product claim.

## Delivery and quality policy

The roadmap in [SPRINT_ROADMAP.md](SPRINT_ROADMAP.md) is dependency ordered. Each increment must update implementation evidence before a capability is called complete. Every workflow acceptance test must exercise actual app surfaces and data paths, including failure and recovery cases. Builds, Rust checks and relevant regressions are recorded alongside the exact app/platform configuration.

**Release readiness means:**

- the user can create/open, edit, save, close and reopen the same artifact through the shipped UI;
- import/export works for the declared formats and preserves the supported content with documented limits;
- files and structured records use the declared HI store and permissions;
- engines/services report preflight and actionable failure states;
- backup/restore and upgrade paths are verified;
- accessibility, keyboard use, localization-ready text, performance and error recovery have been reviewed;
- licenses and notices for the shipped artifact graph are complete;
- security and, for Clinical, clinical/regulatory gates are signed off;
- no feature depends on AI.

## Planning documents

| Document | Role |
| --- | --- |
| [WORKSPACE_FEATURE_INVENTORY.md](WORKSPACE_FEATURE_INVENTORY.md) | Target professional workflows and feature-to-upstream traceability. |
| [INTEGRATION_ROADMAP.md](INTEGRATION_ROADMAP.md) | Reuse, adapter, service and sidecar routes for the upstream catalog. |
| [PLATFORM_ARCHITECTURE_PLAN.md](PLATFORM_ARCHITECTURE_PLAN.md) | Shared contracts, storage, identity, security and platform decisions. |
| [UX_AND_INTERFACE_PLAN.md](UX_AND_INTERFACE_PLAN.md) | Folio interaction system and per-workspace interface plan. |
| [LICENSING_AND_REUSE_PLAN.md](LICENSING_AND_REUSE_PLAN.md) | Project-by-project reuse posture and release checks. |
| [SPRINT_ROADMAP.md](SPRINT_ROADMAP.md) | Ordered implementation increments, estimates, dependencies and acceptance. |
| [PRODUCT_GAP_ANALYSIS.md](PRODUCT_GAP_ANALYSIS.md) | Observed current state compared with the target. |

