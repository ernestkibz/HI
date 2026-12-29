# HI Limitations and Unresolved Decisions

**Status:** Consolidated record for the specification baseline.  
**Owner:** HI lead engineering agent.  
**Approval of decisions:** Product owner.  
**Scope:** Known technical limitations from the inventory, plus open decisions that must be resolved before or during implementation.  
**Normative source for limitations:** `[LIMITATION]` tags in `.kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md`. If this record conflicts with the inventory, the inventory wins.

## Consolidated limitations

These are the only accepted exceptions to REQ 2.2 and REQ 22.1 (REQ 36.4).

| Area | Limitation | Inventory ref |
| --- | --- | --- |
| Office documents | Preview pagination is layout-aware (explicit breaks and block-height estimation) but tables and images are not split across pages; per-section/mirrored/paper-source layout is not modelled | OF-2 |
| Office documents | ODT tracked-change serialisation covers insert/delete revisions with authors and dates; formatting-change and move revisions are not written to ODT, and change navigation/margin display options are not built | OF-5 |
| Office documents | Page numbers need a layout pass and may differ from third-party readers for complex layouts | OF-7 |
| Office documents | Complex field expressions (IF/nested fields) are stored as literal text; no field evaluator in this phase | OF-8 |
| Office documents | Spelling/grammar is rule-based; grammar checking is basic | OF-10 |
| Office spreadsheets | `xlsx` version must be pinned and reviewed; circular references capped by iteration limit; XLL/COM add-ins unsupported | OF-11, OF-12 |
| Office charts | Third-party rendering fidelity of fonts/colours may differ | OF-15 |
| Office presentations | Existing PPTX slide masters are not imported; HI default master is applied; animation playback fidelity varies; presenter view falls back on single display | OF-18, OF-20, OF-21 |
| Office PDF | Flatten is one-way and may rasterise ink/stamp; XFA forms display as static; PDF JavaScript is not executed | OF-23, OF-24 |
| Office diagrams | `.drawio` import covers standard shapes only; custom stencils become labelled rectangles | OF-26 |
| Office relational data | HI formula language is simpler than Python-based formulas; no server-side scripting | OF-28 |
| Office calendar | Nextcloud conflict resolution is server-wins; no manual merge | OF-34 |
| Office external service | ONLYOFFICE connector is an external system-browser link only; no embedded editor and no conversion API use; AGPL hosting/distribution terms require review before any deployment | OF-32 |
| Code | Language servers and debug adapters are not bundled; user installs them | CD-3, CD-8 |
| Code | Test frameworks must be installed | CD-10 |
| Code | Full-screen TUI rendering and complex ANSI may be limited | CD-6 |
| Code | Notebook cell execution requires a Jupyter kernel and is out of scope in this phase | CD-13 |
| Code | The .NET SDK must be installed by the user; HI detects it and provides install guidance | CD-11 |
| Design raster | 16-bit export is TIFF only; JPEG/PNG downsample to 8-bit | DS-1 |
| Design selection | Select subject uses edge-aware heuristics, not ML | DS-4 |
| Design painting | Hardware pen pressure requires the OS tablet driver; mouse input is simulated from velocity; `.abr` basic tips only | DS-5, DS-7 |
| Design filters | GPU acceleration is not implemented; liquefy uses a simplified warp heuristic | DS-6 |
| Design painting | Audio is preview-only; MP4 requires user-installed ffmpeg | DS-8 |
| Design page layout | Native non-destructive CMYK editing unsupported; PDF/X metadata written but requires independent validation | DS-12 |
| Design 3D | Near-tangent/coplanar booleans may produce degenerate geometry and are reported; GPU preview is P2; STEP/IGES deferred; NURBS unsupported | DS-15 |
| Architecture Drawing | Raster/OLE/embedded 3D solids in DXF are unsupported; binary DXB unsupported | AR-4, AR-10 |
| Architecture Drawing | 3DM header/metadata and workspace snapshots are implemented; compressed archive body decoding (layers, objects, NURBS/B-rep geometry) and the openNURBS-compatible binary writer are not implemented | AR-9 |
| Architecture Drawing | IFC geometry authoring uses extruded solids; complex NURBS not authored; IFC4 authoring only, IFC4X3 read-only | AR-5, AR-6 |
| Architecture Drawing | Full XML IDS schema files are a later phase; IDS-lite rules only | AR-8 |
| Architecture Drawing | 3D viewer large models (>500K triangles) may be slow; animated GLTF not animated | AR-11 |
| Architecture Drawing | `.dyn` files are read-only import-mapped and never executed | AR-12 |
| Research library | Reference identifier resolution and retraction checks require network and skip when offline | RS-1 |
| Research PDF/annotations | Re-anchoring is fuzzy within a page window; orphans are marked; flatten is one-way | RS-5, RS-11 |
| Research PDF | XFA forms display as static content; PDF JavaScript is never executed | RS-4 |
| Research CSL | Exotic CSL macros and institutional-author handling are partial | RS-7 |
| Research publishing | Executable code cells (Python/R kernels) unsupported; very long documents may need a progress indicator | RS-8 |
| Research analysis | Automated citation extraction from PDF text is not implemented in this phase | RS-9 |
| Clinical | Synthetic generator rare-condition modules and complex multi-morbidity trajectories deferred; cohort size capped | CL-1 |
| Clinical | Vaccine schedule parity is a later phase | CL-4 |
| Clinical | Concept dictionary is a local editable file | CL-5 |
| Clinical | Audit entries are not cryptographically signed; tamper evidence rests on WAL and append-only logic | CL-9 |
| Clinical | HI stores imaging links and metadata, never DICOM files | CL-10 |
| Clinical | FHIR bundles are synthetic training exports only | CL-11 |
| Clinical | Interaction rules dataset is local and finite; no external interaction service | CL-13 |
| Clinical | DICOM viewer supports local `.dcm` files and common uncompressed/compressed transfer syntaxes as implemented; DICOM network (DIMSE) is not in this phase | CL-14 |
| Shared Infrastructure | Multi-factor authentication (TOTP/WebAuthn) deferred | SI-1 |
| Shared Infrastructure | Search indexing is asynchronous (~30 s) | SI-2 |
| Shared Infrastructure | Remote backup backends (S3/B2/SFTP) deferred | SI-3 |
| Shared Infrastructure | OS-scheduler registration may need admin privilege; schedules otherwise run only while HI is open | SI-9 |
| Shared Infrastructure | Support-bundle redaction is best-effort and should be reviewed | SI-10 |
| Shared Infrastructure | Nextcloud/Keycloak/Syncthing connectors are optional and depend on the external service | SI-5, SI-6, SI-7 |
| Shared Infrastructure | Node-RED remains a separate optional external service; the HI automation engine and flow editor are HI-owned | SI-8 |
| Cross-environment | Undo stacks are not persisted across restarts | IC-2 |
| Platform | PHI is blocked until the Uganda release gate passes | REQ 23, CL-12 |

Reference-count note: the register cites 64 distinct capability IDs while the inventory carries 59 `[LIMITATION]`-tagged capabilities. The difference is intentional and consists of five scope references that are not `[LIMITATION]` exceptions: AR-5 (its geometry-authoring boundary is folded into the AR-5/AR-6 row alongside the AR-6 tag), RS-11 (anchoring engine cited for context beside the RS-5 tag), CL-12 (PHI-gate row anchored to REQ 23), CL-13 (interaction-rules dataset scope), and CL-14 (DICOM transfer-syntax scope, decision D-6). No untagged capability other than these five is cited as a limitation.

## Unresolved decisions

| ID | Decision | Options | Owner | Blocks |
| --- | --- | --- | --- | --- |
| D-1 | Domain database encryption at rest | (a) SQLCipher-compatible page encryption with profile key; (b) encrypted container with restricted working copy; (c) encrypted blob store | Product owner + security review | S2, PHI gate |
| D-2 | Argon2id crate version and parameter confirmation | Mechanism resolved: Argon2id only for password hashing and DEK wrapping; bcrypt is not used. Implemented reviewed baseline (vault.rs, stored per keystore): Argon2id v0x13, 19 456 KiB memory, 2 iterations, 1 lane, 32-byte output, unique 16-byte random salts under domain-separated labels for authentication hashing vs DEK wrapping. The earlier 64 MiB/3-iteration/4-lane target was a server-side profile and is not the desktop baseline; raising memory cost toward the OWASP 64 MiB recommendation requires a keystore migration path (parameters are read per profile, so only new profiles or an explicit password-change migration can adopt higher cost). Exact crate version and final reviewed parameter set must be confirmed in security review | Lead engineering agent + security review | S2 (blocking) |
| D-3 | Key recovery UX and admin reset policy | Recovery key at profile creation; admin reset destroys data unless recovery key supplied | Product owner | S2 |
| D-4 | Whether technical administrators can recover another user's data | No by default (recommended) vs optional escrow | Product owner + legal | S2, PHI gate |
| D-5 | Exact `xlsx` version and license confirmation | Pin reviewed Apache-2.0 version with CVE check | Lead engineering agent | S5 |
| D-12 | Audit tail-anchor domain migration for pre-existing profiles | Profiles created before `kiro/s5-integration-review` carry a static anchor using the old `hi.audit.anchor.v1|` domain, which binds only the profile id and therefore cannot detect tail truncation. Migration is implemented: `verify_audit` accepts a stored legacy-domain anchor (per-entry MACs are still verified in full) and the next keyed append rewrites the anchor under the new `hi.audit.tail-anchor.v1|` domain bound to the last keyed sequence and hash. **Documented limitation:** until that first keyed append occurs, a legacy-anchored profile is protected only by per-entry MACs and the static anchor, so tail truncation of the newest keyed entries cannot be detected for that window. A missing anchor with keyed entries present, or an unreadable keystore, is rejected rather than silently re-anchored. | Lead engineering agent | S2 |
| D-6 | Which local DICOM transfer syntaxes are in CL-14 scope | Uncompressed + common RLE/JPEG baseline first | Lead engineering agent | S17 |
| D-7 | Storage format for editor-specific documents | HI native JSON/package formats plus OOXML/ODF/SVG/etc. adapters | Lead engineering agent | S4–S13 |
| D-11 | DXF writer zero-length line defect in prototype | `create_dxf` in `dxf_prototype.py` writes one zero-length LINE per wall bay (fourth panel segment has equal start and end coords). Root cause: `(x0, y1, x0, y1)` should be `(x0, y1, x0, 0)`. Must be corrected and tested before any S11 DXF write capability is claimed. | Lead engineering agent | S11 |
| D-8 | Licence of bundled fonts and TextMate grammars | Per-item review | Lead engineering agent | S3, S7 |
| D-9 | Whether optional Keycloak federation is in the first Windows release | Defer to after local accounts are verified | Product owner | S18 |
| D-10 | PHI release timing and evidence | Uganda gate only; no date assumed | Product owner + counsel | Post-S20 |

## Acceptance criteria for this deliverable

- Every `[LIMITATION]` tag in `FEATURE_INVENTORY.md` appears in the consolidated table or is linked by capability ID. `scripts/verify_specs.py` checks this automatically.
- Each open decision has an owner and a blocking sprint.
- The document states that the inventory wins on conflict.
