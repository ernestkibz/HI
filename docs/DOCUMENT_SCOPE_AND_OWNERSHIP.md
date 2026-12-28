# HI Document Scope, Ownership, and Deliverable Acceptance

**Status:** Governing document.  
**Owner:** HI product owner (approval authority).  
**Maintainer:** HI lead engineering agent.  
**Scope:** Defines what each HI governing document is, who owns it, which document wins in a conflict, and the acceptance criteria for every documentation deliverable. It does not define product functionality.

## Document register

| Document | Scope | Owner | Normativity |
| --- | --- | --- | --- |
| `.kiro/specs/hi-unified-ecosystem/requirements.md` | Product requirements and acceptance criteria for all six workspaces and the shared services layer | Product owner | **Normative (highest)** |
| `.kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md` | Capability IDs, per-capability backend, interface, acceptance tests, limitations | Product owner | **Normative traceability record** |
| `docs/PLATFORM_ARCHITECTURE_PLAN.md` | Original backend architecture, persistence, security, per-user isolation, encryption, backup, recovery, consistency | Product owner | **Normative for architecture/storage/security** |
| `docs/MASTER_PRODUCT_PLAN.md` | Product direction, decisions, product-level scope | Product owner | Derives from requirements |
| `docs/STRATEGY.md` | Engineering and originality policy | Product owner | Derives from requirements Requirement 3 |
| `docs/SPRINT_ROADMAP.md` | Dependency-ordered implementation increments | Lead engineering agent | Derives from requirements and inventory |
| `docs/INTEGRATION_ROADMAP.md` | Disposition of the 35 reference repositories | Lead engineering agent | Functional reference only; no code reuse |
| `docs/LICENSING_AND_REUSE_PLAN.md` | Third-party dependency, license, and notice governance | Lead engineering agent | Compliance policy |
| `docs/UX_AND_INTERFACE_PLAN.md` | Folio interface system and per-environment UX | Lead engineering agent | Derives from requirements 4, 5, 6, 11, 12 |
| `docs/WORKSPACE_FEATURE_INVENTORY.md` | Workspace-level feature summaries | Lead engineering agent | Summary; `FEATURE_INVENTORY.md` wins |
| `docs/ARCHITECTURE.md` | Current prototype implementation description | Lead engineering agent | Descriptive only; non-compliant baseline |
| `docs/COMPLETION_MATRIX.md`, `docs/INTEGRATION_MATRIX.md` | Observed status of the current prototype | Lead engineering agent | Historical status only |
| `docs/PRODUCT_GAP_ANALYSIS.md` | Prototype-versus-target gap analysis | Lead engineering agent | Historical analysis; normative documents win |
| `HANDOFF.md` (repository root) | Session handoff notes | Lead engineering agent | Historical record |
| `docs/inventory/*.md` | Reference-repository study notes for the 35 projects | Lead engineering agent | Research input; not a capability contract |
| `THIRD_PARTY_NOTICES.md` (repository root) | Dependency notice register and dependency admission policy | Lead engineering agent | Compliance register (Requirement 38) |
| `docs/ORIGINALITY_DEPENDENCY_AUDIT.md` | Dependency audit against the 35 reference repositories | Lead engineering agent | Audit record |
| `docs/REQUIREMENTS_TRACEABILITY_AUDIT.md` | Requirement-to-capability traceability verification | Lead engineering agent | Audit record |
| `docs/LIMITATIONS_AND_UNRESOLVED_DECISIONS.md` | Consolidated limitations and open decisions | Lead engineering agent | Record; limitations also live in inventory |
| `docs/DOCUMENT_SCOPE_AND_OWNERSHIP.md` | This file | Product owner | Governing for document control |

## Precedence

1. `requirements.md` wins over every other document.
2. `FEATURE_INVENTORY.md` wins for capability IDs and acceptance tests.
3. `PLATFORM_ARCHITECTURE_PLAN.md` wins for storage, security, isolation, encryption, backup, recovery, and consistency.
4. `STRATEGY.md` and Requirement 3 win for originality and dependency policy.
5. Derived plans may not authorize anything the higher documents prohibit.

## Consolidation map

Where criteria overlap, the primary criterion is normative. Cross-reference criteria add no independent requirement.

| Behaviour | Primary criterion | Consolidated secondary references |
| --- | --- | --- |
| Undo/redo framework and per-document stacks | REQ 12.6, INV IC-2 | REQ 20.7, REQ 37.2 |
| Notifications inbox and toasts | REQ 4.8, INV IC-1 | REQ 37.1 |
| Cross-environment drag and drop | REQ 10.7, INV IC-3 | REQ 37.3 |
| Unified project metadata schema | REQ 1.5, REQ 20.5, INV IC-4 | REQ 37.4 |
| File transfer and provenance | REQ 7.4, REQ 20.1 | REQ 10.7, INV IC-3 |
| Shared platform capabilities | REQ 1.6, REQ 10.4 | REQ 37.6, REQ 37.7 |
| Shortcut conflict handling | REQ 10.6, REQ 11.2 | — |
| Shared PDF viewer | REQ 37.6, INV GTR-01 | REQ 1.4, REQ 35.3, OF-22, RS-4 |
| Environment capability scope | REQ 26–35 (inventory IDs) | REQ 13–19 (surface requirements) |
| Background tasks | REQ 4.8, INV IC-5 | — |
| Audit events | REQ 8.6, REQ 18.5, INV CL-9 | — |

For environment sections 13–19 and 26–35: 26–35 govern capability-ID coverage; 13–19 govern working-surface behaviour. They must not contradict each other.

## Deliverable acceptance criteria

Each deliverable is accepted only when its criteria can be checked from the actual files in the repository.

| Deliverable | File(s) | Acceptance criteria |
| --- | --- | --- |
| Updated requirements | `requirements.md` | Duplicate requirement numbers removed (one 3.4, no duplicate IDs); no reference-project library is required; all environment ID references match the inventory; capability citations corrected (26.1 covers OF-1 through OF-10, 27.3 cites OF-16, 28.2 cites OF-23, 28.3 cites OF-24, 29.1 covers CD-1 through CD-14) with dedicated criteria for OF-10, CD-13, and CD-14; the durable write-ahead intent/outbox no-untracked-data invariant is a normative criterion (7.11); document scope/ownership present. |
| Updated feature inventory | `FEATURE_INVENTORY.md` | Version 5.0; no `[LIB]` or `[ENGINE]` tag names a reference-project library or engine, with the sole exception of the REQ 3.7 developer-toolchain register (.NET SDK, git, language servers, debug adapters, test frameworks, ffmpeg), which never delivers an HI capability; candidate libraries are labelled pending review, never approved; missing capabilities added with IDs, backend, and acceptance tests; withdrawn optional-handoff IDs (OF-35, CD-15, DS-17, DS-18, AR-13, RS-12) define no interface or roadmap work; OF-32, OF-33, DS-16 are external-browser-only service connectors with no embedded editor or service conversion engine; GTR-12 maps to DS-19; all IDs unique and sequential. |
| Original backend architecture | `PLATFORM_ARCHITECTURE_PLAN.md` | Defines original engines, storage layout, per-user encryption/isolation, key management, backup scope, restore, and recovery. Consistency uses a durable write-ahead intent so a crash between file persistence and metadata updates cannot leave untracked data. Password hashing and DEK wrapping use Argon2id with reviewed parameters; bcrypt is not used. Windows durability semantics rely only on supported API behaviour (write-through staging and journal file handles, atomic same-volume replacement with no assumed rename or directory-entry durability, scan-based reconciliation with quarantine, SQLite WAL FULL synchronous mode) and are verified by Sprint S2 abrupt-crash injection tests. |
| Reconciled governing documents | `MASTER_PRODUCT_PLAN.md`, `STRATEGY.md`, `INTEGRATION_ROADMAP.md`, `LICENSING_AND_REUSE_PLAN.md`, `UX_AND_INTERFACE_PLAN.md`, `WORKSPACE_FEATURE_INVENTORY.md`, `ARCHITECTURE.md`, `PRODUCT_GAP_ANALYSIS.md`, matrices | No document authorizes code reuse, upstream engines, embedded upstream UI, or sidecar delivery of HI capabilities. Each states its scope/owner. |
| Dependency-reviewed roadmap | `SPRINT_ROADMAP.md` | Covers all six workspaces, the shared services layer and all inventory ID ranges; has dependency order, relative size, and acceptance gates; includes original-engine workstreams; contains no reference-project reuse. |
| Originality and dependency audit | `ORIGINALITY_DEPENDENCY_AUDIT.md` | Lists every proposed dependency and reference repository; identifies removed prohibited dependencies; states the CI enforcement rule and unresolved items. |
| Traceability audit | `REQUIREMENTS_TRACEABILITY_AUDIT.md` | Lists verified ID references, corrected mappings, and verification script result with the date and command used. |
| Limitations and decisions | `LIMITATIONS_AND_UNRESOLVED_DECISIONS.md` | Lists every `[LIMITATION]` from the inventory (checked by `scripts/verify_specs.py`) plus open decisions with owner and blocking impact. |
| Document scope and ownership | this file | Register, precedence, consolidation map, and acceptance criteria for every deliverable. |
| Verification | repository state | Cross-reference script executed with recorded result; `git diff` reviewed; local and remote branch tips match after push. |

## Verification method

Run `python scripts/verify_specs.py` (or the equivalent check recorded in the traceability audit). The script checks:

- requirement IDs are unique;
- every `OF-`, `CD-`, `DS-`, `AR-`, `RS-`, `CL-`, `SI-`, `IC-`, `GTR-` reference in `requirements.md` exists in `FEATURE_INVENTORY.md`;
- requirement coverage is checked in both directions: explicit ID references plus prefix-consistent `X-1 through Y` range clauses (mixed-prefix and inverted ranges are rejected) must jointly cover every inventory capability section and every GTR registry row, and withdrawn tombstone sections must carry the `[WITHDRAWN]` backend tag;
- inventory IDs are unique;
- prohibited library names from the 35 references are absent from required dependency statements;
- every inventory capability section (all 128) has a backend/processing field and an acceptance test;
- the GTR registry table has all 25 rows with required fields, and GTR-12's source column maps to DS-19;
- every inventory `[LIMITATION]` capability appears in `LIMITATIONS_AND_UNRESOLVED_DECISIONS.md`;
- embedded service-editor phrases are absent from the inventory.

Known blind spot, recorded deliberately: the existence checks cannot detect a requirement citing a wrong-but-existing capability ID, and the verifier reads only `requirements.md`, `FEATURE_INVENTORY.md`, and the limitations register, so contradictions between the other governing documents remain a human review responsibility. The corrected citations above (27.3/OF-16, 28.2/OF-23, 28.3/OF-24) were fixed by inspection for exactly this reason.

A script pass does not approve the project. The independent reviewer decides acceptance.
