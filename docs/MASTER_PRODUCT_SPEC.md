# Human Intelligence (HI) — Master Product Specification

**Repository:** `ernestkibz/HI`  
**Branch:** `feature/unified-workspaces`  
**Product:** Human Intelligence (HI) — Native Desktop Professional Ecosystem  
**Policy:** Independent clean-room engineering informed by functional references (see [`STRATEGY.md`](STRATEGY.md))  
**AI Scope:** **None in current phase** (architecturally extensible later; zero AI calls, buttons, or dependencies today)  
**Clinical Jurisdiction:** **Uganda** (synthetic-data-only until legal, PDPA/PDPO, MoH, regulatory, and security gates pass)

---

## 1. Product Vision & Principles

Human Intelligence (HI) is a single, native desktop software ecosystem uniting seven mature professional environments over one shared platform kernel.

1. **Genuinely Original Software:** Every HI user interface, backend service, data model, editing/processing engine, internal API, project format, and workflow is designed and implemented independently by HI. The ~35 repositories tracked in `ecosystem.json` / `docs/inventory/` serve **strictly as functional reference material** — never as source code to copy, translate, embed, wrap, or ship as hidden engines.
2. **Full Professional Depth:** HI is not a lightweight launcher, dashboard, or collection of demo tools. Each workspace must deliver authentic, deep desktop-class capabilities suitable for demanding daily work, even when individual subsystems are complex or resource-intensive.
3. **Cohesive Advantage Over Separate Apps:** The ecosystem must deliver tangible value that standalone reference applications cannot match separately:
   - Unified project container (`.hi-proj`) linking documents, code, designs, CAD/BIM models, references, datasets, synthetic clinical cases, and automation workflows.
   - Single cross-workspace full-text, symbol, metadata, and spatial/citation search index.
   - Shared undo/redo command journal, version snapshots, and encrypted incremental backups across every workspace.
   - Live cross-workspace links (e.g., Architecture BIM quantity takeoff → Office spreadsheet table → Research report table; Research bibliography → Office document citations; Code test/build logs → Office technical documentation; Design vector assets → Architecture sheet stamps & Office slides).
   - Consistent command palette, keyboard shortcut grammar, settings inheritance, and time-of-day/obsidian visual ergonomics.
4. **No Fake Features:** No placeholder buttons, mocked "connected" states, or misleading labels. Every exposed control maps to a real, tested HI implementation or is explicitly marked **Not Implemented** in the roadmap/matrix.
5. **No AI in Current Phase:** Zero LLM endpoints, AI assistants, agent controls, or AI-dependent workflows. Future AI extensibility is reserved strictly at the architecture boundary (proposal records, explicit context selection, offline-first).
6. **Ordinary Dependencies Only:** Standard, license-compatible third-party libraries (e.g., UI frameworks, parsers, cryptographic primitives, SQLite, codecs, rendering APIs) may be used with full attribution in [`../THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md). Complete reference applications, embedded upstream webapps, and wrapped upstream executables are prohibited.

---

## 2. Ecosystem Portfolio (7 Products)

| # | Product | Core Purpose | Specification |
| --- | --- | --- | --- |
| 01 | **HI Office** | Word processing, paginated layout, spreadsheets, presentations, relational tables, forms, PDF authoring/annotation, diagrams, whiteboards, mail/calendar/tasks, reporting | [`specs/01-office.md`](specs/01-office.md) |
| 02 | **HI Code** | Multi-language IDE, project/solution management, LSP/DAP debugging, terminal multiplexer, Git/review, testing/coverage, API/SQL clients, build/packaging, containers/remote | [`specs/02-code.md`](specs/02-code.md) |
| 03 | **HI Design** | Raster photo editing, digital painting, vector illustration, typography & page layout/prepress, UI/UX design tokens & prototyping, procedural & mesh 3D modelling/rendering | [`specs/03-design.md`](specs/03-design.md) |
| 04 | **HI Architecture Drawing** | 2D CAD drafting, parametric 3D CAD, BIM/IFC authoring & validation, quantities/BOQ, clash detection, visual computational graphs, technical sheets | [`specs/04-architecture-drawing.md`](specs/04-architecture-drawing.md) |
| 05 | **HI Research** | Reference/bibliography management, robust PDF annotation, literature discovery & systematic review, notebooks & statistical analysis, scholarly publishing | [`specs/05-research.md`](specs/05-research.md) |
| 06 | **HI Clinical** | Synthetic-data-only EMR, patient administration, clinical documentation, coded concept dictionary, laboratory/LIS, medical imaging/DICOM, FHIR/DHIS2 prep (**Uganda DPPA-ready**) | [`specs/06-clinical.md`](specs/06-clinical.md) |
| 07 | **HI Shared Infrastructure** | Unified storage, identity/RBAC, encrypted backup/restore, local P2P/cloud sync, workflow automation, search index, event bus, diagnostics, plugin host, settings & notifications | [`specs/07-shared-infrastructure.md`](specs/07-shared-infrastructure.md) |

---

## 3. Shared Ecosystem Capabilities (Cross-Cutting)

Every HI product inherits these platform services from Shared Infrastructure:

- **Workspace & Project Model:** Support both standalone files and structured `.hi-proj` project bundles referencing folders/assets across multiple workspaces with stable UUID asset IDs.
- **Native Document & History Engine:** Content-addressed local snapshots (`.hi/history/` or SQLite blob store), named milestones, visual diffs where applicable, crash-safe atomic writes, and auto-recovery journal.
- **Global Search & Indexing:** Background incremental SQLite FTS5 indexer covering file metadata, full text, symbols, citations, CAD/BIM properties, sheet headers, annotations, and synthetic clinical IDs (scoped by workspace privacy rules).
- **Command & Shortcut System:** Unified command registry with namespaced IDs (`office.doc.exportPdf`, `code.git.commit`), chorded keyboard shortcuts, conflict detection, user overrides, and global `Ctrl+K` / `Cmd+K` palette.
- **Settings Hierarchy:** Layered settings engine: `System Default` → `Machine Profile` → `User Global` → `Workspace` → `Project (.hi/settings.json)`, with live schema validation, search, reset-per-key, and export/import.
- **Background Jobs & Cancellation:** Asynchronous task manager with progress percentage, structured log streaming over IPC events, pause/cancel tokens, concurrency caps, and crash isolation.
- **Import / Export Pipeline:** Consistent format conversion framework with preview, validation diagnostics, lossiness warnings, and batch queues.
- **Accessibility & Internationalization:** Full keyboard navigation, ARIA/OS accessibility tree exposure, RTL/Unicode correctness (including Luganda, Swahili, and accented Latin/CJK scripts), high-contrast theme variants, and configurable scaling.
- **Notifications & Diagnostics:** Severity-tiered toast/notification center, non-blocking background error logs, exportable diagnostic bundles (scrubbed of sensitive data), and real status indicators.

---

## 4. Non-Functional Requirements

- **Performance & Scale:** Smooth 60 fps canvas/viewport interactions; streaming I/O for large files (multi-hundred-MB PDFs, multi-million-row sheets/datasets, large IFC/3DM/CAD models, 100k+ line code files); virtualized lists/grids; bounded memory caches with disk spillover (tile cache, columnar store).
- **Offline-First Reliability:** 100% of core authoring, editing, indexing, backup, and local computation works with zero network access. Remote services (WebDAV, OIDC, DOI fetchers, Git remotes, DICOM servers) degrade cleanly when offline.
- **Security & Privacy:** Strict CSP, zero arbitrary shell/binary spawning without explicit typed actions or user-confirmed terminal sessions, canonicalized path confinement, TLS verification for all HTTPS traffic, encrypted backups (AEAD), audit integrity (hash-chained logs for Clinical), and least-privilege plugin sandboxing.
- **Cross-Platform Target:** Native desktop application targeting Windows 11, Linux, and macOS (x64 & arm64), with CI verification on all target OSes.
- **Licensing Hygiene:** Clear separation of HI original code, permissive/compatible third-party libraries (with complete transitive notices), and reference-only repositories.

---

## 5. Current Phase A Audit Summary (Baseline)

The existing prototype on `feature/unified-workspaces` (`6b15807`) delivers a working Tauri 2 + React 18 shell with several reusable original HI helpers (`csv.ts` formula engine, `bibtex.ts`, `markdown.ts`, `Icon.tsx`, `stats.ts`, core token/history concepts). However, it **does not meet this specification** because:

1. It embeds/wraps reference applications (draw.io webapp, Synthea jar, Sculta CLI, IfcOpenShell/rhino3dm Python bridges, Quarto CLI, 9 desktop sidecars).
2. It lacks professional depth across nearly all 7 workspaces (e.g., no real CAD/vector/raster canvas, no slide UI, no XLSX/ODS UI, no debugger/LSP/test runner, no DICOM viewer, no lab workflow, no database/SQLite layer).
3. It has critical security defects (`csp: null`, arbitrary `run_command`/`launch_app`, Quarto shell injection, unverified paths, `ureq` missing TLS, unencrypted backups, XSS in `dangerouslySetInnerHTML`).
4. It ships dead code and zero automated tests.

Full baseline evidence is recorded in [`VERIFICATION_LOG.md`](VERIFICATION_LOG.md) and [`COMPLETION_MATRIX.md`](COMPLETION_MATRIX.md).

---

## 6. Document Map

- Strategy & Clean-Room Policy: [`STRATEGY.md`](STRATEGY.md)
- Master Spec: [`MASTER_PRODUCT_SPEC.md`](MASTER_PRODUCT_SPEC.md) (this file)
- Workspace Specs: [`specs/01-office.md`](specs/01-office.md) … [`specs/07-shared-infrastructure.md`](specs/07-shared-infrastructure.md)
- System & Data Architecture: [`ARCHITECTURE.md`](ARCHITECTURE.md), [`BACKEND_DATA_ARCHITECTURE.md`](BACKEND_DATA_ARCHITECTURE.md)
- UI/UX Design Language: [`UI_UX_SPEC.md`](UI_UX_SPEC.md)
- Roadmap & Milestones: [`ROADMAP.md`](ROADMAP.md)
- Completion Matrix & Verification: [`COMPLETION_MATRIX.md`](COMPLETION_MATRIX.md), [`VERIFICATION_LOG.md`](VERIFICATION_LOG.md)
- Reference Catalog (Reference Only): [`INTEGRATION_MATRIX.md`](INTEGRATION_MATRIX.md), [`inventory/`](inventory/README.md)
- Dependency & Notice Register: [`../THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)
- Handoff: [`../HANDOFF.md`](../HANDOFF.md)
