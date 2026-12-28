# HI Master Product Plan

**Status:** Product direction. Reconciled to the independent-engineering strategy.  
**Owner:** HI product owner.  
**Maintainer:** HI lead engineering agent.  
**Scope:** Product model, six-workspace outcomes with the shared services layer, product decisions, and release policy.  
**Normative sources:** `requirements.md` and `FEATURE_INVENTORY.md`. Architecture in `docs/PLATFORM_ARCHITECTURE_PLAN.md`. Roadmap in `docs/SPRINT_ROADMAP.md`.

## Purpose

HI is one local-first desktop ecosystem for individual professionals. It contains six fully integrated professional workspaces inside one application: Office, Code, Design, Architecture Drawing, Research, and Clinical. Shared Infrastructure is the platform-services and administration layer that every workspace uses; it is reachable from the shell and is **not** a seventh workspace. All of them share one file and project system, identity layer, search index, settings system, backup service, design language, and command registry.

HI is not six applications sharing a launcher. It is also not an integration shell around upstream applications. Every professional capability is implemented by HI.

## Product decisions

| Decision | Direction |
| --- | --- |
| Product model | One unified local-first desktop product. Environments are navigation contexts, not separate applications. |
| First desktop platform | Windows first. macOS and Linux follow after the Windows baseline. |
| Originality | HI owns all UI, backend logic, editing engines, processing engines, data models, and workflows. |
| Reference repositories | The 35 repositories are functional references only. No code, binary, engine, library, embedded UI, or sidecar is used to deliver an HI capability. |
| General-purpose libraries | Allowed outside the 35 references after license and provenance review. See `docs/ORIGINALITY_DEPENDENCY_AUDIT.md`. |
| External services | Optional connectors only. A service UI opens in the system browser and is labelled external. No local capability depends on a service. |
| Clinical data | Synthetic training only until the Uganda PHI release gate passes. PHI is blocked at the Rust boundary. |
| AI | No AI capability in any environment, setting, engine, or roadmap phase. |
| Delivery | Dependency-ordered capability increments with desktop workflow acceptance. No dates or staffing assumptions. |
| Scope changes | Do not reduce professional scope to ease delivery. Record genuine technical boundaries as `[LIMITATION]` in the inventory. |

## The six workspaces and the services layer

| Workspace | Product outcome | Capability IDs |
| --- | --- | --- |
| **Office** | Document authoring, spreadsheet and formula engine, presentations, PDF reader/annotation/forms, diagram engine, relational data, calendar, tasks | OF-1..OF-35 |
| **Code** | Project-aware editor, LSP, DAP, tasks, tests, terminal, Git, .NET integration, HTTP client, notebooks, optional Gitea connector | CD-1..CD-15 |
| **Design** | Raster editing, painting and animation, vector editing, page layout, interface design, 3D solid modelling, asset library | DS-1..DS-19 |
| **Architecture Drawing** | 2D CAD and DXF, IFC viewing and authoring, takeoff, validation, 3DM editing, DXF viewer, 3D viewer, visual programming, clash/model comparison/issues, parametric 3D, technical documentation | AR-1..AR-16 |
| **Research** | Reference library, PDF reading and annotation, citation processor, writing and publishing, literature review, data analysis | RS-1..RS-12 |
| **Clinical** | Synthetic patient generation, chart, encounters, notes, orders, labs, audit, imaging links, DICOM viewer, FHIR synthetic export, PHI gate, medication interaction visibility | CL-1..CL-14 |
| **Cross-environment** | Global Tool Registry, notifications, undo, drag-and-drop, project schema, background tasks | GTR-01..GTR-25, IC-1..IC-5 |

### Shared Infrastructure — platform services, not a workspace

| Layer | Product outcome | Capability IDs |
| --- | --- | --- |
| **Shared Infrastructure** | Accounts and roles, search, encrypted backup, service registry, service lifecycle, providers, automation and flow editor, diagnostics | SI-1..SI-12 |

Shared Infrastructure appears in the Folio shell as a services and administration area (topbar services control, Settings and the Shared services panel). It is never listed as a workspace destination and owns no professional editing surface.

## Integration principles

1. **One product.** A user moves between environments without leaving the application, losing state, or changing core conventions.
2. **One shell.** Folio owns navigation, command palette, settings, overlays, and shared panels. Each environment has purpose-built toolbars and canvases.
3. **One file and project system.** Every environment uses the same WorkspaceStore contract, project ID, history, transfer, and audit rules.
4. **One identity and policy boundary.** Every command checks profile, role, and classification in Rust.
5. **One capability registry.** Every capability has an inventory ID and is discoverable through the Global Tool Registry.
6. **One backup and recovery model.** Files, domain databases, metadata, and history are backed up and restored together.
7. **Reference projects are study material only.** No upstream code, engine, library, or UI is reused.
8. **No mandatory remote dependency.** Local create/edit/save/reopen/export/recovery works offline.
9. **No AI.** No models, assistants, agents, or generated content.

## Target architecture

See `docs/PLATFORM_ARCHITECTURE_PLAN.md`. In summary:

- Tauri 2 shell, React/TypeScript renderer, Rust policy and engine layer.
- Original engines for document, spreadsheet, presentation, PDF, diagram, relational data, code editing, raster/paint/vector/layout, interface design, solid modelling, CAD, IFC, 3DM, parametric modelling, CSL, rendering, clinical records, DICOM, backup, search, and automation.
- Per-profile encrypted data partitions, wrapped keys, recovery keys, verified backup and restore, and write-ahead intent plus outbox-based cross-store consistency that cannot leave untracked data after a crash.
- Clinical synthetic tenant isolated from any future PHI profile; Rust PHI gate closed.

## Clinical release policy

Clinical remains synthetic-only until the Uganda PHI release gate in REQ 23 passes. The gate requires legal and privacy review, threat model and independent security assessment, verified access/audit/encryption/backup controls, clinical safety validation, Uganda interoperability review, and formal sign-off. A roadmap entry is not authorization to process PHI. See `requirements.md` Requirements 18 and 23 and `docs/PLATFORM_ARCHITECTURE_PLAN.md`.

## Delivery policy

`docs/SPRINT_ROADMAP.md` is the ordered plan. Each sprint is accepted through an observable Windows desktop workflow and relevant tests. A build or source presence alone does not close a capability. Implementation evidence updates `docs/COMPLETION_MATRIX.md`.

## Planning documents

| Document | Role |
| --- | --- |
| `requirements.md` | Normative requirements |
| `FEATURE_INVENTORY.md` | Authoritative capability inventory |
| `docs/PLATFORM_ARCHITECTURE_PLAN.md` | Normative architecture |
| `docs/SPRINT_ROADMAP.md` | Dependency-ordered roadmap |
| `docs/STRATEGY.md` | Originality and engineering policy |
| `docs/INTEGRATION_ROADMAP.md` | Reference-repository disposition |
| `docs/ORIGINALITY_DEPENDENCY_AUDIT.md` | Dependency audit |
| `docs/REQUIREMENTS_TRACEABILITY_AUDIT.md` | Traceability audit |
| `docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md` | Limitations and open decisions |
| `docs/DOCUMENT_SCOPE_AND_OWNERSHIP.md` | Document control and acceptance criteria |
