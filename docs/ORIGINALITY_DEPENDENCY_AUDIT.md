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
| Sculta CLI as capability engine | Sculta | DS-18 generation | **Prohibited as capability; demoted** | HI solid modeller (DS-15); external launch only |
| Quarto CLI renderer | Quarto | RS-8 publishing | **Prohibited as dependency** | HI document renderer (RS-8); no Quarto runtime |

## Allowed general-purpose libraries (not from the 35 references)

| Library (license) | Use | Audit result |
| --- | --- | --- |
| docx (MIT) | DOCX serialisation | Allowed; preserve notice |
| jszip (MIT) | ODT packaging | Allowed |
| xlsx (Apache-2.0) | Spreadsheet serialisation | Allowed after version/CVE pin review; license confirmation required |
| mammoth (BSD-2-Clause) | DOCX text extraction | Allowed |
| pptxgenjs (MIT) | PPTX serialisation | Allowed |
| pdf-lib (MIT) | PDF write/flatten/AcroForm | Allowed; not a reference project |
| ical.js (MIT) | iCalendar parsing | Allowed |
| nspell (MIT) | Spelling | Allowed |
| elkjs (MIT) | Diagram auto-layout | Allowed |
| mermaid.js (MIT) | Text-to-diagram parse only | Allowed; parsing as data, HI renders |
| KaTeX (MIT) | Math typesetting | Allowed |
| marked (MIT) | Markdown rendering | Allowed |
| opentype.js (MIT) | Font metrics | Allowed |
| gifenc (MIT) | GIF encoding | Allowed |
| image-rs (MIT) | Raster encode/decode | Allowed |
| ring (BSD/ISC-style) | AES-GCM primitives | Allowed |
| three.js (MIT) | 3D scene graph/WebGL | Allowed; scene and viewer logic HI-owned |
| bcrypt-compatible Rust crate | Password hashing | Allowed; prefer Argon2id after review |
| SQLite | Storage | Allowed; public-domain-style |
| CSL style files | User-installable data | Allowed data |
| TextMate grammars | Syntax definitions | Allowed data only after per-grammar license check |

## Optional user tools and toolchains (not bundled, not capability delivery)

| Item | Reference project? | Rule |
| --- | --- | --- |
| `.NET SDK` (`dotnet`) | Yes, reference list | Optional user-installed toolchain for user projects; HI works without it |
| `git` CLI | No | Optional user-installed tool; HI works without it |
| Language servers / debug adapters / test frameworks | No | Optional user-installed tools; HI works without them |
| `ffmpeg` | No | Optional user-installed codec; only encodes completed frames |
| LibreOffice, GIMP, Krita, Inkscape, Scribus, LibreCAD, FreeCAD, Zotero, JabRef, IntelliJ, Sculta | Yes | Optional external convenience only (REQ 3.3); never required, never bundled, never used to generate HI output |

## Optional services

ONLYOFFICE, Grist, Nextcloud, Gitea, Keycloak, Syncthing, Node-RED, Orthanc. All are optional external connectors. No service is an HI editing surface. Third-party UI opens in the system browser and is labelled external.

## Current prototype non-compliance (to remove in Sprint S0)

The checked-in prototype still depends on `pdfjs-dist`, `monaco-editor`, `ifcopenshell`, `rhino3dm`, the draw.io submodule webapp, the Synthea jar, and Sculta CLI output. These are declared non-compliant with the specification and scheduled for replacement. The prototype is not approved for distribution.

## Remaining review items

- Confirm the exact license of the pinned `xlsx` version and its transitive dependencies.
- Confirm each TextMate grammar and CSL style file license before bundling.
- Confirm the SQLite encryption mechanism choice (SQLCipher-compatible vs encrypted working container).
- Confirm the password-hashing crate and parameters.
- Confirm that no transitive npm/Cargo package is published from a reference repository.

## Verification

A text scan of `requirements.md` and `FEATURE_INVENTORY.md` was run on 2026-12-25 to list occurrences of prohibited names. Result: prohibited dependency statements were removed; the remaining occurrences are warnings, limitations, or prohibition statements. The scan does not inspect `app/package.json` or `app/src-tauri/Cargo.toml`; the prototype removal check belongs to Sprint S0.
