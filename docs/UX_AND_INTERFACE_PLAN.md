# HI UX and Interface Plan

**Status:** Derived UX plan; it must conform to `requirements.md` Requirements 4, 5, 6, 11, 12 and `docs/PLATFORM_ARCHITECTURE_PLAN.md`.  
**Owner:** HI lead engineering agent. **Approval:** Product owner. **Scope:** Folio interaction system and per-environment interface targets. **Acceptance criteria:** `docs/DOCUMENT_SCOPE_AND_OWNERSHIP.md`.

HI uses Folio as one consistent product identity while giving each profession a surface that suits its work. The goal is not one generic screen with six labels: each workspace gets its own navigation hierarchy, working canvas, tools and inspector, with shared shell behavior around it. Shared Infrastructure is the platform-services and administration layer beneath every workspace and is not a seventh workspace.

## Folio interaction system

### Shared shell

- **Global topbar (UI-01, reconciled in UI-02):** HI wordmark, Home and the six workspace destinations, visible active state, keyboard navigation, search, engine status, a separate Shared services control, and theme controls. Shared Infrastructure is not a topbar workspace destination. Individual workspaces keep their own navigation hierarchy beneath it.
- **Workspace header:** current workspace and project, primary actions, save/sync/engine status and contextual help.
- **Command palette:** discoverable workspace commands, files, project actions and settings. It must filter results by current user's permissions.
- **Project and file layer:** recent projects, pinned locations, file open/create/import/export, history and explicit external-service status (opened only in the system browser and labelled external).
- **Shared panels:** notifications, activity, engine/service status, settings and legal notices.
- **Settings:** account/session, appearance, layout, shortcuts, data locations, providers, engines, privacy, accessibility, backup and About. Clinical settings are restricted by role.

### Visual and interaction rules

- Preserve Folio's refined, professional visual direction, HI identity and time-based light/dark themes. Users can select a fixed theme and configure automatic switching.
- Use consistent typography, spacing, focus rings, status colors and motion, with restrained accent color per workspace where it improves orientation.
- Support keyboard navigation, shortcuts, command discovery, screen-reader names, high contrast, reduced motion and zoom/reflow.
- Show autosave state as a real state: saving, saved, pending, conflict or error. Never show success until the backend confirms persistence.
- Make import format, export limits, overwrite behavior and data destination clear before committing an action.
- Keep upstream branding out of ordinary workspace navigation. HI does not provide "Open in [App]" handoff actions for third-party professional applications; all editing happens in HI-owned surfaces. When an optional external service is opened, it opens in the system browser and is clearly labelled external.
- Do not embed AI assistants, generated content, agent chat or AI settings in any surface.

## Workspace-specific interfaces

| Workspace | Primary navigation | Main working surface | Contextual tools and panels |
| --- | --- | --- | --- |
| **Office** | Home, Documents, Sheets, Slides, PDFs, Diagrams, Data and Templates | Format-specific canvas or grid with visible save state | Page/slide navigator, formatting ribbon, formula bar, object properties, comments/review and export preview |
| **Code** | Projects, Files, Search, Source Control, Run/Debug, Tests and Extensions | Multi-tab editor, diff editor or terminal/task output | Project explorer, outline, diagnostics, breakpoints, variables, Git changes and build/test result tree |
| **Design** | Projects, Assets, Raster, Paint, Vector, Layout, UI Prototype and 3D | Image/illustration/vector/layout/prototype/model canvas selected by task | Layers, tool options, colors, assets, components, timeline and inspector |
| **Architecture Drawing** | Projects, Drawings, Models, BIM/IFC, Compute and Quantities | 2D drafting canvas, 3D viewport or IFC model viewer according to artifact | Layers, object properties, feature tree, model hierarchy, measurements, validation and issue list |
| **Research** | Library, Collections, PDFs, Notes, Writing, Data and Publishing | Reference detail, PDF reader, note workspace or writing editor | Citation metadata, annotation list, tags, collections, source links and render diagnostics |
| **Clinical** | Patients, Chart, Notes, Orders, Imaging, Reports and Audit (synthetic-data only until the PHI gate) | Patient-context clinical work surface with clear identity and encounter state | Patient summary, allergies/medications, observation history, order/result status, note review and audit context |

### Shared Infrastructure — platform services layer

Shared Infrastructure is opened from the shell's Shared services control, from Settings, and from workspace service notes. It is not a workspace destination in the topbar. It holds the shared platform services that every workspace uses; it has no professional editing surface.

| Layer | Primary navigation | Main working surface | Contextual tools and panels |
| --- | --- | --- | --- |
| **Shared Infrastructure** | Files, Projects, Search, Accounts, Backups, Services, Automation and Diagnostics | The selected resource list, detail view or configuration form | Provider status, access policy, backup/restore progress, engine/service capabilities and safe error diagnostics |

## Implemented module navigation (UI-02)

Each workspace's primary navigation is the module bar declared in `app/src/lib/workspaceModules.ts` and rendered by `WorkspaceModuleBar` in `app/src/components/WorkspaceFrame.tsx`. A module carries capability IDs from the generated manifest, and its dot shows whether an HI-owned interface for it exists in this build (available, partial, or not built). Selecting a module with no interface shows a capability record from the manifest instead of placeholder controls.

| Workspace | Modules in the module bar |
| --- | --- |
| Office | Documents, Spreadsheets, Presentations, PDF, Diagrams, Relational data, Calendar, Tasks |
| Code | Editor, Project, Terminal, Git, Language, Debug, Runner, Tests, .NET, HTTP, Notebooks |
| Design | Assets, Raster, Paint, Vector, Layout, Interface, Animation, 3D modeling |
| Architecture Drawing | Models, 2D CAD, IFC/BIM, Coordination, Parametric, Documentation |
| Research | Library, PDF reader, Writing, Citations, Publishing, Literature review, Data analysis |
| Clinical | Patients, Chart, Notes, Orders, Imaging, Reports, Audit |

The module bar is a presentational and navigational layer only. It does not mark a capability implemented; capability status still comes from `.kiro/specs/hi-unified-ecosystem/FEATURE_INVENTORY.md` through the generated manifest.

### Office

Keep document controls close to the document. Provide a file/start screen with recent items and templates; consistent toolbar groups; a clear save/export state; and contextual panels that can be opened or hidden without losing the page area. Spreadsheet editing must make formula entry, cell reference, selection and errors legible. Slides need a slide navigator and presentation preview. PDF annotations and diagrams should return through common file/project actions. All editing surfaces are HI-owned; HI provides no external application handoff action.

### Code

Use IDE conventions: project tree, multi-tab editor, bottom panel for terminal/problems/output, and right/left inspectors only where useful. Keep keyboard workflows for open, command, save, find, symbol navigation, build, test and debug. Separate language/engine state from file state. Show diagnostics with source locations and let users switch between local terminal and structured tasks.

### Design

The project/asset browser is the entry point, not the finished design environment. Show tool-specific controls, layers, and history for raster, paint, vector, page layout, interface design, and 3D work modes under Design with shared project/assets. All canvases are HI-owned. HI provides no external application handoff action; a third-party service UI for an optional connector opens only in the system browser and is labelled external. Never represent the HI asset preview as an HI editing canvas.

### Architecture Drawing

Choose the primary surface from artifact type: drafting controls for DXF and CAD, a model tree/properties for IFC/3DM, a feature tree and viewport for parametric modelling, and a 3D view. Model inspection must be visually separate from editing. Show units, coordinate context, schema/version, validation errors, and export status. Model, clash, and quantity results link to their source file and revision.

### Research

Make the reference library, reading queue, and source-to-note flow easy to follow. The HI-owned PDF reader needs page, zoom, search, annotation, and citation context without hiding the document. Citation insertion and HI document rendering expose source and output paths, diagnostics, and reproducible profile. Annotations are HI-owned local records; no external annotation service is used.

### Clinical

Clinical uses patient-safe visual hierarchy and status. Patient identity, selected encounter and facility are always visible when chart context is active. Require confirmation for irreversible record actions, label draft/signed/amended states, show provenance for results and never silently overwrite a signed record. Keep training and real-data environments visually distinct and add a persistent synthetic-data label in training. Do not expose patient names in global toast notifications, recent-file menus, diagnostics or unfiltered search. Role-limited navigation hides actions but backend authorization remains authoritative. A clinician can review a rule's evidence and inputs before acknowledging it; decision support is never framed as an autonomous clinician.

### Shared Infrastructure

Use calm, operational UI: clear status, last check, capability, error, endpoint and next action. Service cards should not imply that a service is installed merely because an address was entered. A third-party service UI opens in the system browser and is labelled external; it is never embedded in a WebView, tab, or iframe and its conversion engine is not used to deliver an HI capability. Backup restore presents source, target, data scope, and safety-copy status before action. The HI automation flow editor has a visible run history, dry-run mode, and permission summary.

## Common states and recovery

Every workspace implements the same state language:

- first-use and empty project states with one clear create/open/import route;
- loading progress that can be cancelled when the operation is cancellable;
- saved/unsaved/conflict indicators tied to backend state;
- engine/service missing, incompatible, offline or permission-denied states with actionable next steps;
- validation errors beside the affected field or object;
- destructive-action confirmation with destination and data scope;
- recoverable error, retry and restore guidance;
- no-results, filtered-out and permission-restricted distinctions.

## UI-01 reference alignment

UI-01 introduces an **Obsidian** theme as the default for new sessions while preserving the existing morning, afternoon, evening and night themes. It establishes a shared topbar shell, a reference-aligned workspace overview, and reusable atlas/card/inspector primitives. The detailed mapping and implementation record are in [`UI-01_REFERENCE_ALIGNED_WORKSPACE.md`](UI-01_REFERENCE_ALIGNED_WORKSPACE.md).

The foundation is intentionally layered:

- The shell reuses the existing typed workspace, preference, search and overlay state. It does not create parallel navigation state.
- The home atlas derives from `WORKSPACES` and real file/engine state. Capability lists are descriptive metadata; the UI does not invent task completion or file counts.
- Flip and inspect interactions remain keyboard-operable. Shared focus-visible and reduced-motion rules apply to the new surfaces.
- Workspace-specific composition stays intact. Later sprints migrate each workspace to deeper reference patterns without forcing all professions into the same internal layout.

The reference's fanned deck, checklist persistence and developer gallery are study inputs, not copied product surfaces. A deck and checklist need real HI data models before they can be added.

## Verification of interface work

Use real, representative files and a Windows desktop session. For every principal workflow verify first use, normal path, keyboard path, malformed/unsupported input, offline dependencies, failed save, overwrite conflict, close/reopen and data recovery. Accessibility review covers focus order, semantics, contrast, zoom/reflow, reduced motion and screen-reader names. Screenshots alone do not verify persistence or integration.

