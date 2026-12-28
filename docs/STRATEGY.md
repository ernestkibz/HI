# HI Development Strategy

**Status:** Governing engineering policy. Replaces the previous COMBINE/REFACTOR/IMPROVE/UNIFY strategy.  
**Owner:** HI product owner.  
**Maintainer:** HI lead engineering agent.  
**Scope:** Originality, reference-repository handling, dependency policy, and engineering boundaries.  
**Authority:** Derives from `requirements.md` Requirement 3 and Requirement 38.

## Direction

HI is **one independently engineered desktop ecosystem** with six professional workspaces: Office, Code, Design, Architecture Drawing, Research, and Clinical. Shared Infrastructure is the platform-services and administration layer those workspaces share, not a seventh workspace.

The previous strategy of combining upstream applications, embedding upstream editors, and using sidecars or services to deliver capabilities is **withdrawn**. It contradicts the product requirement that HI own its frontend, backend, editing engines, processing engines, data models, and workflows.

## Reference repositories

The 35 repositories in `projects/` are **functional and workflow references only**. They are used to understand:

- which professional capabilities and workflows a domain needs;
- which file formats and interaction conventions professionals expect;
- which edge cases and limitations real products hit.

They are not used for:

- source code copying, porting, translation, or adaptation;
- linking, bundling, or packaging libraries or binaries;
- embedding web frontends, iframes, or postMessage surfaces;
- launching upstream applications to deliver an HI capability;
- using their engines to parse, render, convert, or author a format;
- sidecar editing as the implementation of an HI professional capability.

HI does not provide "Open in [App]" handoff actions for third-party professional applications. All professional editing happens inside HI-owned surfaces. General-purpose user-installed developer toolchains (compilers, Git, language servers, debug adapters, test frameworks) remain optional and are used only for the user's own projects under REQ 3.7. Optional service connectors never embed a third-party editor; any third-party service UI opens in the system browser, is labelled external, and its conversion or processing engine is not used to deliver HI capabilities.

## What HI owns

- the Folio shell, navigation, design language, settings, and cross-environment workflows;
- every editing surface: document, spreadsheet, presentation, PDF, diagram, raster, paint, vector, page layout, interface design, 3D, CAD, BIM, code, clinical chart, and automation flow;
- every processing engine: formula, layout, pagination, CSL, PDF, IFC STEP, 3DM, DXF, raster, vector boolean, CSG, constraint, clash, DICOM, synthetic patient simulation, backup, search, and automation;
- every data model, persistence layer, encryption boundary, and backup format;
- the backend contracts and native policy layer.

## Dependency policy

General-purpose third-party libraries outside the 35 reference repositories may be used only when all of these are true:

1. The package is not maintained by, published from, or derived from a reference repository.
2. The license permits the planned distribution model.
3. The version is pinned and recorded with source URL, license, and usage context in `THIRD_PARTY_NOTICES.md`.
4. The package does a contained, non-domain operation (compression, cryptography, font metrics, image codec, math typesetting, Markdown parsing, WebGL primitives, SQLite storage, and similar).
5. The package does not deliver an HI professional capability that Requirement 3 assigns to HI.

The current audit is in `docs/ORIGINALITY_DEPENDENCY_AUDIT.md`. The build fails if a declared dependency is missing from the notice register, a prohibited reference-project dependency is present, or a license is unapproved (REQ 38.8).

## Toolchains and optional user tools

User-installed general-purpose development toolchains (`dotnet`, `git`, language servers, debug adapters, test frameworks) and optional media codecs (`ffmpeg`) may be invoked through `EngineAdapter` for the user's own projects. HI must work without them for its own editing and file workflows. They are never bundled and never provide an HI professional capability.

Optional external applications (LibreOffice, GIMP, Krita, Inkscape, Scribus, LibreCAD, FreeCAD, Zotero, JabRef, IntelliJ, Sculta) are reference study only. HI provides no launch action, menu entry, or "Open in [App]" convenience for them; the withdrawn inventory tombstones (OF-35, CD-15, DS-17, DS-18, AR-13, RS-12) define no product interface and no roadmap work.

## Capability standards

- Do not reduce a professional capability to a read-only viewer, preview, or launch button (REQ 2.2).
- Do not simplify for size, memory, or schedule unless the inventory records a `[LIMITATION]` (REQ 36.4).
- Every capability has an inventory ID, a backend specification, an interface route, and an observable Windows desktop acceptance test.
- A capability is complete only after create/edit/save/close/reopen/export verification in the packaged desktop build.

## Clinical

Clinical remains synthetic-data-only until the Uganda PHI release gate passes in full (REQ 18, REQ 23). No roadmap entry authorizes PHI. Synthetic data is labelled on every screen and export and is stored separately from any future PHI store.

## AI

No AI assistants, LLM calls, generative models, agents, AI coding tools, or AI-dependent workflows are in scope for any environment or phase (REQ 3.9).
