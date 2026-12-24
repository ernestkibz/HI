# HI Integration Roadmap

This document defines how HI will combine the existing ecosystem into seven Folio workspaces. It maps all 35 unique repositories in [`ecosystem.json`](../ecosystem.json) to an integration route and sequences the work so that a service probe, executable detection or project listing is never mistaken for an integrated user workflow.

Current-state labels here reflect the checked-in [INTEGRATION_MATRIX.md](INTEGRATION_MATRIX.md). They must be updated only after the workflow has been exercised in the actual Windows desktop build. See [WORKSPACE_FEATURE_INVENTORY.md](WORKSPACE_FEATURE_INVENTORY.md) for the target feature set and [`docs/inventory/`](inventory/README.md) for upstream capabilities.

## Integration routes

| Route | Use when | What HI must own |
| --- | --- | --- |
| **HI-native workflow** | HI already has, or must own, the user workflow and domain model. | UI, domain validation, storage contract, errors, imports/exports, permissions and tests. |
| **Reusable library** | A contained capability has a stable API and its license/notice path is acceptable. | Version pin, adapter, API compatibility, failure handling, provenance and upgrade policy. |
| **Engine adapter** | A project is a local CLI, SDK, JVM or Python capability. | Detection, version/capability preflight, controlled working directory, args, timeout/cancel, output validation, logs and cleanup. |
| **Service adapter** | A project is designed to run as a service with a suitable API. | Connection profile, auth/credential references, health/capability checks, API translation, offline behavior and data-flow notice. |
| **Sidecar handoff** | A mature desktop editor is the safest and most complete editor for its format. | Correct file handoff, save/reopen behavior, conflict detection, user-facing status and required notices. A launch button alone is only partial. |
| **Independent HI implementation** | No suitable upstream component exists, cannot be integrated safely, or the HI product needs original policy/domain behavior. | Original HI implementation with documented data model, validation, tests and ownership. |

These routes may coexist for one project: a reusable library may power a local HI view while an optional full application is available as a sidecar. Document the exact component and distribution model.

## Project-by-project route

| Workspace | Project (pinned source) | Current path | Target route and HI work | Gate / next step |
| --- | --- | --- | --- | --- |
| Office | LibreOffice (`LibreOffice/core`) | Detected sidecar; no editor launched in the current matrix | Prefer optional local sidecar/UNO conversion for deep format coverage. Keep Folio editor and adapters as the native path. | Review exact file/component licenses and packaging; verify conversion and round-trip on Windows. |
| Office | ONLYOFFICE DocumentServer | Service address/check only | Optional Docs/Sheets/Slides service adapter for advanced editing/collaboration. | AGPL network/distribution and additional upstream terms reviewed before hosting, bundling or commercial packaging. |
| Office | Grist | Service address/check only | Optional relational sheet/forms/report adapter; map Grist tables to explicit HI project links and exports. | Define offline behavior, API compatibility and Apache notices. |
| Office / Shared Infrastructure | Nextcloud | Service address/check only | Shared file-provider adapter for files and optional calendar/contacts; one connector implementation shared by both workspaces. | AGPL deployment review, account mapping, sync conflict semantics and credential handling. |
| Office | draw.io | Embedded webapp; `.drawio` autosave integration exists | Keep as diagram engine behind `DiagramAdapter`; wrap new/open/save/import/export and embed chrome in Folio. | Verify native desktop save/reopen, autosave recovery and bundled third-party notices. |
| Code | VS Code / Monaco | Monaco editor is embedded | Continue library reuse for editor; add selected language/workbench modules only after dependency and module review. | MIT notice plus transitive dependency audit; do not call Monaco a full IDE. |
| Code | Eclipse Theia | Not embedded; project only | Evaluate Theia as an optional IDE platform or reuse specific EPL components for workbench/LSP patterns. | Select exact EPL/GPL licensing option and verify build, extension and dependency model. |
| Code | IntelliJ IDEA Community | Not embedded; sidecar planned | Optional language-specific sidecar; consider selected reusable libraries only if they fill a demonstrated gap. | Review Apache license, `license/` notices, runtime size and compatibility; keep Java/Kotlin stack. |
| Code | .NET SDK | CLI detected and project terminal can run commands | Build structured project detection, templates, build/test profiles and result parsing over SDK CLI. | Verify supported SDK versions, project discovery and process cancellation. |
| Code | Gitea | Service checked; repository UI not connected | Optional repository/issues/review service adapter; keep local Git usable without server. | Auth scope, API version, permissions and MIT dependency notices. |
| Design | GIMP | Asset handoff/sidecar | Optional sidecar for raster editing with HI-managed open/save and file conflict status. | GPL distribution review; keep separate install unless distribution obligations are accepted. |
| Design | Krita | Asset handoff/sidecar | Optional sidecar for painting/animation; expose file operations through HI project context. | GPL distribution review and format/save verification. |
| Design | Inkscape | Sidecar detector; pinned checkout contains only README | Keep handoff while correcting/validating source pin before any component reuse claim. | Confirm repository, pin, full source and GPL obligations. |
| Design | Scribus | Engine detection only | Optional page-layout sidecar and print-export handoff. | GPL review, availability and PDF/print workflow verification. |
| Design | Penpot | Not connected | Optional local service/API for interface design, components and prototype preview; HI project links preserve context. | MPL file-level conditions, local deployment, service setup and bundled dependency review. |
| Design | Sculta | Separate CLI; script/preview path exists, desktop flow not fully verified | Keep `ScultaAdapter` around CLI for script validation/build/preview/export; add model viewer only after output behavior is stable. | GPL review of any bundling or modification; test command args, outputs and error behavior. |
| Architecture Drawing | LibreCAD | DXF sidecar handoff | Sidecar for complete 2D drafting, with HI project/file context and verified save/reopen. | GPL distribution review and Windows path/locking behavior. |
| Architecture Drawing | FreeCAD | Model sidecar handoff | Sidecar for parametric and 3D authoring; later use documented APIs if embedding a proven operation. | LGPL component and relinking review; ensure user can replace covered library where required. |
| Architecture Drawing | IfcOpenShell / Bonsai | Python IFC inspection | Keep IfcOpenShell through a versioned engine adapter; add validated export/authoring operations incrementally. Bonsai is an application workflow candidate. | Separate LGPL core from GPL-only modules; pin package/source provenance; verify schema and round trips. |
| Architecture Drawing | Dynamo | Planned | Optional Windows engine/sidecar for node-based computational design; HI owns launch profiles and artifact handoff. | Apache dependency notices, runtime compatibility and security of graph execution. |
| Architecture Drawing | rhino3dm | Python inspection and limited creation | Expand tested read/write operations through a typed adapter; keep complex authoring in an optional external editor if needed. | MIT notices, API/version compatibility and geometry round-trip fixtures. |
| Research | Zotero | Detected locally; not integrated as editor/service | Optional sidecar or API connector for library import/export, attachments and sync; HI reference store stays portable. | AGPL boundary and network/service obligations before redistribution or hosting. |
| Research | JabRef | Detected/sidecar planned; BibTeX is handled by HI | Use BibTeX as a clean interchange route; optional launch with selected library path. | MIT and transitive dependency notices; preserve user library format. |
| Research | PDF.js | Rendered in Office and Research | Keep as shared PDF rendering library; add search/text layer and annotation anchors in HI. | Apache notices, worker packaging and malformed-file/resource limits. |
| Research | Hypothesis | Local anchor workflow inspired by its client | Keep HI annotations as HI-owned local records; optionally evaluate interop/import, not a hidden dependency on Hypothesis service. | BSD notice and explicit differentiation of local features from the upstream service. |
| Research | Quarto | Local CLI engine detected | `QuartoAdapter` for project profiles, render, status, output and logs; user can edit sources in HI. | MIT notices and an explicit supported-runtime matrix; no silent runtime download. |
| Clinical | OpenEMR | Not connected | Evaluate as an optional local service or licensed/distributed application for EHR capabilities; do not fork its data model into HI without a documented migration/interoperability rationale. | GPL-3.0 distribution/linking/network review and PHI data-flow assessment before deployment. |
| Clinical | OpenMRS | Not connected | Candidate service/API for records and interoperability; map to the HI clinical domain only through reviewed standards-based contracts. | MPL file-level compliance, API profile and security review. |
| Clinical | Synthea | Generates synthetic cohort CSV for training | Keep isolated synthetic-data generator and training profile; never use it as a real-patient source or PHI validator. | Apache notice, repeatable seed/config, synthetic label and safe reset. |
| Clinical | OpenELIS Global | Not connected | Candidate service/API for laboratory orders, specimens and verified results. | MPL compliance, local facility workflow fit, API and result provenance/safety review. |
| Clinical | Orthanc | Service health check only | Optional DICOM archive/viewer service with HI study links and scoped access. | GPL distribution review, DICOM configuration, credentials and PHI data-flow review. |
| Shared Infrastructure | Keycloak | Service address/check only | Optional identity provider for later organizational deployments; local profiles remain viable offline. | Apache notices plus identity mapping, session/logout and offline failure behavior. |
| Shared Infrastructure | Syncthing | Detected/service checked | Optional file sync adapter with explicit device/folder setup, conflicts and exclusion policy. | MPL obligations for modifications; ensure clinical data cannot sync without an explicit policy decision. |
| Shared Infrastructure | Node-RED | Detected/service checked | Optional automation connector with a HI-approved action catalog and audit trail. | Apache dependency review; execute workflows with scoped permissions and no unrestricted Clinical write path. |
| Shared Infrastructure | Restic | Detected, backup UI/workflow incomplete | Local backup engine adapter with repository setup, dry run, verification and restore. | BSD notice; credentials, encryption key recovery and restore testing. |

The table intentionally includes Nextcloud once as a unique repository while showing its two workspace consumers. This keeps the unique repository count at 35.

## HI-owned adapter contracts

Every integration should implement an explicit contract. These names are architectural targets, not types already guaranteed by the current source tree.

- **WorkspaceStore:** `list`, `read`, `write`, `import`, `export`, `transfer`, `history`, `restore`; enforces workspace root and user/role scope.
- **EngineAdapter:** `detect`, `capabilities`, `preflight`, `run`, `cancel`, `outputs`, `logs`; runs with a declared version, working directory, limits and exit status.
- **ServiceAdapter:** `connect`, `health`, `capabilities`, `authorize`, `operations`, `disconnect`; references stored credentials rather than exposing secrets to renderers.
- **DocumentAdapter:** format identify, open/edit state, save, export, supported feature reporting and round-trip warning.
- **ClinicalRepository:** patient/encounter/order/result operations with facility scope, validation, audit and migration version.
- **AuditSink:** append structured actor/action/object/time/outcome events; sensitive payloads are not copied into ordinary logs.

Adapters return machine-readable error codes and user-safe messages. A capability is hidden or disabled when preflight fails; it must not silently fall back to an unsafe path.

## Integration sequence

1. **Pin and verify:** confirm checkout, exact commit, licenses, runtime, dependency tree, formats and an upstream workflow sample.
2. **Choose boundary:** identify exact files/libraries, process/API route, data flow and packaging model.
3. **Write adapter contract:** define inputs, outputs, cancellation, permission checks and compatibility guarantees before UI wiring.
4. **Integrate a vertical workflow:** open or create a real artifact, edit/run it, save, close, reopen and export/transfer it.
5. **Verify desktop behavior:** include offline, unavailable engine/service, conflict, malformed input and recovery cases.
6. **Record release evidence:** add tested platform/version, feature limits, license/notice artifacts and remaining gap to the matrices.

## Cross-workspace integration

- Documents, diagrams, PDFs, code projects, design assets, CAD/BIM models and research papers all use the shared file/project contract, while domain metadata remains explicit to its workspace.
- Search and recent-item surfaces show only records the current user may access. Clinical search indexes must respect facility, patient and purpose-of-use policy.
- Service adapters receive HI project identifiers and scoped credentials; they do not create hidden parallel file stores.
- Transfers are explicit, logged where policy requires, and preserve original filenames, formats and provenance.
- An upstream application may be invoked from an HI workspace, but its own menu and window remain clearly identified as an external editor when opened. HI must communicate whether saving back is automatic, manual or unsupported.

