# HI Platform Architecture Plan

**Status:** Normative architecture for the HI ecosystem. Supersedes the previous plan's reliance on upstream libraries, sidecars, and Synthea/Orthanc integration.  
**Owner:** HI product owner.  
**Maintainer:** HI lead engineering agent.  
**Scope:** Original backend architecture, persistence, security, per-user isolation, encryption, backup, recovery, and cross-environment consistency.  
**Acceptance criteria:** See `docs/DOCUMENT_SCOPE_AND_OWNERSHIP.md` and the final section of this file.

This plan describes the target architecture. The current prototype does not yet satisfy it; its reference-project integrations are scheduled for replacement in `docs/SPRINT_ROADMAP.md`.

## Platform decisions

| Concern | Decision |
| --- | --- |
| Desktop shell | Tauri 2 with a React/TypeScript renderer and a Rust native backend. Tauri is compiled into the binary; it is not a separate runtime dependency. |
| First platform | Windows first. macOS and Linux follow after the Windows security and workflow baseline. |
| Originality | HI owns every editing engine, processing engine, format adapter, data model, and workflow. No code, binary, engine, or library from the 35 reference repositories is used. |
| General-purpose libraries | Allowed only after provenance and license review, and only when the package is not from a reference repository. Recorded in `THIRD_PARTY_NOTICES.md` and the dependency audit. |
| Local-first | All local authoring, save, reopen, export, search, backup, and recovery work without network access. Optional services are explicit connectors. |
| UI ownership | Folio owns shell, navigation, command routing, settings, dialogs, workflow state, and cross-environment experience. |
| Data | Ordinary documents remain user files in the WorkspaceStore. Structured domain data uses versioned SQLite repositories. Clinical synthetic data is isolated. PHI is blocked until the Uganda gate passes. |
| AI | No AI capability in the platform API, service catalog, UI, or roadmap. |
| External services | Optional connectors only. A service-hosted third-party UI opens in the system browser and is labelled external. A service is never embedded in a WebView, tab, or iframe, is never an HI editing surface, and is never required for a local workflow. A service's conversion, rendering, formatting, or content engine is never used to deliver an HI capability. |

## Original engines HI must build

Each engine is a separate Rust or TypeScript module with its own acceptance tests. None may wrap a reference-project library or application.

| Engine | Capability IDs | Notes |
| --- | --- | --- |
| Document model and layout | OF-1..10 | DOCX/ODT read and write through HI-owned adapters; general-purpose serialisation libraries only; OF-35 is withdrawn and adds no engine work |
| Spreadsheet and formula engine | OF-11..17 | 150+ function evaluator, charts, pivot tables, conditional formatting |
| Presentation engine | OF-18..21 | Slides, masters, animations, presenter view |
| HI PDF engine | OF-22..24, RS-4, RS-5, RS-11, GTR-01, GTR-24 | Parser, renderer, text layer, annotation, AcroForm, XFDF, flatten |
| HI diagram engine | OF-25, OF-26 | Shape model, connector routing, layers, pages, `.hidiagram`, Mermaid/CSV/PlantUML parse adapters |
| Relational data engine | OF-27..29 | Typed columns, formula language, views, forms, reports, query builder |
| Calendar and tasks | OF-30, OF-31 | iCalendar, recurrence, tasks |
| HI code editor, LSP and DAP clients | CD-1..13 | Editor component, diff/merge, project model, terminal, Git adapter, LSP, DAP, tasks, tests, .NET integration, HTTP client, read-only notebook renderer; CD-15 is withdrawn and adds no engine work |
| Raster, paint, vector and layout engines | DS-1..12, DS-14 | Compositing, brush, filters, paths, booleans, page layout, PDF/X, colour palette extraction |
| Interface design engine | DS-13 | Components, variants, tokens, prototypes |
| HI solid modeller | DS-15 | Declarative language, CSG, subdivision, lighting, preview, mesh export |
| Shared asset library | DS-19 | Asset metadata, linked references, versions |
| HI 2D CAD kernel and DXF codec | AR-1..4, AR-10 | Drawing entities, snaps, blocks, dimensions, layouts, DXF read/write |
| HI IFC STEP parser/writer | AR-5..8, AR-14 | ISO 10303-21, schema layer, authoring, takeoff, validation, clash, model diff |
| HI 3DM reader/writer | AR-9 | openNURBS-compatible binary codec |
| HI 3D viewer and node graph | AR-11, AR-12 | three.js scene-graph primitives allowed; scene logic is HI-owned |
| HI parametric and sheet-metal kernel | AR-15, AR-16 | Feature tree, constraint solver, assemblies, drawing generation |
| Reference library, CSL and renderer | RS-1..10 | BibTeX/RIS/MARC, CSL 1.0.2 processor, Markdown-to-document model, paged PDF renderer |
| Clinical simulation and records | CL-1..14 | Synthetic generator, chart, notes, labs, audit, PHI gate, interaction rules, DICOM viewer |
| Identity, search, backup, automation, diagnostics | SI-1..12, IC-1..5 | Local accounts, FTS5 index, encrypted deduplicating backup, rule engine, task manager |

## Logical components

```mermaid
flowchart LR
  subgraph Desktop[HI Desktop]
    UI[Folio shell and environment UI]
    API[Typed renderer facade]
    CORE[Rust command and policy layer]
    STORE[WorkspaceStore]
    META[Profile metadata and FTS index]
    DOMAIN[Domain SQLite repositories]
    VAULT[Per-profile encrypted partition]
    ENG[EngineAdapter registry]
    SVC[ServiceAdapter registry]
    TASK[Background task registry]
    AUDIT[Audit and diagnostics]
    UI --> API --> CORE
    CORE --> STORE
    CORE --> META
    CORE --> DOMAIN
    CORE --> VAULT
    CORE --> ENG
    CORE --> SVC
    CORE --> TASK
    CORE --> AUDIT
  end
```

The renderer is untrusted input to the native boundary. Rust validates arguments, paths, active profile, role, and data classification before any file access, engine launch, or response. Sensitive data is never placed in `localStorage`, URL state, caches, ordinary logs, or support bundles.

## Persistence model

### Directory layout (Windows)

```text
%APPDATA%\com.hi.workspace\
  global/
    settings.json            non-secret UI settings
    providers.json           provider definitions (no secrets)
    audit-export.json?       only authorized export
  profiles\<profile-id>\
    profile.json             display name, roles, public metadata
    keystore.bin             wrapped data-encryption key (DPAPI + password)
    files\                   encrypted file blobs (AES-256-GCM, chunked)
    domain\
      research.db            SQLite + WAL
      clinical-synthetic.db  SQLite + WAL (synthetic tenant only)
      relational.db          SQLite + WAL
      projects.db            project metadata
    index\
      search.fts5            SQLite FTS5 index (derived, rebuildable)
    history\
      chunks\                content-addressed encrypted chunks
      manifests\             snapshot manifests
    journal\
      intents.jsonl          durable write-ahead intents (fsynced)
    staging\                 fsynced temporary content before commit
    tasks\                   transient background task state
  backups\                   user-selected local repository path (default outside app-data if chosen)
```

No structured PHI store exists until the Uganda gate passes. The synthetic clinical database is a separate file with a `synthetic_flag` enforced at the Rust boundary.

### Data classes

| Class | Storage | Access |
| --- | --- | --- |
| Public | Application resources | Integrity checked; read-only |
| User work product | Encrypted profile `files\` and history chunks | Owner profile; role/policy checks for shared operations |
| Sensitive personal | Minimal profile metadata; OS secret store for credentials/tokens | Owner profile; never in logs or exports |
| Synthetic clinical | `clinical-synthetic.db` and labelled exports | Clinical roles; persistent synthetic label; reset path |
| PHI (future) | Separate encrypted clinical profile, not present in this phase | Blocked by Rust PHI gate until Uganda release gate passes |

### Consistency

Every mutating operation uses a durable write-ahead intent so that a crash between
file persistence and metadata updates cannot leave untracked data:

1. Validate path, profile, role, and data classification in Rust.
2. Prepare the new content or domain parameters in a per-operation staging area.
   For file writes, write `staging/<op-id>.tmp` through a write-through file
   handle as described under "Durability semantics on Windows" below.
3. Append a durable intent record to `journal/intents.jsonl` (operation ID, actor,
   profile, operation type, target object ID or path, expected version, data
   classification, content hash or SQL parameters, timestamp, state=`PREPARED`)
   and fsync the journal before changing any authoritative file or domain row.
4. Apply the mutation:
   - **File write/delete/import/transfer:** check expected version, atomically replace
     the target with the flushed staging file (or rename the old target out for a
     delete) using an atomic same-volume replacement, then record completion in the
     durable journal. Directory-entry durability is neither assumed nor required;
     recovery is driven by the durable intent, content hash, and expected version.
   - **Domain SQLite mutation:** execute the row change and an `outbox` row carrying
     the operation ID inside one SQLite transaction; commit atomically. The intent
     and outbox are correlated by operation ID.
5. Commit derived-state work through the outbox: history snapshot, FTS index,
   project metadata, and previews. Each derived update is idempotent and is marked
   complete only after verification. Outbox entries are written durably together
   with the authoritative mutation they describe, never before it and never only
   in memory. Derived state (FTS, previews, thumbnails, history) can always be
   rebuilt from authoritative files and repositories.

**Durability semantics on Windows.** This plan deliberately makes no claim of
directory-entry or rename durability, because the supported Windows API surface
does not provide it: `FlushFileBuffers` is documented for file handles opened
with write access, flushing a whole volume requires elevation, `ReplaceFileW`'s
`REPLACEFILE_WRITE_THROUGH` flag is documented as unsupported, and the
write-through guarantee documented for `MoveFileExW` applies to a move performed
as copy-and-delete rather than to a same-volume rename. HI therefore neither
flushes directory handles nor invokes volume flushes and does not pass
write-through flags whose guarantees are not documented for the operation being
performed. What the protocol does rely on is fully supported semantics:

1. **Durable-before-authoritative ordering.** The journal append and the staging
   file are written through file handles opened with `FILE_FLAG_WRITE_THROUGH`
   (or explicitly flushed with `FlushFileBuffers` on those file handles, which is
   the documented use) before any authoritative file or domain row changes.
   The `PREPARED` intent, its content hash, and the expected version are
   therefore durable before the mutation is applied.
2. **Atomic replacement without a durability claim.** The target is replaced
   atomically on the same volume (`ReplaceFileW`, or `MoveFileExW` with
   `MOVEFILE_REPLACE_EXISTING`, never copy-then-delete). Whether the rename
   itself survives an abrupt crash is not assumed; the recovery rules below
   make the outcome irrelevant to correctness.
3. **Recovery does not depend on rename durability.** On startup the reconciler
   re-reads the durable journal and the managed tree itself: a `PREPARED`
   intent whose target hash equals the new content hash is rolled forward (the
   rename persisted); a `PREPARED` intent whose target is still at the expected
   old version is rolled back and its staging discarded (the rename did not
   persist); a managed file with no intent, version record, or snapshot
   reference is quarantined and reported. Because the scan covers files,
   `staging\`, the journal, and the outbox, a directory entry that gained or
   lost persistence — including a rename that did not survive — is always
   reconciled or quarantined, never silently untracked.
4. **Domain atomicity.** Domain SQLite repositories run in WAL mode with
   `PRAGMA synchronous = FULL`, so the domain mutation and its correlated
   outbox row commit atomically. SQLite's own documented guarantees are the
   only ones claimed for this path.
5. **Release gate.** Sprint S2 verifies the REQ 7.11 invariant with
   crash-injection tests that abruptly terminate the process (and, where
   feasible, hard power-off class tests) between staging flush, journal append,
   replacement, intent update, and outbox commit; every run must end in a
   rolled-forward, rolled-back, or quarantined state with no untracked data.
   Any implementation that relies on an undocumented flush behaviour is a
   release blocker. Other platforms map steps 1–2 to their native
   fsync-of-file-and-directory equivalents, where directory fsync is a real
   primitive.

**Crash recovery.** On startup, after a crash, before serving any write, the
reconciler scans `journal/intents.jsonl`, `staging/`, and the outbox:

- `PREPARED` file intent with the target hash equal to the new content hash: the
  rename completed before the journal update. Roll forward: ensure version
  metadata and the outbox entry exist for the operation ID, mark `APPLIED`, then
  rebuild derived state.
- `PREPARED` file intent with the target still at the expected old version and the
  staged file present: the rename did not commit. Roll back: discard staging and
  mark the intent `ABORTED`. No target file was changed.
- `PREPARED` domain intent whose operation ID is absent from the domain database:
  no transaction committed. Mark `ABORTED`. If the operation ID is present in a
  committed row or outbox: mark `APPLIED` and continue derived repair.
- `APPLIED` intent without a matching outbox or derived result: recreate the
  outbox entry idempotently and repair derived state.
- A managed file with no intent, version record, or snapshot reference is
  quarantined and reported to the user; it is never silently deleted and never
  becomes an untracked authoritative file.

The recovery pass is idempotent. A crash during recovery is safe because the
same intents, hashes, and operation IDs are re-evaluated on the next start. File
writes use atomic temp-file + rename; domain repositories use explicit schema
versions and forward-only migrations with a pre-migration backup. A failed
migration restores the backup.

### WorkspaceStore contract

Operations: `list`, `read`, `write(expectedVersion)`, `import`, `export`, `transfer`, `history`, `restore`, `snapshot`, `search`.

Enforcement in Rust:

- canonical path validation; workspace roots and profile boundaries;
- atomic writes and explicit overwrite/conflict semantics;
- per-file version numbers and compare-and-set on write;
- large-file streaming above 100 MB with declared per-format limits;
- every operation checks profile, role, and classification;
- transfer records source/destination environment, actor, timestamp, and provenance metadata.

File history is content-addressed: chunks are encrypted and stored under `history\chunks`, manifests under `history\manifests`. Restore creates a pre-restore snapshot first and never deletes intermediate manifests.

## Identity, per-user isolation, and encryption

### Local accounts

- Named profiles with unique usernames and roles: general, clinical-care-provider, clinical-administrator, audit-officer, technical-administrator.
- Password hashing uses Argon2id (RFC 9106, v19) with a unique 16-byte random salt per credential and a reviewed parameter set. Working parameters are m=64 MiB, t=3, p=4, 32-byte output, stored in a PHC string with algorithm version and parameters. Parameters are re-evaluated on login and rehashed when they change. bcrypt is not used anywhere in HI. Exact crate version and final parameter review remain a blocking decision (D-2).
- Session tokens are short-lived and held in memory; the OS credential store may hold a wrapped refresh token only after review.
- Session lock timeout (5–60 minutes) requires password re-authentication. Authorization is checked in Rust, not by hidden UI controls.

### Per-user data protection

- Each profile has a random 256-bit data-encryption key (DEK).
- The DEK is wrapped with a key-encryption key derived from the user password by Argon2id using a separate unique 16-byte salt and a distinct domain label (`HI-DEK-WRAP-v1`); the authentication hash and the DEK-wrap key never share a salt or output. The wrapped DEK is encrypted with AES-256-GCM using authenticated associated data containing the profile ID and key version, and stored in `keystore.bin`. The recovery key wraps a second copy with its own salt. A DPAPI-wrapped copy is stored for the same Windows user account to support fast unlock after review. bcrypt is not used for password verification or key derivation.
- File blobs and backup archives are encrypted with AES-256-GCM using per-chunk nonces derived from a random 96-bit base and chunk counter; chunk identifiers are keyed hashes, not plaintext hashes.
- Domain SQLite files are encrypted at rest by the same envelope scheme: either SQLCipher-compatible page encryption with a profile key, or an encrypted container with a decrypted working file in a restricted temporary directory that is cleaned on exit. The chosen mechanism is recorded as an unresolved implementation decision.
- Profile data directories are separate. OS permissions alone are not treated as sufficient isolation.
- A technical administrator can deactivate or reset a profile. Reset destroys the wrapped DEK unless the user supplied a recovery key. This is a documented trade-off.
- No credentials, DEKs, or tokens are written to logs, renderer storage, support bundles, or exports.

### Key management and recovery

- The user is shown a recovery key at profile creation. The recovery key wraps a second copy of the DEK with a different derivation salt.
- Backup repositories use a separate repository key wrapped by the profile DEK and the recovery key.
- Losing both the password and recovery key means the profile data cannot be recovered. This is stated in the UI and in `LIMITATIONS_AND_UNRESOLVED_DECISIONS.md`.
- The recovery procedure is tested before any PHI-capable release.

## Backup and recovery

| Concern | Rule |
| --- | --- |
| Scope | Encrypted profile files, settings, project metadata, SQLite database snapshots (consistent copy via SQLite backup API), history manifests, and referenced audit log. Derived FTS index and previews are excluded because they rebuild. |
| Format | HI-owned archive with content-addressed variable-size chunks (rolling hash), snapshot manifests, timestamps, tags, file lists, and repository statistics. |
| Encryption | AES-256-GCM of chunk contents; keyed chunk IDs; manifest authenticated; repository key wrapped by profile/recovery keys. |
| Scheduling | HI-owned scheduler; optional OS helper task where privileges permit. Runs only while HI is open when OS registration is unavailable. |
| Verify | Recompute chunk hashes against manifests and report missing/corrupt chunks. |
| Restore | Require explicit selected snapshot, scope, and destination; take a pre-restore safety snapshot of current profile state; restore files, domain databases, and metadata together; run write-ahead intent recovery, outbox reconciliation, and index rebuild; verify. |
| Clinical | Synthetic clinical data is included only in its own labelled backup set. PHI clinical data is excluded from ordinary backups and requires the PHI gate plus a separate policy-approved backup key. |
| Retention | keep-last, keep-daily, keep-weekly, keep-monthly with dry-run preview and prune of unreferenced chunks. |
| Failure | A failed backup or restore never deletes the previous good state. Partial chunks are garbage-collected only when unreferenced and older than a grace period. |

## Cross-environment consistency

- One project ID (UUID) spans environments in `projects.db` and `.hi/project.json`.
- File transfers copy content and metadata through WorkspaceStore and record an audit event.
- Shared asset references (DS-19) store asset ID and version, not duplicated files.
- The Global Tool Registry reads capability definitions from a static manifest validated at build time.
- Notifications and background tasks are delivered over one Rust event channel (IC-1, IC-5).
- The search index stores environment, project, path, classification, and content snippets; it excludes PHI and can be rebuilt.
- Undo stacks are per-document and in-memory (IC-2). They are not shared across documents and not persisted across restarts.

## Security baseline

- Path traversal, symlink escape, and out-of-root access are rejected in Rust.
- Import validates extension and content type; unsupported formats fail before writing.
- Engine and service calls use argument arrays, explicit working directories, timeouts, cancellation, and capped output (REQ 9).
- Engine output paths are validated inside the declared output scope.
- Service credentials live in the OS secret store; endpoint definitions contain no secrets.
- Diagnostics redact home paths, credentials, clinical identifiers, document content, and research text.
- Audit log is append-only in application code with a hash chain; the limitation that it is not a hardware-backed log is recorded.
- Updates verify installer signatures and support rollback.
- Dependency admission is a build gate (REQ 38.8).

## Clinical PHI gate and synthetic separation

- The PHI gate flag is a machine-readable configuration value set only by an authorized release process outside the running app.
- The Rust boundary checks the gate before every clinical write and returns `CLINICAL_PHI_GATE_BLOCKED` when closed.
- Synthetic data lives in a separate database and export path. Every screen and export carries a synthetic label.
- No migration path exists from synthetic to PHI without explicit operator authorization and audit.
- The Uganda gate requirements in REQ 23.3 must pass before the flag can be set.

## Acceptance criteria for the architecture

- Every environment uses the same typed file/project contract for ordinary artifacts.
- Path, profile, role, and classification checks occur in Rust and are covered by unit and integration tests.
- Each profile's files and structured data are encrypted at rest and isolated from other profiles.
- A missing engine or service never causes data loss; status reports capability, version, and actionable error.
- No credential, key, synthetic patient identifier, or PHI appears in renderer persistent storage, logs, or diagnostics.
- Backup and restore reproduce the selected data and metadata with integrity verification and a pre-restore safety snapshot.
- Write-ahead intent recovery and outbox reconciliation repair derived state after a crash; a crash between file persistence and metadata updates cannot leave untracked data.
- The Windows durability semantics specified above (write-through staging and journal file handles, atomic same-volume replacement with no assumed rename or directory-entry durability, scan-based reconciliation with quarantine, SQLite WAL with FULL synchronous mode) are verified by Sprint S2 abrupt-crash injection tests that terminate the process between staging flush, journal append, replacement, intent update, and outbox commit; reliance on any undocumented flush behaviour is a release blocker.
- Password hashing and DEK wrapping use Argon2id with separate salts and domain separation; bcrypt is absent.
- No third-party service editor is embedded; external service UI opens only in the system browser and is labelled external; no service conversion engine delivers an HI capability.
- PHI cannot be created, imported, stored, or displayed while the gate is closed.
- Optional services work offline; a service UI is never presented as an HI editing surface.
- Windows is release-verified first; other platforms have their own security, packaging, and recovery evidence.
