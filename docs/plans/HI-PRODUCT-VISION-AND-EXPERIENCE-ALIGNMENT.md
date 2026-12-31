# HI — Product Vision and Experience Alignment

**Status:** Owner product-direction brief for the complete HI desktop suite.
**Applies to:** All 11 HI workspaces, the shared desktop shell, project/document foundation, and universal human–AI experience.
**Relationship to the implementation blueprint:** This document makes the intended product experience concrete. The Complete Implementation Blueprint remains the detailed technical, safety, architecture, and acceptance reference. Where older UI assumptions or milestone ordering do not match this direction, retain sound engineering and safety constraints but realign the experience and priorities to this brief. The owner's settled decisions remain authoritative.

## 1. The product

HI is one unified professional desktop suite containing 11 real specialist workspaces:

- Hi Code
- Hi Vector
- Hi Raster
- Hi Arch
- Hi CAD
- Hi Struct
- Hi Render
- Hi Writer and PDF Studio
- Hi Sheets
- Hi Slides
- Hi Clinical and Research

Each workspace should feel like a serious desktop studio built for real work, not a web page with a few controls or a showcase of unfinished panels. The workspaces share projects, documents, assets, commands, save/recovery, settings, and a common human–AI system, while retaining the tools and interaction patterns that make sense for each profession.

The product should aim for the depth and usefulness people expect from established professional software, while being independently implemented by HI. Reference products are quality and behaviour benchmarks only. Do not copy, transplant, fork, or adapt their application source code.

## 2. Non-negotiable product principles

1. **Build working software, not demonstrations.** Do not ship thin stubs, hollow tabs, mock data presented as live, toast-only buttons, or decorative controls. Every visible action must perform its stated function or be absent/clearly disabled with an honest explanation.
2. **Do not dumb down professional tools.** Implement real tools, controls, calculations, editing operations, and canvas interactions. Simplify only where a staged, verified release boundary is necessary; do not turn the intended product into a permanently reduced edition.
3. **One integrated product.** The 11 workspaces must use the shared project/document foundation and exchange real artifacts where appropriate. They must not become disconnected demonstrations.
4. **Original HI implementation.** HI's product and domain behaviour must be independently authored. Hi CAD's geometry engines, editing operations, viewport, DXF codec, and DWG codec remain original HI code; no third-party CAD engine, CAD library, SDK, parser, writer, or converter.
5. **Preserve good work.** Continue from the current repository and working implementation. Do not reset, rewrite, or regress working systems merely to match an older document or preferred architecture. Preserve DocumentHost command names, undo/redo semantics, persistence, journals, migrations, and exports unless a deliberate, tested migration is necessary.
6. **Truthful capability claims.** A feature is not complete because a screen or type exists. Capability status must match implementation and verification evidence. Never claim unsupported formats, certifications, live integrations, or professional compliance.

## 3. The desktop workspace experience

Use a consistent professional interaction language while adapting it to the task:

- **Left:** tool rail, project/file navigation, object/layer tree, or workspace navigation as appropriate.
- **Centre:** the real document, editor, drawing canvas, model viewport, slide, spreadsheet, or research surface.
- **Right:** contextual inspector/properties, formatting, settings, or relevant detail panels.
- **Top:** focused tool options, menus, and document actions.
- **Bottom:** concise document/status information and relevant modes or units.

This is a design pattern, not a rigid template. Code needs a serious editor and explorer; Sheets needs a real grid and formula bar; Writer needs document layout and formatting; CAD needs a precise drafting/model viewport; Clinical needs notes, evidence, and research surfaces.

### Keep the shell quiet

Do not add interface clutter or fake activity:

- No floating percentage HUD, assistant percentage indicator, decorative telemetry, fake version tickers, pulsing dots, or verbose welcome walls.
- The AI entry point should be a compact Hi control in the lower-right, positioned so it never covers workspace controls or status information.
- The AI drawer has three focused areas: Chat, Tools, and Config, with a clear Ghost toggle. Technical model/provider management remains in Settings.
- Hide the Jobs button/entry when there are no active jobs. Show useful job controls only while work is actually running.
- Avoid thick accent borders, unnecessary overlay pills, decorative animation, and large visual effects competing with the work surface.
- Use restrained borders, clear hierarchy, compact professional controls, accessible labels, keyboard access, and a useful light/dark theme.

## 4. The defining AI experience: live Ghost Co-Sketching

Suggest Sketch is the primary/default AI experience. In normal work the AI should behave like a quiet, capable extra hand — a lighter pencil behind the user — not force the user to stop and chat for every small continuation.

Ghost Co-Sketching is a shared capability available in all 11 workspaces through the universal AI system. It observes only the active, permitted work context and offers a faint, inline continuation that adapts as the user works. Examples:

- CAD: continue a line, profile, geometry, or drafting operation.
- Vector: preview a path, shape, alignment, or next design element.
- Raster: suggest a relevant brush/adjustment continuation or next editing action.
- Arch: continue a wall, room, opening, level, or plan operation.
- Struct: suggest a next load, member, analysis input, or clearly labelled preliminary check.
- Render: suggest a scene, camera, material, lighting, or composition adjustment.
- Code: continue the current expression, statement, or a small code block.
- Writer: continue the next one or two sentences, a list item, table entry, or structured document block.
- Sheets: suggest a formula, cell continuation, or data operation in the relevant range.
- Slides: suggest the next bullet, shape, layout element, or chart continuation.
- Clinical and Research: suggest a note section, evidence-table entry, citation placement, or research-screening action without inventing evidence.

The ghost should appear faintly in the actual work surface or relevant inline editor — not as a large separate card covering the work. The user can ink/accept it with Tab or one click, refresh it, or dismiss it. It remains a proposal until accepted through the normal validated command/document path. Accepting it creates editable native content, not a flattened image.

Implementation requirements:

- Preserve the deterministic, domain-aware sketch helpers and extend them into one shared service with an adapter for each workspace.
- Use structured, validated proposal data. Sanitize model output and clamp geometry, coordinates, colours, sizes, ranges, and other domain inputs before preview or acceptance.
- Trigger only when there is useful context and the user is actively working. A configurable debounce around 950 ms is a starting target, not a reason to delay direct interaction.
- Cancel stale generation immediately when the user changes direction, selection, document, or relevant input. Do not let an old response overwrite a newer action.
- Respect the user's Ghost setting; a hidden/disabled Ghost mode must not send requests or show suggestions.
- Refresh and dismiss must work. Accepted content must use the same commands, validators, undo/redo, save/reopen, journals, recovery, and provenance as direct human edits.
- Test all 11 adapters. Do not mark coverage complete if any workspace has only a decorative toggle or generic text suggestion with no meaningful domain action.
- Keep Autopilot as the second major AI experience. It is a deliberate, opt-in workflow system with the approved plan, approval, verification, checkpoint, and pause behaviour — not the default interaction.

## 5. Workspace experience targets

These are product targets, not claims about the current implementation.

### Hi CAD
Deliver a real 2D drafting and 3D modelling studio. Include selection, line, polyline, rectangle, circle, arc, and measure tools; an interactive drafting viewport with units, zoom, pan, fit, UCS, live previews, snaps, Ortho, and precision input; a layer manager with visibility and lock; command line with history; and a contextual inspector for geometry, transforms, offsets, mirrors, arrays, and delete. Preserve 3D solids, mass properties, and honest DXF/3D export. Continue the original HI 2D/3D engine and original DXF/DWG codecs; disclose exact format coverage.

### Hi Vector
Deliver a real vector drawing studio with select, rectangle, ellipse, line, text, and path tools; drag-to-draw and drag-to-move; smart alignment guides; resize handles; alignment/distribution; layers and object ordering; colour, stroke, swatches, numeric geometry; and real SVG/PNG export.

### Hi Raster
Deliver a real raster editing surface with local image import, brush and eraser tools, shape operations, layers and visibility/opacity/blend controls, adjustment and colour-grade controls, filters, and a histogram calculated from actual image pixels. Export the actual edited image. Fix rendering/update loops and overlap issues rather than hiding them.

### Hi Arch
Deliver an interactive building-plan surface for walls, doors, windows, rooms, grids, and levels; multi-storey navigation; live dimensions and areas; and a schedule view for rooms, doors, and windows. Export only formats that have genuine, validated implementations, including the planned IFC/SVG/CSV paths.

### Hi Struct
Deliver a model and load-case editor with real point and distributed loads, support choices, section properties, live shear-force, bending-moment, and deflection diagrams, utilization calculations, and calculation-sheet output. Clearly label preliminary or unfactored checks; never imply code certification unless independently verified for the exact standard and version.

### Hi Render
Deliver an interactive 3D scene viewport with orbit/zoom and camera presets, scene objects, materials, environment and lighting controls, sun position, useful render settings, and actual image output. Show render activity only when a real job is running.

### Hi Code
Deliver a real multi-file development workspace with file tabs/tree, line numbers, syntax highlighting, find/replace, and meaningful Editor/Checks/API Client surfaces. The API Client must call same-origin /api/* routes only; it must not accept arbitrary external URLs. Do not simulate terminal, Git, debugger, diagnostics, or tests as if they were live.

### Hi Writer and PDF Studio
Deliver a proper document workflow with meaningful formatting and styles, lists, tables, images, page setup, navigation/outline, comments/review, spellcheck, find/replace, citations, word/reading statistics, and honest DOCX/PDF import/export. PDF Studio should provide a local PDF surface with genuine page preview and supported note/highlight/stamp/signature-mark/callout annotations, metadata, and truthful PDF/Markdown export. A visual signature mark must not be represented as a legally verified digital signature.

### Hi Sheets
Deliver real multi-sheet workbooks, formula bar and range operations, cross-sheet formula references, formatting, number formats, sorting/filtering, row and column operations, linked charts, and genuine XLSX/CSV import/export. Formulas and formatting must survive supported round trips.

### Hi Slides
Deliver a real slide sorter, interactive 16:9 canvas, layout templates, draggable/resizable text and shapes, images, charts/tables where supported, speaker notes, presenter preview, and genuine PPTX/PDF/image export. Unsupported animation or media features must be clearly identified.

### Hi Clinical and Research
Deliver a non-PHI documentation and research workspace with structured notes, a literature feed, study-type filters, manual paper entry, BibTeX import/export, screening states (Include/Exclude/Maybe), peer-review checklists, citations into notes, and source-aware evidence tables. No fake PubMed results, no patient EHR, no live PACS claims, no ordering/e-prescribing, and no identifiable patient records in the initial scope.

## 6. Local operation, AI providers, and security

HI must remain a desktop product with a genuinely usable local/offline path. No mandatory subscription, hosted backend, centrally funded AI API, or hidden third-party dependency may be required for core functionality.

Local models and runtimes must be supported. Where the approved owner decision for user-supplied cloud/API models remains in force, they are optional, explicitly configured by the user, and never a silent fallback. The brief's OpenRouter/Gemini fallback is not authority to hard-code HI-owned provider credentials or transmit context without an explicit user choice. Strict local-only mode must block external AI egress.

Keep secrets out of the renderer. Store and use user credentials through the existing secure main-process/keychain boundary. Show what context would leave the device before a remote request. The Code API Client is restricted to same-origin /api/* routes. Do not introduce an internet-hosted Express service merely to implement Ghost; any local service must be justified, bound to the local app environment, and covered by security tests. Preserve the current Electron architecture unless a measured engineering reason justifies a change.

## 7. Verification and completion

A workspace is not usable because its panel renders. Before a feature is called done:

- Its visible controls perform real operations against the actual workspace document or engine.
- Editing uses the shared document/command path where applicable, preserving validation, undo/redo, save/reopen, journals, recovery, and provenance.
- Import/export is tested with real fixtures and independent validators where possible; unsupported content is reported rather than silently discarded.
- Each key canvas/editor interaction is exercised in an end-to-end test at a representative desktop viewport (the supplied baseline is 1440×900).
- The app builds, typechecks, and its full automated test suite passes.
- There are no console errors, repeated render loops, dead handlers, or overlapping controls.
- Ghost Co-Sketching is tested for useful proposals, acceptance, refresh, dismiss, stale-request cancellation, privacy boundaries, and save/reopen across every workspace.
- Capability records and HANDOFF describe the actual verified state and remaining limitations.

Build in verified stages, but always preserve the complete product target. A milestone is a step toward a usable suite, not permission to leave hollow workspaces behind. Keep progressing from the current code rather than restarting to match a document.
