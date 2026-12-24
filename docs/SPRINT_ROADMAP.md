# HI Sprint Roadmap

This dependency-ordered roadmap turns the target in [MASTER_PRODUCT_PLAN.md](MASTER_PRODUCT_PLAN.md) into reviewable increments. Estimates are relative and include engineering, UX, integration and verification work: **S** small, **M** medium, **L** large and **XL** extra large. There are no calendar dates or staffing assumptions.

Each sprint is accepted through an actual Windows desktop workflow and its relevant tests. A successful compile alone does not close a workflow. No sprint may add AI functionality. Clinical sprints build toward real PHI use, but PHI remains blocked until the separate release gate passes.

## Sequence overview

| Sprint | Objective | Size | Depends on | Primary priority |
| --- | --- | --- | --- | --- |
| S0 | Reconfirm source, runtime, license and workflow baseline | M | — | P0 |
| S1 | Freeze HI contracts and workspace capability registry | L | S0 | P0 |
| S2 | Identity, secure storage, audit, backup and privacy foundation | XL | S1 | P0 |
| S3 | Finish Office document/file workflows | XL | S1, S2 file/store contracts | P0/P1 |
| S4 | Build Code into a project-aware environment | XL | S1, S2 | P0/P1 |
| S5 | Connect Design tools to a cohesive asset/project workflow | XL | S1, S2 | P1 |
| S6 | Grow Architecture Drawing from inspection to validated authoring flows | XL | S1, S2 | P1 |
| S7 | Complete core Research reading, citation and publishing flows | L | S1, S2 | P0/P1 |
| S8 | Clinical patient/encounter and PHI-safe foundation | XL | S0–S2; legal/security review | P0 |
| S9 | Clinical laboratory and imaging workflows | XL | S8; interoperability/API review | P1 |
| S10 | Non-AI clinical decision support and safety validation | XL | S8, S9 as needed; clinical/regulatory approval | P2 / hard gate |
| S11 | Shared service, sync, automation and recovery management | L | S2; affected workspace contracts | P1/P2 |
| S12 | Release hardening, system workflow verification and Windows packaging | XL | All release-target increments | P0 |
| P2 | macOS/Linux support and specialist parity growth | XL per platform/area | Stable Windows baseline | P2 |

## Sprint cards

### S0 — Reconfirm baseline and source reuse, M

- **Scope/projects:** all seven workspaces; all 35 unique upstream repositories and their pinned submodules; current Tauri/React/Rust app.
- **HI work:** verify actual workflow/status against the current matrices; record runtime, source pin, license file, local user changes, process/service path, real test artifact and remaining limits. Fix mismatches between code and docs before deeper work.
- **UX:** walkthrough each workspace with its current data and identify shell-level workflow friction.
- **Backend/architecture:** define the observed file/data boundaries and establish a reproducible Windows build environment/inventory.
- **License:** re-open each exact license at the pinned commit; record any pin/source gap (including Inkscape's README-only checkout) and dependencies for components currently shipped.
- **Depends on:** none.
- **Acceptance:** a reviewer can trace each workspace capability to source and observed behavior; unverified features remain partial/planned; all unique repositories are accounted for; local changes are preserved.
- **Verification:** capture actual open/create/edit/save/reopen or launch/execute result per current workflow, runtime versions, failures and exact build/test commands. No feature promotion based only on source presence.

### S1 — Shared contracts and capability registry, L

- **Scope/projects:** HI shell; all engine, library and service adapters.
- **HI work:** specify and implement typed `WorkspaceStore`, `EngineAdapter`, `ServiceAdapter`, structured error/status, capability registry and version reporting. Migrate existing commands behind the contracts without changing user-visible behavior unnecessarily.
- **UX:** consistent engine/service status, command placement, errors and external-editor handoff state.
- **Backend/architecture:** centralize argument/path validation, cancellation, timeouts, output validation, capability preflight and structured logs.
- **License:** each registry entry includes source, pin/version and license metadata; no new third-party code in this sprint unless separately reviewed.
- **Depends on:** S0.
- **Acceptance:** Office, Code, Design, Architecture Drawing, Research and Clinical existing integrations report capability and failures through typed responses; process launch uses safe args and controlled working directories; renderer never chooses an arbitrary executable path without validation.
- **Verification:** contract/unit tests for invalid paths, missing runtimes, process failure, cancellation, timeout and output path; run representative existing workflows in Tauri on Windows.

### S2 — Local identity, protected data, audit and recovery, XL

- **Scope/projects:** Shared Infrastructure and Clinical; all file-consuming workspaces.
- **HI work:** implement named local profiles, session lock/logout, roles/capabilities, permissions at the Rust/domain boundary, encrypted clinical data and backup strategy, audit storage, recovery, retention hooks, redacted diagnostics and policy-aware search primitives.
- **UX:** profile/session status, lock/re-auth flow, role-aware action states, privacy and backup settings; no clinical identifiers in generic notifications.
- **Backend/architecture:** threat model; select and review database/crypto/key-management choices; migrations; protected clinical vault distinct from synthetic training; encrypted backups and restore/recovery procedure.
- **License:** review any database/encryption package selected; update `THIRD_PARTY_NOTICES.md` only if actual dependency or reused code changes.
- **Depends on:** S1; documented Uganda privacy/legal and security review begins before implementation choices are frozen.
- **Acceptance:** authorization enforced in native commands; sensitive records are encrypted at rest and in tested backups; role changes, reads, changes, exports and denied access generate protected audit events; recovery works without silently bypassing controls; current Clinical training stays synthetic-only.
- **Verification:** threat-case tests for unauthorized access, locked session, path escape, backup disclosure, restore integrity, migration rollback, log redaction and profile separation; security review of packaged Windows behavior. PHI remains blocked if any gate is incomplete.

### S3 — Office end-to-end document workflows, XL

- **Scope/projects:** Folio adapters, draw.io, LibreOffice, ONLYOFFICE, Grist and Nextcloud.
- **HI work:** finish native open/create/edit/save/reopen/import/export for declared DOCX/ODT and text formats; add robust file dialogs, save status, format capability reporting and Office data workflows. Define sheet/slide gaps and optional-service contracts.
- **UX:** profession-specific document, sheet, slide, PDF and diagram surfaces; formatting controls, formula/slide navigation, export preview and conflict state.
- **Backend/architecture:** route all operations through `WorkspaceStore`; preserve atomic writes and version checks; isolate service files from local files with explicit sync semantics.
- **License:** existing libraries and draw.io notices retained; separate Apache/MIT code from MPL/LGPL/GPL/AGPL candidates. Do not bundle Office suites without review.
- **Depends on:** S1 and relevant store/security work in S2.
- **Acceptance:** user creates/opens, edits, saves, closes and reopens representative DOCX/ODT; declared import/export round-trips are documented; a diagram persists/reopens via actual Tauri storage; CSV sheet opens/saves/exports; unsupported complex formatting produces an honest warning; no network service is required for local documents.
- **Verification:** actual Windows desktop workflow with representative fixtures, import/export and reopened byte/content checks; test malformed files, overwrite conflicts, unavailable services, cancelled dialogs and recovery.

### S4 — Project-aware Code workspace, XL

- **Scope/projects:** VS Code/Monaco, .NET SDK, Theia, IntelliJ and Gitea.
- **HI work:** multi-project lifecycle, project explorer, language service configuration, structured tasks, test result navigation, Git stage/commit/diff/conflict paths and optional Gitea linking. Add debug adapters only for declared validated combinations.
- **UX:** IDE layout with project tree, editor tabs/splits, problems, terminal, source control and debug panels; accessible command/shortcut model.
- **Backend/architecture:** project-scoped process environments, allowlisted task launch, output streaming/cancel, file watchers and version-safe writes.
- **License:** Monaco MIT notices; individually review VS Code/Theia/IntelliJ modules; keep .NET and Gitea as engines/services unless a library boundary is justified.
- **Depends on:** S1/S2.
- **Acceptance:** open a real project, edit/save/reopen, run declared build and test tasks, inspect results and use local Git diff/stage/commit through the desktop UI; missing language/debug runtime is explicit.
- **Verification:** Windows fixtures for .NET and one additional supported language profile; test process failures, long-running cancel, file change conflicts, path restrictions and service offline behavior.

### S5 — Design project workflows, XL

- **Scope/projects:** GIMP, Krita, Inkscape, Scribus, Penpot and Sculta.
- **HI work:** project/asset library, previews, metadata, linked assets, version history, correct sidecar launch/save-back reporting, Penpot service profile and Sculta outputs. Choose one end-to-end canvas/editor capability to integrate before claiming native design editing.
- **UX:** distinct raster/paint/vector/layout/prototype/3D work modes, contextual layer/tool panels, asset linking and sidecar indicators.
- **Backend/architecture:** safe file handoff, format sniffing, engine preflight, temporary output tracking and conflict detection.
- **License:** GPL sidecars remain optional until distribution terms are cleared; fix Inkscape source pin before component claims; assess Penpot's MPL files and Sculta CLI distribution.
- **Depends on:** S1/S2 and corrected source/license evidence.
- **Acceptance:** a supported design workflow opens an asset/project, edits it in its declared editor, saves, returns to HI and reopens the saved revision without losing provenance; all other editor areas are labeled by their true integration status.
- **Verification:** Windows save-back workflow for each claimed editor route; verify missing app, multiple versions, unsaved external changes and unsupported asset formats.

### S6 — Architecture Drawing authoring and exchange, XL

- **Scope/projects:** LibreCAD, FreeCAD, IfcOpenShell/Bonsai, Dynamo, rhino3dm.
- **HI work:** deliver a validated IFC/3DM workflow beyond inspection, choose the first supported authoring/edit operation, connect review/quantity reports to exact source revisions, and finish safe sidecar save-back for CAD.
- **UX:** separate inspect/view/edit surfaces; units, model hierarchy, properties, validation, object selection and export state.
- **Backend/architecture:** typed engine operations, geometry/IFC version metadata, export validation, large-file progress/cancel and format-specific backup.
- **License:** isolate eligible LGPL IfcOpenShell core from GPL components; review FreeCAD LGPL and LibreCAD GPL handoff/distribution; retain MIT rhino3dm notices; review Dynamo dependency scope.
- **Depends on:** S1/S2.
- **Acceptance:** selected IFC/3DM fixture opens, inspect results match source, supported edit/export saves a new version that reopens in HI and the relevant upstream reader, with unsupported entities reported instead of discarded silently.
- **Verification:** fixture corpus by schema/format, invalid and large models, unit conversion, export round-trip and actual Windows sidecar save/reopen.

### S7 — Research reading, reference and publishing, L

- **Scope/projects:** Zotero, JabRef, PDF.js, Hypothesis patterns and Quarto.
- **HI work:** complete reference import/export and collection workflow, PDF text search and reliable annotation anchors, citation-aware writing and reproducible Quarto profile/output flow.
- **UX:** library/reading/writing modes, source context beside notes, citation insertion and render diagnostics.
- **Backend/architecture:** shared PDF service, metadata deduplication, stable attachment references and versioned annotation storage.
- **License:** retain PDF.js Apache and component notices; Quarto runtime separate; review AGPL Zotero API/service use; distinguish HI-owned local annotations from upstream Hypothesis code.
- **Depends on:** S1/S2 and Office file contract.
- **Acceptance:** import a reference, attach/open a PDF, annotate a stable page range, cite it in a document, render an output, close/reopen and export bibliography and source files.
- **Verification:** real Windows PDF/metadata fixtures, malformed/missing attachment, duplicate entries, moved-page anchor resilience and missing Quarto CLI.

### S8 — Clinical records and PHI-safe foundation, XL

- **Scope/projects:** HI Clinical, OpenEMR/OpenMRS candidates, Synthea, Shared identity/storage.
- **HI work:** define approved patient/facility identifiers, chart/encounter schema, roles and audit semantics; build separate real-data profile behind a disabled release flag; preserve Synthea training profile and clear synthetic isolation.
- **UX:** patient identity banner, encounter lifecycle, staff/facility scope, review/sign/amend states and role-appropriate menus.
- **Backend/architecture:** domain repositories, migrations, access checks, protected audit, encrypted storage/backups, privacy/retention and export controls; connector evaluation for record interoperability.
- **License:** OpenEMR GPL and OpenMRS MPL integration review before any deployment; retain Synthea Apache notice; no upstream patient data or demo credentials in production.
- **Depends on:** S0–S2 and documented Uganda legal, privacy, security, operational and standards review.
- **Acceptance:** using only approved synthetic fixtures, authorized users create/find a patient, create/review/close an encounter, amend through provenance-preserving process, export within role, and verify denial/audit for unauthorized users. PHI remains disabled until release-gate approval.
- **Verification:** workflow tests for identity collision, role scope, session timeout, audit integrity, encrypted backup/restore, retention, correction, failed migration and data separation.

### S9 — Laboratory and imaging workflows, XL

- **Scope/projects:** OpenELIS Global, Orthanc, OpenMRS/OpenEMR and HI clinical exchange adapters.
- **HI work:** order lifecycle, specimen/accession, lab result entry/verification/release, imaging study link and report relationship, clinician review and reconciliation.
- **UX:** order queue, specimen/status timeline, abnormal-result presentation, DICOM study list and patient-context linkage.
- **Backend/architecture:** versioned FHIR/HL7 and DICOM adapters, terminology/unit/reference range provenance and reconciliation queues; no direct sync without access checks.
- **License:** MPL review for OpenELIS/OpenMRS; GPL review and exact plugin/data route for Orthanc/OpenEMR; all external endpoints reviewed for PHI.
- **Depends on:** S8 plus approved Uganda interoperability profiles and partner/service configuration.
- **Acceptance:** synthetic order flows from clinician to specimen to verified result and back to encounter; imaging study can be linked to the correct synthetic patient and opened with permission; rejected/mismatched records stay queued for human resolution.
- **Verification:** test identifier mismatch, duplicate result, units/reference ranges, DICOM access denial, offline service, replay/idempotency and audit completeness. Real PHI is still blocked until release gate.

### S10 — Non-AI decision support, XL, gated

- **Scope/projects:** HI Clinical; upstream sources only as evidence/content references, not as validated HI rules.
- **HI work:** implement only reviewed deterministic rules with versioned evidence, input provenance, explanatory output, acknowledgement/override and safe disable/rollback.
- **UX:** show why a rule fired, input freshness, applicable limits, source/review date and the responsible human decision; no automatic diagnosis/prescription/order.
- **Backend/architecture:** isolated rules module, test fixtures, version controls, signing/release and audit linkage; no AI services or external generation.
- **License:** review any rule text, terminology or content source for reuse rights; clinical sources also need evidence governance.
- **Depends on:** S8/S9 where data is required, clinician-owned requirements, clinical safety case and Uganda regulatory classification determination.
- **Acceptance:** each enabled rule has an approved intended-use statement, evidence/version, test corpus, false-positive/negative analysis, human review workflow, regression coverage, disable path and required NDHPA/legal approval.
- **Verification:** independent clinical review, hazard analysis, test corpus, boundary and stale-input tests, audit trace and failure-to-disable test. If approval or evidence is absent, the feature remains disabled.

### S11 — Shared services and recovery management, L

- **Scope/projects:** Nextcloud, Keycloak, Syncthing, Node-RED, Restic, Gitea and shared service registry.
- **HI work:** complete local backup/restore; add provider configuration, sync status/conflict resolution, optional identity federation, scoped automation action registry and operational diagnostics.
- **UX:** clear local/remote state, account and endpoint detail, last backup/check, restore scope, dry-run preview, permissions and logs.
- **Backend/architecture:** credential references, per-connector capability and data-flow policy, retry/idempotency and connector version support. Clinical scopes default deny for sync/automation.
- **License:** review AGPL Nextcloud, Apache Keycloak/Node-RED, MPL Syncthing and BSD Restic; audit optional automation nodes separately.
- **Depends on:** S2 and stable workspace/provider contracts; Clinical connector use additionally depends on PHI release authorization.
- **Acceptance:** offline local operations continue; a user configures an optional provider, sees real health/capabilities, transfers or syncs an allowed test file, resolves a conflict and verifies backup/restore from the UI. No connector can exceed its granted scope.
- **Verification:** offline, bad credentials, partial transfer, duplicate/replayed operations, conflict, restore corruption, credential removal and Clinical deny-by-default tests.

### S12 — Release hardening and Windows system verification, XL

- **Scope/projects:** all seven workspaces and all packaged runtimes/services.
- **HI work:** stabilize installer/update/uninstall, first run, migrations, crash recovery, diagnostics, accessibility, performance and legal notices. Update matrices with only observed results.
- **UX:** complete common empty/error/conflict states and verify Folio consistency while preserving distinct work surfaces.
- **Backend/architecture:** signed package, file associations, update/rollback, process cleanup, database upgrades, backup/restore and data export.
- **License:** final transitive audit for npm/Cargo/Python/Java/Go/.NET and submodule assets; release manifest and required source/notices prepared.
- **Depends on:** all release-target workspace increments and required security/regulatory approvals.
- **Acceptance:** all declared launch workflows pass on supported Windows versions; no mandatory remote dependency; backup and restore are verified; user can export/migrate data; PHI release has explicit sign-off; no unresolved P0 defects or license gates.
- **Verification:** clean-machine install/upgrade/uninstall; actual open-create-edit-save-reopen-import-export workflows; Rust/build checks and relevant regression suite; accessibility and security review; license artifact inspection. Record failures and supported version matrix.

### P2 — macOS/Linux and specialist parity growth, XL per platform/area

- **Scope/projects:** Tauri platform adapters and workspace-specific optional runtimes.
- **HI work:** add platform builds, native dialogs, key storage, file associations, sandbox/path policy and tested engine discovery; expand specialist features such as advanced layout, animation, CAD/BIM authoring, research sync and multi-facility operation as separately scoped increments.
- **UX:** preserve Folio layouts and keyboard conventions across platform keymaps and system themes.
- **Backend/architecture:** platform-specific security, signing, packaging, migrations and recovery evidence; no Windows assumptions in shared contracts.
- **License:** re-run artifact and platform package audits; confirm new binaries, fonts, codecs and service distributions.
- **Depends on:** stable Windows workflow and security baseline.
- **Acceptance:** each supported platform completes the declared core workflows, installation/update/recovery and security checks; unsupported engines remain clearly marked.
- **Verification:** clean-machine matrix per OS/version plus real document, project, clinical-protected-store and backup workflows.

## Clinical PHI release gate

This gate applies after technical implementation and before the first release that may store real identifiable patient data. A project owner cannot waive it with a successful build. Required evidence:

1. Uganda-specific legal/privacy review of controller/processor responsibilities, registration, notices, rights, retention, transfer and reporting duties;
2. confirmed intended use and written classification/registration path with qualified counsel and NDHPA where needed, including decision-support scope;
3. threat model, independent security assessment and verified encryption, roles, session, audit, backup, recovery, deletion and incident controls;
4. facility operating procedures, staff training, user provisioning/deactivation, support responsibility and incident contact;
5. clinician-reviewed workflows and safety evidence, including lab/imaging provenance and decision-support controls if enabled;
6. interoperability profile review with the relevant Uganda health authority/facility;
7. clean-machine Windows verification and signed package/notice/source obligations;
8. an explicit go/no-go record by the responsible product, clinical, security and legal owners.

Until every applicable item is complete, ship the clearly marked synthetic training environment only. This gate does not promise or imply legal compliance by itself.

