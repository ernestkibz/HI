# HI Platform Architecture Plan

This target architecture extends the existing Tauri 2 desktop application with stable HI-owned contracts while preserving upstream runtimes. It is a design plan; the contracts and security controls below are not all implemented today. Current implementation evidence is in [COMPLETION_MATRIX.md](COMPLETION_MATRIX.md) and [INTEGRATION_MATRIX.md](INTEGRATION_MATRIX.md).

## Platform decisions

| Concern | Decision |
| --- | --- |
| Desktop shell | Keep Tauri 2, React/TypeScript UI and Rust native backend as the HI shell. Do not rewrite upstream projects to this stack. |
| First platform | Windows first. Validate Windows packaging and complete workflows; then add macOS/Linux-specific key, path, installer and permission adapters. |
| Local-first | Core authoring and ordinary file workflows work without an account server or internet. Remote services are explicit optional connectors. |
| UI ownership | Folio owns shell, navigation, command routing, settings, native dialogs, workflow state and cross-workspace experience. |
| Integration | Versioned Rust/TypeScript contracts wrap libraries, subprocess engines and optional services. Each original process keeps its suitable language and runtime. |
| Data | Ordinary documents remain user-readable files in the HI workspace store. Structured domain data uses versioned repositories. Clinical PHI uses a separately protected data domain and cannot be stored in the current synthetic training area. |
| AI | No AI capability is part of the platform API, service catalog, UI or roadmap. |

## Logical components

```mermaid
flowchart LR
  subgraph Desktop[HI Desktop]
    UI[Folio shell and workspace UI]
    API[Typed frontend facade]
    CORE[Rust command and policy layer]
    STORE[WorkspaceStore]
    META[Local metadata/search store]
    VAULT[Clinical protected data store]
    ENG[EngineAdapter registry]
    SVC[ServiceAdapter registry]
    AUDIT[Audit and diagnostics]
    UI --> API --> CORE
    CORE --> STORE
    CORE --> META
    CORE --> VAULT
    CORE --> ENG
    CORE --> SVC
    CORE --> AUDIT
  end
  ENG --> SIDE[Local tools and sidecars]
  SVC --> REMOTE[Optional local or remote services]
```

The renderer is untrusted input to the native boundary. Commands validate arguments, paths, active profile, role and data classification before accessing files, invoking engines or returning data. Sensitive data should not be placed in renderer storage, URL state, browser caches, ordinary logs or support bundles.

## Stable contracts

Contracts are implemented first in Rust request/response types and exposed to TypeScript through the existing backend facade. Versioned payloads should return structured errors instead of relying on parsing display strings.

### `WorkspaceStore`

Operations: `list(workspace, project)`, `read(fileRef)`, `write(fileRef, content, expectedVersion)`, `import(source, policy)`, `export(fileRef, format, destination)`, `transfer(fileRef, destinationWorkspace)`, `history(fileRef)`, and `restore(fileRef, version)`.

Requirements:

- canonical path validation at the native boundary, safe atomic writes and explicit overwrite/conflict behavior;
- storage adapters for local workspace files and explicitly connected providers;
- metadata including workspace, project, format, modified time, origin and version without embedding document contents in logs;
- import/export limits, MIME/extension validation, path traversal protection and clear unsupported-format feedback;
- every operation checks profile/role and the file's data classification.

### `EngineAdapter`

Operations: `detect`, `capabilities`, `preflight`, `run`, `cancel`, `collectOutputs` and `logs`.

Each engine declares exact runtime/version, accepted input formats, output formats, filesystem scope, environment variables, network need, resource limits and license notice. Child processes use argument arrays, controlled working directories, explicit timeouts and cancellation. Output paths are validated before HI indexes or opens them. Engine output is not trusted just because the process exits successfully.

### `ServiceAdapter`

Operations: `connect`, `health`, `capabilities`, `authorize`, `request`, `disconnect` and `credentialStatus`.

Service profiles store endpoint and account references, not raw credentials in frontend state. A connector identifies transmitted data, destination, retention behavior and whether it works offline. Clinical connectors are denied by default until the clinical data-flow policy allows the selected service and jurisdiction review approves it.

### `IdentityPolicy` and `AuditSink`

The local authorization layer supplies `actor`, `session`, `facilityScope`, `roles` and allowed capabilities for every operation. Clinical actions also carry patient/encounter context and a purpose/permission decision. The audit sink records actor, action, object reference, timestamp, outcome and policy decision, while excluding note bodies, credentials and unnecessary PHI. Audit access and export are themselves permission checked.

### Domain repositories

Workspace-specific repositories hold structured state that should not be represented as loosely coordinated JSON files:

- **Clinical:** patient identifiers, encounters, observations, conditions, medications, orders, specimens, results, imaging links, consents/notice state, staff/facility and audit references.
- **Research:** bibliographic identity, collection membership, attachment reference, annotation anchors, citation style and render profile.
- **Project metadata:** project identity, workspace relationship, recent files, engine profile and user preferences.

Repository schema versions and migrations are explicit. Migrations must have tested backup and rollback behavior, preserve provenance and never silently transform clinical meaning.

## Data boundaries

| Data class | Examples | Storage and access policy |
| --- | --- | --- |
| Public | Public templates, upstream notices and app help | App resources; integrity and provenance tracked. |
| User work product | Documents, source code, assets, drawings and research PDFs | Local workspace files with workspace/project ACL and backup policy. |
| Sensitive personal | Account profile, private project metadata and credentials | Minimal collection; OS-protected secret store for credentials; exclude secrets from logs and exports. |
| Clinical PHI | Identifiable patient/clinical records, orders, results and clinical documents | Separate protected clinical profile/store, authenticated session, role/purpose checks, encryption at rest and in backups, audit, explicit retention and export controls. No clinical data in browser `localStorage` or the synthetic training profile. |
| Synthetic clinical | Synthea patients and exercises | Distinct synthetic tenant/workspace with persistent synthetic labeling and reset path. Never import into the PHI store as actual patient data. |

The first implementation must decide the embedded database, encryption mode, key derivation, key backup/recovery and migration strategy only after the threat model and platform review. The chosen design must support encrypted files and backups, safe key handling, crash recovery and supportable Windows operations. Database encryption alone does not protect an unlocked session, exported files, screenshots, compromised OS accounts or unsafe backups; controls must address the whole data lifecycle.

Clinical data should not sync through Syncthing, Nextcloud or another connector by default. A later explicit clinical exchange workflow requires a documented controller/processor arrangement, access policy, transport protection, data residency/transfer analysis and facility approval.

## Identity, roles and sessions

Local-first does not mean anonymous shared access. The local installation needs authenticated named users for Clinical and role-aware behavior for shared workstations. Initial roles should be derived from reviewed facility workflows rather than copied blindly from an upstream product. At minimum, define separate capabilities for clinical care, lab work, facility administration, privacy/audit administration and technical maintenance; apply facility and patient scopes where relevant.

Required controls include:

- explicit user provisioning/deactivation and role assignment;
- session lock, reauthentication for sensitive actions and safe logout;
- authorization in Rust/domain services, not only hidden UI controls;
- least privilege and deny-by-default for new commands/connectors;
- break-glass access only if a reviewed clinical workflow requires it, with reason and audit;
- no shared default accounts or credentials;
- secure recovery procedures that do not bypass audit or expose data.

Keycloak may support later optional federation; it does not replace HI authorization, patient scoping or audit requirements.

## Security and privacy baseline

Before PHI, complete and keep evidence for a threat model covering theft/loss of device, malicious local user, stolen session, renderer compromise, unsafe file path, malicious import, engine compromise, backup disclosure, accidental service transmission, insecure update and incident recovery. Implement controls in the Rust boundary and package, not merely in forms.

The minimum PHI release controls are:

1. documented intended use, data inventory, purpose, data flows, retention and deletion schedule;
2. applicability review for Uganda's Data Protection and Privacy Act/Regulations, MoH health data guidelines, PDPO obligations and facility/controller responsibilities;
3. locally protected clinical storage and encrypted backups with a tested key recovery path;
4. identity, facility roles, authorization tests, session locking and auditable sensitive access/change/export;
5. backup/restore, disaster and device-loss procedures with restore drills;
6. privacy notices/rights workflows and lawful-basis/consent design as applicable, reviewed by qualified Ugandan counsel;
7. redacted logs, secure update process, dependency and vulnerability review, incident response and staff operational guidance;
8. clinical workflow validation and interoperability review against applicable Uganda MoH standards;
9. medical software classification and any registration/approval determination before regulated intended-use claims or deployment;
10. external security review and sign-off by the responsible operator before real patient data is entered.

MoH's health data guidelines are aligned to Uganda's Data Protection and Privacy Act 2019 and Regulations 2021. The MoH also publishes EMR implementation and health information exchange/interoperability guidance. Current NDHPA material includes software in the device definition and describes risk-based classification. HI must confirm current law, commencement, regulations, registration obligations and the product's actual classification with local counsel and NDHPA before release: [MoH health data guidelines](https://library.health.go.ug/health-information-systems/digital-health/uganda-health-data-protection-privacy-and-confidentiality), [MoH EMR guidelines](https://library.health.go.ug/sites/default/files/resources/EMR%20System%20Implementation%20Guidelines.pdf), [Uganda HIE/interoperability guidelines](https://library.health.go.ug/node/1671), [PDPO guidance and notices](https://pdpo.go.ug/knowledge-center/registration-classification-and-guidance-notes-51fcaa2b-75f5-42b4-a91a-b20c0136099a), [NDHPA software/device scope](https://www.nda.or.ug/is-it-a-medical-device/), [classification](https://www.nda.or.ug/classify-your-medical-device/) and [official 2026 Act](https://www.nda.or.ug/wp-content/uploads/2026/12/The-National-Drug-and-Health-Products-Authority-Act-2026.pdf).

This architecture plan is not a compliance certification or authorization to process PHI.

## Clinical interoperability and safety boundary

Build a versioned exchange adapter against Uganda's current approved profiles. The MoH HIE guidance identifies HL7 FHIR as an exchange standard and describes exchange use cases such as encounters, observations, treatments, prescriptions, orders/results and appointments. The MoH digital health architecture also addresses registries and security/privacy. HI must identify current profiles, endpoints, terminology, patient/facility identifiers and conformance requirements with the relevant authority before connecting. Do not assume a generic FHIR endpoint is automatically nationally compliant.

Imaging uses DICOM-compatible boundaries with a configured Orthanc candidate. Patient identity and study linkage require the same access, audit and data-sharing controls as chart data.

Non-AI decision support must have a separately versioned clinical rules package: owner, evidence, scope, inputs, output meaning, test corpus, limitations, update/review date, clinician acknowledgement and disable/rollback path. It must not silently populate a diagnosis, order or prescription. No rule may be enabled until clinical safety and regulatory reviewers approve its intended use and release controls.

## Runtime and packaging

- Bundle only components whose licenses, source obligations and notices are cleared for that exact packaging model.
- Detect optional runtimes with an explicit version and capability matrix. Missing runtimes produce a clear install/configure path; never silently download an engine.
- Keep optional services offline unless a user explicitly configures and invokes them.
- Sign installers and updates, protect update metadata, and provide rollback where practical.
- Lazy-load workspace UI and heavy workers where possible; cap child-process output and memory-sensitive previews.
- Keep notices, license texts and source-offer/source links available through Settings → About → Open-source notices and in shipped artifacts as required.
- Preserve upstream submodule pins and histories; a pin change is a reviewed source/dependency change, not routine application code.

## Observability and support

Diagnostics report HI version, OS/runtime versions, engine preflight, service health and non-sensitive error codes. Support bundles redact home paths where practical, credentials, clinical identifiers, document contents and research text. Clinical audit is separate from developer logs, immutable to ordinary workspace users, exportable only by authorized roles and retained under reviewed policy.

## Acceptance criteria for the architecture

- Every workspace uses the same typed file/project contract for ordinary artifacts.
- Path, profile and role checks happen in the native/domain boundary and are covered by unit/integration tests.
- An unavailable engine or service never causes data loss; status shows capability, version and actionable error.
- No credential or clinical content appears in renderer persistent storage, ordinary logs or diagnostics.
- Backup restore reproduces the selected data and metadata with integrity checks; the clinical recovery path is independently verified before PHI.
- Clinical profiles cannot be created or used for PHI before release gates pass, and synthetic/real data are visibly and technically isolated.
- Provider, extension and workflow actions cannot exceed the grants shown to the current user.
- Windows is release verified first; later OS support has platform-specific security, packaging and recovery evidence.

