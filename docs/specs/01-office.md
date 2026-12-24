# 01 — HI Office Specification

**Product:** HI Office  
**Functional References (study only — do not copy, embed, or wrap):** LibreOffice (`LibreOffice/core`), ONLYOFFICE DocumentServer (`ONLYOFFICE/DocumentServer`), Grist (`gristlabs/grist-core`), Nextcloud (`nextcloud/server`), draw.io (`jgraph/drawio`).

---

## 1. Purpose & Product Standard

HI Office is a complete desktop productivity, data, diagramming, and publishing environment. It replaces ad-hoc combinations of word processors, spreadsheet tools, slide builders, lightweight databases, PDF editors, and diagramming apps with one tightly integrated suite sharing native styling, citation links, live data embeds, and version history.

---

## 2. Core Modules & Feature Requirements

### 2.1 Documents (Word Processing & Long-Form Publishing)
- **Original Document Model:** Structured semantic tree (sections, page styles, headers/footers, paragraphs, runs, styles, lists, tables, frames, footnotes/endnotes, bookmarks, cross-references, fields, comments, tracked revisions) stored natively in `.hidoc` (zipped JSON/CBOR + assets + revision delta log).
- **Rich Layout & Pagination:** Real page-layout engine with WYSIWYG paginated view, continuous draft view, margins, gutters, multi-column sections, page breaks, section breaks, orphan/widow control, running headers/footers (different first/odd/even), line numbering, and baseline/page grid.
- **Formatting & Typography:** Named paragraph/character/table/list styles with inheritance, font selection (OpenType ligatures, kerning, tracking, optical sizing), RTL/bidirectional & Unicode script support (incl. Luganda/Swahili/CJK), drop caps, borders/shading, tabs with leaders.
- **Tables & Floating Objects:** Create/insert/edit tables, merge/split cells, repeating header rows, cell borders/padding, nested formulas, captions, anchored/wrapped images, vector callouts, embedded HI Charts, live HI Sheet ranges, and live HI Research citations/bibliography.
- **Long-Form Features:** Auto-generated Table of Contents, List of Figures/Tables, alphabetical index, footnotes & endnotes, cross-references, master documents/chapters, templates (`.hidoc-tpl`), mail merge from HI Tables/Sheets/CSV.
- **Review & Collaboration Prep:** Inline threaded comments, tracked changes (insert/delete/format with author & timestamp, accept/reject single or all), side-by-side document comparison and merge, read-only/protection flags, spellcheck/hyphenation/autocorrect dictionaries.
- **Forms & Content Controls:** Structured text/date/dropdown/checkbox form fields with validation and tab navigation.
- **Interoperability:** Original adapters/parsers for `.docx`, `.odt`, `.rtf`, `.md`, `.html`, `.txt`, and high-fidelity export to PDF/A & tagged PDF, EPUB, DOCX, ODT, HTML, Markdown. Clear lossless/lossy diagnostics on import/export.

### 2.2 Spreadsheets (HI Sheets)
- **Columnar / Sparse Engine (Rust Core):** Supports 1M+ rows × 16k+ columns lazily with sparse block storage, dependency-graph incremental recalculation (no full-sheet recalc on single edit), iterative/cycle detection (`#CYCLE!`), multi-threaded evaluation, and typed cell values (number, decimal/currency, string, bool, date/datetime, error, array/spill).
- **Formula Language:** Complete Excel/ODF-compatible function library (math, stats, financial, date/time, text, lookup `INDEX/MATCH/XLOOKUP/VLOOKUP`, logical, dynamic arrays `FILTER/SORT/UNIQUE`, regex, engineering), structured table references, named ranges, 3D cross-sheet references.
- **Formatting & Presentation:** Number formats (currency incl. UGX/USD/EUR, percent, scientific, custom), conditional formatting (color scales, data bars, icon sets, formula rules), cell styles, merged cells, freeze panes, split views, row/column groups & outlines, print areas & page scaling.
- **Data Analysis & Visualization:** Auto-filter & multi-column sort, data validation dropdowns/rules, pivot tables (drag fields, aggregations, drill-down), goal seek/solver, what-if scenarios, sparklines, and original vector chart engine (bar, column, line, area, scatter, bubble, pie/donut, radar, box/histogram, combo, dual axis) exportable to SVG/PNG and embeddable live in Documents/Slides/Research.
- **Change Tracking & Protection:** Sheet/range locking, formula auditing (trace precedents/dependents, evaluate step-by-step), cell notes & comments.
- **Interoperability:** `.hisheet` native format plus full multi-sheet `.xlsx` (via maintained/clean library or original OOXML parser — replacing deprecated `xlsx@0.18.5`), `.ods`, `.csv`, `.tsv`, `.parquet` import/export.

### 2.3 Presentations (HI Slides)
- **Slide Engine:** Master slides & layout inheritance, reusable theme palettes & typography tokens (linked to Design tokens), guides/smart snapping, slide sorter & outline views, sections, hidden slides, speaker notes, custom shows.
- **Content & Media:** Text boxes, shapes, connectors, tables, embedded live HI Sheet charts, audio/video playback, code blocks, math equations (LaTeX/MathML), vector graphics from HI Design.
- **Motion & Delivery:** Transitions, object entrance/emphasis/exit animations with timeline order, presenter console (dual-screen notes, next slide, timer, laser/ink pointer), full-screen slideshow, handout/notes PDF print layouts.
- **Interoperability:** `.hislide` native format plus `.pptx` and `.odp` import/export, PDF/PNG slide exports.

### 2.4 Relational Data & Forms (HI Tables)
- **Typed Relational Database Engine (SQLite-backed):** User-friendly spreadsheet-like UI over real typed tables (text, int, float, decimal, bool, date/datetime, single/multi-select, relation/lookup, attachment, formula).
- **Views & Queries:** Grid view, card gallery, kanban board, calendar view, filtered/sorted/grouped saved views, visual query builder + raw SQL view, summary/aggregation tables, and dashboard report pages.
- **Calculated Columns & Expressions:** Safe sandboxed expression language for rollups, lookups, and conditional triggers (no arbitrary unsandboxed code execution by default).
- **Form Builder:** Build data-entry forms with conditional visibility, required/regex validation, file attachments, and offline submission queues.
- **Row-Level Rules (prep for sync/multi-user):** Configurable view/edit rule predicates per role.
- **Interoperability:** `.hitable` (SQLite bundle), CSV/XLSX/JSON/SQL dump import & export.

### 2.5 PDF Studio
- **Viewing & Navigation:** Fast tiled canvas renderer with continuous/single/two-page spreads, thumbnail rail, outline/bookmarks, embedded attachments, layers (OCG), presentation mode, password prompt, full-text regex search with match navigation, proper text selection (Unicode/RTL safe).
- **Annotation & Review:** Highlight, underline, strikeout, squiggly, sticky notes, free-text boxes, ink/freehand, shapes/arrows, stamps, threaded comment sidebar, annotation export (JSON & flattened PDF).
- **Authoring & Manipulation:** Merge, split, extract, reorder, rotate, crop pages; watermark/header/footer/Bates numbering; redaction (true content removal, not black overlay); fill & create basic AcroForms; flatten; compress/optimize; PDF/A verification; digital signature creation & verification (PKCS#7/CMS).

### 2.6 Diagrams & Whiteboards (Original Engine — Replacing draw.io Embed)
- **HI Canvas Engine (Native Vector Scene Graph):** Original infinite canvas with hardware-accelerated rendering, zoom/pan, rulers, grids, smart guides/alignment/distribution, layers, groups, locks, undo/redo command stack, and `.hidiag` JSON/binary format.
- **Shape Libraries & Connectors:** Original HI-drawn vector stencils (flowchart, UML 2.5, ER/database, BPMN 2.0, network/cloud, circuit/block, org chart, swimlanes/containers). Smart orthogonal/curved/straight/ER-crow's-foot connectors that auto-reroute and maintain port attachments.
- **Structured Text-to-Diagram:** Built-in original parsers for simple declarative diagram syntax (sequence, flowchart, ER, Gantt) synced bidirectionally with the canvas; CSV/SQL schema-to-ER generation.
- **Whiteboard Mode:** Freehand ink smoothing, sticky notes, frames, voting stamps, rapid brainstorming shapes.
- **Interoperability:** Native SVG/PNG/PDF export; best-effort import of `.drawio` XML and standard SVG for migration (clean-room XML schema parser — **never embedding draw.io's webapp**).

### 2.7 Desktop Publishing (Bridged with HI Design)
- Shares HI's typography & frame engine for brochures, newsletters, reports, and printable PDFs with bleed/slug/crop marks, master pages, baseline grids, and preflight checks (see [`03-design.md`](specs/03-design.md)).

### 2.8 Equations / Math Editor
- Visual + LaTeX/MathML equation composer shared across Office Documents, Slides, and Research Writing.

### 2.9 Personal Productivity (Local-First PIM)
- **Mail Client:** IMAP/SMTP/JMAP local-cache email client (OS keychain credentials, HTML sanitization, threads, offline queue, attachments straight into HI workspaces).
- **Calendar & Tasks:** Local `.ics`/CalDAV-compatible calendar (day/week/month/agenda, recurrence, reminders, timezone-aware) and task/project board (`VTODO`, subtasks, tags, deadlines, linked workspace files).
- **Contacts:** Local `.vcf`/CardDAV-compatible address book.

### 2.10 Reporting & Dashboards
- Composable live reports binding HI Tables, HI Sheets, and Architecture/Research/Clinical-synthetic datasets into printable paginated PDFs or interactive workspace views.

---

## 3. Cross-Workspace Integration

- Live embed of **HI Sheet** ranges/charts and **HI Diagram** figures in Documents, Slides, and Research papers (auto-refresh or pin snapshot).
- Native **HI Research** citation picker (`Insert Citation`) & automatic bibliography block in Documents and Slides.
- **HI Architecture** BOQ/schedule exports open natively in HI Sheets/Tables with preserved unit typing and source links.
- **HI Code** Markdown/technical specs and API docs open seamlessly in Office Documents.
- **HI Shared Infrastructure** provides storage, snapshots, search indexing, backup, templates, and optional CalDAV/CardDAV/WebDAV sync.

---

## 4. Non-Negotiable Quality Criteria

- Replace `document.execCommand`, raw `dangerouslySetInnerHTML`, deprecated `xlsx@0.18.5`, `asciiFold` Unicode destruction, and the embedded `draw.io` iframe completely.
- Real pagination, real recalculation dependency graph, real undo/redo command stack, real Unicode/RTL handling.
- Zero AI features.
