# Requirements Document

## Introduction

Human Intelligence (HI) is a local-first professional desktop ecosystem for
individual practitioners. It is one unified software product, not seven
applications sharing a navigation bar. The seven professional environments —
Office, Code, Design, Architecture Drawing, Research, Clinical, and Shared
Infrastructure — are organizational contexts within a single integrated system.
They share one file and project system, one identity and permissions layer, one
command and tool discovery system, one settings architecture, one backup and
recovery service, one search index, and one coherent design language.

A user moving from a research document to a spreadsheet to a technical drawing
to a code project must experience that transition as natural navigation within
one product. Tools, capabilities, files, services, and data must be accessible
across environments wherever that access is professionally useful. The boundary
between environments is a navigational convenience, not an application boundary.

HI's implementation is entirely original. The 35 open-source reference projects
in the repository are studied as functional references — to understand what
professional capabilities need to exist, what file formats must be supported,
what workflows professionals depend on, and what interaction conventions belong
to each domain. HI's frontend, backend, processing engines, data models,
business logic, and workflows are independently written. No upstream application
source code, compiled binary, or executable is embedded as a required runtime
dependency.

The current HI prototype is an inadequate early integration shell. This
specification authorizes complete reconstruction of the existing HI-owned
frontend, backend, design system, data architecture, and all seven environment
implementations. Existing valuable work may be retained where it is technically
sound. Poor implementation decisions must not constrain the product.

The initial platform target is Windows. No AI, LLM, generative, or agent
functionality is in scope. Clinical functionality involving identifiable patient
data remains restricted to synthetic training until the Uganda-specific
regulatory, privacy, security, and operational release gate passes in full.
Installation size, memory footprint, and processing complexity are acceptable
where they are necessary to deliver complete professional functionality.

A companion document, `FEATURE_INVENTORY.md`, contains the exhaustive
capability-by-capability inventory derived from all 35 reference repositories.
Every entry maps a professional tool or workflow to: its implementation route
tagged as `[ORIGINAL]`, `[LIB: name license]`, `[ENGINE: name license]`,
`[SERVICE: name license]`, or `[WITHDRAWN]`; its home environment;
every other environment where it must also be accessible; its exact HI
interface path; its backend and processing requirements; and an observable
Windows desktop acceptance test. All technical limitations are explicitly
flagged as `[LIMITATION]` rather than silently omitted.

The requirements in this document are authoritative. The inventory is the
traceability record. Nothing in the inventory may be dropped without a
documented decision recorded in both documents.

All acceptance criteria in this document are testable through observed desktop
behavior, not builds or source presence alone.

Document scope and ownership: this file is the normative product requirements
record for the HI unified ecosystem. The product owner is the approval
authority. The lead engineering agent maintains it. Derived documents
(architecture, roadmap, audits, UX plan) must not contradict it. Section 39
records the consolidation map for overlapping criteria. Acceptance criteria for
this deliverable are in `docs/DOCUMENT_SCOPE_AND_OWNERSHIP.md`.

---

## Glossary

**HI** — The Human Intelligence unified desktop ecosystem described in this
document. One product, one shell, seven professional environments.

**Folio** — HI's original shell and design system. Covers the navigation rail,
topbar, command palette, settings, overlays, shared panels, and the complete
visual and interaction language applied consistently across all environments.
Folio must be entirely original and independently designed; it must not
replicate any upstream application's shell or design system.

**Environment** — One of the seven professional contexts within HI (Office,
Code, Design, Architecture Drawing, Research, Clinical, Shared Infrastructure).
Environments share platform services and may expose each other's capabilities
where contextually appropriate. An environment is not a separate application.

**WorkspaceStore** — The typed Rust/TypeScript contract governing all file and
project operations (list, read, write, import, export, transfer, history,
restore) for every environment, enforcing path validation, atomic writes, and
conflict semantics at the native Rust boundary.

**EngineAdapter** — The typed contract governing detection, capability
reporting, preflight, run, cancel, and output collection for external tools
invoked by HI. EngineAdapter is used for general-purpose user-installed developer toolchains
(compilers, build systems, Git, language servers, debug adapters, test
frameworks, ffmpeg) that perform tasks outside HI's own editing engines.
HI-owned engines run inside HI and are not delivered by an external engine.
EngineAdapter is NOT used to deliver HI professional capabilities by running
upstream applications in their normal operating mode.

**ServiceAdapter** — The typed contract governing connection, health, capability,
authorize, request, and disconnect operations for optional remote or local
services.

**Optional Developer Toolchain** — A general-purpose user-installed tool used
only for the user's own projects, such as a compiler, `dotnet`, `git`, a
language server, a debug adapter, or a test framework. HI detects it and
invokes it through EngineAdapter when the user runs their own project task.
It is never required, never bundled, and never delivers any HI professional
capability. HI provides no "Open in [App]" handoff action for third-party
professional applications; all HI professional editing happens inside
HI-owned surfaces.

**Engine** — A local CLI, language runtime, Python library, JVM jar, or
similar process invoked by HI through the EngineAdapter contract with
controlled arguments, explicit working directories, timeouts, and cancellation.

**PHI** — Protected Health Information: identifiable patient or clinical data.
PHI is prohibited in the current build and throughout all phases described in
this document until the Uganda PHI gate passes in full.

**Synthetic clinical data** — Fictitious patient records produced by HI's own synthetic patient generator.
They are permanently labelled as synthetic on every screen and in every export
and must never be imported into or treated as a real-patient data store.

**Folio design language** — HI's original visual and interaction system:
typefaces, type scale, spacing tokens, color roles, elevation, focus ring
styles, motion easing, status colors, per-environment accent, and the four
time-of-day themes. Must be designed from visual references provided by the
product owner, not carried forward from the current prototype.

**Project** — A named collection of files and metadata within one or more
environments, managed through the WorkspaceStore, with a cross-environment
project identifier that persists across environment navigation.

**Command palette** — The global overlay (Ctrl+K) for discovering and executing
commands, navigating files, running tools, and changing settings across all
environments from any context.

**Professional toolbar** — A context-sensitive, purpose-built toolbar that
appears within an environment or on a specific document or drawing surface,
offering the tool set appropriate to the active task. Toolbars are configurable
and can be docked, floated, or hidden.

**Contextual panel** — An inspector, properties panel, layers panel, or similar
ancillary surface that shows detail for the currently selected object, layer,
annotation, or reference. Panels are dockable, collapsible, and configurable.

**Release gate** — A set of documented requirements that must all pass before
a capability is considered production-ready. The Clinical PHI release gate
requires legal, privacy, security, clinical safety, interoperability, and
regulatory sign-off before any real patient data may be stored or displayed.

**LSP** — Language Server Protocol: the JSON-RPC protocol for
editor–language-server communication (diagnostics, completions, symbols,
references, rename, hover, go-to-definition).

**DAP** — Debug Adapter Protocol: the protocol for editor–debugger
communication (launch, attach, breakpoints, variables, call stack, evaluate,
stepping).

**BIM** — Building Information Modelling: the process and data model for
creating and managing digital representations of physical buildings.

**IFC** — Industry Foundation Classes: the open ISO standard for BIM data
interchange (IFC2x3, IFC4, IFC4.1, IFC4.3).

**DXF** — Drawing Exchange Format: the AutoCAD-originated format for 2D CAD
data interchange.

**DOCX** — The Office Open XML document format.

**ODT** — The OpenDocument Text format.

**FHIR** — HL7 Fast Healthcare Interoperability Resources: the standard for
exchanging healthcare information electronically.

**DICOM** — Digital Imaging and Communications in Medicine: the standard for
medical imaging data.

**Uganda PHI gate** — The documented multi-part release gate covering Uganda's
Data Protection and Privacy Act, MoH health data guidelines, EMR implementation
standards, HIE interoperability requirements, NDHPA medical device
classification, security controls, clinical safety validation, and facility
operational readiness, all of which must be satisfied before HI may store or
display real identifiable patient records.

**Capability inventory** — The complete list of professional features and
workflows that HI must implement for a given environment, derived from study
of the reference projects and from the professional requirements of that
domain. The 83 original acceptance criteria are a floor, not a ceiling, on
this inventory. The exhaustive per-capability inventory is maintained in
`FEATURE_INVENTORY.md`.

**Formula engine** — HI's original spreadsheet formula evaluation engine,
implementing the full arithmetic, text, date, logical, lookup, statistical,
and financial function set. Not delegated to LibreOffice, ONLYOFFICE, or any
upstream application.

**CSL** — Citation Style Language: an XML-based language for describing
citation and bibliography formatting rules. HI implements a CSL 1.0.2
processor for rendering references in any CSL-defined style.

**Global Tool Registry** — The HI-owned catalog of all tools and capabilities
available across all environments. Used by the command palette, contextual
toolbars, and cross-environment workflows to surface relevant actions wherever
they are useful, regardless of which environment originally owns a capability.
Every shared capability (PDF viewer, file history, format conversion, search,
annotation, citation insert, diagram editor, 3D viewer, etc.) is registered
here and accessible from any environment where it is contextually appropriate.

**HI Diagram Engine** — HI's original diagram authoring and rendering engine.
It owns the shape model, connector routing, layers, pages, and the `.hidiagram`
format. No upstream diagram application, web frontend, or embed protocol is
used as HI's editing surface.

---

## Requirements

---

### Requirement 1: One Unified Product — Not Seven Separate Applications

**User Story:** As a professional user working across disciplines, I want HI
to operate as one integrated desktop product — so I can move between research,
documents, diagrams, code, and clinical workflows without ever feeling like
I am leaving one application and entering another.

#### Acceptance Criteria

1.1 THE HI application SHALL present all seven environments within a single
application window under a single product identity, with no environment
launched as a separate process, separate window, or separate application.

1.2 THE HI application SHALL maintain one continuous application session
across environment switches, preserving open documents, unsaved state,
active project context, and undo history in each environment until the
user explicitly closes them.

1.3 THE HI application SHALL expose a Global Tool Registry that catalogs every
tool and capability available across all environments, and SHALL make any
capability available from any environment's command palette when the active
file type, selection, or project context makes that capability relevant,
regardless of which environment originally owns it.

1.4 THE HI application SHALL allow a user to open a file from any environment
in the most capable viewer or editor available across the whole system, with
HI determining the best match from the Global Tool Registry based on file
format and content type.

1.5 THE HI application SHALL support cross-environment project context, where
a named HI project spans multiple environments, linking a code repository,
its related documents, design assets, research references, and architecture
drawings under one project identifier navigable from the Home overview and
the command palette.

1.6 THE HI application SHALL surface shared capabilities — including PDF
reading, file search, version history, format conversion, and annotation — as
platform-level services accessible from every environment that handles a
relevant file type, rather than restricting them to the environment in which
the capability was first implemented.

1.7 THE HI application SHALL apply one consistent set of keyboard shortcuts,
interaction conventions, status language, and visual hierarchy rules across
all seven environments so that skill learned in one environment transfers
directly to another.

---

### Requirement 2: Complete Professional Functionality

**User Story:** As a professional user in each domain, I want HI to provide the
full depth of functionality I would expect from the leading dedicated
applications in that domain — so I do not need to maintain separate professional
tool installations for ordinary professional work.

#### Acceptance Criteria

2.1 THE HI application SHALL implement, for each environment, the complete
capability inventory derived from study of the reference projects for that
environment, covering every major workflow, file format, editing surface,
processing operation, and professional tool listed in the inventory for that
environment.

2.2 THE HI application SHALL NOT substitute a simplified version, a
read-only viewer, a preview pane, a basic editor, or a launch button for a
capability that the reference projects deliver as an interactive authoring
or editing workflow.

2.3 THE HI application SHALL document the declared capability inventory for
each environment before implementation, and SHALL maintain a capability status
matrix that records whether each declared capability is fully implemented,
partially implemented, or planned, with no capability marked complete unless it
passes a full create/edit/save/close/reopen/export workflow test on Windows.

2.4 THE HI application SHALL implement the Office capability inventory covering
at minimum: advanced document formatting with styles, sections, and pagination;
tables with formulas and cell merging; track changes and comments; mail merge;
spreadsheet formulas across the full arithmetic, statistical, financial, text,
date, lookup, and logical function sets; charts and pivot tables; presentation
slide master editing, animations, and transitions; full PDF annotation and
form filling; diagram types including flowcharts, mind maps, network diagrams,
entity-relationship diagrams, UML, BPMN, and Gantt charts; and database table,
query, form, and report authoring.

2.5 THE HI application SHALL implement the Code capability inventory covering
at minimum: multi-language syntax highlighting and LSP-backed intelligence for
the declared supported languages; structured project, solution, and workspace
models; source control including branch, merge, rebase, stash, tag, and remote
operations; integrated debugging with conditional breakpoints, watches, and
memory inspection; test runner integration with per-test result navigation;
build and task configuration with output streaming; a multi-session terminal
with environment variable management; and a code search capability covering
the full project file tree.

2.6 THE HI application SHALL implement the Design capability inventory covering
at minimum: raster editing with layers, masks, adjustment layers, non-destructive
filters, blend modes, selections, paths, and channel operations; digital
painting with pressure-sensitive brush simulation, brush engine customization,
color management, timeline, and animation frames; vector editing with Bezier
paths, boolean operations, gradients, patterns, symbols, text on path, and
multi-artboard layout; page layout with master pages, text flow across frames,
color profiles, bleed, marks, preflight, and print-ready PDF export; interface
design with components, constraints, design tokens, prototype flows, and
inspect/handoff; and 3D modelling with solid primitives, boolean operations,
subdivision, materials, lighting, and render-to-image.

2.7 THE HI application SHALL implement the Architecture Drawing capability
inventory covering at minimum: 2D CAD drafting with layers, blocks, dimensions,
hatches, coordinate entry, object snaps, and DXF import/export (DWG is not
supported in this phase); IFC
model authoring with element creation, property assignment, classification,
spatial hierarchy, and model validation; parametric 3D modelling with feature
trees, constraint-based sketching, solid operations, sheet metal, assemblies,
and drawing generation; BIM coordination including clash detection, model
comparison, issue tracking, and quantity takeoff; computational design with
visual programming graphs, parameterized runs, and reproducible outputs; and
technical documentation with title blocks, drawing sheets, revision history,
and PDF/DXF publication.

2.8 THE HI application SHALL implement the Research capability inventory
covering at minimum: reference import from BibTeX, RIS, MARC, and manual
entry with field validation; DOI, ISBN, and URL metadata resolution; collection
management with hierarchical tags, smart collections, and saved searches;
full-text PDF indexing and search within the library; stable annotation anchors
surviving PDF version updates; citation styles covering CSL-defined formats
in addition to the four named styles; academic writing with inline citations,
citation autocomplete, and live bibliography generation; reproducible publishing
with figure references, cross-references, numbered equations, and multi-format
output; and literature review workflows including evidence tables and
citation-graph visualization.

2.9 THE HI application SHALL implement the Clinical capability inventory
(for the synthetic training environment) covering at minimum: patient
demographic entry and duplicate detection; encounter creation, editing,
and clinical note authoring with structured templates; medication list
management with interaction visibility; allergy and adverse reaction recording;
observation entry and trend visualization; order creation and status tracking;
laboratory result entry, abnormal flag display, and reference range comparison;
diagnostic imaging study link with opening of stored studies in the HI DICOM viewer; clinical document
templates and digital signature workflow for training; and discharge summary
and referral letter generation using synthetic data.

2.10 THE HI application SHALL implement the Shared Infrastructure capability
inventory covering at minimum: multi-user local account management with role
assignment and password policy; encrypted credential store; backup repository
management with scheduling, verification, and point-in-time restore; full
cross-environment search with data-classification filters; file provider
configuration supporting local volumes, optional Nextcloud, and optional
Syncthing; automation rule authoring with permission-scoped triggers and a
visual flow editor; service lifecycle management including start, stop, restart,
and log access; and diagnostics with exportable, redacted support bundles.

---

### Requirement 3: Original HI Implementation — No Upstream Code

**User Story:** As the product owner, I want HI to be a genuinely original
software product — so its capabilities, architecture, and legal standing are
independent of any specific upstream open-source project and can be maintained,
extended, and distributed on HI's own terms.

#### Acceptance Criteria

3.1 THE HI application SHALL implement all application logic — including every
user interface component, every backend service, every processing engine,
every data model, every business rule, and every file format adapter — as
original HI-owned code, with no portion copied, ported, translated, adapted,
or otherwise derived from the source code of the 35 reference projects.

3.2 THE HI application SHALL NOT embed, wrap, depend on, or invoke any
compiled binary, server process, library module, or executable from the 35
reference projects as a required runtime component.

3.3 THE HI application SHALL NOT present a third-party application's own UI,
menus, dialogs, or canvas as HI's own interface, and SHALL NOT provide
"Open in [App]" handoff actions for third-party professional applications.
All HI professional editing and authoring happens inside HI-owned surfaces.
Only general-purpose user-installed developer toolchains under 3.7 may be
invoked, and only for the user's own projects.

3.4 THE HI application SHALL NOT use any upstream application, executable, or
application engine to deliver professional capabilities that HI is specified
to implement independently. This prohibition covers: wrapping an application's
UI in a WebView; launching an application in headless mode to perform format
conversion or document processing that HI owns; embedding an application's
web frontend via postMessage or iframe as HI's editing surface. HI MUST NOT
use an external service's conversion, rendering, formatting, or content
engine to deliver a capability that HI is required to implement itself.
Optional service connectors are limited to external collaboration or
file/data exchange, and any third-party service UI opens in the system browser
and is labelled external.

3.5 THE HI application SHALL use only general-purpose libraries that are not
part of the 35 reference repositories, for contained non-domain operations
such as DEFLATE compression, cryptography, font metrics, or image codecs,
where each library is permissively licensed, independently audited, and
explicitly declared in the dependency manifest with repository URL, pinned
version, applicable license, and HI usage context. A library, module, or
package that is maintained by, published from, or derived from any of the 35
reference repositories is prohibited even when its license is permissive.

3.6 THE HI application SHALL implement file format read and write operations
for all declared supported formats through HI-owned adapter code, including
the PDF renderer, IFC STEP parser and writer, 3DM reader and writer, diagram
engine, and code editor component. Upstream applications or reference-project
libraries MUST NOT be used to render, parse, convert, or author a format.

3.7 THE HI application SHALL treat user-installed general-purpose toolchains
such as `dotnet` and `git`, language servers, and debug adapters as optional
user tools invoked only for the user's own projects. HI MUST remain fully
functional for its own editing and file workflows without them, and MUST NOT
bundle, copy, or require them as a runtime component of HI.

3.8 THE HI application SHALL record every third-party library and component
in THIRD_PARTY_NOTICES.md, updated before any distribution, with the complete
provenance, license, and usage context for each entry.

3.9 THE HI application SHALL NOT include AI assistants, LLM integrations,
generative model calls, AI-dependent workflows, AI coding tools, AI writing
tools, or AI-generated content production features in any environment surface,
settings panel, engine adapter, service connector, or background process.

---

### Requirement 4: Complete UI Reconstruction

**User Story:** As the product owner, I want HI's user interface to be
completely redesigned from visual references I provide — so the product has
a distinctive, professional identity and an exceptionally smooth user
experience that reflects the full ambition of the ecosystem.

#### Acceptance Criteria

4.1 THE HI application SHALL be designed from visual and interaction references
provided by the product owner, NOT carried forward from the current prototype's
color palette, layout structure, component shapes, or design conventions.

4.2 THE HI application SHALL implement an original Folio design language
defining typeface choices, type scale (minimum eight sizes), spacing tokens
(minimum twelve steps), color roles (background, surface, border, text
primary, text secondary, text tertiary, accent, success, warning, error,
info, and clinical-safe), elevation levels, focus ring styles, icon system,
and motion curves for transitions, loaders, and state changes.

4.3 THE HI application SHALL implement purpose-built professional toolbars for
each environment and each major editing surface within that environment, with
tool groups, separators, overflow menus, keyboard-shortcut labels, and
configurable visibility, designed to match the professional conventions of that
domain.

4.4 THE HI application SHALL implement contextual panels for every environment
where inspector-style interaction is standard professional practice, including
at minimum: object properties and transform inspector for Design and
Architecture Drawing; variable/watch/call-stack panel for Code debugging;
citation metadata panel for Research; patient summary panel for Clinical; and
format and style inspector for Office documents.

4.5 THE HI application SHALL implement fully customizable workspace layouts for
each environment, allowing the user to reposition, resize, pin, float, and hide
panels and toolbars, and to save and restore named layout presets per
environment.

4.6 THE HI application SHALL implement smooth, purposeful transitions between
environment switches, panel open/close operations, overlay appearances, and
state changes, with animations derived from the declared motion curve set and
respecting the user's reduced-motion preference.

4.7 THE HI application SHALL implement a coherent empty-state system where
every environment, every panel, and every list has a purpose-designed empty
state with an illustration or icon from the HI icon system, a contextual
explanation, and a clear primary action.

4.8 THE HI application SHALL implement a notification and activity system with
a persistent notification inbox, toast notifications for transient events,
inline progress indicators for long operations, and a background-task manager
showing active operations across all environments.

4.9 THE HI application SHALL implement a first-run experience that guides a
new user through account creation, theme selection, engine prerequisites, and
opening their first project in a chosen environment, without requiring
configuration to be complete before the application becomes usable.

4.10 THE HI application SHALL implement an application-level menu bar on
Windows providing access to all environment actions, file operations, settings,
and help through standard menu conventions in addition to the rail, toolbar,
and command-palette routes.

---

### Requirement 5: Folio Shell and Navigation

**User Story:** As a professional user, I want one coherent application shell
that lets me move between all seven environments instantly, discover commands
and files, and adjust appearance — so I am always oriented inside one product
and never feel like I am switching between separate applications.

#### Acceptance Criteria

5.1 THE HI application SHALL present a persistent vertical navigation rail
containing labeled buttons for the Home overview and each of the seven
environments, with the active environment visually distinguished from inactive
ones, and SHALL load the selected environment's surface in the main content
area without a full application reload.

5.2 WHEN the user presses Ctrl+K, THE HI application SHALL open the global
command palette overlay, which SHALL accept text input, filter results in real
time across commands, files, projects, settings, engine actions, and cross-
environment capabilities, and SHALL group results by category with keyboard
navigation between groups.

5.3 WHEN the user presses Escape while any overlay is open, THE HI application
SHALL close the overlay and return keyboard focus to the previously active
surface.

5.4 THE HI application SHALL provide four time-of-day themes (Morning,
Afternoon, Evening, Night), allow the user to select a fixed theme, configure
automatic time-based switching, and preview each theme before applying.

5.5 THE HI application SHALL display a topbar within each environment showing
the current environment name, project context, breadcrumb path to the active
document, primary actions for the current context, autosave state, engine
readiness summary, notifications badge, and command-palette shortcut, with
consistent positioning across all environments.

5.6 WHEN the application starts on a supported platform, THE HI application
SHALL complete the initial workspace surface render within five seconds on a
machine that meets the declared minimum hardware requirements, without
requiring a network connection. Engine and service readiness MUST be reported
asynchronously (checking/ready/missing) and MUST NOT block the initial render.

5.7 THE HI application SHALL support full keyboard navigation of the navigation
rail, overlay controls, settings panels, toolbars, contextual panels, and all
primary workspace actions, with visible focus indicators meeting WCAG 2.1 AA
contrast and size requirements.

5.8 IF the application encounters an unhandled error in one environment's
surface, THEN THE HI application SHALL display an actionable in-environment
error state with recovery options, without crashing the shell or losing
unsaved work in other environments.

5.9 THE HI application SHALL show a Home overview presenting recent files
across all environments, active cross-environment projects, engine readiness
summary, and quick-launch actions for each environment, as the default
view on first launch and after logout.

5.10 THE HI application SHALL implement a resizable navigation rail that can
be collapsed to icons only or expanded to show labels and project context,
persisting the user's preferred state per session.

---

### Requirement 6: Original Folio Design Language

**User Story:** As a user, I want HI to have a distinctive, professional, and
visually coherent identity — so it feels like a purposefully designed product
and not a collection of assembled tools.

#### Acceptance Criteria

6.1 THE HI application SHALL implement an original design language that defines
typeface choices and fallback stack, eight or more type scale steps, twelve or
more spacing tokens, the full set of color roles listed in Requirement 4.2,
elevation levels, focus ring styles, an original icon system of at minimum 200
icons, and motion curves, applied consistently across every environment and
overlay without deviation.

6.2 THE HI application SHALL apply a unique but harmonious accent color per
environment within the shared design language so users can orient themselves
quickly while the product identity remains cohesive.

6.3 WHERE a user has enabled a system-level reduced-motion preference, THE HI
application SHALL suppress or reduce non-essential transitions and animations
without affecting functional states or information.

6.4 THE HI application SHALL render all UI text using the declared type scale
at the user's configured font size, and SHALL reflow panel labels and truncate
long strings with accessible tooltips rather than clipping content silently.

6.5 THE HI application SHALL use consistent status language (saving, saved,
pending, conflict, error, offline, missing, ready, locked, restricted) and
status indicators across every environment, binding autosave state to confirmed
backend persistence rather than a timer.

6.6 THE HI application SHALL keep all upstream application branding out of
ordinary environment navigation; upstream project names MAY appear in engine
status, external-service settings, and open-source notices only.

6.7 THE HI application SHALL provide high-contrast mode that meets WCAG 2.1
AA for all text and interactive elements, and SHALL ensure all icon-only
controls have accessible name attributes for screen reader compatibility.

---

### Requirement 7: Shared File and Project Services

**User Story:** As a user, I want a single reliable file and project system
across all environments — so I can open, save, rename, transfer, recover, and
export any file from any environment without learning separate file-handling
behaviors for each one.

#### Acceptance Criteria

7.1 THE HI application SHALL implement a typed WorkspaceStore contract
providing list, read, write, import, export, transfer, history, and restore
operations for every environment, enforcing canonical path validation, atomic
writes, and explicit overwrite conflict semantics at the native Rust boundary.

7.2 WHEN a user saves a file and the write succeeds, THE HI application SHALL
update the autosave state indicator to "saved" only after the backend confirms
persistence; IF the write fails, THEN THE HI application SHALL show an
actionable error state and SHALL NOT overwrite the previous in-memory state.

7.3 THE HI application SHALL record a versioned history snapshot for each file
write, store a user-configurable number of snapshots per file, allow the user
to browse snapshots by timestamp and size, preview snapshot content before
restoring, and restore any snapshot to the working copy while preserving the
intermediate history.

7.4 WHEN the user requests a file transfer from one environment to another,
THE HI application SHALL copy the file through the WorkspaceStore, preserving
the original filename, file format, modification timestamp, file classification
tag, and project association metadata. The transfer SHALL be recorded in the
audit log with source environment, destination environment, actor, and
timestamp. The transferred file SHALL be subject to the destination
environment's access permissions from the moment it is written there. If the
destination environment's access policy would deny the transferring user read
access to the file after transfer, THE HI application SHALL warn the user and
require explicit confirmation before proceeding.

7.5 THE HI application SHALL support import of user-supplied files from the OS
file system through a native OS file dialog, validate MIME type and extension
against the target environment's declared supported formats, and report
unsupported formats with a clear message before writing.

7.6 THE HI application SHALL support export of any stored file to a user-chosen
OS file system location through a native OS file dialog, using the file's
declared format and preserving its full content without silent loss.

7.7 IF a file operation targets a path outside the declared environment storage
root, THEN THE HI application SHALL reject the operation and return a
structured error without accessing the out-of-bounds path.

7.8 THE HI application SHALL provide a cross-environment file search surface
accessible from the command palette, returning results filtered by the current
user's environment access, project membership, and data classification, with
environment label, project, path, and matching snippet for each result.

7.9 THE HI application SHALL support project templates for each environment,
allowing users to create new projects from a template with pre-populated
folder structure, starter files, and default settings.

7.10 THE HI application SHALL implement large-file handling for files exceeding
100 MB, streaming content rather than loading it fully into memory, and
displaying file size, estimated load time, and a progress indicator before
and during the operation.

7.11 THE HI application SHALL persist every authoritative mutation through the
durable write-ahead intent journal, staging, and outbox reconciliation defined
in `docs/PLATFORM_ARCHITECTURE_PLAN.md`, such that a crash or unexpected exit
between file persistence and metadata, history, or index updates cannot leave
untracked or unrecoverable data: every mutation is recorded as a fsynced
intent before any authoritative change is applied, file writes use an atomic
same-volume staged replacement whose rename and directory-entry durability is
not assumed, domain SQLite mutations commit
together with their correlated outbox row in one transaction, and startup
recovery rolls each recorded intent forward or aborts it before any write is
served, with unreferenced managed files quarantined and reported rather than
silently retained or deleted.

---

### Requirement 8: Shared Identity, Roles, and Session Management

**User Story:** As an operator installing HI on a shared workstation, I want
named user accounts, roles, and session locking — so different professionals
can use the same machine while keeping their work and access separate.

#### Acceptance Criteria

8.1 THE HI application SHALL provide local user account provisioning that
creates named profiles with assigned roles, enforces authentication at login,
and prevents access to another user's environment data without that user's
credentials. Each profile's structured domain data and private files MUST be
stored in a per-profile partition encrypted at rest (see
`docs/PLATFORM_ARCHITECTURE_PLAN.md`); OS file permissions alone are not
sufficient.

8.2 WHEN a configured session-lock timeout elapses without user activity,
THE HI application SHALL lock the session and require re-authentication
before displaying any environment data.

8.3 THE HI application SHALL enforce authorization for all environment actions
in the Rust/domain service layer and SHALL NOT rely solely on hidden UI
controls to restrict access.

8.4 THE HI application SHALL define at minimum these role capabilities:
general user (all non-clinical environments), clinical care provider (all
environments including clinical record access), clinical administrator (all
environments with user and facility management), privacy/audit officer (audit
log access and export), and technical administrator (engine and service
configuration), with role capabilities enforced at the backend boundary.

8.5 IF a user attempts an action that exceeds their role's capabilities, THEN
THE HI application SHALL deny the operation, return a structured error, and
record an authorization failure event in the audit log.

8.6 THE HI application SHALL record a structured audit event for every
sensitive action including file export, record creation or amendment, role
change, login, logout, session lock, and engine or service configuration
change, capturing actor, action, object reference, timestamp, and outcome
without including document content, credentials, or PHI in ordinary logs.

8.7 THE HI application SHALL store all credentials in the OS-protected secret
store (Windows Credential Manager) and SHALL NOT write credentials to plain
text files, the renderer's localStorage, URL parameters, or application logs.

---

### Requirement 9: Engine and Service Integration

**User Story:** As a user, I want HI to discover and use local tools and
optional services, tell me clearly what is available and what is missing, and
behave safely when a dependency is absent — so I am never surprised by silent
failures or fake integration states.

#### Acceptance Criteria

9.1 THE HI application SHALL implement a typed EngineAdapter contract providing
detect, capabilities, preflight, run, cancel, collectOutputs, and logs
operations for every declared engine, using controlled argument arrays,
explicit working directories, process timeouts, and cancellation before any
child process is launched.

9.2 WHEN an engine is not found or fails preflight, THE HI application SHALL
display the engine's status as missing or incompatible with an actionable
message describing the required runtime or installation, and SHALL NOT
execute the engine or report it as available.

9.3 THE HI application SHALL implement a typed ServiceAdapter contract providing
connect, health, capabilities, authorize, request, and disconnect operations,
storing endpoint and account references in the OS-protected secret store rather
than in renderer state or plain-text configuration files.

9.4 WHEN a service is offline or unreachable, THE HI application SHALL show the
service status as offline with the last successful check timestamp, and SHALL
continue to operate all local environment workflows that do not depend on
that service.

9.5 THE HI application SHALL cap child process standard output and standard
error at a declared byte limit per operation, report truncation to the user,
and cancel any process that exceeds its configured time limit.

9.6 WHEN the user cancels a running engine operation, THE HI application SHALL
terminate the child process within two seconds and return control of the
relevant UI surface to the user.

9.7 IF an engine produces output that references a file path, THEN THE HI
application SHALL validate that the path is within the declared output scope
before indexing or opening the file.

9.8 THE HI application SHALL display the Global Tool Registry as a browsable
panel within the Engines settings section, listing every registered capability,
the engine or service that provides it, its availability status, and the
environments from which it is accessible.

9.9 THE HI application SHALL NOT embed any third-party service interface in a
WebView, iframe, or other in-app editor surface. Where an optional service
connector is provided, any third-party service UI SHALL open in the system
browser and SHALL be clearly labelled as external. A service's conversion,
rendering, formatting, or content engine MUST NOT be used to deliver a
capability HI is required to implement itself.

---

### Requirement 10: Unified Tool Discovery and Cross-Environment Workflows

**User Story:** As a user working across disciplines, I want to discover and
use any capability available in HI from whatever environment I am currently
in — so the value of the integrated system is greater than the sum of its
seven environments.

#### Acceptance Criteria

10.1 THE HI application SHALL implement the Global Tool Registry as a runtime
catalog that maps capabilities to providing engines, environments, and file
types, and that is queried by the command palette to surface relevant tools
based on the current environment context, active file format, and selected
content.

10.2 THE HI application SHALL surface cross-environment actions in the command
palette that apply to the active file — for example, offering to open a PDF
from the Office environment in the Research PDF reader, or to open a CSV from
Office in a Code editor, or to link an Architecture Drawing model to a Research
document — without requiring the user to navigate to the target environment
first.

10.3 THE HI application SHALL support cross-environment project workflows where
a project opened in one environment exposes related files from other
environments in a project context panel, and allows the user to navigate
directly to those files in their native environment.

10.4 THE HI application SHALL make shared platform capabilities — PDF rendering,
full-text search, file history, format conversion, annotation, and color
palette extraction — available as services that any environment may invoke
through the platform API, so that a capability implemented once is not
siloed to a single environment.

10.5 THE HI application SHALL maintain a unified recent-files and recent-
projects list ordered by last access across all environments, displayed on
the Home overview and accessible from the command palette, with environment
label and project context for each entry.

10.6 THE HI application SHALL apply a consistent keyboard shortcut scheme
across all environments with global shortcuts active everywhere and
environment-specific shortcuts that do not conflict with global ones, with all
shortcuts editable in Settings and exported/imported as a shortcut profile.

10.7 THE HI application SHALL support drag-and-drop of files between
environments in the navigation rail, automatically invoking the
WorkspaceStore transfer operation and opening the file in the target
environment.

---

### Requirement 11: Comprehensive Settings and Customization

**User Story:** As a user, I want comprehensive, well-organized settings that
give me genuine control over how HI looks, behaves, stores my work, manages
engines, and handles data — so the application adapts precisely to my
professional context and machine.

#### Acceptance Criteria

11.1 THE HI application SHALL organize settings into the following top-level
sections, each with dedicated settings pages:

- **Appearance:** theme selection, automatic theme switching schedule, font
  family, font size, interface density (compact, comfortable, spacious), accent
  color overrides per environment, and custom CSS injection for power users.
- **Layout:** navigation rail width, default panel positions per environment,
  sidebar and inspector default states, toolbar visibility defaults, and saved
  layout presets.
- **Shortcuts:** full keyboard binding editor with search, conflict detection,
  reset to defaults, per-environment shortcut groups, and import/export of
  shortcut profiles.
- **Autosave and History:** autosave interval, autosave-on-blur toggle,
  history snapshot retention count, history storage size limit, and history
  purge confirmation.
- **File Handling:** default formats per environment, import/export directory
  defaults, format-warning thresholds, large-file streaming threshold,
  temporary file cleanup policy, and file association management.
- **Engines:** per-engine enable/disable, custom detection paths, version
  display, capability report, preflight status, timeout overrides, and output
  size limits.
- **Services:** per-service endpoint, authentication method, health check
  interval, capability display, connection log, and disconnect action.
- **Backup:** backup repository path, encryption toggle, schedule (manual,
  daily, weekly), retention policy, last backup status, verify-integrity
  action, and restore wizard.
- **Privacy and Security:** session lock timeout, password policy, audit log
  retention, support-bundle redaction rules, data classification display,
  and clinical data isolation confirmation.
- **Accessibility:** reduced motion, high contrast, zoom level, keyboard
  navigation enhancement, focus ring size, and screen reader compatibility
  mode.
- **Notifications:** per-category notification enable/disable, toast duration,
  sound effects toggle, and do-not-disturb schedule.
- **Advanced:** performance settings (render quality, animation frame budget,
  worker thread count), memory limit for large-file operations, debug logging
  toggle, and experimental feature flags.
- **About:** HI version, platform, build date, open-source notices viewer,
  support-bundle export, and update check.

11.2 WHEN the user modifies a shortcut that conflicts with an existing global
or environment shortcut, THE HI application SHALL display the conflict with
the name of the conflicting action, and SHALL require the user to either
override the existing binding or choose a different key combination before
saving.

11.3 THE HI application SHALL persist all settings changes immediately to a
local settings file and SHALL apply appearance and layout changes without
requiring a restart.

11.4 THE HI application SHALL provide a settings export and import function
that saves all non-credential settings to a portable JSON file and restores
them on another HI installation, listing applied and skipped settings with
reasons.

11.5 THE HI application SHALL provide per-environment settings overrides for
appearance, layout, and shortcut settings, so that a user can configure Code
with a compact layout and dark theme while keeping Office in a comfortable
layout and light theme simultaneously.

11.6 THE HI application SHALL apply settings changes to the active session
immediately without requiring any environment to be closed and reopened,
except for settings explicitly marked as requiring restart.

---

### Requirement 12: Professional Working Surfaces and Toolbars

**User Story:** As a professional user in any environment, I want purpose-built
toolbars, working canvases, and contextual panels that match the conventions of
my discipline — so the tool layout feels native to the work I am doing.

#### Acceptance Criteria

12.1 THE HI application SHALL implement for each environment a primary working
surface appropriate to the professional task: a paginated document canvas for
Office documents; a grid with formula bar for spreadsheets; a slide canvas with
navigator for presentations; a multi-tab code editor with gutters and minimap
for Code; a pixel canvas with layer stack for Design raster editing; a path
canvas with tool options for Design vector editing; a 3D viewport with model
tree for Architecture Drawing; an annotation-capable PDF reader with sidebar
for Research; and a patient-context clinical record surface for Clinical.

12.2 THE HI application SHALL implement floating, dockable, and collapsible
toolbars for each major editing mode, containing tool groups appropriate to
the domain: selection and transformation tools for Design and Architecture
Drawing; formatting tools for Office documents; code action tools for Code;
clinical documentation tools for Clinical.

12.3 THE HI application SHALL display tool options in a context-sensitive
options bar immediately below the topbar when a tool is active, showing
configurable parameters for the selected tool without requiring a separate
panel to be open.

12.4 THE HI application SHALL implement ruler, grid, and guide systems for
Office document layout, Design canvases, and Architecture Drawing, with
snap-to-grid, snap-to-guide, and smart alignment guides that appear
dynamically when dragging objects.

12.5 THE HI application SHALL implement a zoom and pan system in every visual
editing surface with keyboard shortcuts (Ctrl+scroll to zoom, Space+drag to
pan), a zoom level indicator with direct numeric entry, and fit-to-window and
fit-to-selection controls.

12.6 THE HI application SHALL implement a per-document undo and redo system
in every environment, using the command pattern so that every state mutation is
a named, reversible Command object. Each open document or project maintains its
own independent undo stack. The undo history panel SHALL show the action name
and affected object for each step and SHALL allow the user to step backward or
forward through the history of the current document. Switching environment does
not share or merge undo stacks between documents. The global keyboard shortcuts
(Ctrl+Z undo, Ctrl+Shift+Z redo) operate on the undo stack of the currently
focused document in the currently active environment.

12.7 THE HI application SHALL implement contextual right-click menus on all
interactive objects, surfaces, and panels, offering the most relevant actions
for the clicked target and the current tool, consistent with the professional
conventions of the environment.

---

### Requirement 13: Office Environment

**User Story:** As an office worker or administrator, I want to create, edit,
save, and export professional documents, spreadsheets, presentations, PDFs,
and diagrams within HI — so I can do serious productivity work without opening
a separate suite.

#### Acceptance Criteria

13.1 THE HI application SHALL provide a document editor implementing the
complete Office document capability inventory from Requirement 2.4, with named
paragraph and character styles, sections and page breaks, tables with cell
merging and in-cell formulas, images with text wrapping and caption, headers
and footers with field codes, comments and tracked changes, table of contents
generation, page numbering, and saving to and loading from DOCX and ODT. Loading ODT MUST parse the ODT package into the HI document model; ODT MUST NOT be treated as write-only.

13.2 THE HI application SHALL provide a spreadsheet editor implementing the
complete Office spreadsheet capability inventory from Requirement 2.4, with
the full declared function set, named ranges, conditional formatting, data
validation, sorting, filtering, freeze panes, charts with at minimum bar, line,
pie, scatter, and area types, and import/export of CSV, XLSX, and ODS.

13.3 THE HI application SHALL provide a presentation editor implementing the
complete Office presentation capability inventory from Requirement 2.4, with
slide master editing, layouts, text and image placeholders, shapes, animations,
slide transitions, speaker notes, presenter view, and export to PDF and PPTX.

13.4 THE HI application SHALL provide a PDF tool that combines the reader from
Requirement 2.4 with annotation capabilities including text highlights,
sticky notes, freehand drawing, shapes, stamps, and form field filling, with
all annotations stored in an HI-owned annotation layer separate from the PDF
binary and exportable as XFDF (ISO 19444-1) and PDF appearance streams.

13.5 THE HI application SHALL provide a diagram editor implementing the complete
Office diagram capability inventory from Requirement 2.4, with diagram type
selection, shape libraries, connectors with routing options, layers, group,
align and distribute, and import/export to SVG, PNG, and the declared native
format.

13.6 WHEN the user opens a DOCX or ODT file containing features the HI
document editor cannot faithfully represent, THE HI application SHALL list
the specific unsupported elements before the file is loaded, SHALL require
the user to confirm how those elements will be handled or preserved as a
documented `[LIMITATION]`, and SHALL NOT silently discard unsupported content
or open an external application.

13.7 THE HI application MAY support optional external connectors to an
ONLYOFFICE Docs service for external collaboration and to a Grist service for
external relational data exchange. A service connector MUST NOT embed or open
an ONLYOFFICE or Grist editor in a Folio WebView, tab, iframe, or other
in-app surface. Any third-party service UI opens in the system browser and is
clearly labelled as external. HI MUST NOT use an external service's
conversion API or engine to convert, render, or process documents for HI
capabilities. All core document, spreadsheet, diagram, and relational
operations MUST remain in HI's own implementation and available without any
service connection.

13.8 THE HI application SHALL provide a visual query builder for relational
data (OF-28) that builds filters and joins over typed tables.

---

### Requirement 14: Code Environment

**User Story:** As a software developer, I want a project-aware code
environment with an editor, terminal, build tasks, debugging, and version
control — so I can develop software professionally within HI.

#### Acceptance Criteria

14.1 THE HI application SHALL provide an HI-owned code editor implementing the
complete Code capability inventory from Requirement 2.5, with syntax
highlighting for the declared supported languages, multiple tabs, split-pane
views, dirty tracking, global find and replace with regex and multi-file
support, symbol navigation, breadcrumb path, and minimap. The editor component
MUST be original HI code; a reference-project editor library MUST NOT be used.

14.2 THE HI application SHALL provide a project explorer that opens a user-
chosen folder, displays a file tree with file operations, supports multi-root
projects, remembers recent projects, and shows file status indicators from
the active version control system.

14.3 THE HI application SHALL provide an integrated terminal implementing
the complete Code terminal capability inventory from Requirement 2.5, with
concurrent sessions, project-scoped working directories, environment variable
management, process creation, interaction, and termination.

14.4 THE HI application SHALL implement an LSP client that discovers configured
language server executables, starts them per project, and surfaces diagnostics,
completions, hover, go-to-definition, find-references, and rename-symbol in
the editor for each connected server, with a language server configuration
panel in Settings.

14.5 THE HI application SHALL implement a DAP client that launches or attaches
to a debugger for declared supported runtimes, providing breakpoints including
conditional and function breakpoints, variables pane, call stack, evaluate
expression, and step over/into/out/continue controls.

14.6 THE HI application SHALL provide a source control panel supporting Git
status display, file staging, commit with message, amend, branch create/switch/
delete, diff visualization showing line-level changes, merge conflict resolution
UI, stash, and local history viewing for any Git repository opened as a project.

14.7 THE HI application SHALL provide a task runner that reads project build
profiles for declared supported runtimes, executes build and test commands with
structured output streaming, navigates to diagnostic locations in the editor,
and shows test pass/fail results per test case.

14.8 WHERE the Gitea service is configured, THE HI application SHALL provide
a repository browser showing branches, commits, issues, and pull requests, with
authentication through the ServiceAdapter credential store.

14.9 THE HI application SHALL implement a memory inspection view in the
debugger (CD-8) for addresses and byte values reported by the debug adapter.

---

### Requirement 15: Design Environment

**User Story:** As a designer, I want to create raster images, digital
paintings, vector illustrations, page layouts, and 3D models within HI, and
hand off to professional creative tools when needed — so design work stays
connected to the HI project system.

#### Acceptance Criteria

15.1 THE HI application SHALL provide a raster image editor implementing the
complete Design raster capability inventory from Requirement 2.6, including
layers, masks, adjustment layers, non-destructive filters, blend modes,
selection tools (rectangular, elliptical, lasso, magic wand, quick select),
path-based selection, transforms, color adjustment (levels, curves, hue-
saturation, color balance), channel operations, and export to PNG, JPEG, TIFF,
and WebP.

15.2 THE HI application SHALL provide a digital painting surface implementing
the complete Design painting capability inventory from Requirement 2.6,
including pressure-sensitive brush simulation, a brush engine with size,
opacity, flow, hardness, blending, and texture parameters, color management
with swatches and palettes, layer groups, and an animation timeline with
onion skinning and frame export.

15.3 THE HI application SHALL provide a vector editor implementing the complete
Design vector capability inventory from Requirement 2.6, including Bezier path
creation and editing, boolean path operations, gradients, patterns, symbols,
text on path, multi-artboard layout, alignment and distribution, and SVG and
PDF export.

15.4 THE HI application SHALL provide a page layout editor implementing the
complete Design page layout capability inventory from Requirement 2.6,
including master pages, text flow across linked frames, paragraph and character
styles, image frames, color profiles, bleed and crop marks, preflight check,
and print-ready PDF export.

15.5 THE HI application SHALL implement the interface design canvas (DS-13)
and may additionally offer an optional external Penpot connector that opens a
Penpot file or project in the system browser, clearly labelled as external,
and exchanges SVG/PNG files through documented APIs. Penpot MUST NOT be
embedded in a Folio WebView, tab, iframe, or other in-app surface; HI MUST NOT
use Penpot's rendering or conversion engine to deliver any HI Design
capability; and Penpot MUST NOT be required for interface design.

15.6 THE HI application SHALL provide a project and shared asset library
browser (DS-19) that displays image, SVG, 3D model, and font files with
previews, metadata, dimensions, color profile, file size, version history,
and linked asset references, with import, export, rename, and deletion through
the WorkspaceStore.

15.7 THE HI application SHALL implement an original 3D solid modelling
surface (DS-15) with an HI-owned declarative modelling language, subdivision
surface support, CSG boolean engine, lighting controls, headless rasteriser
for PNG previews, blueprint SVG generator, and mesh export to GLB, OBJ, STL,
3MF, and PLY formats. No upstream 3D application or reference-project engine
is used to deliver this capability. HI provides no external 3D application or
CLI handoff; DS-18 is withdrawn and defines no product feature or interface.

15.8 THE HI application SHALL NOT provide external application handoff
actions for Design work, including "Open in GIMP", "Open in Krita",
"Open in Inkscape", or "Open in Scribus". All raster, painting, vector,
page-layout, and interface-design editing MUST happen inside HI-owned
surfaces. DS-17 and DS-18 are withdrawn and define no product feature or
interface.

---

### Requirement 16: Architecture Drawing Environment

**User Story:** As an architect or engineer, I want to draft 2D drawings,
review and author BIM models, work with parametric 3D files, and perform
coordination and documentation tasks within HI — so technical design work is
part of the same project system as documents, code, and research.

#### Acceptance Criteria

16.1 THE HI application SHALL provide a 2D CAD drafting surface implementing
the complete Architecture Drawing 2D capability inventory from Requirement 2.7,
including an HI-owned drawing kernel with layers, line types, hatches,
dimensions, text, blocks, coordinate entry, object snaps, polar and ortho
tracking, and DXF import/export.

16.2 THE HI application SHALL provide an IFC model viewer and authoring
environment implementing the complete Architecture Drawing BIM/IFC capability
inventory from Requirement 2.7, using an HI-owned ISO 10303-21 STEP parser and
writer for all IFC data. All hierarchy traversal, property handling, display
logic, element creation, spatial hierarchy management, validation, and IFC
export MUST be HI-owned. Reference-project IFC libraries and applications MUST
NOT be used.

16.3 THE HI application SHALL provide a 3DM file inspector and editor
implementing the complete Architecture Drawing 3DM capability inventory from
Requirement 2.7, using an HI-owned openNURBS-compatible 3DM binary reader and
writer, with all object editing, geometry transforms, and version writes owned
by HI. Reference-project 3DM libraries MUST NOT be used.

16.4 THE HI application SHALL provide a quantity takeoff module that reads an
IFC model and derives element counts and estimated quantities by category,
presenting results in a structured table with source file and revision linkage
and export to CSV.

16.5 THE HI application SHALL provide a DXF viewer that parses DXF files using
an HI-owned group-code reader, displaying layers, entity types, entity counts,
units, and coordinate extents.

16.6 THE HI application SHALL NOT provide "Open in LibreCAD" or "Open in
FreeCAD" handoff actions. All 2D drafting, 3DM editing, BIM/IFC authoring,
parametric modelling, and 3D viewing MUST happen inside HI-owned surfaces.
AR-13 is withdrawn and defines no product feature or interface.

16.7 THE HI application SHALL implement an HI-owned visual programming
surface (AR-12): a node-graph canvas with typed input/output ports, a node
library covering math, list, conditional, HTTP, file, and geometry-primitive
nodes, deterministic graph evaluation in topological order, per-node output
previews, error display on the failing node, and graphs persisted as HI-owned
`.higraph` JSON. `.dyn` files are supported only through a best-effort
read-only import that maps basic nodes to HI equivalents and reports
unmapped nodes; they are never executed by an upstream runtime.

16.8 THE HI application SHALL implement BIM coordination (AR-14) with
clash detection between model elements, model version comparison, and an
issue tracker linked to element global IDs and model revisions.

16.9 THE HI application SHALL implement parametric 3D modelling (AR-15) with
feature trees, constraint-based sketches, solid operations, sheet metal,
assemblies, and drawing generation. It MUST be HI-owned and MUST NOT invoke a
reference-project CAD application or engine.

16.10 THE HI application SHALL implement technical documentation (AR-16) with
title blocks, drawing sheets, revision history, and PDF/DXF publication linked
to drawing revisions.

---

### Requirement 17: Research Environment

**User Story:** As a researcher, I want to manage bibliographic references,
read and annotate PDFs, write with citations, and produce publishable outputs
— so the entire research workflow from source to publication stays in one place.

#### Acceptance Criteria

17.1 THE HI application SHALL provide a reference library implementing the
complete Research capability inventory from Requirement 2.8, including import
from BibTeX, RIS, MARC, DOI, ISBN, and URL; full metadata editing; duplicate
detection; collection management with hierarchical tags and smart collections;
attachment management with version control; and export to BibTeX, RIS, and CSL
JSON.

17.2 THE HI application SHALL provide a PDF reader with page navigation, zoom,
text search and highlighting, text selection, full text layer rendering,
bookmarks, annotations, and page-label display.

17.3 THE HI application SHALL provide a stable annotation system that records
highlight and note anchors at page number and character offset, persists them
across PDF version updates where possible, allows tagging and filtering, and
stores all annotations in an HI-owned local repository with export to XFDF and
JSON annotation formats and flattening to a PDF copy.

17.4 THE HI application SHALL support citation insertion into HI research
documents with autocomplete from the library, formatting in APA, Vancouver,
Chicago, and CSL-defined styles, and live bibliography generation.

17.5 THE HI application SHALL render research documents to HTML, PDF, and
Word output using HI's own document rendering pipeline (RS-8) — Markdown
parsing to an intermediate document model, citation resolution against the
HI reference library, math typesetting, and an HI-owned paged layout engine
for PDF — with render diagnostics and error location links to source lines.
No upstream rendering CLI is used.

17.6 THE HI application SHALL provide evidence tables, reading queues, and
citation-graph visualization as part of the literature review workflow from
Requirement 2.8.

17.7 THE HI application SHALL NOT provide "Open in Zotero" or "Open in
JabRef" handoff actions. All reference management, PDF reading, annotation,
citation formatting, writing, and publishing MUST happen inside HI-owned
surfaces. RS-12 is withdrawn and defines no product feature or interface.

---

### Requirement 18: Clinical Environment

**User Story:** As a clinical trainee or educator, I want to practise with
realistic synthetic patient data — so I can learn clinical record workflows
safely without risk to real patient information.

#### Acceptance Criteria

18.1 THE HI application SHALL present a persistent, visually prominent label
identifying the Clinical environment as a synthetic training environment on
every clinical screen, and SHALL prevent any user action that removes or
dismisses this label during a session.

18.2 THE HI application SHALL generate synthetic patients using HI's own
clinical population simulation engine (CL-1) — a probabilistic state-machine
generator with age/sex-stratified epidemiological prevalence tables — producing
a user-specified count of patients with an optional random seed, storing HI-owned
CSV tables in a designated synthetic partition, and presenting them in the
patient list. No upstream generator executable is used.

18.3 THE HI application SHALL implement the complete clinical training
capability inventory from Requirement 2.9, providing patient demographics,
encounter creation and editing, clinical notes with structured templates,
medication list, allergy recording, observation trending, order management,
laboratory result display with abnormal flags, imaging study link, and
discharge and referral document generation using synthetic data only.

18.4 THE HI application SHALL allow the user to create and save clinical notes
against a synthetic encounter, capturing note text, author identity, and
timestamp in a local notes repository with an audit trail.

18.5 THE HI application SHALL write an audit event for every clinical action
including patient selection, encounter view, note creation, cohort generation,
and data export, to an append-only audit log that ordinary users cannot modify.

18.6 THE HI application's synthetic generator SHALL be available natively in
every installation, since it is HI-owned code rather than an external
dependency; `[LIMITATION]` rare-condition modules and complex multi-morbidity
trajectories are deferred to a later sprint, and cohort size is capped per run
to bound generation time and memory.

18.7 THE HI application SHALL provide a mechanism to reset the synthetic
training environment, requiring explicit user confirmation, and SHALL
permanently label any retained data as synthetic after the reset.

18.8 WHILE the Uganda PHI gate has not been passed, THE HI application SHALL
prevent creation of real-patient profiles, disable any import path that
could receive identifiable patient data, and display a clear advisory on
every clinical screen where real data would eventually appear.

18.9 THE HI application SHALL show medication interaction checks from an
HI-owned local interaction rules dataset (CL-13), with severity and source
provenance, without sending clinical data to any external service.

18.10 THE HI application SHALL provide an HI-owned DICOM image viewer (CL-14)
for local `.dcm` files, supporting image decode/render, window/level, series
selection, and tag display. Imaging study links (CL-10) remain metadata and
optional external-service links.

---

### Requirement 19: Shared Infrastructure Environment

**User Story:** As a system operator or power user, I want to manage local
services, configure backup and sync, control user accounts, and inspect
system health — so the HI installation is reliable, recoverable, and
maintainable.

#### Acceptance Criteria

19.1 THE HI application SHALL provide a service registry implementing the
complete Shared Infrastructure service management capability inventory from
Requirement 2.10, with real HTTP health probes, capability display, endpoint
and credential management, and status history.

19.2 THE HI application SHALL provide a backup management surface implementing
the complete Shared Infrastructure backup capability inventory from
Requirement 2.10, with an HI-owned encrypted, deduplicating repository (local
path), scheduling, verification, and a restore wizard with pre-restore safety
snapshot.

19.3 THE HI application SHALL provide an account management surface for
creating, editing, deactivating, and deleting local user accounts and assigning
roles, accessible only to users with the technical administrator role.

19.4 THE HI application SHALL provide a cross-environment search index
implementing the complete Shared Infrastructure search capability from
Requirement 2.10, with per-environment data classification filters, full-text
content indexing, and redacted clinical data handling.

19.5 WHERE Syncthing is installed and configured, THE HI application SHALL
provide a sync management surface showing folder sync status, device
connectivity, conflict items, and pause/resume controls, with explicit
confirmation that clinical data directories are excluded from sync by default.

19.6 THE HI application SHALL provide an HI-owned automation rule engine and
visual flow editor (SI-8, reusing the AR-12 graph engine) with
permission-scoped triggers, conditions, actions, dry-run, run history, and
safe disable controls. A user-installed Node-RED service may be connected only
as an optional external connector; it is not the HI automation engine.

19.7 THE HI application SHALL provide a diagnostics panel reporting HI version,
OS version, runtime versions, engine preflight results, service health, and
non-sensitive error codes in a format suitable for redacted support export.

19.8 THE HI application SHALL provide service lifecycle management (SI-11)
for HI-owned local services with start, stop, restart, status, and log access,
with permission checks and audit events.

19.9 THE HI application SHALL configure file providers (SI-12) for local
volumes and optional Nextcloud or Syncthing connections as additional
WorkspaceStore providers, with conflict handling and explicit clinical data
exclusion.

---

### Requirement 20: Cross-Environment Integration and Shared Workflows

**User Story:** As a user working across disciplines, I want files, assets,
and project context to move naturally between environments, and I want shared
workflows that benefit from having everything in one system — so the integrated
ecosystem delivers genuine value beyond what seven separate applications would.

#### Acceptance Criteria

20.1 THE HI application SHALL allow any file in one environment's
WorkspaceStore to be transferred to another through a single user action,
preserving filename, format, and provenance, and opening the file in the
destination environment.

20.2 THE HI application SHALL support cross-environment document workflows
including at minimum: inserting a Research PDF or citation into an Office
document; embedding a Design asset in an Office presentation; linking an
Architecture Drawing model to a Research document; and opening a Code project
README in the Office document viewer.

20.3 THE HI application SHALL surface relevant actions in the command palette
regardless of the current environment, filtered by the active file type, so
that a user does not need to know which environment owns a capability to find
it.

20.4 THE HI application SHALL implement shared asset libraries where Design
assets can be referenced and previewed from Office, Research, Architecture
Drawing, and Clinical environments without duplicating files, with the original
asset path and version visible from the referencing environment.

20.5 THE HI application SHALL provide a cross-environment project view that
aggregates all files, notes, tasks, and references belonging to a named project
across all environments, displayed on the Home overview and accessible from
the command palette.

20.6 THE HI application SHALL support format conversion as a platform service
accessible from any environment — for example, converting a Research PDF to a
text document in Office, or converting a Design SVG to a PNG for use in a
presentation — with the converted file added to the target environment's
WorkspaceStore.

20.7 (Consolidated into Requirement 12.6 and Requirement 37.2.) The undo/redo
framework, shortcuts, per-document stacks, and history panel are defined once
in Requirement 12.6. This criterion adds no separate requirement.

---

### Requirement 21: Error Handling, Recovery, and Common States

**User Story:** As a user, I want HI to behave predictably when things go
wrong — with clear messages, actionable recovery steps, and no data loss
from errors I did not cause.

#### Acceptance Criteria

21.1 THE HI application SHALL implement the following common states in every
environment: empty/first-use with a single clear primary action; loading with
a cancellable progress indicator where the operation supports cancellation;
saved and unsaved with an indicator tied to backend confirmation; conflict
requiring user resolution; engine or service missing with an install path;
validation error beside the affected field or object; offline with local
operations still available; permission denied with the reason stated; and
no-results with a clear empty-state message distinct from loading.

21.2 WHEN a save, export, or engine operation fails, THE HI application SHALL
show the specific failure reason, preserve the user's current in-memory state,
and offer retry, save-to-alternative-location, or discard options without data
loss.

21.3 THE HI application SHALL request explicit user confirmation with a
description of the destination and data scope before any destructive action
(delete, overwrite, reset, transfer to external service, or permanent deletion
from history).

21.4 IF HI is closed while files have unsaved changes, THE HI application
SHALL present an unsaved-changes dialog listing the affected files, and SHALL
write an emergency snapshot of all unsaved content before allowing the
application to exit.

21.5 THE HI application SHALL surface the last-known good version of a file
through the history browser if the working copy is detected as corrupted or
unreadable on open.

21.6 THE HI application SHALL implement a crash recovery mechanism that
restores the previous session state, open documents, and unsaved snapshots
on the next application launch after an unexpected exit.

---

### Requirement 22: Scope, Complexity, and Installation Policy

**User Story:** As the product owner, I want HI to deliver complete
professional functionality without artificial constraints on installation size,
complexity, or capability depth — so the product is genuinely useful to
professionals rather than a simplified approximation.

#### Acceptance Criteria

22.1 THE HI application SHALL NOT reduce any declared capability to a
simplified alternative because of installation size, download time, or
memory footprint considerations; professional functionality takes precedence
over package minimalism.

22.2 THE HI application SHALL declare minimum hardware requirements that are
sufficient to run all seven environments at an acceptable level of
performance, and SHALL document these requirements in the installer and
in the application's About section.

22.3 THE HI application SHALL manage memory and processing resources through
explicit mechanisms (lazy loading of environments, streaming for large files,
worker thread management, engine process lifecycle control) rather than by
reducing capability or simplifying implementations.

22.4 THE HI application SHALL be installable as a single package on Windows
that includes all required HI binaries and core runtime dependencies, with
optional engine prerequisites documented and installable separately through
in-app guidance.

22.5 THE HI application SHALL support partial engine availability gracefully,
providing full access to all locally available capabilities while clearly
marking unavailable engines and their prerequisites, without degrading the
functionality of unaffected environments.

---

### Requirement 23: Clinical PHI Release Gate

**User Story:** As the product owner and as a future clinical operator in
Uganda, I want the Clinical environment's real-patient capability to be
completely blocked until every legal, regulatory, privacy, security, and
operational requirement is satisfied — so there is no risk of premature
deployment of a system handling identifiable patient data.

#### Acceptance Criteria

23.1 WHILE the Uganda PHI gate has not passed, THE HI application SHALL
enforce a technical block preventing the creation, import, storage, or display
of real identifiable patient data in any clinical data store, with the block
enforced at the Rust/domain boundary and not bypassable through the UI.

23.2 THE HI application SHALL record the Uganda PHI gate status as a
machine-readable flag in the application configuration that can only be set
by an authorized release-gate approval process, not by a user action within
the running application.

23.3 THE HI application SHALL be tested against each of the following Uganda
PHI gate requirements before the flag is set: documented intended use; legal
review of Uganda Data Protection and Privacy Act, MoH health data guidelines,
and NDHPA classification; threat model and independent security assessment;
verified encryption, access control, audit, and backup/recovery controls;
privacy notices and consent/rights workflows; clinical safety validation;
Uganda MoH interoperability profile compliance; and formal go/no-go sign-off
by qualified product, clinical, security, and legal owners.

23.4 THE HI application SHALL maintain a permanent technical separation
between the synthetic clinical training data store and any future real-patient
data store, with no data migration path from synthetic to real that does not
require explicit operator authorization and audit logging.

---

### Requirement 24: Platform, Build, and Packaging

**User Story:** As a user installing HI on Windows, I want a clean install,
update, and uninstall experience — so the product is deliverable and
maintainable across the declared supported platforms.

#### Acceptance Criteria

24.1 THE HI application SHALL be packaged as a signed Windows installer that
installs all required HI binaries and the HI application executable built with
Tauri, and verifies or installs the WebView2 runtime dependency, without
requiring internet access after the installer is downloaded. Tauri is compiled
into the application binary and is not a separate runtime dependency.

24.2 THE HI application SHALL provide an in-app update mechanism that checks
for and downloads updates, verifies installer signatures before applying, and
supports rollback to the previous installed version.

24.3 THE HI application SHALL pass the declared build verification suite on a
clean Windows machine, including TypeScript type checking, Rust cargo check,
cargo test, and cargo fmt, with zero errors and zero warnings treated as errors.

24.4 THE HI application SHALL store all user data, settings, and workspace
files under the declared OS app-data path (Windows: %APPDATA%\com.hi.workspace)
in per-profile partitions, and SHALL cleanly remove only application binaries
and resources on uninstall, preserving user data unless the user explicitly
opts to remove it. Encoding at rest, key management, backup scope, and recovery
MUST follow `docs/PLATFORM_ARCHITECTURE_PLAN.md`.

24.5 WHERE the application launches on a clean machine without optional engine
prerequisites, THE HI application SHALL start fully, display engine readiness
as partially unavailable, and provide per-engine install guidance, without
crashing or requiring any engine to be present for startup to succeed.

24.6 THE HI application SHALL provide an in-app engine prerequisite installer
that presents the required install steps for each missing optional engine,
links to official download pages, and verifies successful installation by
running the engine's preflight check.

---

### Requirement 25: Exhaustive Feature Inventory Compliance

**User Story:** As the product owner, I want every professional capability
listed in the feature inventory to be traceable to its implementation — so
nothing important from the reference software disappears simply because it
is difficult to implement.

#### Acceptance Criteria

25.1 THE HI application SHALL maintain a capability status matrix, derived
from `FEATURE_INVENTORY.md`, recording for each of the inventory items
(OF-1 through OF-35, CD-1 through CD-15, DS-1 through DS-19, AR-1 through
AR-16, RS-1 through RS-12, CL-1 through CL-14, SI-1 through SI-12, IC-1
through IC-5, and GTR-01 through GTR-25) whether the capability is fully
implemented, partially implemented with documented gaps, or planned with a
sprint reference.

25.2 THE HI application SHALL NOT mark any inventory capability as fully
implemented unless it passes the acceptance test defined for that capability
in `FEATURE_INVENTORY.md` on the Windows desktop build.

25.3 IF a capability from `FEATURE_INVENTORY.md` is determined to be
infeasible within a development sprint, THEN THE HI application SHALL record
the specific technical or licensing reason in the capability status matrix, and
SHALL NOT silently drop the capability without a documented decision.

25.4 THE HI application SHALL make the capability status matrix accessible
to developers and testers from within the HI application's Settings → About
→ Capability Status view.

---

### Requirement 26: Office Environment — Complete Document Authoring

**User Story:** As an office professional, I want every major document
authoring capability — not just basic text entry — to be available in HI so
I can produce publication-quality documents without opening LibreOffice.

#### Acceptance Criteria

26.1 THE HI application SHALL implement all document capabilities from
inventory items OF-1 through OF-10, with each item passing its stated
acceptance test. OF-35 is withdrawn and defines no product feature,
interface, or roadmap work.

26.2 THE HI application SHALL implement mail merge (OF-6) allowing a user
to generate merged output from a CSV data source without requiring LibreOffice
or any external application.

26.3 THE HI application SHALL implement table of contents generation (OF-7)
that updates automatically when headings change, and SHALL generate a document
index from manually marked index entries.

26.4 THE HI application SHALL implement document templates (OF-9) covering at
minimum letter, report, resume, invoice, and blank templates pre-installed,
and allowing users to save any document as a custom template.

26.5 THE HI application SHALL implement comments and tracked changes (OF-5)
with a full accept/reject workflow, displaying author identity and timestamp
for each change, and exporting changes in DOCX compatible format.

26.6 THE HI application SHALL implement spelling, grammar, and autocorrect
support (OF-10) including spell-check with user-installable or built-in
dictionaries, autocorrect entries with user editing, and rule-based grammar
checking, as an original HI implementation with no external engine.

---

### Requirement 27: Office Environment — Complete Spreadsheet and Data Tools

**User Story:** As a data-focused office user, I want HI's spreadsheet to
support the full range of professional formulas, charts, pivot tables, and
data operations — not a simplified grid.

#### Acceptance Criteria

27.1 THE HI application SHALL implement all spreadsheet and data capabilities
from inventory items OF-11 through OF-17 and OF-27 through OF-29, with each
item passing its stated acceptance test.

27.2 THE HI application SHALL implement the complete formula language from
OF-11 as an original HI formula engine, covering at minimum 150 functions
across arithmetic, text, date/time, logical, lookup, statistical, financial,
and math categories.

27.3 THE HI application SHALL implement pivot tables (OF-16) supporting
grouping by any column, multiple aggregation functions, and row/column field
pivoting in a single drag-and-drop interface.

27.4 THE HI application SHALL implement the relational data tool (OF-27,
OF-28, OF-29) with typed columns, formula columns, reference columns, a query
builder, forms, and report/dashboard pages, persisted in a local SQLite
repository and exported to CSV and XLSX.

---

### Requirement 28: Office Environment — Presentation, PDF, Diagram, and Calendar Tools

**User Story:** As an office user, I want complete presentation authoring, full
PDF annotation, all major diagram types, and a calendar/task tool — all in
the Office environment.

#### Acceptance Criteria

28.1 THE HI application SHALL implement all presentation capabilities from
OF-18 through OF-21, with animations and presenter view fully functional.

28.2 THE HI application SHALL implement PDF annotation (OF-23) supporting
at minimum highlight, underline, sticky note, freehand ink, and shape
annotations, all stored in an HI-owned annotation layer and flattenable
to a PDF binary.

28.3 THE HI application SHALL implement PDF form filling (OF-24) for AcroForm
documents with text fields, checkboxes, radio buttons, and dropdowns.

28.4 THE HI application SHALL implement the diagram editor (OF-25, OF-26)
as an original HI-owned diagram engine with all major shape categories
(flowchart, UML, ER, BPMN, network, org chart, mind map, Gantt), HI-owned
connector routing, layers, pages, autosave to WorkspaceStore, and export
to SVG, PNG, and PDF. The `.hidiagram` JSON format is HI's own. Import of
`.drawio`/`.xml` files for migration is supported as a convenience feature.

28.5 THE HI application SHALL implement calendar and tasks (OF-30 and OF-31)
with iCalendar import/export, recurring event support, and task completion
tracking.

---

### Requirement 29: Code Environment — Complete IDE Capabilities

**User Story:** As a software developer, I want HI to provide a complete IDE
experience including LSP intelligence, debugging, test running, and Git
operations — not just an editor with a terminal.

#### Acceptance Criteria

29.1 THE HI application SHALL implement all Code capabilities from inventory
items CD-1 through CD-14, with each item passing its stated acceptance test.
CD-15 is withdrawn and defines no product feature, interface, or roadmap
work.

29.2 THE HI application SHALL implement the LSP client (CD-3) supporting at
minimum TypeScript/JavaScript, Python, C#, and Rust language servers, with
configuration in Settings and per-project server discovery.

29.3 THE HI application SHALL implement the DAP client (CD-8) supporting at
minimum Node.js and .NET debug adapters, with launch configuration stored in
the project's `.hi/launch.json` file.

29.4 THE HI application SHALL implement the test explorer (CD-10) parsing
xUnit (XML), NUnit, MSTest, Jest (JSON), and Cargo test output formats.

29.5 THE HI application SHALL implement the .NET SDK integration (CD-11)
including project scaffolding from template list, build/test with diagnostics
linked to source lines, and NuGet package browser.

29.6 THE HI application SHALL implement the REST HTTP client (CD-12) with
a saved request collection persisted in the WorkspaceStore and shareable
across projects.

29.7 THE HI application SHALL implement read-only notebook display (CD-13)
rendering notebook documents with their cell structure, Markdown cells, code
cells as formatted listings, and outputs, without executing any notebook
kernel.

29.8 THE HI application SHALL implement the optional Gitea connector (CD-14)
as an external service connector for repository, issue, and review exchange
through the documented REST API only, with any third-party service UI opened
in the system browser and labelled external, and no embedded editor or
service processing engine delivering an HI Code capability.

---

### Requirement 30: Design Environment — Complete Creative Capabilities

**User Story:** As a designer, I want HI to provide fully functional raster
editing, digital painting, vector illustration, page layout, and UI design
surfaces — so I can do professional creative work within the HI ecosystem.

#### Acceptance Criteria

30.1 THE HI application SHALL implement all Design capabilities from inventory
items DS-1 through DS-16 and DS-19, with each item passing its stated
acceptance test. DS-17 and DS-18 are withdrawn and define no product feature,
interface, or roadmap work.

30.2 THE HI application SHALL implement the raster image editor (DS-1 through
DS-6) as an original HI implementation with layers, blend modes, non-
destructive adjustment layers, and the full selection and filter sets from
the inventory.

30.3 THE HI application SHALL implement the digital painting surface (DS-7,
DS-8) with the brush engine parameter system and animation timeline from the
inventory.

30.4 THE HI application SHALL implement the vector editor (DS-9 through DS-11)
with Bezier path tools, all boolean operations, gradients, patterns, and SVG
export as an original HI implementation.

30.5 THE HI application SHALL implement the page layout editor (DS-12) with
master pages, linked text frames, and PDF/X-3 export capability.

30.6 THE HI application SHALL implement the interface design canvas (DS-13)
with components, variants, design tokens, flex/grid auto-layout, and prototype
interactions.

30.7 THE HI application SHALL implement 3D model viewing (AR-11) accessible
from the Design environment via the Global Tool Registry for reviewing GLB
outputs from the HI 3D solid modeller (DS-15).

---

### Requirement 31: Architecture Drawing Environment — Complete Technical Capabilities

**User Story:** As an architect or engineer, I want HI to provide fully
functional 2D CAD drafting, BIM model authoring, quantity takeoff, and
coordination tools — not just a file inspector.

#### Acceptance Criteria

31.1 THE HI application SHALL implement all Architecture Drawing capabilities
from inventory items AR-1 through AR-16, with each item passing its stated
acceptance test. AR-13 is withdrawn and defines no product feature, interface,
or roadmap work.

31.2 THE HI application SHALL implement the 2D CAD drafting kernel (AR-1
through AR-3) as an original HI implementation with the full drawing tools,
modify tools, layer system, blocks, and dimension styles from the inventory,
producing valid DXF output.

31.3 THE HI application SHALL implement IFC model authoring (AR-5) allowing
users to create a complete building model (project, site, building, storeys,
walls, slabs, columns, doors, windows, spaces) and export a valid IFC file.

31.4 THE HI application SHALL implement quantity takeoff (AR-7) for walls,
slabs, columns, and openings, with export to CSV and XLSX.

31.5 THE HI application SHALL implement IFC validation (AR-8) against IDS-lite
rules authored in the application, with per-rule pass/fail results.

31.6 THE HI application SHALL implement the 3D model viewer (AR-11) with
orbit, pan, zoom, wireframe/shaded toggle, and section plane for GLB, OBJ,
and STL files.

---

### Requirement 32: Research Environment — Complete Scholarly Workflow

**User Story:** As a researcher, I want HI to support the full scholarly
workflow from reference collection through annotation, writing, citation, and
publication — matching the professional depth represented by the Zotero, JabRef, and Quarto reference projects.

#### Acceptance Criteria

32.1 THE HI application SHALL implement all Research capabilities from
inventory items RS-1 through RS-11, with each item passing its stated
acceptance test. RS-12 is withdrawn and defines no product feature, interface,
or roadmap work.

32.2 THE HI application SHALL implement DOI, ISBN, and arXiv metadata
resolution (RS-1) for adding references by identifier, connecting to Crossref
and OpenLibrary APIs via the ServiceAdapter.

32.3 THE HI application SHALL implement the full annotation system (RS-5)
with text anchors at character offset, color-coded highlights, reply threads,
and stable anchor re-matching across PDF re-opens.

32.4 THE HI application SHALL implement the CSL citation processor (RS-7)
supporting at minimum APA 7th, Vancouver, Chicago author-date, Chicago
notes-bibliography, MLA, Harvard, and IEEE styles, plus any user-installed
CSL file.

32.5 THE HI application SHALL implement literature review tools (RS-9)
including evidence tables, reading queues, and a citation-graph visualization
rendered as an interactive force-directed graph.

32.6 THE HI application SHALL implement research data analysis (RS-10) with
descriptive statistics, correlation, and chart generation (histogram, scatter,
box plot) over CSV data loaded from the WorkspaceStore.

---

### Requirement 33: Clinical Environment — Complete Training Capability

**User Story:** As a clinical trainee or educator, I want the full depth of
a clinical record system — covering patient registration, encounters, notes,
medications, labs, imaging, and documentation — in the synthetic training
environment, so the training is realistic.

#### Acceptance Criteria

33.1 THE HI application SHALL implement all Clinical capabilities from
inventory items CL-1 through CL-14, with each item passing its stated
acceptance test.

33.2 THE HI application SHALL implement structured clinical note templates
(CL-7) for at minimum SOAP, DAP, and free-text formats, with note amendment
preserving the original signed note and recording the amendment with reason
and timestamp.

33.3 THE HI application SHALL implement the full chart module (CL-3 through
CL-6) covering encounters, diagnoses, medications, allergies, observations,
lab orders, lab results with abnormal flags, and immunizations.

33.4 THE HI application SHALL implement discharge summary and referral letter
generation (CL-8) from encounter and chart data, exported as labelled
synthetic training documents.

33.5 THE HI application SHALL implement FHIR R4 export of synthetic patient
data for integration testing, clearly labelling all exported bundles as
synthetic.

---

### Requirement 34: Shared Infrastructure — Complete Platform Services

**User Story:** As a system operator, I want HI's shared infrastructure to
provide fully functional identity management, search, backup, service
monitoring, and automation — not just health checks.

#### Acceptance Criteria

34.1 THE HI application SHALL implement all Shared Infrastructure capabilities
from inventory items SI-1 through SI-12, with each item passing its stated
acceptance test.

34.2 THE HI application SHALL implement the cross-environment search index
(SI-2) with SQLite FTS5 or equivalent full-text search, incremental
background indexing, and data-classification-aware result filtering.

34.3 THE HI application SHALL implement backup scheduling and repository
maintenance (SI-9) on top of the HI-owned backup engine from SI-3 — retention
policies (keep-last, keep-daily, keep-weekly, keep-monthly) with dry-run
preview, repository diff between snapshots, repository statistics, integrity
verification over stored chunks, and point-in-time restore with a
pre-restore safety snapshot, each passing its inventory acceptance test.

34.4 THE HI application SHALL implement the Nextcloud WebDAV provider (SI-5)
allowing files to be opened, saved, and listed from a configured Nextcloud
instance as a provider alongside local workspace storage.

34.5 THE HI application SHALL implement the HI-owned automation rule engine
and visual flow editor (SI-8) with at minimum file-create, file-save,
schedule, and manual triggers linked to actions (run engine operation, send
notification, transfer file, export report), with permission scope, dry-run,
and run history. The optional Node-RED connector, if configured, opens its
editor only in the system browser and is labelled external; it is not the HI
automation engine.

---

### Requirement 35: Global Tool Registry — Cross-Environment Access

**User Story:** As a user, I want every capability registered in the Global
Tool Registry to be genuinely accessible from every environment listed for
it in the inventory — so the value of integration is real and not just
claimed.

#### Acceptance Criteria

35.1 THE HI application SHALL implement all 25 Global Tool Registry entries
(GTR-01 through GTR-25) from `FEATURE_INVENTORY.md`, making each accessible
from the command palette in every environment listed in that entry's
"Registered in Environments" column.

35.2 THE HI application SHALL surface Global Tool Registry entries in the
command palette filtered by context — specifically, file-type-relevant
capabilities SHALL appear first when the active file or selection matches
the capability's declared trigger, and SHALL appear in a lower-priority
"More tools" group when no file context is active.

35.3 THE HI application SHALL make the PDF viewer (GTR-01) accessible from
every environment, so that any .pdf file opened from any environment's
WorkspaceStore opens in the shared HI PDF viewer without requiring a
navigation switch.

35.4 THE HI application SHALL make file history browsing (GTR-02) accessible
from every environment for any file open in that environment, using the same
history panel UI and keyboard shortcut regardless of environment.

35.5 THE HI application SHALL make the diagram editor (GTR-08) accessible
from Office, Research, Architecture Drawing, and Code environments via the
command palette and right-click context menu, without requiring the user to
navigate to the Office environment.

35.6 THE HI application SHALL make citation insertion (GTR-11) accessible
from the Office document editor via the command palette, connecting to the
Research reference library without requiring the user to switch to the
Research environment.

35.7 THE HI application SHALL make the shared asset library (GTR-12)
accessible from Office, Research, Architecture Drawing, and Clinical
environments, allowing assets stored in the Design environment to be
previewed and inserted without duplicating files.

35.8 THE HI application SHALL enforce that Global Tool Registry access does
NOT expose capabilities inappropriately — for example, clinical audit log
access (GTR-15) must remain restricted by role even when accessed from
Shared Infrastructure, and PHI search results must remain excluded from
general search (GTR-05) even when searched from Research.

---

### Requirement 36: Technical Limitations Register

**User Story:** As the product owner, I want all genuine technical limitations
explicitly declared — so I know the real boundaries of the product and they
are not silently omitted to make the specification look cleaner.

#### Acceptance Criteria

36.1 THE HI application SHALL maintain a technical limitations register as a
section of `FEATURE_INVENTORY.md`, using the `[LIMITATION]` tag on every
capability entry where a constraint exists.

36.2 THE HI application SHALL document the following known limitations at a
minimum: page number computation requires a layout pass and may differ from
third-party readers for complex layouts (OF-7); PDF/X conformance requires an
independent validator (DS-12); PPTX slide master import from existing files is
not supported (OF-18); `select subject` uses edge detection, not ML (DS-4);
GPU acceleration for filters is P2 (DS-6); full-screen TUI rendering and
animation frame accuracy have PTY and timing limits (CD-6, DS-8); language
servers and debug adapters are not bundled (CD-3, CD-8); `.dyn` files are
import-mapped only and never executed by an upstream runtime (AR-12); IFC4X3
is supported for read and authoring targets IFC4 only in this phase (AR-5,
AR-6); `ifcopenshell`, `rhino3dm`, and other reference-project libraries are
not used (REQ 3); OS-scheduler registration for backup schedules may require
administrator privilege — without it, schedules run only while HI is open
(SI-9); complex field expressions are stored as literal text (OF-8); XFA
forms display as static content (OF-24); `.abr` import supports basic tips
only (DS-7); multi-factor authentication (TOTP/WebAuthn) is deferred (SI-1); audit entries are
not cryptographically signed in this phase (CL-9); HI stores imaging links and
metadata and does not store DICOM files (CL-10); CSL macro coverage is partial
(RS-7); GPU preview acceleration is deferred (DS-15).

36.3 WHEN a limitation prevents a declared professional workflow from being
fully implemented, THE HI application SHALL present a clear in-application
explanation of the limitation with guidance on the available workaround or
the sprint in which full support is planned.

36.4 Documented `[LIMITATION]` entries in `FEATURE_INVENTORY.md` are the only
accepted exceptions to REQ 2.2 and REQ 22.1. No other capability may be reduced
for convenience, size, or schedule reasons.

---

### Requirement 37: Unified Application Coherence

**User Story:** As a user, I want HI to feel like one application internally —
not seven applications sharing a window — so the experience is consistent,
efficient, and seamless regardless of which environment I am in.

#### Acceptance Criteria

37.1 (Consolidated into Requirement 4.8 and inventory IC-1.) The unified
notification bus, inbox, and toasts are defined once in Requirement 4.8 and
IC-1. This criterion adds no separate requirement.

37.2 (Consolidated into Requirement 12.6 and inventory IC-2.) The per-document
undo/redo framework, command pattern, and Edit → History panel are defined once
in Requirement 12.6. This criterion adds no separate requirement.

37.3 (Consolidated into Requirement 10.7 and inventory IC-3.) Cross-environment
drag and drop is defined once in Requirement 10.7 and IC-3. This criterion adds
no separate requirement.

37.4 (Consolidated into Requirement 1.5, Requirement 20.5, and inventory
IC-4.) The unified project metadata schema is defined once in IC-4 and surfaced
in Requirements 1.5 and 20.5. This criterion adds no separate requirement.

37.5 THE HI application SHALL use the same HI-owned text and code editor
component in every environment that presents a text or code editing surface
(Code, Research Markdown writing, plain-text and configuration editing),
ensuring consistent keyboard shortcuts, find/replace behaviour, and editing
conventions. Purpose-built document, spreadsheet, presentation, CAD, and
clinical note editors are HI-owned surfaces conforming to the shared shortcut
and undo conventions; Monaco or any reference-project editor is prohibited.

37.6 THE HI application SHALL use the same HI-owned PDF viewer component in
every environment that opens PDF files, ensuring consistent navigation,
search, and annotation behaviour regardless of which environment the PDF was
opened from. Reference-project PDF libraries are prohibited.

37.7 THE HI application SHALL use the same HI-owned chart rendering engine in
every environment that presents data charts (Office spreadsheets, Research
data analysis, Clinical trend charts, Architecture Drawing quantity
dashboards), ensuring consistent visual appearance and export behaviour.

37.8 THE HI application SHALL apply the same session identity and role checks
to every command in every environment — there is no environment that bypasses
the identity layer, and no capability that is accessible without an
authenticated session.

---

### Requirement 38: Library and Dependency Governance

**User Story:** As the product owner, I want every third-party library
dependency explicitly declared with its license, so we know exactly what
we are distributing and what obligations apply.

#### Acceptance Criteria

38.1 THE HI application SHALL maintain a complete dependency manifest in
`THIRD_PARTY_NOTICES.md` listing every npm, Cargo, Python, and Java
dependency included in the shipped application, with: package name, version,
license, source URL, and HI usage context.

38.2 THE HI application SHALL pin and review the `xlsx` library version before
distribution. The selected version MUST have a confirmed Apache-2.0 license,
a published security review, and an entry in `THIRD_PARTY_NOTICES.md`.

38.3 THE HI application SHALL confirm that the `mammoth` library (BSD-2-Clause)
is used only for DOCX-to-text extraction and that the `docx` library (MIT) is
used only for DOCX serialisation — neither is used for any application logic
beyond its declared format I/O purpose.

38.4 THE HI application SHALL confirm that TextMate grammar files used with
the HI-owned editor for syntax highlighting are individually licensed under
MIT or Apache-2.0, are not sourced from a reference repository, and are listed
in `THIRD_PARTY_NOTICES.md`.

38.5 THE HI application SHALL NOT include the `xlsx` library's Pro/commercial
features — only the Apache-2.0 open-source build is used.

38.6 THE HI application SHALL document that `three.js` (MIT) is used for the
3D viewer scene graph and WebGL management, and that HI owns all rendering
logic, scene management, and viewer UI code built on top of it.

38.7 THE HI application SHALL audit every proposed dependency against the 35
reference repositories before adoption. A dependency whose source, package,
or maintained lineage belongs to a reference repository is prohibited, even if
its license is permissive. The audit result is recorded in
`docs/ORIGINALITY_DEPENDENCY_AUDIT.md`.

38.8 THE HI build SHALL fail when a declared dependency is absent from
`THIRD_PARTY_NOTICES.md`, when a prohibited reference-project dependency is
detected, or when a dependency uses a license not approved for the planned
distribution model.

---

### Requirement 39: Document Consolidation and Precedence

**User Story:** As a developer, I want one authoritative statement for each
overlapping requirement so two documents cannot diverge.

#### Acceptance Criteria

39.1 WHERE two criteria state the same behaviour, the consolidation map in
`docs/DOCUMENT_SCOPE_AND_OWNERSHIP.md` SHALL identify the single normative
criterion. The named primary criterion governs. Cross-reference criteria are
not independent requirements and MUST NOT be restated differently.

39.2 THE capability ID ranges in Requirement 25.1 SHALL match the current
inventory: OF-1..35, CD-1..15, DS-1..19, AR-1..16, RS-1..12, CL-1..14,
SI-1..12, IC-1..5, GTR-01..25.

39.3 `docs/PLATFORM_ARCHITECTURE_PLAN.md` is the authoritative system
architecture for persistence, per-user isolation, encryption, backup,
recovery, and cross-environment consistency. Every requirement that touches
storage or security MUST conform to it.

39.4 The implementation roadmap is `docs/SPRINT_ROADMAP.md`. It MUST be
derived from `FEATURE_INVENTORY.md` capability IDs and MUST NOT authorize
reuse of reference-project code, binaries, engines, or UI.

