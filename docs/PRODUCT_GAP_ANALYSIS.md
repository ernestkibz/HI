# HI Product Gap Analysis

**Status:** Historical gap analysis of the prototype baseline. **Owner:** HI lead engineering agent. **Scope:** Observed current prototype versus the target. **Note:** current prototype integrations that use reference-project libraries or engines, embedded upstream web UI, or sidecar/handoff launches are non-compliant and scheduled for removal under `docs/ORIGINALITY_DEPENDENCY_AUDIT.md` and Sprint S0. The target provides no "Open in [App]" professional-application handoffs and no embedded service editors. The target is defined by `requirements.md`, `FEATURE_INVENTORY.md`, and `docs/PLATFORM_ARCHITECTURE_PLAN.md`.

**Baseline:** source and current matrix state inspected 24 December 2026.  
**Purpose:** show what is actually present and what remains before HI can claim seven professional workspaces.  
**Evidence sources:** [COMPLETION_MATRIX.md](COMPLETION_MATRIX.md), [INTEGRATION_MATRIX.md](INTEGRATION_MATRIX.md), [HANDOFF.md](../HANDOFF.md), [`app/src`](../app/src) and [`app/src-tauri`](../app/src-tauri).

This is an implementation gap analysis, not a product release certification. “Integrated” below means the exact scope named in the current matrices; it does not imply upstream feature parity or production readiness. A planned project, installed executable or responding URL is not a complete workflow.

## Product-wide state

The repository already contains a working Tauri 2 / React / TypeScript / Rust Folio shell, seven workspace experiences, a shared file explorer and typed backend facade, local data storage, file transfer/history, engine checks, service health checks and several real embedded/CLI workflows. Windows has the strongest observed support. The existing foundation is valuable and should be extended.

The product remains an early integration shell rather than seven complete professional tools. Shared work is not yet standardized behind full versioned contracts; the Rust command surface is concentrated in a large module; global search, account/role controls, restore verification, update lifecycle and accessibility audit are incomplete. Several workspaces expose only a subset of the upstream capabilities named in their navigation.

| Product area | Current evidence | Gap | Priority |
| --- | --- | --- | --- |
| Folio shell | Seven workspaces and shared overlays exist | Mature workspace-specific navigation, layout customization, cross-workspace project context and shared operation states need refinement | P0/P1 |
| Workspace data | Local workspace files, path checks, history and transfer exist | Contract consistency, conflicts, external providers, robust imports, atomicity and full restore workflow need verification | P0 |
| Engines/services | Several detections, launches and HTTP health checks exist | Detection is often the only integration; typed capability, auth, version, lifecycle, offline and failure semantics are incomplete | P0 |
| Identity/security | Local application and clinical synthetic warning/audit behaviors exist | No professional identity/roles or authorization; current Clinical is not safe for PHI; logs/backup/updates need a threat-led review | P0 blocker for PHI |
| Test evidence | Frontend build and Rust checks have been run in prior increments; no broad frontend harness and Rust suite has zero tests per current package state | Actual workflow and regression coverage are too sparse for seven-workspace release claims | P0 |
| Licensing | A project matrix and third-party notice file exist | Exact pinned component/transitive artifact audit and release-specific legal review remain | P0 before redistribution |
| Platforms | Windows 11 is the primary verified target | Clean-machine, installer/update and recovery evidence are incomplete; macOS/Linux unverified | P0 Windows / P2 others |

## Workspace gaps

| Workspace | What is genuinely present | Professional target gap | Priority / gating |
| --- | --- | --- | --- |
| **Office** | Folio document editor with DOCX/ODT adapters; shared PDF.js viewer; embedded draw.io webapp with autosave; file storage and import/export helpers. Some browser flows and specific UI paths are verified in the matrices. | Native Tauri create/edit/save/close/reopen and OS-dialog flow need end-to-end verification. Complex DOCX/ODT layout/review/media fidelity is limited. Sheets are substantially short of formulas/charts and relational data workflows. Slides lack a complete authoring workflow. PDF search/annotation and full office engine/service integration are incomplete. | P0 document lifecycle and file handling; P1 sheets/slides/PDF/format depth; P2 optional services. |
| **Code** | Monaco editor with syntax features and save; local terminal, basic project/files and Git status/diff operations; .NET CLI detection and terminal use. | No complete language server lifecycle, structured build/test result UI, debug-adapter workflow, broad project model or extension security. Gitea is checked but not integrated as repository/issue/review UI. Theia and IntelliJ remain reference study only; no sidecar or handoff is planned. | P0 reliable project/file/terminal/Git; P1 LSP/build/test/debug/service workflows. |
| **Design** | Asset-oriented browsing and non-compliant sidecar launches; Sculta script/CLI and preview work exists, but desktop flow is not fully verified. | No integrated raster editing canvas, painting/animation, vector editor, page-layout authoring or interface-design engine. Asset preview and script editing are not equivalent to a professional design environment. Inkscape source pin is incomplete. | P1 asset-to-editor and validated first canvas; P2 specialist parity. No sidecar handoff in target; GPL distribution review blocks bundling claims. |
| **Architecture Drawing** | IFC and 3DM inspection through prohibited prototype Python libraries; some creation/quantity helpers; DXF summary and non-compliant LibreCAD/FreeCAD handoff. | No complete HI-native 2D CAD, parametric CAD, BIM/IFC authoring, model viewer/coordination or node graph workflow. Some editable operations and format round trips are unverified. | P0 robust file/inspection accuracy; P1 HI-owned authoring; P2 computational design. |
| **Research** | Local reference storage/import-export, PDF.js reading, local page notes/anchors and Quarto CLI integration. | Reference/attachment lifecycle, PDF text search, resilient annotations, citation insertion, academic writing, literature workflows and reproducible publishing need integration and workflow verification. Zotero/JabRef are reference projects only; no handoff action is provided. | P0 library, reading and file integrity; P1 citation/writing/Quarto; P2 sync/literature depth. |
| **Clinical** | Synthea-generated synthetic patients; chart/encounter/conditions/medications/observations view; note and audit behaviors in training mode. | No real-patient identity, protected PHI store, staff/facility roles, clinical access policy, encryption/recovery, lawful privacy processes, lab integration, imaging workflow or validated decision support. OpenEMR, OpenMRS and OpenELIS are not integrated. Current workspace is explicitly synthetic-only and is not suitable for real clinical records. | **Release blocker:** PHI prohibited until the Uganda-specific release gate passes. Then P0 core record/security, P1 lab/imaging, P2 non-AI decision support with regulatory and safety clearance. |
| **Shared Infrastructure** | Local files, transfer/history, service registry with HTTP checks, engine status and backup commands. | Named identity, roles, permissions, verified backup restore, all-workspace search, provider/sync conflict controls, account management, service lifecycle, notifications/tasks and HI automation authoring remain incomplete. A health check does not equal a connector. | P0 access, backup/restore and diagnostics; P1 search/providers; P2 sync and automation. |

## Integration gaps across the 35 repositories

| Integration state | Projects / examples | Gap to close |
| --- | --- | --- |
| Non-compliant prototype dependencies | Monaco, PDF.js, draw.io, Synthea, IfcOpenShell, rhino3dm, Quarto, Sculta | Remove or replace with HI-owned engines per `docs/ORIGINALITY_DEPENDENCY_AUDIT.md` and Sprint S0. Do not expand these integrations. |
| Optional developer toolchains | `.NET SDK`, `git`, language servers, debug adapters, test frameworks | Used only for the user's own projects; HI works without them. No professional-application handoff actions. |
| Service address/check only | ONLYOFFICE, Grist, Nextcloud, Gitea, Keycloak, Node-RED, Orthanc | Build typed service adapters for external exchange only; any third-party UI opens in the system browser labelled external; no embedded service editor and no service conversion engine. Define auth, data flow, offline behavior and license obligations. |
| Not integrated / candidate platform | Theia, IntelliJ, Penpot, Dynamo, Zotero, JabRef, OpenEMR, OpenMRS, OpenELIS | Reference study only or external service connector where listed; no library, embedded editor, sidecar, or application handoff route. |
| Source pin issue | Inkscape checkout recorded as README-only | Correct source provenance and pin before claiming upstream source integration. |

The row groups are examples from the integration matrix; the complete repository-by-repository route is in [INTEGRATION_ROADMAP.md](INTEGRATION_ROADMAP.md). Every project must retain an explicit disposition even if the final choice is optional external service or reference only. No project is used as a sidecar or application handoff.

## Highest-risk blockers

### Clinical PHI

The current training-only clinical profile has no PHI-grade authentication, role enforcement, protected storage, encryption/key recovery, retention/deletion, processor review, clinical incident process or validated interoperability. The user's intended end state includes real patient records, lab/imaging work and non-AI clinical decision support in Uganda. This is a product target, not present capability. Do not place real identifiable patient information in the current build.

Before first PHI-capable release, confirm Uganda legal and privacy duties with counsel and the relevant authority; document controller/processor and facility responsibilities; verify secure local storage and encrypted backups; establish identity, roles, audit, data subject/privacy workflows, retention, incident response and staff training; align interoperability with current MoH profiles; and obtain a formal intended-use/software classification path. If any gate fails, Clinical stays synthetic-only.

### Integration and workflow evidence

Several completion labels reflect source or browser paths, while the desktop app uses Tauri filesystem/dialog/process behavior. A feature should move to “complete” only after create/open or equivalent entry, edit/execute, save/result, close/reopen or recovery, import/export and permission/error cases pass in the packaged desktop build.

### License and distribution

The catalog includes GPL/AGPL and mixed-license projects. Copying, linking, bundling, hosting or modifying them can change source, notice and network obligations. Existing project-level labels are only a starting point; transitive libraries, fonts, media and binaries must be reviewed for each release.

## Recommended order

The current order is in [`SPRINT_ROADMAP.md`](SPRINT_ROADMAP.md). It replaces the earlier reuse order: S0 removes non-compliant dependencies, S1–S2 build contracts and secure persistence, then original engines are built for each environment in dependency order, followed by cross-environment integration (S19) and release hardening (S20). Clinical stays synthetic-only until the PHI gate passes.

