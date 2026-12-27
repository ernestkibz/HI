# HI Third-Party Notices

**Status:** Dependency notice register for the specification baseline.
**Owner:** HI lead engineering agent.
**Scope:** Actual dependencies present in the current prototype, recorded separately from target dependency candidates, plus the independent dependency admission policy.
**Governing policy:** [`docs/LICENSING_AND_REUSE_PLAN.md`](docs/LICENSING_AND_REUSE_PLAN.md), [`docs/STRATEGY.md`](docs/STRATEGY.md), `requirements.md` Requirement 3 and Requirement 38, and [`docs/ORIGINALITY_DEPENDENCY_AUDIT.md`](docs/ORIGINALITY_DEPENDENCY_AUDIT.md).

**Compliance statement:** Sprint S0 removed the prohibited reference-project dependencies from active runtime use in the application: `pdfjs-dist` and `monaco-editor` were removed from `app/package.json` and the lockfile; `tiny_http` was removed from `app/src-tauri/Cargo.toml` (it served only the embedded draw.io server); the Synthea jar invocation, Sculta CLI invocation, draw.io embedded server, ifcopenshell/rhino3dm Python engine routes, and all sidecar/application-handoff launches were removed from application code. The rows below are retained for historical accuracy; they are not approvals. Remaining prototype rows describe dependencies that are still present in the prototype baseline and remain pending review or scheduled removal.

## 1. Independent dependency admission policy

A third-party dependency is admitted only when all of these are true:

1. It does not originate from, is not published from, and is not derived from any of the 35 reference repositories in `projects/`.
2. Its license permits the planned Windows distribution model; GPL and AGPL libraries or engines are not linked, bundled, or embedded.
3. It performs a contained, non-domain operation (for example DEFLATE compression, cryptography, font metrics, image codec, math typesetting, Markdown parsing, WebGL primitives, SQLite storage). It does not deliver an HI professional capability assigned to HI by Requirement 3.
4. Its exact version is pinned, and its source URL, license, usage context, transitive dependency tree, and vulnerability status are recorded before adoption.
5. It is added to this register and to `docs/ORIGINALITY_DEPENDENCY_AUDIT.md` before it enters a release build.
6. The build gate fails when a declared dependency is missing from this register, when a prohibited reference-project dependency is detected, or when a license is not approved (REQ 38.8).

Only non-reference general-purpose dependencies may be considered. Reference repositories are study material only. A package maintained by, published from, or derived from a reference repository is prohibited even when its license is permissive.

## 2. Legacy non-compliant prototype dependencies

These are the actual dependencies found in the checked-in prototype manifests and lockfiles (`app/package.json`, `app/package-lock.json`, `app/src-tauri/Cargo.toml`, `app/src-tauri/Cargo.lock`, and `app/engines/*.py`). There is no Python `requirements.txt`, `pyproject.toml`, or lockfile; Python engine imports are recorded from source inspection. They are **not approved target dependencies**.

### 2.1 Legacy npm packages (declared in `app/package.json`; lockfile `app/package-lock.json`)

| Package | Declared version | License | Prototype use | Status |
| --- | --- | --- | --- | --- |
| `pdfjs-dist` | `^6.5.438` | Apache-2.0 | PDF rendering in Office and Research (`app/src/components/PdfViewer.tsx`) | **Prohibited reference-project library (PDF.js). Removed in Sprint S0: dependency deleted, viewer replaced by an honest unavailable state.** |
| `monaco-editor` | `^0.58.0` | MIT | Code editor and diff view (`app/src/components/CodeEditor.tsx`) | **Prohibited reference-project library (VS Code/Monaco). Removed in Sprint S0: dependency deleted, editor replaced by an honest unavailable state.** |
| `docx` | `^9.19.0` | MIT | DOCX generation in Folio documents | General-purpose candidate; prototype use only. Full notice: `app/public/licenses/docx-MIT.txt`. |
| `mammoth` | `^1.13.1` | BSD-2-Clause | DOCX-to-HTML/text import | General-purpose candidate; prototype use only. Full notice: `app/public/licenses/mammoth-BSD-2-Clause.txt`. |
| `jszip` | `^3.10.2` | MIT (or GPL-3.0 dual) | ODT/DOCX package read/write | General-purpose candidate; prototype uses the MIT option. Full notice: `app/public/licenses/jszip-LICENSE.markdown`. |
| `xlsx` | `^0.18.5` | Apache-2.0 | XLSX/ODS workbook import/export (`app/src/lib/office-sheets.ts`) | Candidate with pending version/CVE and license review. |
| `pptxgenjs` | `^4.0.1` | MIT | PPTX export (`app/src/lib/office-slides.ts`) | General-purpose candidate; prototype use only. |
| `pdf-lib` | `^1.17.1` | MIT | PDF annotation/flatten helper (`app/src/lib/pdf-annotate.ts`) | General-purpose candidate; prototype use only. |
| `@tauri-apps/api` | `^2.9.0` | MIT / Apache-2.0 | Tauri frontend API | General-purpose framework dependency. |
| `@tauri-apps/plugin-dialog` | `^2.4.0` | MIT / Apache-2.0 | Native dialogs | General-purpose framework dependency. |
| `react` | `^18.3.1` | MIT | HI user interface | General-purpose framework dependency. |
| `react-dom` | `^18.3.1` | MIT | HI user interface | General-purpose framework dependency. |

Legacy npm development dependencies declared in `app/package.json`: `@tauri-apps/cli` `^2.13.1`, `@types/react` `^18.3.12`, `@types/react-dom` `^18.3.1`, `@vitejs/plugin-react` `^4.3.4`, `typescript` `^5.7.2`, `vite` `^6.0.7`. The lockfile `app/package-lock.json` also records their transitive packages; a full transitive notice audit is part of Sprint S0/S20 and is not claimed here.

### 2.2 Legacy Rust crates (declared in `app/src-tauri/Cargo.toml`; lockfile `app/src-tauri/Cargo.lock`)

Direct crates: `tauri` 2, `tauri-plugin-dialog` 2, `serde` 1, `serde_json` 1, `base64` 0.22, `ureq` 2, `zip` 2. `tiny_http` 0.12 was a direct crate before Sprint S0 and served only the embedded draw.io static server; it has been removed from `Cargo.toml` and the lockfile regenerated. Build dependency: `tauri-build` 2. `Cargo.lock` records the full transitive crate tree. None of these is claimed as an approved target dependency.

S2 vault cryptography crates added to `app/src-tauri/Cargo.toml` (RustCrypto general-purpose crates; not derived from any of the 35 reference repositories). They are recorded here as prototype dependencies pending exact license/notice and transitive review before distribution:

| Crate | Locked version | License (declared) | Usage context |
| --- | --- | --- | --- |
| `argon2` | 0.5.3 | MIT OR Apache-2.0 | Argon2id password hashing and password-based DEK wrapping (`app/src-tauri/src/vault.rs`) |
| `aes-gcm` | 0.10.3 | MIT OR Apache-2.0 | AES-256-GCM authenticated encryption for DEK wrapping and chunked file blobs |
| `hkdf` | 0.12.4 | MIT OR Apache-2.0 | HKDF-SHA256 recovery-key DEK wrapping |
| `sha2` | 0.10.9 | MIT OR Apache-2.0 | Audit hash chain and HKDF PRF |
| `getrandom` | 0.2.17 | MIT OR Apache-2.0 | OS secure randomness for salts, nonces, DEK and recovery keys |
| `zeroize` | 1.9.2 | MIT OR Apache-2.0 | Clears in-memory key material on drop |

Transitive crypto crates (`aead` 0.5.2, `subtle` 2.6.1 and the remaining RustCrypto dependencies recorded in `Cargo.lock`) require the same notice review before any release build.

### 2.3 Legacy Python engine imports (no manifest or lockfile present)

| Module | Source | Prototype use | Status |
| --- | --- | --- | --- |
| `ifcopenshell` | `IfcOpenShell/IfcOpenShell` (reference repository) | IFC inspection and generation in `app/engines/inspect_model.py` and `app/engines/model_tools.py` | **Prohibited reference-project library. Removed in Sprint S0: engine scripts replaced by honest unavailable-state stubs; Rust commands deleted.** |
| `rhino3dm` | `mcneel/rhino3dm` (reference repository) | 3DM inspection and creation in `app/engines/inspect_model.py` and `app/engines/model_tools.py` | **Prohibited reference-project library. Removed in Sprint S0: engine scripts replaced by honest unavailable-state stubs; Rust commands deleted.** |

The prototype also invoked user-installed reference engines not represented in a manifest: the draw.io webapp served from the pinned submodule (removed in Sprint S0 along with its `tiny_http` Rust server and Vite dev middleware), the Synthea jar (invocation removed in Sprint S0), the Sculta CLI (invocation removed in Sprint S0), the Quarto CLI render route (removed in Sprint S0), and detected sidecar applications (LibreOffice, GIMP, Krita, Inkscape, Scribus, LibreCAD, FreeCAD, Zotero, JabRef, IntelliJ — detection and handoff routes removed in Sprint S0). These were non-compliant prototype behaviours and are no longer present in the product interface.

### 2.4 Legacy full license texts present in the prototype

`app/public/licenses/docx-MIT.txt`, `app/public/licenses/mammoth-BSD-2-Clause.txt`, and `app/public/licenses/jszip-LICENSE.markdown` are retained for the prototype document libraries. They do not cover the prohibited prototype dependencies above.

### 2.5 Bundled UI font assets (UI-01)

UI-01 bundles three self-hosted variable WOFF2 font files under `app/public/fonts/`. They are static UI assets, not engine dependencies, and are used only for HI's own interface typography. The ofl-1.1 license texts are stored beside the font files.

| Asset | Source | License | Bundled use | Status |
| --- | --- | --- | --- | --- |
| Bricolage Grotesque | [ateliertriay/bricolage](https://github.com/ateliertriay/bricolage), fetched from the Google Fonts Latin variable WOFF2 endpoint on 2026-12-28 | SIL Open Font License 1.1 | HI display headings | Noticed; OFL text at `app/public/fonts/OFL-BricolageGrotesque.txt` |
| Plus Jakarta Sans | [tokotype/PlusJakartaSans](https://github.com/tokotype/PlusJakartaSans), fetched from the Google Fonts Latin variable WOFF2 endpoint on 2026-12-28 | SIL Open Font License 1.1 | HI interface body typography | Noticed; OFL text at `app/public/fonts/OFL-PlusJakartaSans.txt` |
| JetBrains Mono | [JetBrains/JetBrainsMono](https://github.com/JetBrains/JetBrainsMono), fetched from the Google Fonts Latin variable WOFF2 endpoint on 2026-12-28 | SIL Open Font License 1.1 | HI keyboard hints and technical metadata | Noticed; OFL text at `app/public/fonts/OFL-JetBrainsMono.txt` |

## 3. Target dependency candidates (not present in the prototype and not yet approved by pin review)

These general-purpose libraries are under consideration for the target architecture. Each requires provenance, license, version pin, transitive dependency, and vulnerability review before adoption. Their presence here is a planning record, not an approval.

| Candidate | Planned license | Planned contained use | Status |
| --- | --- | --- | --- |
| `docx` | MIT | DOCX serialisation through HI adapters | Pending pin and notice review |
| `mammoth` | BSD-2-Clause | DOCX-to-text extraction only | Pending pin and notice review |
| `jszip` | MIT (MIT option) | ODT package packaging | Pending pin and notice review |
| `xlsx` | Apache-2.0 | Spreadsheet serialisation; confirm version and CVE status | Blocked by decision D-5 |
| `pptxgenjs` | MIT | PPTX serialisation | Pending pin and notice review |
| `pdf-lib` | MIT | PDF write/flatten/AcroForm primitives | Pending pin and notice review |
| `ical.js` | MIT | iCalendar data parsing | Pending pin and notice review |
| `nspell` | MIT | Spelling dictionary engine | Pending pin and notice review |
| `elkjs` | MIT | Diagram auto-layout | Pending pin and notice review |
| `mermaid.js` | MIT | Text-to-diagram parsing as data only; HI renders | Pending pin and notice review |
| `KaTeX` | MIT | Math typesetting | Pending pin and notice review |
| `marked` | MIT | Markdown rendering | Pending pin and notice review |
| `opentype.js` | MIT | Font metrics | Pending pin and notice review |
| `gifenc` | MIT | GIF encoding | Pending pin and notice review |
| `image-rs` | MIT | Raster decode/encode | Pending pin and notice review |
| `ring` | BSD/ISC-style | AES-GCM cryptographic primitives | Pending pin and notice review |
| `three.js` | MIT | 3D viewer scene graph and WebGL primitives; HI owns viewer logic | Pending pin and notice review |
| Argon2id Rust crate | MIT / Apache-2.0 | Password hashing and password-based key derivation for DEK wrapping | Mechanism selected; exact crate version and parameter set blocked by decision D-2 |
| SQLite | Public-domain-style | Local storage | Pending notice record |
| CSL style files | Per-item license | User-installable data | Per-item review required |
| TextMate grammars | MIT or Apache-2.0 per item | Syntax definitions as data | Per-item review required |

## 4. Cancelled reuse proposals

The previous "Planned first reuse" proposals are **cancelled** and removed from the plan:

- **Hypothesis source copying** — cancelled. HI does not copy or vendor `hypothesis/client` or any annotator source. RS-11 is an independent HI-owned anchoring engine that studies anchoring concepts only.
- **LibreOffice headless conversion** — cancelled. HI does not run `soffice` in headless mode or any LibreOffice conversion engine. Document format read/write is HI-owned.
- **Restic CLI backup** — cancelled. HI does not invoke the Restic binary or copy its source. Backup is the HI-owned engine SI-3/SI-9.

No repository from `projects/` is used as a library, engine, embedded editor, or sidecar delivery route. Optional service connectors (ONLYOFFICE, Grist, Nextcloud, Gitea, Keycloak, Syncthing, Node-RED, Orthanc) are external only: any third-party UI opens in the system browser, is labelled external, and its conversion or processing engine is not used to deliver HI capabilities.

## 5. Maintaining this register

1. Do not add a dependency without completing the admission policy in Section 1.
2. Record package name, exact pinned version, source URL, license, usage context, and transitive review in this file and in `docs/ORIGINALITY_DEPENDENCY_AUDIT.md`.
3. Keep upstream copyright and license text with the dependency or under `app/public/licenses/`.
4. Never remove upstream notices from a submodule or package.
5. Do not use upstream names or logos as HI product branding. Name them only in notices, engine status, external-service labels, or help.
6. When a prototype dependency is removed in Sprint S0, delete its row from Section 2 and update the dependency audit.

This register is not a complete installer notice bundle. Before distributing an app or service, audit the exact npm, Cargo, Python, and bundled dependency trees and review the applicable licenses against the actual distribution model.
