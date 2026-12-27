# HI Originality and Third-Party Dependency Audit

**Status:** Audit record for the specification baseline.  
**Owner:** HI lead engineering agent.  
**Scope:** Proposed and current dependencies, compared against the 35 reference repositories.  
**Rule audited:** REQ 3.1–3.8 and REQ 38.  
**Acceptance criteria:** `docs/DOCUMENT_SCOPE_AND_OWNERSHIP.md`.

## Method

1. Read every `[LIB]`, `[ENGINE]`, `[SERVICE]`, and `[OPTIONAL-TOOL]` tag in `.kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md` and every dependency named in `requirements.md`.
2. Compare each package name and project lineage against the 35 repositories in `projects/`.
3. Classify each as Allowed, Optional external, Prohibited (reference-project), or Pending review.
4. Record the replacement for each prohibited item.
5. Scan the specification text for prohibited dependency names after edits.

## Reference repository list (35 unique)

Office: LibreOffice, ONLYOFFICE DocumentServer, Grist, Nextcloud, draw.io.
Code: VS Code/Monaco, Eclipse Theia, IntelliJ IDEA Community, .NET SDK, Gitea.
Design: GIMP, Krita, Inkscape, Scribus, Penpot, Sculta.
Architecture Drawing: LibreCAD, FreeCAD, IfcOpenShell/Bonsai, Dynamo, rhino3dm.
Research: Zotero, JabRef, PDF.js, Hypothesis, Quarto.
Clinical: OpenEMR, OpenMRS, Synthea, OpenELIS Global, Orthanc.
Shared Infrastructure: Keycloak, Syncthing, Node-RED, Restic.
(Nextcloud is shared; count is 35 unique repositories.)

## Findings: prohibited dependencies removed from the specification

| Item | Reference project | Former use | Decision | Replacement |
| --- | --- | --- | --- | --- |
| `pdfjs-dist` | PDF.js | OF-22, RS-4, GTR-01 rendering | **Prohibited; removed** | HI-owned PDF parser and renderer (OF-22/RS-4) |
| `monaco-editor` | VS Code/Monaco | CD-1, CD-2, CD-4, RS-6 editor | **Prohibited; removed** | HI-owned editor component (CD-1) |
| `ifcopenshell` | IfcOpenShell | AR-5..AR-8 parsing | **Prohibited; removed** | HI-owned ISO 10303-21 STEP parser/writer |
| `rhino3dm` | rhino3dm | AR-9 3DM codec | **Prohibited; removed** | HI-owned openNURBS-compatible 3DM reader/writer |
| draw.io webapp / embed protocol | draw.io | Glossary DiagramAdapter; Office diagrams | **Prohibited; removed** | HI diagram engine (OF-25/OF-26); `.drawio` import only |
| Synthea jar / modules | Synthea | CL-1 generation | **Prohibited; removed from specs** | HI clinical population simulation engine (CL-1) |
| Sculta CLI as capability engine | Sculta | DS-18 generation | **Prohibited; DS-18 withdrawn — no external launch** | HI solid modeller (DS-15); no Sculta launch action, bundling, or invocation |
| Quarto CLI renderer | Quarto | RS-8 publishing | **Prohibited as dependency** | HI document renderer (RS-8); no Quarto runtime |

## General-purpose library candidates (not from the 35 references)

These packages are provenance-checked against the 35 reference repositories only. None is approved yet: each remains pending pin, license, notice, and transitive dependency review under `THIRD_PARTY_NOTICES.md` Section 1 and Section 3 before it may enter a release build. Entries marked "prototype-recorded" are present in the checked-in prototype manifests and are recorded as legacy non-compliant-baseline dependencies in `THIRD_PARTY_NOTICES.md` Section 2; prototype presence is not approval of a target dependency.

| Library (license) | Planned contained use | Audit result |
| --- | --- | --- |
| docx (MIT) | DOCX serialisation | Prototype-recorded; target adoption pending pin and notice review |
| jszip (MIT) | ODT packaging | Prototype-recorded; target adoption pending pin and notice review |
| xlsx (Apache-2.0) | Spreadsheet serialisation | Candidate; blocked by decision D-5 (exact version, CVE status, license confirmation) |
| mammoth (BSD-2-Clause) | DOCX text extraction | Prototype-recorded; target adoption pending pin and notice review |
| pptxgenjs (MIT) | PPTX serialisation | Prototype-recorded; target adoption pending pin and notice review |
| pdf-lib (MIT) | PDF write/flatten/AcroForm | Prototype-recorded; target adoption pending pin and notice review |
| ical.js (MIT) | iCalendar parsing | Candidate; pending pin, license, notice, and transitive review |
| nspell (MIT) | Spelling | Candidate; pending pin, license, notice, and transitive review |
| elkjs (MIT) | Diagram auto-layout | Candidate; pending pin, license, notice, and transitive review |
| mermaid.js (MIT) | Text-to-diagram parse only | Candidate; pending pin, license, notice, and transitive review |
| KaTeX (MIT) | Math typesetting | Candidate; pending pin, license, notice, and transitive review |
| marked (MIT) | Markdown rendering | Candidate; pending pin, license, notice, and transitive review |
| opentype.js (MIT) | Font metrics | Candidate; pending pin, license, notice, and transitive review |
| gifenc (MIT) | GIF encoding | Candidate; pending pin, license, notice, and transitive review |
| image-rs (MIT) | Raster encode/decode | Candidate; pending pin, license, notice, and transitive review |
| ring (BSD/ISC-style) | AES-GCM primitives | Candidate; pending pin, license, notice, and transitive review |
| three.js (MIT) | 3D scene graph/WebGL | Candidate; pending pin, license, notice, and transitive review |
| Argon2id Rust crate | Password hashing and password-based key derivation (DEK wrapping) | Mechanism selected (sole password-based KDF); crate version and parameter set blocked by decision D-2; bcrypt not used |
| SQLite | Storage | Candidate; pending notice record |
| CSL style files | User-installable data | Data; per-item license review required |
| TextMate grammars | Syntax definitions | Data; per-grammar license check required |

## Bundled UI font assets (UI-01)

| Asset | Source lineage | License | Audit result |
| --- | --- | --- | --- |
| Bricolage Grotesque variable WOFF2 | ateliertriay/bricolage, fetched from the Google Fonts Latin subset endpoint | SIL OFL 1.1 | Static UI asset only; self-hosted in `app/public/fonts/`; OFL text retained. Not from the 35 reference repositories and not a capability engine. |
| Plus Jakarta Sans variable WOFF2 | tokotype/PlusJakartaSans, fetched from the Google Fonts Latin subset endpoint | SIL OFL 1.1 | Static UI asset only; self-hosted in `app/public/fonts/`; OFL text retained. Not from the 35 reference repositories and not a capability engine. |
| JetBrains Mono variable WOFF2 | JetBrains/JetBrainsMono, fetched from the Google Fonts Latin subset endpoint | SIL OFL 1.1 | Static UI asset only; self-hosted in `app/public/fonts/`; OFL text retained. Not from the 35 reference repositories and not a capability engine. |

## Optional user tools and toolchains (not bundled, not capability delivery)

| Item | Reference project? | Rule |
| --- | --- | --- |
| `.NET SDK` (`dotnet`) | Yes, reference list | Optional user-installed toolchain for user projects; HI works without it |
| `git` CLI | No | Optional user-installed tool; HI works without it |
| Language servers / debug adapters / test frameworks | No | Optional user-installed tools; HI works without them |
| `ffmpeg` | No | Optional user-installed codec; only encodes completed frames |
| LibreOffice, GIMP, Krita, Inkscape, Scribus, LibreCAD, FreeCAD, Zotero, JabRef, IntelliJ, Sculta | Yes | Withdrawn: no handoff action in HI. Reference study only; never required, never bundled, never used to generate HI output. IDs OF-35, CD-15, DS-17, DS-18, AR-13, RS-12 are tombstones with no interface. |

## Optional services

ONLYOFFICE, Grist, Nextcloud, Gitea, Keycloak, Syncthing, Node-RED, Orthanc. All are optional external connectors for external collaboration or file/data exchange only. No service is embedded in a WebView, tab, or iframe, no service is an HI editing surface, and no service conversion, rendering, formatting, or content engine is used to deliver an HI capability. Third-party UI opens in the system browser and is labelled external.

## Current prototype non-compliance (removal status after Sprint S0)

Sprint S0 removed the prohibited runtime dependencies from the checked-in application: `pdfjs-dist` and `monaco-editor` from the npm manifest and lockfile; the draw.io embedded server (Rust `tiny_http` server, Vite dev middleware, iframe embed protocol) and its `tiny_http` crate; the Synthea jar invocation command; the Sculta CLI invocation command; the Quarto CLI render route; the `ifcopenshell`/`rhino3dm` Python engine commands and their engine scripts (replaced by honest unavailable-state stubs); and every professional-application sidecar/handoff detection and launch route. Affected capabilities now display honest "not yet available" states naming the planned HI-owned replacement sprint. The notice evidence for the pre-S0 baseline is retained in `THIRD_PARTY_NOTICES.md` Section 2 for historical accuracy. The prototype remains non-compliant in other documented ways (prototype-only library presence, transitive notice audit) and is still not approved for distribution.

## Remaining review items

- Confirm the exact license of the pinned `xlsx` version and its transitive dependencies.
- Confirm each TextMate grammar and CSL style file license before bundling.
- Confirm the SQLite encryption mechanism choice (SQLCipher-compatible vs encrypted working container).
- Confirm the Argon2id crate version and reviewed parameter set (D-2).
- Confirm that no transitive npm/Cargo package is published from a reference repository.

## Verification

`python scripts/verify_specs.py` was re-run from the repository root after the corrective documentation pass. Result: ALL STRUCTURAL CHECKS PASSED (153 IDs: 128 capability sections + 25 GTR rows; 57 limitation capabilities represented in the register; 96 distinct requirement ID references plus 24 range clauses covering all 122 non-withdrawn capability sections and all 25 GTR rows; 6 withdrawn tombstones verified with `[WITHDRAWN]` tags; GTR-12 parsed and mapped to DS-19). Prohibited dependency statements were removed from target capability definitions; remaining occurrences of reference-project names are prohibition statements, limitations, external-service labels, or historical prototype records. General-purpose library candidates are recorded as pending pin/license/notice/transitive review, never as approved; the prototype manifests and lockfiles (`app/package.json`, `app/package-lock.json`, `app/src-tauri/Cargo.toml`, `app/src-tauri/Cargo.lock`, `app/engines/*.py`) were inspected and their actual non-compliant dependencies are recorded in `THIRD_PARTY_NOTICES.md` Section 2. Prototype removal and the release dependency gate remain Sprint S0/S20 work.
