# HI Third-Party Dependency and License Governance

**Status:** Reconciled to the independent-engineering strategy. Replaces the previous reuse plan.  
**Owner:** HI lead engineering agent.  
**Approval:** Product owner.  
**Scope:** Admission, review, notice, and audit of third-party general-purpose libraries and optional user tools. It is not a legal opinion.  
**Rule:** No code, library, module, binary, or engine from the 35 reference repositories is used by HI (REQ 3, REQ 38, `docs/STRATEGY.md`).

## Admission rule

A third-party dependency is admitted only when:

1. It does not originate from, is not published from, and is not derived from any of the 35 reference repositories.
2. Its license permits the planned Windows distribution model.
3. It performs a contained, non-domain operation (for example DEFLATE, cryptography, font metrics, image codec, math typesetting, Markdown parsing, WebGL primitives, SQLite storage).
4. It does not deliver an HI professional capability assigned to HI by Requirement 3.
5. Its exact version, source URL, license, and usage context are recorded in `THIRD_PARTY_NOTICES.md` and the dependency audit.
6. A transitive dependency and vulnerability review is complete.

The build fails if a declared dependency is missing from the notice register, a prohibited reference-project dependency is present, or a license is not approved (REQ 38.8).

## License handling

| License family | Handling |
| --- | --- |
| MIT, BSD, Apache-2.0, ISC | May be admitted after notice, NOTICE, and patent review. Transitive dependencies, fonts, media, and generated assets are reviewed separately. |
| MPL-2.0 | File-level obligations tracked; avoid unless needed. |
| LGPL | Avoid for new dependencies. If unavoidable, review relinking/replacement and source obligations with counsel. |
| GPL/AGPL | Not admitted as a linked or bundled HI dependency. |
| Public domain / permissive SQLite-style | Admitted with provenance recorded. |

## Prohibited source families

The following libraries or engines are prohibited even when permissively licensed because they belong to reference repositories:

- `pdfjs-dist` / PDF.js
- `monaco-editor` / VS Code editor modules
- `ifcopenshell`
- `rhino3dm`
- draw.io webapp or embed code
- Synthea jar or modules
- Quarto CLI as a renderer dependency
- Sculta CLI as a capability engine
- Restic binary or source
- Any package published from a repository under `projects/`

See `docs/ORIGINALITY_DEPENDENCY_AUDIT.md` for the full audit and replacements.

## Optional user tools and services

Optional professional external applications (LibreOffice, GIMP, Krita, Inkscape, Scribus, LibreCAD, FreeCAD, Zotero, JabRef, IntelliJ, Sculta) are reference study only. HI provides no "Open in [App]" handoff or launch action for them (REQ 3.3). General-purpose developer toolchains (compilers, `.NET SDK`, Git, language servers, debug adapters, test frameworks) remain optional user tools under REQ 3.7. Optional services (ONLYOFFICE, Grist, Nextcloud, Gitea, Keycloak, Syncthing, Node-RED, Orthanc) are configured by the user and reached through ServiceAdapter for external collaboration or file/data exchange only. Their UI opens only in the system browser and is labelled external; HI does not host, embed, or bundle them and does not use their conversion engines for HI capabilities.

## Notice register

`THIRD_PARTY_NOTICES.md` must list every npm, Cargo, Python, Java, Go, .NET, and bundled asset dependency that is shipped, with package name, version, license, source URL, and HI usage context. CSL style files and TextMate grammars are data; each item is license-checked and listed.

## Release workflow

1. Run the dependency audit against the changed manifest.
2. Confirm the package is not from a reference repository.
3. Confirm license and transitive dependency review.
4. Update `THIRD_PARTY_NOTICES.md` and `docs/ORIGINALITY_DEPENDENCY_AUDIT.md`.
5. Run the build gate and record the result.
6. For any PHI-capable release, repeat legal and medical-device classification review with qualified Ugandan counsel before release.

## Current status

The current prototype contains prohibited dependencies (`pdfjs-dist`, `monaco-editor`, `ifcopenshell`, `rhino3dm`, draw.io embedding, Synthea jar, Sculta output invocation). They are recorded as removal items in the dependency audit and Sprint S0 of the roadmap. The prototype is not approved for distribution.
