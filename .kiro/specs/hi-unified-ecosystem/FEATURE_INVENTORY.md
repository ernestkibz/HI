# HI Complete Feature Inventory — Final Corrected Version

**Version:** 5.0 — originality audit applied, reference-project dependencies removed, missing capabilities added

**Document scope and ownership:** This file is the authoritative capability
inventory and traceability record for HI. The product owner approves it. The
lead engineering agent maintains it. Derived plans and code must not contradict
it. Every capability ID in this file is a stable public identifier. Acceptance
criteria for this deliverable are in `docs/DOCUMENT_SCOPE_AND_OWNERSHIP.md`.

**Legend:**
- `[ORIGINAL]` — HI-owned implementation; no upstream application code and no upstream executables deliver HI functionality
- `[LIB: name license]` — a general-purpose library used only for binary format parsing/encoding, rendering primitives, cryptography, or another contained algorithmic operation; HI owns all application logic built on top of it; license reviewed
- `[ENGINE: tool license]` — a general-purpose development toolchain or codec invoked through EngineAdapter with controlled arguments; justified individually below; never a domain-specific upstream application engine
- `[WITHDRAWN]` — an identifier retained only for traceability after an optional application handoff was removed from the product; it defines no interface, no feature, and no roadmap work. HI provides no "Open in [App]" handoff for third-party professional applications. User-installed general-purpose developer toolchains (compilers, Git, language servers, debug adapters, test frameworks) remain optional and are used only for the user's own projects.
- `[SERVICE: name license]` — an optional remote or local service connected via ServiceAdapter; HI provides full local functionality without it
- `[LIMITATION]` — a genuine technical boundary; explicitly documented with workaround or planned sprint

**Policy:** No upstream application, executable, domain-specific engine, library module, or hidden service from the 35 reference repositories is necessary to deliver advertised HI functionality and none is permitted. Every professional editing surface, processing engine, file format adapter, workflow, and data model is independently implemented by HI. The 35 reference repositories are studied for professional requirements only; their code, binaries, application engines, and libraries are not used as HI's implementation. A general-purpose library may be used only if it does not originate from, is not published by, and is not derived from a reference repository, and only after license and provenance review. HI provides no "Open in [App]" handoff action for professional applications. Optional service connectors never embed a third-party editor in HI; any third-party service UI opens in the system browser, is labelled external, and its conversion or processing engine is not used to deliver HI capabilities.

**ENGINE justification register — approved optional user-installed toolchains only:**
- `.NET SDK` — user-installed toolchain (`dotnet`) that compiles and runs the user's own projects. HI works without it; it is never bundled and delivers no HI capability.
- `git` — user-installed version-control CLI used for the user's repositories. HI works without it.
- Language servers, debug adapters, test frameworks — user-installed tools used for the user's own projects. HI works without them.
- `ffmpeg` — optional user-installed general-purpose media codec used only to encode a completed frame sequence to video. HI owns the animation canvas, frame model, and timeline.

Every domain capability in this inventory — document rendering, synthetic patient generation, backup, visual programming, IFC parsing and authoring, 3DM editing, 3D solid modelling, diagram editing, PDF rendering, code editing — is `[ORIGINAL]` HI engineering.

**Candidate general-purpose `[LIB]` libraries (provenance-checked against the 35 references; each remains pending pin, license, notice, and transitive review per `THIRD_PARTY_NOTICES.md` Section 3 before adoption — none is approved yet):** docx (MIT, DOCX serialisation), jszip (MIT, ODT packaging), xlsx (Apache-2.0, spreadsheet serialisation — version and CVE review required, blocked by decision D-5), mammoth (BSD-2-Clause, DOCX text extraction), pptxgenjs (MIT, PPTX serialisation), pdf-lib (MIT, PDF write/flatten/AcroForm), ical.js (MIT, iCalendar), nspell (MIT, spelling), elkjs (MIT, diagram auto-layout), mermaid.js (MIT, text-to-diagram parsing as data only), KaTeX (MIT, math typesetting), marked (MIT, Markdown rendering), opentype.js (MIT, font metrics), gifenc (MIT, GIF encoding), image-rs (MIT, raster decode/encode), ring (BSD/ISC-style, AES-GCM primitives), three.js (MIT, 3D scene graph/WebGL), Argon2id Rust crate (password hashing and password-based key derivation for the DEK; exact crate version and reviewed parameters pending security review, blocked by decision D-2), SQLite (public-domain-style, storage), CSL style files (user-installable data).

**Prohibited reference-project libraries and engines (replaced by HI-owned implementations):** pdfjs-dist (PDF.js), monaco-editor (VS Code/Monaco), ifcopenshell (IfcOpenShell), rhino3dm, draw.io embedded webapp, Synthea jar, Sculta CLI as capability engine. See `docs/ORIGINALITY_DEPENDENCY_AUDIT.md`.

**Columns:** Capability · Home Environment · Also Accessible From · HI Interface · Backend / Processing · Acceptance Test

---

## OFFICE ENVIRONMENT
### Source projects: LibreOffice · ONLYOFFICE · Grist · draw.io · Nextcloud

---

### OF-1: Document Editor — Core Text Editing and Styles

| Field | Value |
|---|---|
| **Capability** | Rich text entry; named paragraph styles with inheritance; character styles; headings H1–H6; ordered lists (decimal, alpha, roman); unordered lists; nested lists to 6 levels; list continuation across paragraphs; direct formatting (bold, italic, underline, strikethrough, superscript, subscript, font, size, colour, highlight); clear formatting action |
| **Home Environment** | Office |
| **Also Accessible From** | Research (writing surface shares the document editor component), Clinical (note templates use the same editor) |
| **HI Interface** | Office → Documents → editor canvas; Format toolbar; Styles panel; Format menu |
| **Backend / Processing** | `[ORIGINAL]` HI document model; `[LIB: docx 9.x MIT]` for DOCX serialisation; `[LIB: jszip 3.x MIT]` for ODT XML packaging |
| **Acceptance Test** | On Windows desktop app: create document, apply H1/H2 styles, nested list, bold character style; save as DOCX; close; reopen — styles, list nesting, and bold all present without manual correction |

### OF-2: Document Editor — Page Layout

| Field | Value |
|---|---|
| **Capability** | Page size (A4, A3, Letter, Legal, custom); orientation (portrait/landscape per section); margins (top, bottom, left, right, gutter, mirrored); multi-column sections with gutter; independent headers and footers per section; first-page different; odd/even different; page borders; vertical alignment; paper source |
| **Home Environment** | Office |
| **Also Accessible From** | — |
| **HI Interface** | Page Setup dialog (Layout, Margins, Paper tabs); Format → Sections panel |
| **Backend / Processing** | `[ORIGINAL]` HI page layout model; DOCX section serialisation via `[LIB: docx]`; `[LIMITATION]` Preview paginates with a layout-aware pass (explicit page breaks, page-break-before paragraphs, inline page-break runs, block heights against page/margin/column metrics) and renders separate page boxes with per-page numbering; tables and images are not split across pages and per-section/mirrored/paper-source layout is not yet modelled |
| **Acceptance Test** | Set A4 landscape, 2-column section, first-page header different from subsequent pages, export DOCX — open in a separate DOCX reader and confirm all three layout properties are correct |

### OF-3: Document Editor — Tables

| Field | Value |
|---|---|
| **Capability** | Insert table (rows × columns dialog or draw); add/delete rows and columns; merge cells (horizontal and vertical); split cells; resize columns by drag; cell alignment (top/middle/bottom, left/center/right); cell borders (individual sides, style, colour, width); cell shading; header row repeat; in-cell formulas (SUM, AVERAGE, COUNT, PRODUCT over row/column cell ranges); sort table by column; convert table to text and text to table |
| **Home Environment** | Office |
| **Also Accessible From** | Research (manuscript data tables) |
| **HI Interface** | Insert → Table; Table toolbar; right-click → Table context menu |
| **Backend / Processing** | `[ORIGINAL]` HI table model; DOCX table serialisation via `[LIB: docx]` |
| **Acceptance Test** | Insert 4×3 table, merge two cells in row 1, add SUM formula in row 4, sort by column 2, export DOCX, reopen — merge, formula result, and sort order preserved |

### OF-4: Document Editor — Images, Frames, and Objects

| Field | Value |
|---|---|
| **Capability** | Insert image from workspace or OS dialog; resize with aspect-lock toggle; text wrap (inline, square, tight, through, top/bottom, behind, in-front); position (absolute page/column/margin, relative); crop to rectangle; captions with auto-numbering; image border; brightness/contrast/saturation quick adjustments; insert text box; insert drawing shape (line, rectangle, ellipse, arrow); group/ungroup objects |
| **Home Environment** | Office |
| **Also Accessible From** | — |
| **HI Interface** | Insert menu; image selection handles and Format Image panel; Layout Options popup |
| **Backend / Processing** | `[ORIGINAL]` HI object model; DOCX drawing serialisation via `[LIB: docx]` |
| **Acceptance Test** | Insert PNG, set tight wrap, add auto-numbered caption "Figure 1", crop 10% from top, export DOCX, reopen — image, wrap, caption number, and crop all preserved |

### OF-5: Document Editor — Comments and Tracked Changes

| Field | Value |
|---|---|
| **Capability** | Add comment anchored to text selection with author and timestamp; reply to comment in thread; resolve/reopen comment; delete comment; show/hide all comments; tracked changes: insertion, deletion, formatting change, move; each change shows author and timestamp; accept change, reject change, accept all, reject all; navigate next/previous change; show changes in margin or inline; compare two document versions and show differences as tracked changes |
| **Home Environment** | Office |
| **Also Accessible From** | Code (shared annotation model for code review comments on text files) |
| **HI Interface** | Review toolbar; Comments panel (sidebar); Track Changes menu |
| **Backend / Processing** | `[ORIGINAL]` HI comment and revision model; DOCX comment/revision serialisation via `[LIB: docx]`; ODF 1.2 tracked changes via `text:tracked-changes` regions with `text:change-start`/`text:change-end` markers; `[LIMITATION]` formatting-change and move revisions are not serialised to ODT and change navigation/margin display options are not built |
| **Acceptance Test** | Enable tracking, type new text, delete existing text, add comment on a word; save DOCX; open DOCX in a third-party reader — insertions shown in revision colour, deletions struck through, comment bubble present |

### OF-6: Document Editor — Mail Merge

| Field | Value |
|---|---|
| **Capability** | Insert merge fields by name from a connected data source; connect CSV or spreadsheet from workspace as data source; preview merged result for each data row; generate output as individual DOCX files, single concatenated document, or PDF batch; merge to email (SMTP, requires configured mail service); envelope and label layouts |
| **Home Environment** | Office |
| **Also Accessible From** | Clinical (synthetic discharge letters from patient data) |
| **HI Interface** | Mailings panel; Insert → Merge Field picker; Preview step; Generate step |
| **Backend / Processing** | `[ORIGINAL]` HI mail merge engine reading CSV via WorkspaceStore; DOCX output via `[LIB: docx]`; SMTP via ServiceAdapter for email merge |
| **Acceptance Test** | Template with {{FirstName}} and {{Condition}} fields, CSV with 3 rows; generate — 3 DOCX files in workspace, each containing the corresponding row's field values |

### OF-7: Document Editor — Table of Contents, Indexes, and Cross-References

| Field | Value |
|---|---|
| **Capability** | Auto-generate TOC from heading styles with configurable levels (1–9), dot-leader tab, page numbers; update TOC on demand; generate List of Figures and List of Tables from captioned objects; mark index entries (main entry, subentry, cross-reference); generate alphabetical index with page ranges; cross-reference to heading, figure, table, footnote, or bookmark by text, number, or page number |
| **Home Environment** | Office |
| **Also Accessible From** | Research (academic document navigation) |
| **HI Interface** | Insert → Table of Contents / Index / Cross-Reference; Document → Update Fields |
| **Backend / Processing** | `[ORIGINAL]` HI document structure analyser and TOC/index generator; `[LIMITATION]` page numbers come from the layout-aware pagination pass (explicit breaks and block-height estimation); exact pagination may differ from third-party readers for complex layouts |
| **Acceptance Test** | Document with H1 "Chapter 1" on page 1, H2 "Section 1.1" on page 2; insert TOC with 2 levels; export DOCX; open in DOCX reader — TOC shows "Chapter 1 ... 1" and "Section 1.1 ... 2" |

### OF-8: Document Editor — Footnotes, Endnotes, Bookmarks, Hyperlinks, Fields

| Field | Value |
|---|---|
| **Capability** | Insert footnote (bottom of page, continuous/per-page/per-section numbering); insert endnote (end of section or document); cross-reference to heading, figure, footnote, or bookmark; insert bookmark with name; hyperlink to URL, email, or internal bookmark; field codes: page number, total pages, date, author, filename, word count, sequence number; update all fields |
| **Home Environment** | Office |
| **Also Accessible From** | Research (academic footnotes) |
| **HI Interface** | Insert menu → Footnote/Endnote/Bookmark/Hyperlink/Field |
| **Backend / Processing** | `[ORIGINAL]` HI field and reference model; DOCX serialisation via `[LIB: docx]`; ODT cross-references via ODF `text:bookmark-ref`/`text:sequence-ref`; `[LIMITATION]` complex field expressions (IF fields, nested fields) are stored as literal text on export — no field expression evaluator in this phase |
| **Acceptance Test** | Insert footnote, cross-reference to H1 by page number, bookmark "intro", hyperlink to bookmark — save DOCX, reopen — footnote text, cross-reference page, and hyperlink all present |

### OF-9: Document Editor — Templates and Styles Management

| Field | Value |
|---|---|
| **Capability** | Save any document as a named template; create document from template; built-in template library (blank, letter, report, resume, invoice, meeting minutes, project brief); import template from OS; modify template; style gallery: create new style, modify existing, delete, set default; transfer styles between documents |
| **Home Environment** | Office |
| **Also Accessible From** | Clinical (clinical note templates), Research (manuscript templates) |
| **HI Interface** | File → New from Template; File → Save as Template; Styles panel → Manage Styles |
| **Backend / Processing** | `[ORIGINAL]` WorkspaceStore template partition and template metadata repository; template serialisation via `[LIB: docx]` |
| **Acceptance Test** | Create document with custom H1 colour, save as template "myreport"; create new document from "myreport" — custom H1 colour present |

### OF-10: Document Editor — Spelling, Grammar, and Autocorrect

| Field | Value |
|---|---|
| **Capability** | Spell check with red squiggles; right-click for suggestions; add word to custom dictionary; ignore word / ignore all; grammar suggestions (basic: repeated words, subject-verb agreement); autocorrect (straight quotes, em-dash, capitalise first word, correct two initial capitals, replace text); word count (words, characters, paragraphs, pages) with live update; thesaurus lookup |
| **Home Environment** | Office |
| **Also Accessible From** | Research (manuscript spell check), Clinical (note spell check) |
| **HI Interface** | Review → Spelling; right-click menu; Review → Word Count; Tools → Autocorrect Options |
| **Backend / Processing** | `[LIB: nspell MIT]` spelling dictionary engine for English; `[ORIGINAL]` HI autocorrect and grammar rule engine; `[LIMITATION]` grammar checking is basic rule-based only |
| **Acceptance Test** | Type "teh quick brwon fox" — both misspellings underlined; right-click each — suggestions include the correct word; word count panel shows correct word count |

### OF-11: Spreadsheet Editor — Workbook and Navigation

| Field | Value |
|---|---|
| **Capability** | Multi-sheet workbook (add, rename, delete, reorder, colour-tab, hide/show sheets); unlimited rows and columns within memory; row height and column width resize; freeze rows and columns; split view into 2 or 4 panes; cell naming (define name, name manager, delete name); Go To dialog (cell reference, named range, special: blanks, constants, formulas, errors); keyboard navigation (Ctrl+arrows, Ctrl+Home/End) |
| **Home Environment** | Office |
| **Also Accessible From** | Research (data tables), Architecture Drawing (quantity schedules) |
| **HI Interface** | Office → Sheets → spreadsheet canvas with formula bar, sheet tab strip, Name Box |
| **Backend / Processing** | `[ORIGINAL]` HI spreadsheet model; `[LIB: xlsx 0.18 Apache-2.0]` for XLSX/ODS/CSV binary serialisation; `[LIMITATION]` xlsx version 0.18 uses Apache-2.0 — confirm license before distribution as later versions changed licensing |
| **Acceptance Test** | Create workbook with 3 sheets, freeze row 1, name range A1:C10 "DataRange", Go To "DataRange" — selection highlights A1:C10; export XLSX, reopen — 3 sheets, freeze, name preserved |

### OF-12: Spreadsheet Editor — Formula Engine

| Field | Value |
|---|---|
| **Capability** | HI-owned formula evaluation engine with 150+ functions: arithmetic operators; text functions (CONCAT, TEXTJOIN, LEFT, RIGHT, MID, LEN, TRIM, UPPER, LOWER, PROPER, SUBSTITUTE, FIND, SEARCH, REPLACE, REPT, TEXT, VALUE, CHAR, CODE, EXACT, T); date/time functions (TODAY, NOW, DATE, TIME, DATEVALUE, TIMEVALUE, YEAR, MONTH, DAY, HOUR, MINUTE, SECOND, WEEKDAY, WEEKNUM, ISOWEEKNUM, EDATE, EOMONTH, NETWORKDAYS, NETWORKDAYS.INTL, WORKDAY, DAYS, DATEDIF); logical functions (IF, IFS, AND, OR, NOT, XOR, IFERROR, IFNA, SWITCH); math functions (SUM, SUMIF, SUMIFS, SUMPRODUCT, PRODUCT, AVERAGE, AVERAGEIF, AVERAGEIFS, MIN, MAX, COUNT, COUNTA, COUNTBLANK, COUNTIF, COUNTIFS, ROUND, ROUNDUP, ROUNDDOWN, FLOOR, CEILING, INT, TRUNC, ABS, MOD, POWER, SQRT, EXP, LN, LOG, LOG10, SIGN, RAND, RANDBETWEEN, PI, SIN, COS, TAN, ATAN2); lookup functions (VLOOKUP, HLOOKUP, LOOKUP, INDEX, MATCH, XMATCH, XLOOKUP, OFFSET, INDIRECT, ADDRESS, COLUMN, COLUMNS, ROW, ROWS, TRANSPOSE, UNIQUE, SORT, SORTBY, FILTER, SEQUENCE); statistical functions (STDEV, STDEVA, STDEVP, VAR, VARA, VARP, MEDIAN, MODE, PERCENTILE, QUARTILE, RANK, LARGE, SMALL, GEOMEAN, HARMEAN, CORREL, COVARIANCE.P, PEARSON, SLOPE, INTERCEPT, RSQ, FORECAST, TREND, LINEST, NORM.DIST, T.DIST, CHISQ.DIST); financial functions (PMT, PPMT, IPMT, PV, FV, NPV, IRR, XIRR, XNPV, NPER, RATE, SLN, SYD, DB); array formulas; dynamic arrays (FILTER, SORT, SEQUENCE, UNIQUE); structured table references; circular reference detection |
| **Home Environment** | Office |
| **Also Accessible From** | Research (statistical calculations) |
| **HI Interface** | Formula bar with function autocomplete and argument tooltips; Insert → Function wizard |
| **Backend / Processing** | `[ORIGINAL]` HI formula evaluation engine — no spreadsheet application or engine performs computation; `[LIMITATION]` iterative circular-reference resolution is capped at a configurable maximum iteration count; XLL/COM add-in functions are not supported |
| **Acceptance Test** | Enter XLOOKUP referencing another sheet, NETWORKDAYS.INTL with custom weekend, PERCENTILE on a range, dynamic FILTER formula — all return correct values; introduce circular reference — error detected and reported with cell reference |

### OF-13: Spreadsheet Editor — Formatting and Conditional Formatting

| Field | Value |
|---|---|
| **Capability** | Number formats: general, number, currency, accounting, date (12 built-in patterns, custom), time, percentage, fraction, scientific, text, custom format codes; cell styles (preset and user-defined); font, fill colour, border (all sides, diagonal, style, colour); text alignment (horizontal, vertical, wrap text, shrink to fit, merge cells, text direction); conditional formatting rules: highlight cells (greater than, less than, between, equal to, text contains, date, duplicate, unique), top/bottom (top 10, bottom 10, above/below average), data bars (solid, gradient), colour scales (2-colour, 3-colour), icon sets (3–5 icon sets); manage rules (edit, delete, reorder, stop-if-true); format painter |
| **Home Environment** | Office |
| **Also Accessible From** | — |
| **HI Interface** | Format toolbar; Format → Cells dialog; Conditional Formatting menu |
| **Backend / Processing** | `[ORIGINAL]` HI formatting model; conditional formatting serialisation via `[LIB: xlsx]` |
| **Acceptance Test** | Apply 3-colour scale to column A, data bars to column B, icon set (3 traffic lights) to column C; apply custom date format "DD-MMM-YYYY" to column D; save XLSX, reopen — all conditional formats and custom number format preserved |

### OF-14: Spreadsheet Editor — Sorting, Filtering, Validation, Named Tables

| Field | Value |
|---|---|
| **Capability** | Sort by one or multiple columns with custom sort order, case-sensitive option, sort by colour; autofilter (dropdown per header with text, number, date, colour, top-10 options); advanced filter with criteria range; clear filter; convert range to named table with totals row, banded rows, header filtering, structured references; data validation: whole number, decimal, list (from range or manual), date, time, text length, custom formula; validation error message (stop, warning, information); input message; circle invalid data |
| **Home Environment** | Office |
| **Also Accessible From** | — |
| **HI Interface** | Data menu → Sort, Filter, Validation; Insert → Table |
| **Backend / Processing** | `[ORIGINAL]` HI spreadsheet data operations engine |
| **Acceptance Test** | Multi-level sort (column A ascending, column B descending); apply dropdown list validation to column C; filter to show only column D = "Active" — 2 rows visible; convert range to Table — structured references work in formula |

### OF-15: Spreadsheet Editor — Charts

| Field | Value |
|---|---|
| **Capability** | Chart types: clustered/stacked/100% bar and column; line (standard, stacked, 100%, with markers); area (standard, stacked, 100%); pie (pie, doughnut, exploded pie); scatter (XY) with straight/smooth lines; bubble; stock (high-low-close, open-high-low-close, volume-high-low-close); surface; radar (standard, filled); combo (mixed chart types); secondary axis; chart title, axis titles, legend (position, show/hide); data labels (value, percentage, category, series name); trendlines (linear, exponential, polynomial, power, logarithmic, moving average); error bars; embedded chart in sheet; chart sheet |
| **Home Environment** | Office |
| **Also Accessible From** | Research (data visualisation), Clinical (synthetic cohort trend charts), Architecture Drawing (quantity dashboards) |
| **HI Interface** | Insert → Chart → chart type wizard; chart canvas with contextual Format Chart panels |
| **Backend / Processing** | `[ORIGINAL]` HI chart rendering engine on HTML Canvas; chart metadata serialisation via `[LIB: xlsx]`; `[LIMITATION]` chart data and type survive XLSX round-trip; exact third-party rendering fidelity of fonts and colours may differ |
| **Acceptance Test** | Create combo chart with column series on primary axis and line series on secondary axis, add linear trendline to line series, label data points — save XLSX, reopen in HI — both series, trendline, and labels present |

### OF-16: Spreadsheet Editor — Pivot Tables

| Field | Value |
|---|---|
| **Capability** | Create pivot table from named table or range; Pivot Field List panel (add fields to Rows, Columns, Values, Filters by drag); aggregation functions (SUM, COUNT, AVERAGE, MIN, MAX, COUNTA, PRODUCT, STDEV, VAR); value field settings (number format, show values as: % of grand total, % of row/column, difference from, running total, rank); group rows by date (year, quarter, month, day) or by number interval; filter pivot by slicer; refresh pivot when source data changes; expand/collapse row groups; grand totals; subtotals |
| **Home Environment** | Office |
| **Also Accessible From** | — |
| **HI Interface** | Insert → PivotTable; Pivot Field List panel; PivotTable contextual toolbar |
| **Backend / Processing** | `[ORIGINAL]` HI pivot aggregation engine |
| **Acceptance Test** | Sales data with Date, Region, Amount columns; pivot with Region in rows, Year (grouped from Date) in columns, SUM of Amount in values; refresh after adding a row — grand total updates correctly |

### OF-17: Spreadsheet Editor — Sparklines and Print

| Field | Value |
|---|---|
| **Capability** | Sparklines: insert line, column, win/loss sparkline in a cell range; show markers (high, low, first, last, negative); colour settings; print setup: print area, page breaks (insert, remove, preview), page order, headers/footers with page number, sheet name, date fields, row/column headings, gridlines; fit to pages; scale; print preview; export sheet or workbook as PDF |
| **Home Environment** | Office |
| **Also Accessible From** | — |
| **HI Interface** | Insert → Sparklines; Page Layout tab; File → Print Preview |
| **Backend / Processing** | `[ORIGINAL]` HI sparkline renderer; PDF export via `[LIB: pdf-lib 1.x MIT]` |
| **Acceptance Test** | Insert line sparkline for a row of monthly data, mark high point green and low point red — sparklines render in cell; export sheet as PDF — sparklines visible in PDF |

### OF-18: Presentation Editor — Slides and Masters

| Field | Value |
|---|---|
| **Capability** | Create/delete/duplicate/reorder slides; slide layouts: title slide, title+content, blank, two-content, title only, comparison, section header, picture with caption; slide masters: edit master slide (applies to all slides using that layout), background colour/image, master text styles; multiple slide masters per presentation; theme: colour scheme (10 theme colours), font scheme (heading+body font pair); slide size (widescreen 16:9, standard 4:3, custom); section grouping of slides |
| **Home Environment** | Office |
| **Also Accessible From** | — |
| **HI Interface** | Office → Slides → slide panel; View → Slide Master; Design tab |
| **Backend / Processing** | `[ORIGINAL]` HI presentation model; PPTX serialisation via `[LIB: pptxgenjs 4.x MIT]`; `[LIMITATION]` pptxgenjs cannot read slide masters from existing PPTX files — opening an existing PPTX preserves content but re-applies HI's default master |
| **Acceptance Test** | Create new 3-slide deck with widescreen 16:9, apply custom master with logo image on each slide, set theme colour scheme to blues, export PPTX, open in a third-party reader — logo appears on all slides |

### OF-19: Presentation Editor — Content and Shapes

| Field | Value |
|---|---|
| **Capability** | Text placeholders with auto-fit and manual resize; insert image (workspace or dialog) with crop and resize; insert shapes (line, arrow, rectangle, rounded rectangle, ellipse, triangle, diamond, parallelogram, trapezoid, hexagon, pentagon, star 4–8 point, callout, connector straight/elbow/curved); shape fill (solid, gradient, pattern, picture, none); shape outline (colour, weight, dash, arrow ends); shape effects (shadow, reflection, glow, soft edge); group/ungroup; align and distribute; bring forward/send backward; SmartArt-style diagrams: list, process, cycle, hierarchy, relationship, matrix, pyramid. **Implemented 2026-12-28:** elbow connector alongside line and arrow; two-stop gradient fill in editor and exported PPTX; outer drop shadow in editor and exported PPTX; PPTX reopened in HI restores shape kinds, geometry, fill/gradient/shadow and outline from the package (DOM-free parser, works in the test runner). **Remaining:** curved connector, callouts, star variants, pattern/picture fill, dashed outlines and other arrow ends, reflection/glow/soft edge, grouping, align/distribute, crop handles, SmartArt |
| **Home Environment** | Office |
| **Also Accessible From** | — |
| **HI Interface** | Insert menu on slide canvas; shape toolbar; Format Shape panel |
| **Backend / Processing** | `[ORIGINAL]` HI slide content and shape model; shape serialisation via `[LIB: pptxgenjs]` |
| **Acceptance Test** | Add elbow connector between two shapes, apply gradient fill to one shape, add drop shadow — export PPTX, open in a third-party reader — connector, gradient, shadow all present |

### OF-20: Presentation Editor — Animations and Transitions

| Field | Value |
|---|---|
| **Capability** | Slide transitions: fade, push (4 directions), wipe (4 directions), split, uncover, cover, zoom, dissolve, random; transition duration and trigger (on click, after N seconds); entrance animations: appear, fade, fly-in (8 directions), zoom, bounce, float-in; exit animations: disappear, fade-out, fly-out, zoom-out; emphasis animations: pulse, colour change, spin, grow/shrink; animation delay, duration, trigger (on click, with previous, after previous); animation pane (reorder, preview, timing) |
| **Home Environment** | Office |
| **Also Accessible From** | — |
| **HI Interface** | Transitions panel; Animations panel; Animation Pane |
| **Backend / Processing** | `[ORIGINAL]` HI animation timeline model; animation serialisation via `[LIB: pptxgenjs]`; `[LIMITATION]` animations serialise to PPTX animation XML but third-party playback fidelity varies; HI previews animations in its own canvas |
| **Acceptance Test** | Add Fade transition to slide 2, add Fly-in entrance on a text box with 0.5 s delay; preview in HI — transition and animation play in correct sequence |

### OF-21: Presentation Editor — Speaker Notes and Presenter View

| Field | Value |
|---|---|
| **Capability** | Per-slide speaker notes area with rich text; presenter view: current slide, next slide preview, notes, elapsed timer, total slide count, slide navigator; advance/go-back controls; blank screen; notes-only print layout |
| **Home Environment** | Office |
| **Also Accessible From** | — |
| **HI Interface** | Notes panel below slide canvas; Presentation → Start Presenter View |
| **Backend / Processing** | `[ORIGINAL]` HI presenter view renderer (secondary window or split-screen fallback); `[LIMITATION]` dual-monitor detection depends on OS display enumeration via the Tauri window API — single-display sessions fall back to a split presenter view |
| **Acceptance Test** | Add notes to slides 1–3, start Presenter View — notes for slide 1 visible, Next Slide shows slide 2 thumbnail, timer counts up; advance to slide 2 — notes and thumbnail update |

### OF-22: PDF Tool — Viewing

| Field | Value |
|---|---|
| **Capability** | Open PDF (local file or from workspace); page navigation (page number input, previous/next, first/last, keyboard); zoom (fit width, fit page, fit height, 50%–400%, custom percentage); rotation (90° increments, persisted per document); text search with highlight, match count, previous/next, case-sensitive, whole word; text selection with cursor and copy to clipboard; page labels (Roman numerals, letters, custom prefix); bookmarks/outline tree; thumbnail sidebar; presentation (full-screen) mode; document properties; password-protected PDF prompt; linearised PDF streaming. **Implemented 2026-12-28:** zoom control (50%–400% in 25% steps with presets) applied to both the visual page rendering and the text view. **Remaining:** fit width/page/height presets, rotation persistence, thumbnails, text selection/copy, bookmarks beside the outline, presentation mode, document properties, password prompt, linearised streaming |
| **Home Environment** | Office |
| **Also Accessible From** | Research (primary reading surface), Architecture Drawing (drawing sheet review), Clinical (clinical guidelines review) |
| **HI Interface** | Office → PDFs tab; any environment file open → .pdf → opens in shared PDF viewer overlay; Global Tool Registry GTR-01 |
| **Backend / Processing** | `[ORIGINAL]` HI-owned PDF parser and renderer pipeline in the Rust backend with Canvas presentation; general-purpose primitives only (e.g. DEFLATE); no reference-project library and no upstream viewer application embedded |
| **Acceptance Test** | Open 60-page PDF with Roman page labels (i, ii, iii... then 1, 2, 3...) and an outline — click outline item navigates to correct page; page label shows "iv" for page 4 not "4"; text search finds term on page 12 and highlights all occurrences |

### OF-23: PDF Tool — Annotation

| Field | Value |
|---|---|
| **Capability** | Annotation toolbar: highlight (yellow, green, blue, pink, orange), underline, strikethrough, squiggly underline; sticky note (placed at click point, free text, resizable); text box; freehand ink drawing (colour, width); shape annotations (rectangle, ellipse, line, arrow); stamp (approved, draft, confidential, for review, void, custom text stamp); annotation list sidebar (sort by page, date, author, type; filter by type; search annotation text); edit annotation text; delete annotation; export annotations as XFDF (ISO 19444-1) and JSON; flatten annotations to PDF binary (embeds annotations as page content, not removable). **Implemented 2026-12-28:** freehand ink strokes drawn on the page, stored as normalised point paths in the annotation sidecar, re-drawn on reopen and flattened into the PDF as vector polylines with an optional caption. **Remaining:** ink colour/width picker, underline/strike/squiggly, text boxes, shape annotations, stamps, sidebar sort/filter/search, annotation editing, XFDF export |
| **Home Environment** | Office |
| **Also Accessible From** | Research (primary annotation surface) |
| **HI Interface** | PDF viewer annotation toolbar; Annotations sidebar panel |
| **Backend / Processing** | `[ORIGINAL]` HI annotation model stored in WorkspaceStore as a JSON sidecar alongside the PDF; flatten via `[LIB: pdf-lib]`; `[LIMITATION]` flatten embeds ink/stamp content rasterised; text annotations remain vector; flatten is one-way — the original PDF is never modified |
| **Acceptance Test** | On desktop app: add highlight on page 2, sticky note on page 5, freehand ink on page 3; close, reopen — all annotations present on correct pages; flatten — resulting PDF file contains embedded annotations; original PDF file unchanged |

### OF-24: PDF Tool — Form Filling

| Field | Value |
|---|---|
| **Capability** | Detect AcroForm fields in PDF; display text input fields, checkboxes, radio button groups, dropdown lists, listboxes, and push buttons in form mode; fill and edit field values; submit form via HTTP (if action URL present); save filled PDF with field values; print filled PDF; reset form to defaults |
| **Home Environment** | Office |
| **Also Accessible From** | — |
| **HI Interface** | PDF viewer auto-enters form mode when AcroForm is detected; Form toolbar shows Submit, Save, Reset |
| **Backend / Processing** | AcroForm field read/write via `[LIB: pdf-lib]`; `[LIMITATION]` XFA forms are not supported — displayed as static content with a warning |
| **Acceptance Test** | Open PDF with text field, checkbox, radio group, and dropdown; fill each; save; reopen — all values present |

### OF-25: Diagram Editor — Canvas, Shapes, and Connectors

| Field | Value |
|---|---|
| **Capability** | HI-owned diagram canvas with built-in shape libraries: flowchart (process, decision, start, end, data, document, manual input, merge, sort, extract, stored data, database, loop limits); UML 2.5 (class, interface, object, component, node, actor, use case, state, activity, sequence lifeline, combined fragment); ER (entity, attribute, relationship, weak entity); BPMN 2.0 (start/end/intermediate events, tasks, sub-process, gateway, pool, lane); network/cloud (server, router, switch, firewall, cloud, database, workstation); org chart (position box, group, role); mind map (central topic, branch, sub-branch); Gantt (task bar, milestone, dependency arrow); basic (rectangle, ellipse, diamond, triangle, parallelogram, cylinder, cloud, callout, arrow); canvas tools (select, pan, zoom, text, shape insert); connectors (orthogonal, curved, straight, with arrowhead styles — open, filled, diamond, circle, none); connector label; waypoints (drag to reroute); swimlanes (horizontal and vertical lane containers); groups (select multiple, group, ungroup, collapse); layers (add, rename, lock, hide); pages (multi-page document, navigate/reorder); tags and filter; find/replace shape labels; undo/redo stack per diagram document; autosave to WorkspaceStore every 30 s; version history via WorkspaceStore snapshots; full-screen canvas; presentation mode; grid (show/hide, snap); rulers; alignment guides; align and distribute; ordering; format painter; duplicate; zoom to selection/fit all |
| **Home Environment** | Office |
| **Also Accessible From** | Architecture Drawing (process and system diagrams), Research (methodology and flow diagrams), Code (architecture diagrams, sequence diagrams) |
| **HI Interface** | Office → Diagrams → HI diagram canvas; command palette "Create diagram"; Global Tool Registry GTR-08 |
| **Backend / Processing** | `[ORIGINAL]` HI diagram engine: shape model, orthogonal connector routing (A* on a routing grid), SVG-based canvas renderer, layer/page model, `.hidiagram` JSON file format; auto-layout algorithms via `[LIB: elkjs MIT]`. No draw.io webapp, embed protocol, iframe, or other reference-project diagram engine is used. |
| **Acceptance Test** | On desktop app: create new diagram, insert BPMN pool with two lanes and four shapes, connect shapes with orthogonal connectors, add gateway, run auto-layout, autosave — close, reopen: all shapes, connections, lanes, and positions intact; diagram file is `.hidiagram` JSON in workspace |

### OF-26: Diagram Editor — Import/Export and Text-to-Diagram

| Field | Value |
|---|---|
| **Capability** | Export diagram as: PNG (configurable DPI), JPEG, SVG (clean), PDF; export `.hidiagram` file for sharing; import existing `.hidiagram` file; import `.drawio`/`.xml` files (mxGraph XML parsed to the HI diagram model); text-to-diagram: Mermaid syntax parsed to the diagram model (flowchart TD/LR, sequence, class, ER, Gantt); CSV import (header row maps columns to shape properties and connections); PlantUML subset parsed to sequence and class diagrams |
| **Home Environment** | Office |
| **Also Accessible From** | Code (export as SVG for README), Research (export as SVG for paper) |
| **HI Interface** | Diagram canvas → File → Export; File → Import; Insert → From Text (Mermaid/CSV/PlantUML) |
| **Backend / Processing** | `[ORIGINAL]` HI diagram serialiser and mxGraph XML importer; Mermaid parse-to-AST via `[LIB: mermaid.js MIT]` (HI renders the diagram itself); `[LIMITATION]` mxGraph XML import covers standard shape types; draw.io-specific custom stencils not present in HI libraries render as labelled rectangles |
| **Acceptance Test** | Export diagram as SVG: open SVG in browser — shapes and connectors visible; import `.drawio` file with standard flowchart shapes — all standard shapes appear; paste Mermaid flowchart text — diagram renders with correct nodes and edges |

### OF-27: Relational Data Tool — Tables and Typed Columns

| Field | Value |
|---|---|
| **Capability** | Create named tables with typed columns: text, integer, decimal, boolean, date, datetime, choice (dropdown from list), choice list (multi-select), reference (foreign key to another table row), attachment (file link to WorkspaceStore), formula (expression over row fields); column default values; required field validation; column description; rename/delete/reorder columns; add/delete/duplicate rows; bulk import from CSV; sort and filter per column; freeze columns; column visibility toggle; undo/redo per data document |
| **Home Environment** | Office |
| **Also Accessible From** | Clinical (training data entry forms), Shared Infrastructure (service configuration tables) |
| **HI Interface** | Office → Data → table grid with column type editor in header |
| **Backend / Processing** | `[ORIGINAL]` HI relational data engine; SQLite persistence in a WorkspaceStore domain repository |
| **Acceptance Test** | Create Patients table (text name, date DOB, choice gender, reference doctor_id linking to Doctors table); add 3 rows; reference a doctor row; export as CSV — reference column exports as the linked row's display name |

### OF-28: Relational Data Tool — Formula Columns and Views

| Field | Value |
|---|---|
| **Capability** | Formula columns: expression language ($colname references, arithmetic, comparison, text, conditional — not Python); lookup formulas: FIND(table, condition), LIST(table, condition, field); aggregation in summary tables; named views (filter + column visibility combination saved as view); card view; gallery view (image column as thumbnail); link view (filtered by reference) |
| **Home Environment** | Office |
| **Also Accessible From** | — |
| **HI Interface** | Office → Data → column type selector → Formula; Views panel |
| **Backend / Processing** | `[ORIGINAL]` HI expression evaluator (no Python execution); `[LIMITATION]` the HI expression language is deliberately simpler than Python-based formulas — no server-side Python formula execution is provided and no external service engine is used to compute HI relational data |
| **Acceptance Test** | Formula column "FullName" = CONCAT($FirstName, " ", $LastName) — displays correctly for all rows; create filtered view "Active only" — view shows only rows where Status = "Active" |

### OF-29: Relational Data Tool — Forms, Reports, and Access Control

| Field | Value |
|---|---|
| **Capability** | Form builder: add fields to form canvas, field labels, help text, required toggle, conditional visibility; public form URL (local server); form submissions append rows; report pages: layout canvas with chart widget, summary table widget, text widget, metric widget; share report as PDF; per-table access rules: read-only or no-access for a named role (applied by the HI identity layer) |
| **Home Environment** | Office |
| **Also Accessible From** | Research (survey data collection), Clinical (synthetic training data entry forms) |
| **HI Interface** | Office → Data → Forms tab; Reports tab; Table → Access Rules |
| **Backend / Processing** | `[ORIGINAL]` HI form renderer and report layout engine; HI identity layer for access rules |
| **Acceptance Test** | Create form with conditional field (shows "severity" only when status = "urgent"), submit 2 entries — 2 rows in table; report page shows bar chart from those rows; access rule for "general" role read-only — general user cannot add row |

### OF-30: Calendar

| Field | Value |
|---|---|
| **Capability** | Month, week (5-day and 7-day), day, and agenda views; create/edit/delete events with recurrence (daily, weekly, monthly, yearly, custom interval, end after N occurrences or on date); edit single or all occurrences; delete single or series; multiple calendars (colour per calendar, show/hide); iCalendar .ics import and export; CalDAV sync when the Nextcloud provider is configured |
| **Home Environment** | Office |
| **Also Accessible From** | Clinical (appointment scheduling for training encounters), Shared Infrastructure (Nextcloud calendar connector) |
| **HI Interface** | Office → Calendar; event create/edit modal |
| **Backend / Processing** | `[ORIGINAL]` HI calendar model using iCalendar file storage in WorkspaceStore; parsing/generation via `[LIB: ical.js MIT]` |
| **Acceptance Test** | Create weekly recurring meeting every Monday for 3 occurrences; edit second occurrence only (set different title) — first and third unchanged; export .ics — import into Thunderbird: 3 events present, second with different title |

### OF-31: Tasks

| Field | Value |
|---|---|
| **Capability** | Task list with title, due date, priority (high/medium/low), status (to-do/in-progress/done), description, subtasks, assignee (from local accounts), tags; list and board (kanban) views; sort by due date/priority/status; filter by tag/assignee/status; mark complete; recurring tasks; iCalendar VTODO export |
| **Home Environment** | Office |
| **Also Accessible From** | Shared Infrastructure (team task tracking), Research (research task tracking) |
| **HI Interface** | Office → Tasks; task create/edit panel |
| **Backend / Processing** | `[ORIGINAL]` HI task model; VTODO export via `[LIB: ical.js]` |
| **Acceptance Test** | Create 3 tasks with different priorities and statuses, switch to board view — columns show correct tasks per status; mark one complete — moves to Done column |

### OF-32: Optional Service — ONLYOFFICE External Connector

| Field | Value |
|---|---|
| **Capability** | Configure ONLYOFFICE DocumentServer endpoint and JWT secret; health check; list/locate accessible documents through documented endpoints; open the ONLYOFFICE web interface in the system browser as an explicitly labelled external service link for optional collaboration; exchange files as labelled external transfers. HI MUST NOT embed an ONLYOFFICE editor in a Folio tab, WebView, or iframe, and MUST NOT call the ONLYOFFICE conversion API or engine to deliver HI document conversion, rendering, or editing capabilities |
| **Home Environment** | Office |
| **Also Accessible From** | Shared Infrastructure (service registry) |
| **HI Interface** | Office → Services → "Open ONLYOFFICE in system browser (external)" (visible only when configured); Settings → Services → ONLYOFFICE |
| **Backend / Processing** | `[SERVICE: ONLYOFFICE AGPL-3.0]` HI ServiceAdapter uses JWT signing and external URL construction only; the system browser opens the service; no embedded code or WebView surface; conversion API is not used for HI capabilities; `[LIMITATION]` AGPL hosting/distribution terms require review before any deployment |
| **Acceptance Test** | Configure valid ONLYOFFICE URL and JWT secret — health check passes, "Open ONLYOFFICE in system browser (external)" appears and opens the default browser with an external-service label; no ONLYOFFICE editor is embedded in HI; HI makes no conversion API request during document open, save, or export; invalid URL shows Offline; HI document editor works without ONLYOFFICE configured |

### OF-33: Optional Service — Grist External Connector

| Field | Value |
|---|---|
| **Capability** | Configure Grist service endpoint and API key; list documents via REST API; open a Grist document in the system browser as an explicitly labelled external service link; create a new Grist document; import an HI relational table as CSV through the documented API; export a Grist table as CSV into the HI workspace. HI MUST NOT embed a Grist editor in a Folio WebView, tab, or iframe, and MUST NOT use Grist formulas, conversion, or rendering engines to deliver HI relational or Office capabilities |
| **Home Environment** | Office |
| **Also Accessible From** | Shared Infrastructure (service registry) |
| **HI Interface** | Office → Data → Grist documents (when service configured) → "Open Grist in system browser (external)"; Settings → Services → Grist |
| **Backend / Processing** | `[SERVICE: Grist Apache-2.0]` HI ServiceAdapter → Grist REST API for external file/data exchange only; no embedded UI surface; no service engine delivers HI capabilities |
| **Acceptance Test** | Configure Grist URL and key — document list loads and "Open Grist in system browser (external)" opens the default browser with an external-service label; no Grist editor is embedded in HI; import HI table as CSV creates a Grist document with correct columns; export returns CSV to the workspace; HI relational data tool works and computes locally without Grist configured |

### OF-34: Optional Service — Nextcloud CalDAV/CardDAV Connector

| Field | Value |
|---|---|
| **Capability** | Sync Office Calendar with a configured Nextcloud CalDAV endpoint (two-way sync, conflict resolution: server wins); sync Contacts (vCard) with CardDAV; display sync status and last-sync timestamp |
| **Home Environment** | Office |
| **Also Accessible From** | Shared Infrastructure (Nextcloud connector) |
| **HI Interface** | Office → Calendar → Sync settings; Office → Contacts → Sync settings |
| **Backend / Processing** | `[SERVICE: Nextcloud AGPL-3.0]` HI ServiceAdapter → Nextcloud CalDAV/CardDAV endpoints; `[LIMITATION]` conflict resolution is last-write-wins by server; manual merge is not provided in this version |
| **Acceptance Test** | Configure Nextcloud CalDAV URL; create event in HI — appears in Nextcloud after sync; create event in Nextcloud — appears in HI after next sync cycle; HI Calendar works fully without Nextcloud configured |

### OF-35: Withdrawn — LibreOffice Application Handoff

| Field | Value |
|---|---|
| **Capability** | Withdrawn. HI does not provide an "Open in LibreOffice" action or any external application handoff. This identifier is retained only for traceability and defines no product interface, no roadmap work, and no capability. All Office editing happens in HI-owned surfaces. |
| **Home Environment** | Office |
| **Also Accessible From** | — |
| **HI Interface** | None — no entry appears in any menu, toolbar, command palette, settings, or roadmap. |
| **Backend / Processing** | `[WITHDRAWN]` No detection, launch, dependency, or engine call. |
| **Acceptance Test** | No "Open in LibreOffice" action exists anywhere in HI; all Office workflows pass in HI without any external application |

---

## CODE ENVIRONMENT
### Source projects: VS Code/Monaco · Eclipse Theia · IntelliJ IDEA Community · .NET SDK · Gitea

---

### CD-1: Code Editor — Core Editing

| Field | Value |
|---|---|
| **Capability** | Syntax highlighting via TextMate grammars for: TypeScript/JavaScript (JSX/TSX), Python, Rust, C#, Java, Kotlin, Go, C/C++, HTML, CSS/SCSS/LESS, JSON, YAML, TOML, XML, Markdown, SQL, Shell/PowerShell, Dockerfile, Terraform, GraphQL, Lua; code folding (indent-based and grammar-based regions); bracket matching and rainbow bracket colouring; indent guides; sticky scroll (function/class context pinned at top); minimap; breadcrumb path; word wrap toggle; multiple cursors (Alt+Click, Ctrl+D next match, Ctrl+Shift+L all); column/box selection (Shift+Alt+drag); find/replace (regex, case-sensitive, whole-word, selection scope, preserve case, replace all); global find/replace across project files with include/exclude glob patterns; go to line (Ctrl+G); snippet expansion with tab stops and variables; auto-closing pairs; auto-indentation; trim trailing whitespace on save; insert/detect final newline; encoding selection (UTF-8, UTF-16 LE/BE, Latin-1); line ending selection (LF, CRLF). **Implemented 2026-12-28:** HI-owned editor with a textarea over a tokenised highlight overlay (keywords, literals, types, numbers, strings, line comments and C-style block comments for JS/TS, Python, Rust, C#, Go, Java, C/C++, SQL and shell families), in-file find and replace (case option, next/previous, replace one/all), snippet expansion on Tab (`clg`, `fn`, `for`, `if`, `def`, `struct`, …) and two-space indent, plus Ctrl+S save. **Remaining:** TextMate grammars, folding, bracket matching, indent guides, sticky scroll, minimap, breadcrumbs, word wrap, multiple cursors, column selection, regex/selection-scope find, project-wide find/replace, go to line, tab-stop snippet variables, auto-closing pairs, auto-indent, encoding and line-ending controls |
| **Home Environment** | Code |
| **Also Accessible From** | Research (Markdown editing — editor component shared), Office (edit document source as plain text), Shared Infrastructure (edit config files) |
| **HI Interface** | Code → editor canvas; command palette for all editor actions |
| **Backend / Processing** | `[ORIGINAL]` HI-owned code editor component (Rust/TypeScript) with its own buffer, rendering, find/replace, and snippet system; TextMate grammar files are data only and each grammar is license-reviewed before distribution; no reference-project editor library is used |
| **Acceptance Test** | On desktop app: open TypeScript file; place two cursors via Alt+Click; type simultaneously; trigger snippet "log" → console.log(); fold a function; global find/replace regex across 3 files — all 3 files updated; undo — reverted |

### CD-2: Code Editor — Navigation and Symbols

| Field | Value |
|---|---|
| **Capability** | Quick open file (Ctrl+P) with fuzzy match; go to symbol in file (Ctrl+Shift+O) showing functions, classes, variables; go to symbol in workspace (Ctrl+T); go to definition (F12); peek definition (Alt+F12 inline overlay); go to type definition; go to implementation; find all references; call hierarchy (incoming and outgoing); type hierarchy; outline panel (symbols in current file, hierarchical); breadcrumb navigation with symbol segments; go to previous/next edit location; go to bracket match; file nesting in explorer |
| **Home Environment** | Code |
| **Also Accessible From** | — |
| **HI Interface** | Code editor keyboard shortcuts and right-click context menu; Outline panel; command palette |
| **Backend / Processing** | In-editor navigation via the `[ORIGINAL]` HI editor component; workspace-wide symbol search via `[ORIGINAL]` HI LSP client (language servers are optional user-installed tools) |
| **Acceptance Test** | TypeScript file with class and two methods; Ctrl+Shift+O shows class and methods in outline; F12 on a method call navigates to definition; find all references for a property shows all call sites |

### CD-3: Code Editor — LSP Client

| Field | Value |
|---|---|
| **Capability** | HI-owned LSP JSON-RPC client: start language server as a managed process; capabilities negotiation (completion, hover, definition, references, rename, codeAction, formatting, inlayHints, diagnostics push/pull, semanticTokens); diagnostics in gutter, Problems panel, and editor squiggles with severity (error, warning, information, hint); inline completions with documentation popup; signature help while typing function arguments; hover card (type info, documentation, examples); go-to-definition routed through LSP; find-all-references routed through LSP; rename symbol (workspace-wide); code actions: quick fix, refactor, source action, organise imports; document and range formatting; inlay hints (parameter names, inferred types); semantic token highlighting; folding ranges from LSP; server configuration per project (`.hi/lsp.json`); per-server output panel; restart language server command |
| **Home Environment** | Code |
| **Also Accessible From** | — |
| **HI Interface** | Code editor inline UX; Problems panel; Language Server config in Settings → Code → Language Servers |
| **Backend / Processing** | `[ORIGINAL]` HI LSP client implementing the Language Server Protocol (JSON-RPC) — protocol implementation is HI-owned; language server processes launched as user-installed tools; `[LIMITATION]` HI does not bundle language servers — the user installs tsserver, pyright/pylsp, rust-analyzer, OmniSharp etc.; HI detects and guides per server |
| **Acceptance Test** | TypeScript project with tsserver installed; open .ts file — completions appear, hover shows type, go-to-definition works, rename symbol updates all references in project; Problems panel shows compile errors |
| **Implementation (2026-12-29)** | **PARTIAL.** HI-owned Rust process bridge frames Content-Length JSON-RPC, bounds message/stderr buffers, and manages session shutdown. The Code language module reads `.hi/lsp.json`, starts a configured local server, negotiates initialize capabilities, syncs the open document, and exposes completions, hover, go-to-definition, references, workspace rename edits and push diagnostics. Inline completions/hover, editor diagnostics and squiggles, signature help, code actions, formatting, inlay hints, semantic tokens, folding ranges, pull diagnostics, restart, per-server output and automatic server discovery remain. |

### CD-4: Code Editor — Diff and Merge

| Field | Value |
|---|---|
| **Capability** | Side-by-side diff editor for any two text files or buffer vs. disk state; inline diff view (unified); diff navigation (F7/Shift+F7 next/previous change); revert individual change hunks; three-way merge editor for Git conflicts (current/incoming/result panes, accept current/incoming/both for each conflict); word-level diff highlighting within changed lines; diff of two arbitrary files via command palette. **Implemented 2026-12-28:** HI-owned line diff editor (LCS over lines) with old/new line numbers, added and removed row styling and +/- summary, used by the Source control diff view together with per-hunk working-tree revert. **Remaining:** three-way merge editor for conflicts, word-level diff highlighting, inline unified view, diff navigation shortcuts and arbitrary-file diff |
| **Home Environment** | Code |
| **Also Accessible From** | Shared Infrastructure (config file comparison) |
| **HI Interface** | Source Control panel → click changed file; command palette "Compare Files"; merge conflict indicator in editor |
| **Backend / Processing** | `[ORIGINAL]` HI diff and merge engine and diff view in the HI editor component; no reference-project diff widget |
| **Acceptance Test** | Modify 3 lines in a file; open diff — 3 changed hunks shown; revert one hunk — single hunk reverted, others remain |

### CD-5: Project Explorer and Workspace

| Field | Value |
|---|---|
| **Capability** | Open folder as project; file tree with expand/collapse, keyboard navigation; file operations: create file/folder, rename (F2), delete (with confirm), move (drag or cut/paste), duplicate; multi-root workspace (open multiple folders, each shown as root); file decorations: Git status (modified M, added A, deleted D, untracked U, conflicted C), ignored (greyed); file nesting patterns (configurable); search in files panel (scope, include/exclude, regex); recent projects list; project-level `.hi/project.json` metadata |
| **Home Environment** | Code |
| **Also Accessible From** | Shared Infrastructure (file management view using the same explorer component) |
| **HI Interface** | Code → Explorer panel (left sidebar); File menu |
| **Backend / Processing** | `[ORIGINAL]` WorkspaceStore for HI-managed files; OS folder access via the Tauri fs plugin with user consent; `[ORIGINAL]` file-system watcher for live tree updates |
| **Acceptance Test** | Open multi-root workspace with 2 folders; create file in folder 1, rename, move to folder 2, delete — tree updates in real time throughout; file decoration shows M after edit, U for new untracked file |

### CD-6: Integrated Terminal

| Field | Value |
|---|---|
| **Capability** | Multiple terminal instances (tabs and split panes); shell profiles: PowerShell 7, Windows PowerShell 5.1, Command Prompt, Git Bash, WSL (if installed); project-root default working directory; shell integration (command start/end decorations in gutter, exit-code colour coding, link detection); process kill; terminal search (Ctrl+F within terminal); clear terminal; copy selection; paste; font size and family settings per terminal; environment variable overrides per profile; terminal history not persisted across app restarts (by design). **Implemented 2026-12-28:** the Terminal panel opens real shell sessions (Command Prompt, Windows PowerShell, PowerShell 7) through a Rust session registry — tabs with up to 8 sessions, per-session working folder, live output polling, `End session` kills the shell — and one-shot commands still accept a validated operation id with a Stop control. **Remaining:** PTY, shell integration, terminal search, copy/paste key handling, font settings, environment overrides |
| **Home Environment** | Code |
| **Also Accessible From** | Architecture Drawing (run format engines and inspection scripts), Shared Infrastructure (run CLI tools) |
| **HI Interface** | Code → Terminal panel (bottom, resizable); Terminal toolbar: New, Split, Kill, Profile selector |
| **Backend / Processing** | `[ORIGINAL]` HI terminal host on the Tauri shell plugin with PTY handling in the Rust layer; `[LIMITATION]` basic ANSI colour codes are supported; complex full-screen TUI applications (vim, htop) may not render correctly |
| **Acceptance Test** | Open PowerShell and Git Bash terminals side by side; run `ls` in each; kill PowerShell terminal — Git Bash remains; click file path in terminal output — opens file in editor |

### CD-7: Source Control — Git Operations

| Field | Value |
|---|---|
| **Capability** | Git status display with file list (modified, staged, untracked, deleted, conflicted); stage file, unstage file; stage/unstage individual hunks via diff editor; commit with message (single or multi-line), author from git config; amend last commit; branch list (local and remote); create branch from current HEAD or from remote; switch/checkout branch; delete local branch; merge branch into current (fast-forward or merge commit); rebase current branch onto another (non-interactive); stash (with message); stash list; apply/pop/drop stash; remote fetch; pull (merge or rebase); push; push to new remote branch; tag list (create annotated/lightweight, push tags); conflict markers in editor; conflict editor: accept current, incoming, both; gutter blame annotation (author, date, commit message on hover); file history; line history; open file at any commit. **Implemented 2026-12-28:** working-tree unified diff now exposes per-hunk "Revert hunk" actions that build a single-hunk patch and apply it in reverse through the HI Rust backend (`git_apply_patch`, no shell interpolation), leaving other hunks intact. Stash push (optional message), stash list, and apply/pop/drop of a chosen stash entry are exposed in the same panel; stash references are validated against `stash@{N}` before git runs. Merge into the current branch and non-interactive rebase onto a chosen branch are available with abort-merge and abort-rebase recovery shown when conflict entries are present; git runs with `GIT_EDITOR=true` so no editor can block a desktop command. **Remaining:** graph UI, branch list with remotes, delete branch, conflict editor (accept current/incoming/both), fetch/pull/push/tags, amend, blame and history |
| **Home Environment** | Code |
| **Also Accessible From** | Shared Infrastructure (repository management) |
| **HI Interface** | Code → Source Control panel; editor gutter (blame, conflict markers); command palette Git commands |
| **Backend / Processing** | `[ORIGINAL]` HI Git adapter invoking the user-installed `git` binary with explicit argument arrays and a controlled working directory; never runs arbitrary git commands composed from UI input |
| **Acceptance Test** | Stage a hunk (not full file), commit, create branch "feature/x", make change, stash, switch to main, pop stash on main — stash applied; merge "feature/x" into main — merge commit created; push to remote — remote branch updated |

### CD-8: Debug Adapter Protocol Client

| Field | Value |
|---|---|
| **Capability** | HI-owned DAP JSON client: launch configurations (`.hi/launch.json` with type, program, args, env, cwd, stopOnEntry); attach configurations; breakpoints: line, conditional (expression), hit count, log point (message printed, no stop), function breakpoint; exception breakpoints (all exceptions, uncaught only, by exception type); step over (F10), step into (F11), step out (Shift+F11), continue (F5), pause, restart, stop; call stack panel (all threads and frames); variables panel (locals, globals, closures; expand object/array; set variable value); memory inspection view for addresses and byte values reported by the debug adapter; watch expressions (add, remove, evaluate on step); evaluate expression in debug console; debug console REPL; breakpoints panel (enable/disable all, remove all); inline variable values in editor |
| **Home Environment** | Code |
| **Also Accessible From** | — |
| **HI Interface** | Code → Run and Debug panel; editor breakpoint gutter (click to set, right-click for options); debug toolbar |
| **Backend / Processing** | `[ORIGINAL]` HI DAP client implementing the Debug Adapter Protocol — protocol implementation and memory-inspection view are HI-owned; debug adapters are optional user-installed tools; `[LIMITATION]` HI does not bundle debug adapters — the user installs Node.js --inspect, OmniSharp, debugpy etc.; HI detects and guides |
| **Acceptance Test** | Node.js script: set line breakpoint and conditional breakpoint (triggers when i > 5 in a loop); start debug — stops at conditional breakpoint with i=6; inspect variable i in Variables panel; add watch expression; step over — i increments; continue — script completes |
| **Implementation (2026-12-29)** | **PARTIAL.** HI-owned Rust DAP process bridge frames Content-Length JSON-RPC and bounds message/stderr buffers. The Code debug module configures a local adapter in `.hi/dap.json`, passes initialize/launch/configurationDone, sets conditional line breakpoints, follows stopped events to threads and stack frames, loads scope variables, evaluates watch expressions, steps/continues, streams output, and renders adapter-reported memory with `readMemory` as an addressable hex dump. Launch-file variants, attach, hit counts/logpoints/function and exception breakpoints, inline values, expandable objects, set-variable, restart/pause and a debug console REPL remain. |

### CD-9: Task Runner

| Field | Value |
|---|---|
| **Capability** | Task definition in `.hi/tasks.json` (label, type, command, args, cwd, env, group: build/test/run, presentation, problemMatcher); built-in task providers: .NET (auto-detect .csproj — generates build/run/test tasks), npm (auto-detect package.json scripts), Cargo (auto-detect Cargo.toml — generates build/check/test/run tasks), Python (run script tasks); run task from command palette or Run menu; task output in Terminal panel or dedicated Output channel; problem matchers: parse compiler output for file/line/column/message and show in Problems panel (built-in matchers for MSBuild, ESLint, TypeScript, Python, Rust); compound tasks (parallel or sequence) |
| **Home Environment** | Code |
| **Also Accessible From** | — |
| **HI Interface** | Code → Run menu → Run Task; command palette "Run Task"; status bar build button (Ctrl+Shift+B) |
| **Backend / Processing** | `[ORIGINAL]` HI task runner and problem-matcher regex engine; process launch through EngineAdapter |
| **Acceptance Test** | .NET project: Ctrl+Shift+B triggers build; compiler error shown as squiggle in editor and entry in Problems panel; click error — navigates to source line |
| **Implementation (2026-12-29)** | **PARTIAL.** The Code workspace Runner module reads `.hi/tasks.json` or detects Cargo, npm, .NET project/solution and Python tasks. It runs the task through HI's Rust engine command with an operation id, can cancel it, shows output and exit status, and parses rustc, TypeScript, Python, ESLint-like and generic `file:line:column: error` diagnostics into a Problems list. Clicking a problem opens the source file at the reported line. Compound tasks, task presentation options and every built-in matcher remain. |

### CD-10: Test Explorer

| Field | Value |
|---|---|
| **Capability** | Discover test files and test items via test framework adapters; test tree panel (by file, by suite, by test); run all tests; run tests in file; run individual test; debug test; show pass (green tick), fail (red x), skip (yellow dash), running (spinner) per item; test output panel (full stdout/stderr for failed test); navigate to failing assertion in source; test coverage overlay in editor (green/red line gutters, coverage percentage per file); coverage summary panel; rerun failed tests only |
| **Home Environment** | Code |
| **Also Accessible From** | — |
| **HI Interface** | Code → Test panel (beaker icon); editor gutter test run buttons |
| **Backend / Processing** | `[ORIGINAL]` HI test output parsers for xUnit XML, NUnit XML, MSTest TRX, Jest JSON, Cargo test output, Python unittest/pytest; `[LIMITATION]` test frameworks must be installed — HI detects and reports missing frameworks |
| **Acceptance Test** | .NET xUnit project with 3 tests (1 failing); run all — tree shows 2 green, 1 red; click failing test — navigates to failing assertion; fix assertion, rerun — all 3 green |
| **Implementation (2026-12-29)** | **PARTIAL.** The Code workspace Test module discovers test source files recursively (with dependency folders skipped), runs detected test-group tasks through HI's Rust engine with cancellation, and parses Node TAP, Cargo, pytest, Jest JSON, xUnit XML and TRX output into pass/fail/skipped items grouped by file with click-through navigation. Per-test execution, failing-assertion line extraction, coverage overlays, test debugging and rerun-failed remain. |

### CD-11: .NET SDK Integration

| Field | Value |
|---|---|
| **Capability** | Detect installed .NET SDK; report SDK version and installed workloads; solution (.sln/.slnx) and project (.csproj/.fsproj) detection and tree display; project dependencies tree; project creation wizard from the installed template list; restore with NuGet package restore progress; build with MSBuild output parsed to Problems; run with process management; test with results feeding the Test Explorer; publish with profile selection; pack; NuGet package browser: list installed packages, show outdated, add package, remove package; user secrets: set/list/remove; format on save |
| **Home Environment** | Code |
| **Also Accessible From** | — |
| **HI Interface** | Code → .NET panel; command palette .NET commands; task profiles auto-generated from detected projects |
| **Backend / Processing** | `[ENGINE: .NET SDK MIT]` — the dotnet toolchain is invoked as a general-purpose compiler/build tool, the same way HI invokes git; HI owns all project detection, task generation, output parsing, and UI; `[LIMITATION]` the .NET SDK must be installed — HI provides install guidance when missing |
| **Acceptance Test** | Create new console project via wizard; run build — binary produced; add NuGet package via browser — package appears in restored dependencies; run tests — result appears in Test Explorer |
| **Implementation (2026-12-29)** | **PARTIAL.** Code workspace .NET module detects the local SDK, lists `.sln/.slnx/.csproj/.fsproj`, creates console/classlib/xUnit/NUnit/MSTest projects with a validated name, and runs build/test/run through HI's Rust engine with cancellation, output, exit code and clickable MSBuild problems. Package browser, restore progress, publish/pack, user-secrets and workload/version reporting remain. |

### CD-12: REST/HTTP Client

| Field | Value |
|---|---|
| **Capability** | HTTP request editor: method selector (GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS); URL input with environment variable substitution; headers editor (add/remove, enable/disable); body types: none, JSON (syntax-highlighted editor), form-urlencoded (key/value pairs), multipart/form-data, raw text, binary file; response viewer: status code, status text, response time, headers, body (JSON tree and raw, syntax-highlighted); save request to workspace (.hi-http file); named request collections (folder structure); environment variables (dev/staging/prod sets); history of recent requests. **Implemented 2026-12-29:** REST/HTTP client panel in Code → HTTP with a method selector (GET, POST, PUT, PATCH, DELETE, HEAD), URL validation (http/https only), header editor, request body for non-GET/HEAD, Send through `http_request`, and a response view with status tone, duration, headers, pretty-printed JSON body and a truncation notice; requests are saved by name in `http/requests.json` in the Code workspace (load and delete supported). **Remaining:** OPTIONS method, variable substitution and environments, form-urlencoded/multipart body types, `.hi-http` files, collections/folders, request history and response search |
| **Home Environment** | Code |
| **Also Accessible From** | Shared Infrastructure (test service health endpoints) |
| **HI Interface** | Code → HTTP Client panel |
| **Backend / Processing** | `[ORIGINAL]` HI HTTP request surface on the ServiceAdapter request primitive |
| **Acceptance Test** | POST to `https://httpbin.org/post` with JSON body `{"name":"HI"}`; response shows status 200, body echoes the JSON; save request; reopen HI — saved request present in collection |

### CD-13: Notebooks — Read-Only Display

| Field | Value |
|---|---|
| **Capability** | Open .ipynb files; display notebook as read-only with rendered Markdown cells, source-highlighted code cells, and static output cells (text, image, HTML table, error); export notebook as Markdown. **Implemented 2026-12-28:** HI notebook viewer opens `.ipynb`, renders Markdown cells, syntax-highlighted code cells (language mapped from the notebook kernelspec via `languageForNotebook`), execution counts, and static outputs (stream, text, image, sanitised HTML, error), rejects malformed notebooks, and exports Markdown from the viewer. **Remaining:** command-palette export entry |
| **Home Environment** | Code |
| **Also Accessible From** | Research (view analysis notebooks) |
| **HI Interface** | Code → open .ipynb → notebook viewer; command palette "Export as Markdown" |
| **Backend / Processing** | `[ORIGINAL]` HI notebook renderer; Markdown cell rendering via `[LIB: marked MIT]`; `[LIMITATION]` interactive cell execution requires a Jupyter kernel and is out of scope for this phase — code blocks render as formatted listings |
| **Acceptance Test** | Open sample .ipynb with Markdown, Python code, and text output cells — all three cell types render correctly; export as Markdown — file contains Markdown and code blocks |

### CD-14: Optional Service — Gitea Connector

| Field | Value |
|---|---|
| **Capability** | Configure Gitea server URL and personal access token; browse repositories owned by or accessible to the user; view repository file tree (read-only); list issues with labels, assignees, state; create issue with title and body; list pull requests with status and reviewer count; view PR diff (read-only); add PR comment; view Actions workflow runs and their status; trigger workflow run manually |
| **Home Environment** | Code |
| **Also Accessible From** | Shared Infrastructure (service registry) |
| **HI Interface** | Code → Gitea panel; Settings → Services → Gitea |
| **Backend / Processing** | `[SERVICE: Gitea MIT]` HI ServiceAdapter → Gitea REST API; token stored in the OS credential store |
| **Acceptance Test** | Configure Gitea URL and token; list repositories — matches the Gitea instance; open issue list for a repo — issues with correct labels; create issue — appears in Gitea |

### CD-15: Withdrawn — IntelliJ IDEA Application Handoff

| Field | Value |
|---|---|
| **Capability** | Withdrawn. HI does not provide an "Open project in IntelliJ" action or any external IDE handoff. This identifier is retained only for traceability and defines no product interface, no roadmap work, and no capability. Theia and IntelliJ are reference study only. General-purpose developer toolchains (compilers, Git, language servers, debug adapters, test frameworks) remain optional user tools under CD-3, CD-7, CD-8, and CD-10. |
| **Home Environment** | Code |
| **Also Accessible From** | — |
| **HI Interface** | None — no entry appears in any menu, toolbar, command palette, settings, or roadmap. |
| **Backend / Processing** | `[WITHDRAWN]` No detection, launch, dependency, or engine call. |
| **Acceptance Test** | No "Open in IntelliJ" action exists anywhere in HI; all Code workflows pass in HI without any external IDE |

---

## DESIGN ENVIRONMENT
### Source projects: GIMP · Krita · Inkscape · Scribus · Penpot · Sculta

---

### DS-1: Raster Editor — Image Operations and Transform

| Field | Value |
|---|---|
| **Capability** | New image (width, height, background colour, resolution); open image from workspace or OS dialog (PNG, JPEG, WebP, TIFF, BMP, GIF); crop to selection or to specific dimensions; resize image (width/height with aspect lock, percent, resample: nearest, bilinear, bicubic, Lanczos); resize canvas without resampling; rotate 90°/180°/270°; arbitrary rotation (degrees, expand canvas, background fill); flip horizontal/vertical; shear; perspective transform (drag corner handles); image mode: RGB, Grayscale, Indexed colour (256 palette); bit depth: 8-bit, 16-bit per channel; colour profile: assign sRGB, Adobe RGB, embed profile; flatten; duplicate image |
| **Home Environment** | Design |
| **Also Accessible From** | Office (quick image edit for document images) |
| **HI Interface** | Design → Raster → editor canvas; Image menu; Transform toolbar |
| **Backend / Processing** | `[ORIGINAL]` HI raster image model and transform pipeline with pixel operations in the Rust backend; raster decode/encode via `[LIB: image-rs MIT]`; `[LIMITATION]` 16-bit per channel operations are supported in memory but export is 16-bit TIFF only — JPEG and PNG are downsampled to 8-bit on export |
| **Acceptance Test** | Open JPEG, crop to 800×600 (bicubic), rotate 23°, convert to grayscale, export as 16-bit TIFF — output file is 800×600 grayscale at declared resolution |
| **Implementation (2026-12-29)** | **PARTIAL.** The Design Raster module loads a workspace PNG/JPEG/WebP/BMP/GIF/SVG through a canvas, applies a pure-box blur and 90-degree clockwise rotation or vertical/horizontal flips, and saves a flattened PNG to a new workspace path. The source is never overwritten. Preview caps images at 1200px; crop, arbitrary-angle rotation, resize, modes, profiles and 16-bit export remain. |

### DS-2: Raster Editor — Colour Adjustments (Non-destructive)

| Field | Value |
|---|---|
| **Capability** | Adjustment layers (non-destructive, applied above the layer stack): Brightness/Contrast; Levels (black/white/midpoint input, black/white output per channel RGB+individual); Curves (per-channel curve with control points); Hue/Saturation/Lightness (master + individual colours; colourise mode); Colour Balance (shadows/midtones/highlights with preserve luminosity); Vibrance; Exposure (stops, offset, gamma); Shadows/Highlights; Threshold; Posterise; Desaturate; Invert; Gradient Map; Photo Filter; Channel Mixer; Selective Colour; Auto colour/levels/contrast; White balance picker; direct adjustments (non-layered) also available via Image menu |
| **Home Environment** | Design |
| **Also Accessible From** | — |
| **HI Interface** | Design → Raster → Adjustments panel; Layer → New Adjustment Layer |
| **Backend / Processing** | `[ORIGINAL]` HI colour adjustment pipeline — per-pixel arithmetic in the Rust backend |
| **Acceptance Test** | Add Curves adjustment layer, pull mid-tone down, add Hue/Saturation layer, shift hue +30°; both adjustments visible in preview; toggle adjustment layer off — image returns to original; export PNG — both adjustments baked into output |
| **Implementation (2026-12-29)** | **PARTIAL.** A non-destructive pixel pipeline previews brightness, contrast, saturation, grayscale, sepia, invert and box blur against the source image. Export flattens the current pipeline to a new PNG. The pipeline is recomputed from the original pixels; adjustment layers, curves, levels, per-channel controls and the remaining adjustments are not present. |

### DS-3: Raster Editor — Layers and Compositing

| Field | Value |
|---|---|
| **Capability** | Layers panel: add paint layer, duplicate, delete, rename, reorder (drag), group layers, merge down, merge visible, flatten image; layer blend modes: Normal, Dissolve, Darken, Multiply, Colour Burn, Linear Burn, Darker Colour, Lighten, Screen, Colour Dodge, Linear Dodge (Add), Lighter Colour, Overlay, Soft Light, Hard Light, Vivid Light, Linear Light, Pin Light, Hard Mix, Difference, Exclusion, Subtract, Divide, Hue, Saturation, Colour, Luminosity; layer opacity; fill opacity; layer locking (all, pixels, position, transparency); layer masks: add from selection, white/black, disable/enable, delete, apply; clipping mask; layer styles (drop shadow, inner shadow, outer glow, inner glow, bevel and emboss, stroke, colour overlay, gradient overlay, pattern overlay, satin) |
| **Home Environment** | Design |
| **Also Accessible From** | — |
| **HI Interface** | Design → Raster → Layers panel |
| **Backend / Processing** | `[ORIGINAL]` HI compositing engine — per-pixel blend-mode arithmetic in the Rust backend |
| **Acceptance Test** | Stack 3 layers with Multiply blend, add mask to layer 2 (paint black to hide region), set Overlay on layer 3 — composited result correct; export PNG — flattened correctly |
| **Implementation (2026-12-29)** | **PARTIAL.** HI's compositor mixes a fill layer into the raster image with opacity and Normal, Multiply, Screen or Overlay blend modes, gated by a radial or linear mask. Masks export as grayscale PNG; the combined image exports as PNG. A single fill layer only; paint layers, arbitrary masks, layer ordering/groups, the other blend modes and styles remain. |

### DS-4: Raster Editor — Selection Tools and Channels

| Field | Value |
|---|---|
| **Capability** | Rectangular selection; elliptical selection; single row/column selection; free-hand lasso; polygonal lasso; magnetic lasso (edge-snapping); magic wand (tolerance, contiguous/all similar, anti-alias); quick selection brush; select by colour range (fuzziness, sample colours); select subject (edge-aware); select all (Ctrl+A); deselect; reselect; inverse selection; refine edge (smooth, feather, contract/expand, shift edge); modify selection: grow, shrink, border, smooth, expand, contract; feather selection; transform selection; save selection to channel; load selection from channel; channels panel (view RGB channels individually, create alpha channel from selection) |
| **Home Environment** | Design |
| **Also Accessible From** | — |
| **HI Interface** | Design → Raster → selection toolbar; Select menu; Channels panel |
| **Backend / Processing** | `[ORIGINAL]` HI selection model (per-pixel bitmask) and marching-ants renderer; `[LIMITATION]` select subject uses a rule-based edge-detection heuristic rather than a machine-learned segmentation model |
| **Acceptance Test** | Use magic wand on solid background, refine edge (feather 2px), inverse, copy to new layer — foreground object isolated with soft edge; save as channel; load channel as selection — selection restored |
| **Implementation (2026-12-29)** | **PARTIAL.** The Design Raster editor supports drag-created rectangle/ellipse regions, select-all, clear, 0–40px feathering, constrained preview/PNG export within the selection, and grayscale selection-mask PNG export. The selection overlay is a dashed canvas outline. Magic wand, lasso/subject tools, invert/reselect, grow/shrink, transform, channels and loading a channel remain. |

### DS-5: Raster Editor — Painting and Retouching Tools

| Field | Value |
|---|---|
| **Capability** | Paintbrush (size, hardness, opacity, flow, spacing, angle, roundness, scatter, texture, dynamics: fade, velocity, simulated pen pressure); pencil (hard edge); eraser (brush, pencil, block modes); clone stamp (source point, aligned/non-aligned, sample all layers); healing brush (source point, texture blending); spot healing brush (small-region fill); patch tool; dodge tool (shadows/midtones/highlights, strength); burn tool; sponge (saturate/desaturate); smudge; blur/sharpen brush; gradient tool (linear, radial, angle, reflected, diamond; foreground-to-background, foreground-to-transparent, custom); paint bucket (fill with colour or pattern, tolerance); text tool (rasterised text layer); colour picker (point or averaged sample) |
| **Home Environment** | Design |
| **Also Accessible From** | — |
| **HI Interface** | Design → Raster → tool palette; Tool Options bar |
| **Backend / Processing** | `[ORIGINAL]` HI dab-based brush renderer; `[LIMITATION]` hardware pen pressure requires the OS tablet driver (Windows Ink) — simulated from cursor velocity for mouse input |
| **Acceptance Test** | Soft paintbrush stroke; clone stamp copies region; healing brush removes blemish; gradient across canvas — all visible in export PNG |
| **Implementation (2026-12-29)** | **PARTIAL.** The Design Paint module loads a blank or selected image canvas, renders radial stamp dabs with adjustable size, hardness, opacity, spacing and colour, supports eraser dabs, keeps eight undo snapshots, and exports a new PNG (or `painting.png`). Brush presets load from and save to `.hi/brushes.json`. Clone stamp, healing, retouching, gradient, bucket fill, text and other tools remain. |

### DS-6: Raster Editor — Filters

| Field | Value |
|---|---|
| **Capability** | Blur: Gaussian (radius 0.1–500px), box, motion (angle, distance), radial (spin/zoom), lens, surface, average, median; Sharpen: unsharp mask (amount, radius, threshold), smart sharpen, high pass; Noise: add (Gaussian/uniform, monochromatic), reduce, despeckle, dust and scratches; Distort: ripple, wave, zigzag, polar coordinates, shear, displace, pinch, punch, spherise, twirl, lens distortion, liquefy (warp, bloat, pucker); Stylize: emboss, edge detection, trace contour, wind, solarise, tiles, oil paint, poster edges; Artistic: chalk and charcoal, charcoal, chrome, cutout, dry brush, film grain, fresco, neon glow, paint daubs, palette knife, plastic wrap, rough pastels, sponge, underpainting, watercolour; Render: clouds, difference clouds, lens flare, lighting effects, fibers; Texture: craquelure, grain, mosaic tiles, patchwork, stained glass, texturiser; gallery filters with live preview |
| **Home Environment** | Design |
| **Also Accessible From** | — |
| **HI Interface** | Design → Raster → Filters menu; Filter Gallery dialog with preview |
| **Backend / Processing** | `[ORIGINAL]` HI filter pipeline — convolution kernels and pixel operations in the Rust backend; `[LIMITATION]` GPU acceleration is not implemented in this phase; liquefy uses a simplified warp heuristic |
| **Acceptance Test** | Apply Gaussian blur (radius 10), then unsharp mask (120%, 1px, 0 threshold) — preview matches output; apply motion blur — directional blur visible in export |
| **Implementation (2026-12-29)** | **PARTIAL.** The Design Raster editor's Filter gallery offers Gaussian blur, unsharp mask with amount and threshold, motion blur with angle, median, deterministic monochrome/colour noise, Sobel edge detection, posterize and solarize. The active filter is a live non-destructive stage; preview and PNG export share one pipeline and selections restrict its application. Radius/distance are capped at 30px for responsiveness. The broader blur, distortion, stylize, artistic, render and texture families, Rust-side filtering and GPU acceleration remain. |

### DS-7: Digital Painting — Brush Engine

| Field | Value |
|---|---|
| **Capability** | Brush engine parameters: tip type (round soft, round hard, flat, fan, custom bitmap); size (absolute px, percent); opacity; flow; hardness; spacing; angle (locked or direction); roundness; scatter (amount, count, jitter); texture (pattern, scale, depth, blend mode); colour dynamics: foreground/background jitter, hue, saturation, brightness jitter, purity; transfer: opacity jitter (control: fade, pressure, velocity); other: noise, wet edges, airbrush, smoothing; brush presets (save, load, rename, delete, import basic .abr tips); brush stabiliser (weighted moving average) |
| **Home Environment** | Design |
| **Also Accessible From** | — |
| **HI Interface** | Design → Paint → Brush engine panel; Tool Options bar |
| **Backend / Processing** | `[ORIGINAL]` HI dab-based brush engine with parameter system; `[LIMITATION]` hardware pen pressure requires Windows Ink; simulated from velocity for mouse; .abr import supports basic round/hard tips — complex dynamics presets may not transfer faithfully |
| **Acceptance Test** | Create custom brush preset (scattered round, opacity jitter on velocity), save preset, reload — brush behaves identically in a new session; import a simple .abr file — round brush tip renders correctly |
| **Status (2026-12-29)** | **PARTIAL** — `app/src/lib/brush.ts` now carries a dab-based dynamics model: tip types (round soft, round hard, flat, fan), flow, angle, roundness, scatter amount and dab count, opacity/hue/brightness jitter, weighted-average stabilizer, seeded PRNG and stroke interpolation; `PaintEditor` renders scattered/jittered dabs and exposes the new controls plus preset rename/new/delete. Verified by `app/tests/brush.test.ts` (9 tests). **Remaining:** custom bitmap tips and `.abr` import, texture patterns, pressure/velocity transfer, wet edges, airbrush, noise, foreground/background colour dynamics. |

### DS-8: Digital Painting — Animation Timeline

| Field | Value |
|---|---|
| **Capability** | Timeline panel: frame list (add, delete, duplicate, reorder); onion skin (1–5 frames before in blue, 1–5 after in red, opacity); playback (play/pause/stop, loop toggle, 1–60 fps); frame duration per frame; layer visibility per frame; audio layer (import WAV/MP3, sync to frames — preview only); export: animated GIF, animated WebP, animated APNG, PNG image sequence, MP4 when ffmpeg is installed |
| **Home Environment** | Design |
| **Also Accessible From** | — |
| **HI Interface** | Design → Paint → Timeline panel (bottom dock) |
| **Backend / Processing** | `[ORIGINAL]` HI animation frame model; GIF encoding via `[LIB: gifenc MIT]`; MP4 export via `[ENGINE: ffmpeg LGPL-2.1+]` as a general-purpose media codec when the user has it installed — subject to licensing review of the exact binary; `[LIMITATION]` audio is preview-only in canvas; MP4 requires the user-installed ffmpeg binary |
| **Acceptance Test** | Create 8-frame animation at 12fps, enable onion skin — previous and next frames visible; export as animated GIF — file plays at 12fps with correct frame order |
| **Implementation (2026-12-29)** | **PARTIAL.** Design → Animation loads a selected image or a blank canvas, paints soft brush dabs into individual frames, adds/duplicates/deletes and selects frames, and plays/stops at 1–24fps. GIF89a export uses HI's own 216-colour web palette and LZW encoder; a generated two-frame fixture was decoded by Pillow with the expected dimensions, frame count, 100ms duration and colours. Onion skin, reordering, per-frame timing, layer visibility, audio and WebP/APNG/PNG-sequence/MP4 export remain. |

### DS-9: Vector Editor — Drawing Tools and Paths

| Field | Value |
|---|---|
| **Capability** | Pen tool: click for straight segment, drag for Bezier curve handle; click existing anchor to close path; convert open path to closed; rubber band preview; Node tool: select node(s), move, add node (double-click on path), delete node, convert node type (smooth/cusp/symmetric); align nodes horizontally/vertically; break path at node; join path endpoints; simplify path (tolerance); smooth path; reverse path direction; stroke to path; object to path; combine paths; break apart |
| **Home Environment** | Design |
| **Also Accessible From** | Architecture Drawing (overlay annotation on drawings) |
| **HI Interface** | Design → Vector → pen tool, node tool in toolbar |
| **Backend / Processing** | `[ORIGINAL]` HI Bezier path model and SVG path serialisation |
| **Acceptance Test** | Draw S-curve (4 nodes with handles), add a node at midpoint, convert to cusp, delete an end node — shape updates correctly; export SVG — `<path d="...">` matches drawn geometry |
| **Implementation (2026-12-29)** | **PARTIAL.** Design → Vector has select/node/rectangle/ellipse/pen tools. Pen supports click straight anchors, drag-created symmetric handles, close/finish path and rubber-band preview. Node editing supports move, midpoint insertion with de Casteljau splitting, delete, cusp/symmetric conversion, close/open and reverse. Paths save as editable SVG and load from Design SVGs. Simplify/smooth, break/join, stroke-to-path, object-to-path, combine/break-apart, general path booleans and Architecture overlay reuse remain. |

### DS-10: Vector Editor — Shapes, Text, and Typography

| Field | Value |
|---|---|
| **Capability** | Shape tools: rectangle (corner radius per corner), ellipse/arc (start/end angle for pie/arc), polygon (3–64 sides), star (inner/outer radius, spokes), spiral (turns, divergence), 3D box (depth, perspective angle), connector (orthogonal, curved, arrowheads); text tool: click for point text, drag for area text; font selection (system fonts + bundled web fonts); size, weight (100–900), style (normal/italic), letter spacing, line height, word spacing; baseline shift; superscript/subscript; underline/strikethrough; text colour; text on path (snap baseline to any path); flowed text in a shape frame; convert text to path; text alignment; spell check in vector labels |
| **Home Environment** | Design |
| **Also Accessible From** | — |
| **HI Interface** | Design → Vector → shape toolbar; Text tool; Type menu |
| **Backend / Processing** | `[ORIGINAL]` HI vector shape model and SVG text serialisation; font metrics and text-on-path layout via `[LIB: opentype.js MIT]` |
| **Acceptance Test** | Draw a circle, type "DESIGN" on its path — text curves along circle in SVG export; create area text in rectangle frame with overflow indicator |
| **Implementation (2026-12-29)** | **PARTIAL.** Vector editing supports rectangle and ellipse creation and editable text objects (content, size, family, weight, letter spacing) with SVG export/import. Typography remains point text; text-on-path, area text/overflow, polygon/star/spiral/connector/3D box, arc and per-corner radius controls remain. |

### DS-11: Vector Editor — Boolean Operations, Effects, and Object Management

| Field | Value |
|---|---|
| **Capability** | Boolean path operations: union, difference, intersection, exclusion (XOR), division, cut path; fill types: none, solid colour, linear gradient (stops, angle), radial gradient (stops, focal point), mesh gradient, pattern; stroke: solid colour, width, cap (butt/round/square), join (miter/round/bevel), dashes (preset or custom), markers (arrowheads — start/mid/end); opacity (master, fill, stroke separately); filters: Gaussian blur, drop shadow, inner shadow, colour matrix, displacement map, turbulence, morphology; blend modes (CSS compositing modes); align and distribute; object ordering; group/ungroup; clip to shape; mask (alpha from shape opacity) |
| **Home Environment** | Design |
| **Also Accessible From** | — |
| **HI Interface** | Design → Vector → Object menu; Align panel; Fill/Stroke panel; Filters panel; Layers panel |
| **Backend / Processing** | `[ORIGINAL]` HI boolean geometry engine (polygon clipping algorithm) and SVG filter serialisation |
| **Acceptance Test** | Two overlapping rectangles: apply Union (single merged shape), Difference (subtracted hole), Intersection (overlap region only) — each produces the correct SVG path; gradient fill with 3 stops exports to SVG `<linearGradient>` |
| **Implementation (2026-12-29)** | **PARTIAL.** Union, difference, intersection and exclusion are implemented for exactly two selected axis-aligned rectangles and replace them with one compound path object; geometry is checked by area tests. A single compound path keeps the SVG correct, although it is intentionally not a minimal single contour. General curved-path booleans, divide/cut, gradients, patterns, stroke caps/joins/dashes/markers, filters, blend modes, align/distribute, groups, clipping/masking and ordering remain. |

### DS-12: Page Layout Editor

| Field | Value |
|---|---|
| **Capability** | Multi-page document (add, delete, reorder pages, thumbnail navigator); master pages (create, apply, edit master independently); text frames (linked flow across frames — overflow indicator, link, unlink); image frames (place image, fit: frame, proportional, crop fill, centre); shape frames; drawing tools on the layout canvas; paragraph styles and character styles (create, edit, apply, import/export); baseline grid (show/hide, align); page size (preset + custom), margins, bleed, slug, crop marks; colour management: assign document profile (RGB/CMYK), spot colour management, Pantone name lookup; preflight checker (font embedding, image resolution, colour mode, overprint, transparency); export PDF (1.4/1.5/1.6, PDF/X-3, PDF/X-4, embedded fonts, compression, colour conversion, layers, marks and bleed); EPS export; SVG export; image export (PNG, TIFF, JPEG) |
| **Home Environment** | Design |
| **Also Accessible From** | Research (academic poster layout), Office (newsletter/brochure layout) |
| **HI Interface** | Design → Layout → page canvas with frame tools toolbar |
| **Backend / Processing** | `[ORIGINAL]` HI page layout engine (frame model, text flow, baseline grid); PDF export base via `[LIB: pdf-lib]`; `[LIMITATION]` CMYK output relies on an HI RGB→CMYK conversion with an ICC profile — native non-destructive CMYK editing is not supported in this phase; pdf-lib does not validate PDF/X conformance — HI writes the required PDF/X metadata and OutputIntent and recommends independent verification (e.g. veraPDF) |
| **Acceptance Test** | A3 two-column layout: master page with page number and logo; linked text frames (3 frames, text flows through all); export PDF/X-3 — file contains embedded fonts, OutputIntent, TrimBox matching page size |
| **Implementation (2026-12-29)** | **PARTIAL.** Design → Layout has a two-page landscape A3 demo, page add/delete/reorder, a brand/page-number master, linked text-frame flow, overflow preflight, save/load of HI layout JSON and PDF export. PDF export embeds a DejaVu Sans subset and in PDF/X-3 mode writes the sRGB ICC OutputIntent, PDF/X metadata, TrimBox and crop marks. PDF/X conformance is not independently certified; full DTP features (image/shape frames, paragraph/character styles, editable master objects, colour/spot management, EPS/PNG/TIFF/JPEG) remain. |

### DS-13: Interface Design Canvas

| Field | Value |
|---|---|
| **Capability** | Artboards/frames with device presets (phone, tablet, desktop resolutions, custom); nested frames; components: create main component, instances, override text/image/colour in instance, swap component, detach instance; variants: group components by variant properties (state, size, theme), variant picker on instance; design tokens: colour, typography, spacing, opacity, shadow tokens defined in token sets and applied to objects; constraints: fix to edges/centre, scale; flex auto-layout (direction, alignment, padding, gap, wrap); grid layout; prototype interactions (on-click/hover/press/drag/scroll); navigation actions (navigate, open/close overlay, back, scroll to); transitions (instant, dissolve, smart animate, slide/push); prototype preview mode; inspect mode (dimensions, padding, fill, stroke, radius, text styles as copyable CSS) |
| **Home Environment** | Design |
| **Also Accessible From** | Code (inspect mode for CSS handoff) |
| **HI Interface** | Design → UI → canvas; Components panel; Prototype panel; Inspect panel |
| **Backend / Processing** | `[ORIGINAL]` HI-owned interface design canvas |
| **Acceptance Test** | Create component "Button" with variant property "state" (default, hover, disabled); place 2 instances, set state to hover on one — instance shows hover variant; inspect mode shows correct CSS for each state |
| **Implementation (2026-12-29)** | **PARTIAL.** Design → Interface provides phone/tablet/desktop/custom artboards, component creation and editing of state variants, instance placement, per-instance state selection, text and fill overrides, additional variant states and copyable CSS for the selected variant. Nested frames, component swap/detach, multi-property variants, token sets, constraints, auto-layout, grid layout, prototype interactions/transitions/preview and full inspect dimensions/padding remain. |

### DS-14: Colour Palette Extraction and Library

| Field | Value |
|---|---|
| **Capability** | Extract dominant palette from any raster image (5–10 swatches using median-cut or k-means quantisation); copy swatch as hex, RGB, HSL, HSV; save palette as named set; colour library panel: view saved palettes, apply swatch to object fill/stroke; create gradient from two swatches; export palette as ASE, JSON, CSS custom properties, SCSS variables; import palette from ASE or JSON |
| **Home Environment** | Design |
| **Also Accessible From** | Office (match brand colours), Architecture Drawing (material colour reference) |
| **HI Interface** | Design → Asset → Palette panel; right-click any image → Extract Palette |
| **Backend / Processing** | `[ORIGINAL]` HI colour quantisation in Rust; ASE binary serialisation |
| **Acceptance Test** | Extract palette from JPEG — 5+ distinct swatches; apply one swatch to a vector fill; export as SCSS variables — file contains a variable per swatch with correct hex value |
| **Implementation (2026-12-29)** | **PARTIAL.** The Design asset inspector extracts 5–10 dominant colours in the HI-owned Rust median-cut quantiser (`app/src-tauri/src/palette.rs`, command `extract_image_palette`): pixels with alpha below 16 are counted as transparent and skipped, the rest are histogrammed into 5-bit colour cells, the colour cube is split at population-weighted medians until the requested swatch count (clamped to 5–10) is reached, and large images are box-filtered to 256 px first; the result is deterministic and the inspector shows how many pixels were sampled and skipped. Outside Tauri the small TypeScript sampler remains as the browser fallback. Swatches show hex and click-to-copy, and are listed with RGB/HSL/HSV detail. Palettes are saved to `.hi/palettes` through WorkspaceStore as JSON, CSS custom properties, SCSS variables or an Adobe Swatch Exchange (ASE) binary written by HI, under a palette name field (Save As asks before overwriting an existing name). The Colour library reloads saved JSON/ASE palettes, renames them (with a conflict prompt when the name exists) and deletes them after confirmation. The collected palette appears in the Vector editor where a swatch click sets the object fill or stroke, and two swatches plus an angle build a linear gradient that round-trips through SVG `<linearGradient>`. The ASE reader decodes RGB, CMYK, grey and LAB entries; LAB (D50) is converted to sRGB. Remaining: the right-click "Extract Palette" entry point, palette access from Office and Architecture Drawing, and a browser-only extraction path still used outside the desktop shell. |

### DS-15: 3D Modelling — HI Solid Modeller

| Field | Value |
|---|---|
| **Capability** | HI-owned 3D solid modelling surface: script editor with HI's own declarative modelling language (primitive–operation pipe syntax with unit declarations, named parts, variables, asserts); primitive solids: box, cylinder, sphere, cone, torus, wedge, prism; 2D sketch primitives extruded to solids: rectangle, circle, ellipse, slot, regular polygon; CSG boolean operations: union, difference, intersection; subdivision surfaces (Catmull-Clark) with crease control; modelling operations: bevel, shell/solidify, fillet, offset surface; material assignment (name, colour, metallic, roughness); lighting controls for preview rendering (ambient, directional, point lights); placement: absolute coordinates, relative placement on another part's face, polar and linear patterns; parametric variables and named parts; assert expressions (dimension checks with tolerances); watertight/manifold validation output; PNG preview rendering: HI-owned headless rasteriser (shaded with ambient occlusion, silhouette, orthographic quad-view or single-view); blueprint SVG: HI-owned dimensioned engineering drawing generator (top/front/side projections, dimension lines, scale bar); mesh export: GLB, OBJ, STL (binary and ASCII), 3MF, PLY via HI-owned serialisers; model inspection: bounding box, volume (divergence theorem), surface area, face count, vertex count, manifold check, wall thickness range, symmetry detection; lint: unused variables, unreachable operations, constraint violations |
| **Home Environment** | Design |
| **Also Accessible From** | Architecture Drawing (3D primitive creation for quick models), Code (script-driven model generation) |
| **HI Interface** | Design → 3D → script editor; Preview pane; Output panel (export files, inspection results, lint); Format Converter tab |
| **Backend / Processing** | `[ORIGINAL]` HI solid modelling engine: declarative language parser (HI-owned grammar), CSG kernel (original Rust implementation with manifold validation), subdivision-surface engine, lighting model, headless rasteriser, blueprint generator, mesh serialisers; `[LIMITATION]` near-tangent or coplanar boolean inputs may produce degenerate geometry — HI detects and reports this instead of silently continuing; GPU preview acceleration is P2; STEP/IGES export requires a full BREP kernel and is deferred; NURBS surfaces are not supported in this phase |
| **Acceptance Test** | Write HI modelling script: box 100×50×20mm with four subtracted corner cylinders r=5mm; run — PNG preview shows box with four holes, GLB file created in workspace, manifold check passes; blueprint SVG shows top/front/side projections with dimension annotations; convert GLB to STL — STL file created with correct geometry |
| **Implementation (2026-12-29)** | **PARTIAL.** The Design → 3D studio's parametric plate builder generates a 100×50×20 mm extruded box with four full-height corner-cylinder cutouts, an isometric canvas preview, edge/shell manifold inspection, signed volume, surface area, bounds and counts. It saves PNG/GLB, converts the saved GLB bytes to binary STL and writes a dimensioned top/front/side SVG blueprint. The contour approximates each cylinder with selectable segments. The modelling script grammar, general CSG primitives/operations, subdivision, materials/lighting, other mesh formats and further inspection/lint checks remain. |

### DS-16: Optional Service — Penpot External Connector

| Field | Value |
|---|---|
| **Capability** | Configure Penpot server URL and access token; list teams and projects; create a new Penpot file from an HI project; exchange SVG/PNG files through documented APIs; open a Penpot project or file in the system browser as an explicitly labelled external service link. HI MUST NOT embed a Penpot editor in a Folio WebView, tab, or iframe, and MUST NOT use Penpot's rendering or conversion engine to deliver HI Design capabilities |
| **Home Environment** | Design |
| **Also Accessible From** | — |
| **HI Interface** | Design → UI → Penpot projects (when configured) → "Open Penpot in system browser (external)"; Settings → Services → Penpot |
| **Backend / Processing** | `[SERVICE: Penpot MPL-2.0]` HI ServiceAdapter → Penpot REST API for external file exchange and project listing only; system browser opens the service UI; no embedded surface; no Penpot engine delivers HI capabilities |
| **Acceptance Test** | Configure Penpot URL and token — project list loads and "Open Penpot in system browser (external)" opens the default browser with an external-service label; no Penpot editor is embedded in HI; HI performs no Penpot conversion or rendering for design output; HI design canvas works without Penpot configured |

| **Implementation (2026-12-29)** | **PARTIAL.** Design → Penpot is a session-only external connector. It configures a validated HTTP(S) install URL and access token, lists teams/projects/files, creates a file in a project, uploads a Design-workspace SVG or PNG through the media endpoint, and opens the selected project with the system browser labelled "Open Penpot in system browser (external)". Penpot is listed in Settings → Services. There is no iframe/editor/rendering dependency. API methods and multipart upload are covered by tests with a mock transport; no live Penpot instance was exercised, so version compatibility, permissions and real upload responses remain unverified. Downloading Penpot files back into HI is not implemented. |

### DS-17: Withdrawn — GIMP, Krita, Inkscape, Scribus Application Handoffs

| Field | Value |
|---|---|
| **Capability** | Withdrawn. HI does not provide "Open in GIMP", "Open in Krita", "Open in Inkscape", or "Open in Scribus" actions or any external application handoff. This identifier is retained only for traceability and defines no product interface, no roadmap work, and no capability. All Design editing happens in HI-owned surfaces (DS-1 through DS-13). |
| **Home Environment** | Design |
| **Also Accessible From** | — |
| **HI Interface** | None — no entry appears in any menu, toolbar, command palette, settings, or roadmap. |
| **Backend / Processing** | `[WITHDRAWN]` No detection, launch, dependency, or engine call. |
| **Acceptance Test** | No external application handoff action exists anywhere in HI for Design; all Design workflows pass in HI without GIMP, Krita, Inkscape, or Scribus installed |

### DS-18: Withdrawn — Sculta CLI Handoff

| Field | Value |
|---|---|
| **Capability** | Withdrawn. HI does not provide an external Sculta action or invoke any external CLI to generate, open, or convert models. This identifier is retained only for traceability and defines no product interface, no roadmap work, and no capability. All 3D modelling and conversion happens in HI-owned DS-15. |
| **Home Environment** | Design |
| **Also Accessible From** | — |
| **HI Interface** | None — no entry appears in any menu, toolbar, command palette, settings, or roadmap. |
| **Backend / Processing** | `[WITHDRAWN]` No external launch, dependency, or engine call. |
| **Acceptance Test** | No external Sculta action exists anywhere in HI; all 3D modelling and export workflows pass in DS-15 without any external tool |

---

### DS-19: Shared Design Asset Library

| Field | Value |
|---|---|
| **Capability** | Browse image, SVG, 3D model, and font assets with previews, metadata, dimensions, colour profile, size, tags, and version history; create named asset collections; linked asset references (by asset ID and version) usable from Office, Research, Architecture Drawing, and Clinical without duplicating files; insert or embed a linked asset; update notification when the source asset changes; export asset; author and version assets through the WorkspaceStore |
| **Home Environment** | Design |
| **Also Accessible From** | Office, Research, Architecture Drawing, Clinical (non-PHI assets only) |
| **HI Interface** | Design → Assets → asset library; Insert → Asset from Design Library (cross-environment); command palette |
| **Backend / Processing** | `[ORIGINAL]` HI asset repository, link-reference model, and preview pipeline in the Rust backend; version history via WorkspaceStore snapshots |
| **Acceptance Test** | Create asset "Logo", insert a linked reference into an Office presentation; update the source asset — the presentation shows an update indicator and the new version after refresh; the asset file exists once in the workspace |
| **Implementation (2026-12-29)** | **PARTIAL.** Presentation editor has a Design asset picker that stores a versioned `{workspace, id, path, version}` reference instead of image bytes. Linked images are resolved from Design at render time in the editor, presenter and next-slide views. A source size/modification mismatch or missing file shows "source changed or missing"; Refresh link accepts the new version. Named collections, asset metadata/version browsing, Office/Research/Architecture/Clinical insertion beyond presentations, and linked-image round-trip export remain. |

---

## ARCHITECTURE DRAWING ENVIRONMENT
### Source projects: LibreCAD · FreeCAD · IfcOpenShell · Dynamo · rhino3dm

---

### AR-1: 2D CAD — Drawing Kernel and Tools

| Field | Value |
|---|---|
| **Capability** | Drawing tools: line (2 points, angle, horizontal, vertical, parallel at distance, perpendicular to entity, tangent to arc/circle, bisector); circle (centre+radius, 2-point diameter, 3-point, concentric, tangent to 1/2/3 entities); arc (3-point, centre+start+end angle, start+end+radius, concentric); ellipse; spline (control points or fit-through-points, degree 2–5); polyline (continuous segments, mix of lines and arcs); polygon (sides, inscribed/circumscribed, by edge); construction line (infinite xline, ray); point; hatch (predefined patterns ANSI/ISO/solid, custom pattern, angle, scale, boundary detection); coordinate entry: absolute Cartesian (X,Y), relative Cartesian (@dx,dy), absolute polar (dist<angle), relative polar (@dist<angle); ortho mode; polar tracking (N° increments); grid snapping; object snaps: endpoint, midpoint, centre, intersection, nearest, tangent, perpendicular, insertion, node, quadrant; running snaps vs click-snap; dynamic input at cursor; editable DXF import (R12–2018 common entities) into the HI drawing model |
| **Home Environment** | Architecture Drawing |
| **Also Accessible From** | Office (technical floor plan in a document) |
| **HI Interface** | Architecture Drawing → Drafting → 2D canvas with drawing toolbar; command bar; snap toolbar; status bar (coordinate display, ortho/polar/snap toggles) |
| **Backend / Processing** | `[ORIGINAL]` HI 2D CAD geometry kernel — entities as mathematical objects; `[ORIGINAL]` HI DXF reader/writer (DXF R2007 group-code format); no reference-project CAD library or engine |
| **Acceptance Test** | Draw floor plan: outer walls (parallel lines 200mm apart), corner connections (fillet or trim), 3 columns (circles r=300mm), window opening (arc); save as DXF R2007; open in a third-party DXF reader — all entities present with correct geometry and dimensions |
| **Status (2026-12-29)** | **PARTIAL** — `app/src/lib/cad-geometry.ts` adds the HI 2D geometry kernel: coordinate entry (absolute/relative Cartesian and polar), ortho and 15° polar tracking, grid snap, object snaps (endpoint/midpoint/centre/intersection), 2-point and 3-point circles, 3-point arcs, regular polygons, parallel offset, perpendicular, angle bisector and line intersections. `CadEditor` gains a command bar with snap/ortho/polar/grid toggles and the new constructors. Verified by `app/tests/cad-geometry.test.ts` (6 tests) plus the existing DXF round-trip tests. **Remaining:** on-canvas cursor drawing, constrained line tools (angle/horizontal/vertical/tangent/perpendicular), arc-segment polylines, splines, construction line/ray/point, ellipse tools, hatch boundary detection and patterns, fillet/trim/extend, full R12–2018 DXF coverage, dynamic input. |

### AR-2: 2D CAD — Layers, Blocks, Dimensions, and Hatches

| Field | Value |
|---|---|
| **Capability** | Layers: create, rename, delete, colour (256 ACI + RGB), line type (continuous, dashed, dotted, dash-dot), line weight, visibility, lock, print; set current layer; layer groups; dimension styles: text height, position, arrows (closed filled, open, tick, dot), precision (0–8 decimals), unit format (decimal, architectural, engineering, scientific, fractional), alternate units, tolerances; dimensions: linear, aligned, radial, diameter, angular, ordinate, arc length, continuous (chain), baseline; leader with multi-line text; tolerance; blocks: define (name, insertion base point, entities), insert (name, insertion point, scale X/Y/Z, rotation, explode on insert), attribute definition (tag, prompt, default, invisible/visible, preset, verify), redefine; block library panel (save/import/preview); hatch: pick boundary or select entities, predefined patterns, custom angle and scale, associative hatch |
| **Home Environment** | Architecture Drawing |
| **Also Accessible From** | — |
| **HI Interface** | Architecture Drawing → Drafting → Layers panel; Properties panel; Dimension toolbar; Block Library; Hatch dialog |
| **Backend / Processing** | `[ORIGINAL]` HI CAD layer/block/dimension model; `[ORIGINAL]` DXF layer/linetype/dimstyle/block/hatch serialisation |
| **Acceptance Test** | Layer "WALLS" (colour 2, dashed); block "COLUMN" (circle, insertion point at centre); insert 4 columns on "COLUMNS" layer; add aligned dimension — DXF export preserves layer, block definitions, attribute, and dimension style |
| **Status (2026-12-29)** | **PARTIAL** — Layer table with add, ACI colour, on/off visibility, rename and delete (entities move to layer 0); hidden layers are filtered from the preview and written as frozen flags that round-trip. Block definition from a selected entity, INSERT with base point/scale/rotation, BLOCK/INSERT DXF round-trip and expanded plotting. Aligned dimensions with offset and text override. Dimension styles (named, precision 0-8, unit formats decimal/architectural/engineering/scientific/fractional, symmetric tolerance, alternate units) written as a DIMSTYLE table; the dimension style name round-trips. Hatch patterns SOLID, ANSI31, ANSI37, GRID and DOTS with scale and angle, clipped to the boundary and rendered in the SVG preview and PDF plot; pattern data round-trips through DXF. `CadEditor` exposes layer, block, hatch and dimension style controls. Verified by `app/tests/drawing.test.ts` (9 tests), `app/tests/cad-hatch.test.ts` (4 tests) and `app/tests/cad-dimension.test.ts` (6 tests). **Remaining:** layer linetypes/lineweights/lock, associative dimensions, chain/baseline dimensions, leader text, hatch boundary detection/associative hatch, block attributes, redefine, library panel. |

### AR-3: 2D CAD — Modify and Edit Tools

| Field | Value |
|---|---|
| **Capability** | Move; copy (single/multiple); rotate (angle or two points, copy toggle); scale (factor or reference length, copy toggle); mirror (two points, copy toggle); offset (distance or through-point, layer source); trim to cutting edges; extend to boundary; chamfer (distance×distance or distance×angle, polyline mode); fillet (radius, polyline, trim modes); array: rectangular (rows, columns, spacings, angle) and polar (centre, count, fill angle, rotate items); explode (block, polyline, dimension, spline); stretch (crossing window, displacement); break at two points; break at first point; join (merge collinear lines/arcs into polyline); reverse polyline direction; change entity properties; match properties; delete; per-drawing undo/redo stack (100 steps) |
| **Home Environment** | Architecture Drawing |
| **Also Accessible From** | — |
| **HI Interface** | Architecture Drawing → Drafting → Modify toolbar |
| **Backend / Processing** | `[ORIGINAL]` HI CAD modify engine — geometric transformations on entity objects |
| **Acceptance Test** | Draw 5 lines; trim to intersection; polar array of a circle (8 copies, 360°); fillet two perpendicular lines (r=50mm); mirror a block — DXF output contains all expected entities |
| **Status (2026-12-29)** | **PARTIAL** — `app/src/lib/cad-modify.ts`: rotate, uniform scale, mirror across an axis, offset (line, circle, mitred polyline), rectangular arrays, line trim against a cutting line and a tangent line/line fillet construction. `CadEditor` expose rotate/scale/mirror/offset/array/trim for the selected entity. Verified by `app/tests/cad-modify.test.ts` (5 tests). **Remaining:** grip editing, copy with toggle, stretch, extend, break, join, chamfer, fillet in the editor canvas, polar arrays, explode, reference scaling, arc/polyline trim, undo stack. |

### AR-4: 2D CAD — Views, Layouts, and Plot

| Field | Value |
|---|---|
| **Capability** | Model space and paper space (layout tabs); create/rename/delete layouts; insert viewport in layout (scale, position, lock scale, per-viewport layer visibility override); plot setup (page size, orientation, plot area, plot scale, lineweight display, colour vs greyscale); PDF export from layout; DXF export; SVG export from current view |
| **Home Environment** | Architecture Drawing |
| **Also Accessible From** | — |
| **HI Interface** | Architecture Drawing → Drafting → Layout tabs; Print/Export button |
| **Backend / Processing** | `[ORIGINAL]` HI paper space and viewport model; PDF via `[LIB: pdf-lib]`; `[ORIGINAL]` SVG export from CAD geometry; `[LIMITATION]` raster-in-DXF round-trips (OLE objects, embedded 3D solids) are not supported |
| **Acceptance Test** | Model space drawing with layers; create layout, insert viewport at 1:50 scale; export layout as PDF — viewport content visible at correct scale |
| **Status (2026-12-29)** | **PARTIAL** — `app/src/lib/cad-layout.ts`: layouts (A4/A3/A2/Letter + orientation, create/rename/delete), viewports (paper position/size, model centre, 1:50 plot scale, scale lock, per-viewport layer override, fit-to-drawing). `plotLayoutPdf` draws each viewport clipped to its frame at the paper size (colour or greyscale; hidden layers excluded). `CadEditor` exposes layout tabs, paper selectors, viewport add/fit/remove, Plot layout PDF and Export SVG. Verified by `app/tests/cad-layout.test.ts` (6 tests) and the PDF page geometry check. Paper space also adds: plot window selection (model rectangle applied in `plotLayoutPdf` and in SVG), viewport visible-layer editor inputs in CadEditor, layout persistence to an HI-owned `<drawing>.layouts.json` file (`serializeLayouts`/`parseLayouts` with validation and sanitizing), and paper-space SVG export where each viewport is a nested SVG clipped at its frame at the plot scale (`renderLayoutSvg` in `app/src/lib/cad-layout-svg.ts`). Verified by 9 tests in `app/tests/cad-layout.test.ts`. **Remaining:** layout persistence inside the DXF/project file itself, scale-dependent annotation scaling, lineweight display and a PDF page setup dialog. |

### AR-5: IFC Model Viewer — Full Inspection

| Field | Value |
|---|---|
| **Capability** | Open IFC2x3, IFC4, IFC4.1, IFC4.3 files; spatial hierarchy tree: IfcProject → IfcSite → IfcBuilding → IfcBuildingStorey → IfcSpace → products; select element in tree → highlight in 3D view; element detail panel: IFC class, global ID, name, description, object type, predefined type, tag; property sets (Pset_* and custom) expanded as key/value pairs; quantity sets (Qto_*) with computed quantities; element types with shared properties; materials and material layer sets; classification references; relationship traversal (containment, aggregation, openings, void fills, associations); schema version display; file header metadata; unit system (length, area, volume, angle); element counts by IFC class; search/filter by IFC class, name, property value |
| **Home Environment** | Architecture Drawing |
| **Also Accessible From** | Research (building lifecycle case studies), Shared Infrastructure (asset model management) |
| **HI Interface** | Architecture Drawing → BIM → model tree; Property Inspector panel |
| **Backend / Processing** | `[ORIGINAL]` HI-owned ISO 10303-21 STEP parser and IFC schema layer in the Rust backend; HI owns all hierarchy building, property traversal, quantity presentation, search, and display logic; no reference-project IFC library or application is used |
| **Acceptance Test** | Open an IFC4 sample model: storey list correct, door and wall counts correct, Pset_WallCommon for a selected wall shows all properties, unit system reported as SI, file header metadata displayed |
| **Status (2026-12-29)** | **PARTIAL** — HI STEP engine (`app/src/lib/ifc.ts`, `app/src/lib/ifc-model.ts`) and `IfcViewer` in the Architecture Model review tab: header metadata, entity records, argument decoding, project/site/building/storey/space tree, contained elements, property and quantity sets, materials and layer sets, classifications, SI unit labels, class counts, text/class/property search and storey filter. Verified by `app/tests/ifc.test.ts` (6 tests). **Remaining:** IFC geometry rendering, relationship traversal (openings, voids), IFC4.3 schema additions, export/authoring. |

### AR-6: IFC Model Authoring

| Field | Value |
|---|---|
| **Capability** | Create new IFC4 files from scratch; build the IfcProject/IfcSite/IfcBuilding/IfcBuildingStorey hierarchy; create elements: IfcWall (placement, length, width, height, isExternal), IfcSlab (type, thickness), IfcColumn (profile, height), IfcBeam (profile, length), IfcDoor (width, height, operation type), IfcWindow (width, height), IfcSpace (area, volume), IfcOpeningElement; assign elements to storeys (IfcRelContainedInSpatialStructure); create aggregation relationships; assign property sets (Pset_WallCommon and custom); assign materials (IfcMaterial, IfcMaterialLayerSet); assign classification references; write IFC files (ASCII STEP format) |
| **Home Environment** | Architecture Drawing |
| **Also Accessible From** | — |
| **HI Interface** | Architecture Drawing → BIM → element creation toolbar; Properties panel (write mode) |
| **Backend / Processing** | `[ORIGINAL]` HI IFC writer: HI-owned generation of the IFC STEP text format — entity creation, relationship wiring, property set assignment, and schema compliance implemented in the Rust backend; round-trip verification decodes the written file through the HI-owned STRICT parser; `[LIMITATION]` geometry representation uses extruded solids — complex NURBS geometry is not authored in this phase; authoring targets IFC4 while IFC4x3 remains read-only |
| **Acceptance Test** | Create storey "Ground Floor" (elevation 0m); add 4 walls forming a rectangular room, 1 door, 1 window, and an IfcSpace with the correct area; export IFC4; reopen in the AR-5 viewer — storey, walls, door, window, and space all present with correct properties |

### AR-7: IFC Quantity Takeoff and BOQ

| Field | Value |
|---|---|
| **Capability** | Extract from an IFC model: walls (net/gross area, volume, length, count), slabs (area, volume, count), columns (count, total height), beams (count, total length), windows (count, total area), doors (count, total area), spaces (count, net floor area, net volume), openings (count); editable schedule with group-by-storey; sort by quantity or count; total row per category; custom row annotations; export schedule as CSV, XLSX, and PDF |
| **Home Environment** | Architecture Drawing |
| **Also Accessible From** | Office (cost estimation feed to spreadsheet) |
| **HI Interface** | Architecture Drawing → BIM → Quantities panel; Export button |
| **Backend / Processing** | `[ORIGINAL]` HI quantity extraction engine traversing the IFC entity graph (decoded by the HI-owned STEP parser) and applying HI-owned geometric and property algorithms to derive areas, volumes, lengths, and counts |
| **Acceptance Test** | IFC model with 10 walls of known dimensions, 2 slabs, 3 windows; run takeoff — wall net area totals match manual calculation (sum of length × height); CSV export contains all rows |

### AR-8: IFC Model Validation

| Field | Value |
|---|---|
| **Capability** | IDS-lite validator: author validation rules (require IFC class present, require Pset name on a class, require property name in Pset, require property value range, require classification reference); run validation on a loaded model; per-rule pass/fail with failing-element counts; click a failing rule — affected elements listed with global IDs; export validation report as CSV; built-in spatial containment consistency check |
| **Home Environment** | Architecture Drawing |
| **Also Accessible From** | — |
| **HI Interface** | Architecture Drawing → BIM → Validation panel; Rule editor |
| **Backend / Processing** | `[ORIGINAL]` HI IDS-lite rule engine and IFC query layer evaluating rules against the entity graph (decoded by the HI-owned STEP parser); `[LIMITATION]` full XML-based IDS schema files are a later phase — this phase supports HI-authored rules |
| **Acceptance Test** | Rule: IfcWall must have Pset_WallCommon with IsExternal; model has 5 walls of which 2 lack the pset — validation reports "2 elements fail rule"; click the failing rule — 2 wall global IDs listed |

### AR-9: 3DM Model Inspector and Editor

| Field | Value |
|---|---|
| **Capability** | Open 3DM v2–v8 files; layer tree (name, colour, visible, locked, parent); object list per layer (name, type: curve/surface/brep/mesh/point/text dot/instance reference, bounding box); object attributes (name, layer, colour source, linetype, material index, group membership, user strings); model settings (units, absolute/angle/relative tolerances); named views; show/hide layer and object by type; select objects; move selected (X/Y/Z displacement); rotate selected (axis, angle); scale selected (factor); delete selected; add NurbsCurve from control points, Mesh (vertices + faces), text dot; set attributes on new elements; save as a new 3DM version (WorkspaceStore snapshot) |
| **Home Environment** | Architecture Drawing |
| **Also Accessible From** | Design (3D model review) |
| **HI Interface** | Architecture Drawing → 3DM → model tree; Object inspector panel |
| **Backend / Processing** | `[ORIGINAL]` HI-owned openNURBS-compatible 3DM binary reader and writer; HI owns all object editing, geometry transforms, attribute writes, and versioning logic; no reference-project 3DM library is used |
| **Acceptance Test** | Open 3DM file: layer list correct; select a mesh object, translate by (100, 0, 0) mm; add new layer "TEMP" and a NurbsCurve to it; save — reopen file: curve on TEMP layer, mesh at new position |
| **Status (2026-12-29)** | **PARTIAL** — `app/src/lib/model-3dm.ts` reads the real OpenNURBS container: 32-byte signature + 8-byte version, the comment block that starts the chunk stream, the top-level table chunks, settings units, the layer table (name, colour, visibility, lock, id, parent), the object table's ON_Mesh class data with zlib-compressed vertex buffers decoded by HI's own `app/src/lib/zlib-inflate.ts` (no third-party inflater), and the ON_3dmObjectAttributes record (object id, layer index, name, colour source and colour, visibility, mode, material/linetype index, group list; unknown item tags stop the parse and keep what was read). Against the real Rhino 8 fixture (`app/tests/fixtures/sample-v8.3dm`) it decodes one `Default` layer and one 420-vertex / 276-triangle mesh whose attributes resolve to that layer. The Architecture Models tab (`ModelViewer3D.tsx`) accepts `.3dm`: archive metadata, layer tree with visibility toggles, layer-based scene filtering, object list and per-object inspector (name, type, layer, vertices, triangles, bounds). Affine translate/scale/rotate transforms and versioned JSON snapshot persistence remain. Also decodes ON_Point, ON_LineCurve, ON_PolylineCurve, ON_ArcCurve and ON_NurbsCurve (de Boor evaluation, rational weights) as polylines drawn over the meshes, ON_PlaneSurface and ON_NurbsSurface as tessellated meshes, and ON_Extrusion through its embedded render-mesh cache. Verified by `app/tests/model-3dm.test.ts` (14 tests) and the full 367-test suite. **Remaining:** B-rep/SubD/hatch/annotation/point-cloud/instance classes, the remaining attribute fields, an openNURBS-compatible binary writer, and native Windows desktop verification. `[LIMITATION]` No reference-project 3DM code or library is used; only the public format specification is followed. |

### AR-10: DXF File Viewer

| Field | Value |
|---|---|
| **Capability** | Parse DXF R12, R14, 2000, 2004, 2007, 2010, 2013, 2018 group-code format; display entity types: LINE, CIRCLE, ARC, ELLIPSE, LWPOLYLINE, POLYLINE, SPLINE, TEXT, MTEXT, INSERT, HATCH, SOLID, FACE3D, POINT, LEADER, DIMENSION, VIEWPORT; layer list with visibility toggle, colour, line type; entity count per type; model extents; unit detection from INSUNITS; zoom/pan canvas view (SVG renderer); select entity — show properties |
| **Home Environment** | Architecture Drawing |
| **Also Accessible From** | Office (read DXF dimension drawings for reference) |
| **HI Interface** | Architecture Drawing → Drafting → DXF viewer panel |
| **Backend / Processing** | `[ORIGINAL]` HI DXF group-code parser — no third-party DXF library dependency; `[LIMITATION]` 3D solids (BODY, 3DSOLID, REGION) are reported as unsupported entity types and not rendered; binary DXF (.dxb) is not supported |
| **Acceptance Test** | Open DXF with layers A-WALLS (lines), A-DOORS (arcs), A-ANNOT (text, dimensions); layer list shows 3 layers with correct colours; entity counts for LINE, ARC, TEXT, DIMENSION match file content; toggle A-WALLS off — wall lines disappear from view |

| **Implementation (2026-12-29)** | **PARTIAL.** Architecture → DXF viewer parses ASCII group-code DXF, detects header version/INSUNITS and layer records, counts all entity types, and renders the supported common geometry as escaped SVG with layer visibility and basic entity inspection. Architecture → 2D CAD creates a drawing, adds lines/polylines/circles/text, moves or deletes selected entities, imports DXF into the editable subset, saves ASCII DXF AC1021 (R2007) with unit code 4 and plots model space to a scaled A4-landscape vector PDF. The viewer/renderer draws simplified aligned DIMENSION entities from their extension origins and offset and fills HATCH boundary polygons; the CAD surface creates those types and saves them back to DXF. INSERT references retain block definitions and expand with base point, X/Y scale, rotation and translation for rendering, extents and editable import, recursively up to eight levels; the CAD writer preserves imported block definitions and INSERT references while edits move the insert as a whole; block editing, attributes and arrays are not implemented, and PDF plot flattens a copy of the drawing. LEADER and VIEWPORT are counted but not drawn; block-based/associative dimensions, pattern hatches, binary DXB, block editing and paper-space layouts are not implemented. |

### AR-11: 3D Model Viewer

| Field | Value |
|---|---|
| **Capability** | Load and display GLB, GLTF, OBJ (with MTL), STL (binary and ASCII), PLY; orbit (left-drag), pan (middle-drag or Shift+drag), zoom (scroll); fit to view; display modes: shaded (Phong lighting with ambient/directional/point lights), wireframe, solid with wireframe overlay; scene-tree visibility toggles; bounding box display; background colour; section plane by axis at offset; screenshot to workspace |
| **Home Environment** | Architecture Drawing |
| **Also Accessible From** | Design (review HI modeller GLB output) |
| **HI Interface** | Architecture Drawing → 3D View → viewport canvas; Global Tool Registry GTR-10 |
| **Backend / Processing** | `[ORIGINAL]` HI viewer scene management and interaction model on top of `[LIB: three.js MIT]` WebGL/scene-graph primitives; `[LIMITATION]` large models (>500K triangles) may be slow — LOD generation is deferred; animated GLTF models are not animated in this phase |
| **Acceptance Test** | Open GLB model: orbit to view from above; switch to wireframe — mesh edges visible; apply an XY section at mid-height — section cuts through the model revealing interior; screenshot saved to workspace |
| **Status (2026-12-29)** | **PARTIAL** — HI engine (`app/src/lib/model-io.ts`, `app/src/lib/model-view.ts`) and `ModelViewer3D` in the Architecture Models tab: OBJ (+MTL colours with `usemtl`), STL (ASCII and binary), PLY (ASCII) and GLB/glTF 2.0 mesh primitives; triangle meshes, bounds, stats. Viewer: orthographic yaw/pitch orbit (drag), Shift-drag pan, wheel zoom, Fit, range sliders, shaded / wireframe / overlay modes, background and bounding-box options, per-object visibility, axis section plane with offset, and Save view SVG to the workspace. Verified by `app/tests/model-view.test.ts` (5 tests). **Remaining:** Rhino 3DM and IFC import, perspective projection, glTF node transforms and PBR materials, texture display, screenshot raster export, light controls. |

### AR-12: Visual Programming — HI Node Graph Engine

| Field | Value |
|---|---|
| **Capability** | HI-owned visual programming surface for computational design and automation: node graph canvas (pan, zoom, node placement, wire connections between typed ports); node library (number slider, string, boolean, date/time picker, file input, HTTP request, script block, math operations, list/map operations, conditional, loop, CSV table input, chart output, geometry-primitive outputs feeding the HI 3D modeller); graph parameters exposed as named inputs editable in a side panel; run graph (evaluate in topological order); per-node output preview values; error/warning badge on the failing node with message; manual and automatic execution modes; freeze individual nodes during debugging; save/load graphs as HI-owned `.higraph` JSON; version history via WorkspaceStore; graphs reusable as sub-graph nodes |
| **Home Environment** | Architecture Drawing |
| **Also Accessible From** | Shared Infrastructure (automation graphs reuse the same engine), Office (report-generation graphs), Research (data-processing graphs) |
| **HI Interface** | Architecture Drawing → Compute → HI graph canvas; node palette; parameter panel; output inspector |
| **Backend / Processing** | `[ORIGINAL]` HI node graph evaluation engine: topological sort, typed port validation, node registry, deterministic Rust execution; the Dynamo reference project is studied for node/lacing graph-model patterns — no Dynamo runtime, libraries, or executables are used; `[LIMITATION]` `.dyn` files are never executed; a best-effort read-only importer maps basic Dynamo node graphs to HI node types and reports unmapped nodes |
| **Acceptance Test** | Build a graph: number slider → multiply node → 3D box primitive output; set slider to 10; run — box height updates to 10 in the 3D preview node output; introduce a type mismatch — failing node shows an error badge with message; save graph, reopen — nodes, wires, and parameter values intact |

### AR-13: Withdrawn — LibreCAD, FreeCAD, Bonsai/Blender Application Handoffs

| Field | Value |
|---|---|
| **Capability** | Withdrawn. HI does not provide "Open in LibreCAD", "Open in FreeCAD", "Open in Bonsai", or any external application handoff. This identifier is retained only for traceability and defines no product interface, no roadmap work, and no capability. All drafting, model authoring, editing, and viewing happen in HI-owned surfaces (AR-1 through AR-12, AR-14 through AR-16). |
| **Home Environment** | Architecture Drawing |
| **Also Accessible From** | — |
| **HI Interface** | None — no entry appears in any menu, toolbar, command palette, settings, or roadmap. |
| **Backend / Processing** | `[WITHDRAWN]` No detection, launch, dependency, or engine call. |
| **Acceptance Test** | No external CAD or BIM handoff action exists anywhere in HI; all Architecture Drawing workflows pass in HI without LibreCAD, FreeCAD, Bonsai, or Blender installed |

---

### AR-14: BIM Coordination — Clash Detection, Model Comparison, and Issue Tracking

| Field | Value |
|---|---|
| **Capability** | Clash detection between selected element categories or sets (hard/clearance clashes, tolerance, ignore rules); results list with element global IDs, type, storey, and clash point; conflict inspection in the 3D viewport; model comparison between two revisions (added/removed/changed elements by global ID and property); issue tracker with issue title, description, assignee, status, priority, linked global IDs, linked model revision, and screenshot; export clash/issue reports as CSV and PDF |
| **Home Environment** | Architecture Drawing |
| **Also Accessible From** | — |
| **HI Interface** | Architecture Drawing → BIM → Coordination panel; Issues panel; 3D viewport |
| **Backend / Processing** | `[ORIGINAL]` HI geometry clash engine and model-diff engine over the IFC element graph; issue repository in SQLite |
| **Acceptance Test** | Load two IFC revisions: run clash detection — overlapping wall and duct are listed with global IDs and clash point; compare revisions — changed elements listed; create an issue linked to a wall global ID — issue persists after reopen and shows linked element |

### AR-15: Parametric 3D Modelling

| Field | Value |
|---|---|
| **Capability** | Feature tree (ordered features with edit/rollback/regenerate); constraint-based 2D sketching (lines, arcs, circles, dimensions, coincident/parallel/perpendicular/tangent/equal constraints); solid operations (extrude, revolve, loft, sweep, cut, fillet, chamfer, shell); sheet-metal operations (base flange, bend, relief, flat pattern); assemblies (part instances, mate/alignment constraints, exploded view); parametric variables and named expressions; drawing generation from 3D models (projected views with dimensions); native `.hiparam` project format |
| **Home Environment** | Architecture Drawing |
| **Also Accessible From** | Design (model review), Code (scripted model generation) |
| **HI Interface** | Architecture Drawing → Models → feature tree, sketch canvas, 3D viewport, assembly panel |
| **Backend / Processing** | `[ORIGINAL]` HI parametric feature kernel, constraint solver, and assembly engine in the Rust backend; no reference-project CAD kernel or engine |
| **Acceptance Test** | Create a parametric part: sketch rectangle with dimension constraint, extrude, add hole, change dimension — feature tree regenerates; create an assembly of two instances with a mate constraint; export drawing views |

### AR-16: Technical Documentation

| Field | Value |
|---|---|
| **Capability** | Title blocks with project/author/date/sheet fields; drawing sheets (multi-sheet set, sheet size, plot scale, viewport placement); revision table (revision number, date, description, author, approved-by) linked to model/drawing revisions; automated revision increments on issue; publication to PDF and DXF with sheet sets and metadata; sheet-set index |
| **Home Environment** | Architecture Drawing |
| **Also Accessible From** | — |
| **HI Interface** | Architecture Drawing → Documentation → Sheets, Title Block, Revisions; Publish |
| **Backend / Processing** | `[ORIGINAL]` HI sheet-set model and publication pipeline; PDF via the HI PDF writer, DXF via the HI DXF writer |
| **Acceptance Test** | Create 2-sheet set with title block and revision "A"; add a wall to the model; publish PDF — both sheets contain title block, revision table, and correct sheet numbers |

---

## RESEARCH ENVIRONMENT
### Source projects: Zotero · JabRef · PDF.js · Hypothesis · Quarto

---

### RS-1: Reference Library — Import, Identifier Resolution, and Metadata

| Field | Value |
|---|---|
| **Capability** | Import formats: BibTeX, BibLaTeX (extended fields), RIS, MARC/MARCXML, Zotero RDF, MEDLINE/PubMed (.nbib), CSL JSON, EndNote XML/ENW; identifier-based add: DOI (Crossref), ISBN (OpenLibrary), arXiv ID, PMID (PubMed); manual entry for item types: journal article, book, book section, conference paper, thesis, preprint, report, dataset, software, patent, statute, map, manuscript, webpage, blog post, newspaper article, interview, film, podcast; fields per type (all standard bibliographic fields); metadata repair: auto-fill missing fields from DOI; retraction check (mark metadata when the DOI appears in the Retraction Watch database); duplicate detection: exact DOI match, fuzzy title+author similarity (Levenshtein threshold). **Implemented 2026-12-29:** DOI-normalised duplicate groups and Levenshtein title similarity (same author/year) with a merge action that fills blank fields and moves tags and collections; **Add by identifier** resolves a DOI through Crossref and an arXiv id through the arXiv API; EndNote ENW/XML, MEDLINE/NBIB and MARCXML import with extension/content detection. **Remaining:** ISBN/PubMed resolution, Zotero RDF, BibLaTeX extended fields, retraction checks and metadata repair. |
| **Home Environment** | Research |
| **Also Accessible From** | Office (cite sources in documents), Clinical (evidence references for clinical training) |
| **HI Interface** | Research → Library → toolbar; Add by Identifier dialog; Import dialog; manual entry form |
| **Backend / Processing** | `[ORIGINAL]` HI BibTeX/RIS parsers and metadata model; identifier resolution via `[ORIGINAL]` ServiceAdapter calls to public Crossref/OpenLibrary/arXiv/PubMed HTTP APIs; `[LIMITATION]` retraction checking and identifier resolution require network — offline operation skips both gracefully; PubMed rate limits are respected |
| **Acceptance Test** | Add by DOI "10.1038/nature12373" — all standard fields populated; import a .bib file with 10 mixed-type entries — all entries appear with correct type and fields; duplicate detection finds identical DOIs — merge prompt appears |

### RS-2: Reference Library — Organisation and Search

| Field | Value |
|---|---|
| **Capability** | Full-text search across PDF attachments, child notes, and standalone notes within the library, with results grouped by item and snippet navigation; Collections: create, rename, delete, nested sub-collections, move items between collections, multi-collection membership; tags: manual text tags, colour tags (10 colours), tag cloud, tag filter, rename/delete tag, automatic tags from imported keywords; saved searches: multi-field criteria (title/author contains, year is/before/after, tag is, item type is, DOI exists, attachment exists, collection is) combined with AND/OR, auto-updating results; related items (bidirectional links); starred items; reading status per item (unread/reading/read); notes: child notes per item (rich text) and standalone notes; note search. **Implemented 2026-12-29:** flat collections with create/rename/delete and add/remove membership, manual text tags with tag filter, metadata search across title/author/year/journal/key/DOI/abstract, and saved searches restoring a query/tag/collection filter. **Remaining:** nested collections, colour tags and tag cloud, automatic keyword tags, full multi-criteria AND/OR saved searches, full-text attachment/note search, related items, starred, reading status, child notes. |
| **Home Environment** | Research |
| **Also Accessible From** | — |
| **HI Interface** | Research → Library → sidebar (collections tree, tag cloud, saved searches); item list; item detail panel |
| **Backend / Processing** | `[ORIGINAL]` HI reference repository (SQLite domain store in WorkspaceStore) |
| **Acceptance Test** | Create collection "Chapter 1 Sources" with sub-collection "Primary Sources"; add 5 items; tag 3 with "empirical"; saved search "Empirical 2020+" returns the tagged items with year ≥ 2020; related-items link connects two papers |

### RS-3: Reference Library — Export and Citation Keys

| Field | Value |
|---|---|
| **Capability** | Export selection or collection to: BibTeX, BibLaTeX, RIS, CSL JSON, Zotero RDF, MEDLINE, formatted bibliography (HTML, RTF, plain text in selected style); citation key generation: configurable patterns (author+year, author+title+year), uniqueness enforcement (a/b/c suffixes), manual override per item; @String journal abbreviations (ISO 4 table); @xdata shared-entry support; integrity checks before export (flag missing required fields per type) |
| **Home Environment** | Research |
| **Also Accessible From** | Code (cite sources in project README), Architecture Drawing (reference BIM standards) |
| **HI Interface** | Research → Library → Export dialog; Item → Edit → Citation Key |
| **Backend / Processing** | `[ORIGINAL]` HI reference serialiser and citation key engine |
| **Acceptance Test** | Library with 15 items; export BibTeX — file has 15 entries with unique generated citation keys; integrity check flags a thesis item missing its institution field |

### RS-4: PDF Reader — Full Viewer

| Field | Value |
|---|---|
| **Capability** | Open PDF from workspace or OS dialog; page navigation (number input, previous/next, first/last, keyboard Page Up/Down/Home/End, continuous scroll); zoom: fit width/page/height, 10%–800%, Ctrl+scroll; rotation in 90° increments persisted per session; text search: highlight all matches, match counter, next/previous, case-sensitive and whole-word toggles, wrap-around; text layer selection and copy to clipboard; page labels (Roman, letters, custom prefix); bookmarks/outline tree with click navigation; thumbnail sidebar; presentation mode; spreads display (single, two-page odd/even); scroll modes (vertical, horizontal, wrapped); document properties panel; password prompt for encrypted PDFs; linearised streaming for large files |
| **Home Environment** | Research |
| **Also Accessible From** | Office (PDF review), Architecture Drawing (drawing sheet review), Clinical (clinical guidelines) |
| **HI Interface** | Research → PDFs → PDF viewer; shared via Global Tool Registry GTR-01 from all environments |
| **Backend / Processing** | `[ORIGINAL]` HI-owned PDF parser and renderer pipeline; HI owns all navigation, search, labels, outline, annotation anchoring, and UI code; general-purpose primitives only; `[LIMITATION]` XFA forms display as static; PDF JavaScript is never executed |
| **Acceptance Test** | Open an 80-page PDF with mixed Roman/Arabic page labels, a 5-entry outline, and password encryption: enter password — file opens; click outline entry 3 — navigates to the correct page; Roman label "v" displays for page 5; search "methodology" — 3 matches highlighted; copied selection contains correct Unicode text |

### RS-5: PDF Annotation System

| Field | Value |
|---|---|
| **Capability** | Annotation types: text highlight (five colours), underline, strikethrough, squiggly underline; sticky note (placed at click point, free text, resizable); region annotation (drag rectangle over figures); freehand ink (colour, width); text box overlay; anchor model: text anchors store page number + character start/end offsets from the text layer; note anchors store page + pixel coordinates; re-anchoring on reopen via fuzzy text search within ±2 pages; orphan detection with warning; annotation sidebar (list sorted by page; filter by type/colour/tag; search annotation text; click → jump to anchor); tags per annotation; reply threads with collapse/expand; edit annotation text/colour/type; delete annotation; export annotations as Markdown (grouped by page with quote text), XFDF (ISO 19444-1), and JSON (full anchor data); flatten annotations into a copy of the PDF. **Implemented 2026-12-29:** quote/offset anchoring with re-anchor and orphan detection, and XFDF import/export of page notes with anchor quotes. **Remaining:** highlight colours/underline/strikethrough/squiggly, ink, region, text box and stamps, tags, replies, per-annotation editing, Markdown export and flatten from the Research surface. |
| **Home Environment** | Research |
| **Also Accessible From** | Office (annotate document PDFs), Clinical (annotate guideline PDFs) |
| **HI Interface** | Research → PDFs → annotation toolbar; Annotations sidebar panel |
| **Backend / Processing** | `[ORIGINAL]` HI annotation repository (JSON sidecar in WorkspaceStore keyed by PDF file hash); flatten via `[LIB: pdf-lib]`; `[LIMITATION]` flatten is one-way — the original PDF is never modified and flattened output loses editable annotation metadata |
| **Acceptance Test** | Highlight a passage on page 3 (anchor offsets recorded); add a sticky note on page 7 with a reply; close and reopen — both annotations present on the correct pages with replies intact; export JSON — anchor offsets correct; flatten — output PDF embeds the highlights while the original file is unchanged |

### RS-6: Research Writing — Markdown Editor

| Field | Value |
|---|---|
| **Capability** | Markdown editor with syntax highlighting and live preview panel (side-by-side or below); YAML front matter: title, author, date, abstract, bibliography (.bib path), csl (.csl path), output format, output directory; citation insertion: type `[@` to open the citation picker (search the library by title/author/year, insert key); multiple citations `[@key1; @key2]`; locators `[@key, p. 42]`; live bibliography panel re-rendered in the selected style while writing; LaTeX math rendering inline (`$...$`) and block (`$$...$$`); diagram blocks rendered from Mermaid-derived syntax; callout blocks (note, tip, warning, important, caution); tabsets; code blocks with syntax highlighting; figure and table cross-references; equation labels; footnotes; word count panel; focus mode |
| **Home Environment** | Research |
| **Also Accessible From** | Code (edit Markdown documentation), Office (Markdown documents) |
| **HI Interface** | Research → Writing → editor with preview and citation picker |
| **Backend / Processing** | `[ORIGINAL]` HI editor component; preview rendering via `[LIB: marked MIT]`; math via `[LIB: KaTeX MIT]`; diagram parsing via `[LIB: mermaid.js MIT]` (parse-to-AST only — HI renders diagrams); `[ORIGINAL]` HI citation picker and front-matter model linked to the reference library |
| **Acceptance Test** | Write a research document with an @-citation, a block equation, and a diagram block; preview shows the rendered bibliography entry, equation, and diagram; the citation key links to the correct library item |

### RS-7: Citation Formatting — CSL Processor

| Field | Value |
|---|---|
| **Capability** | HI CSL 1.0.2 processor: render in-text citations (author-date, numeric, note) and bibliographies for any CSL style; built-in styles: APA 7th, Vancouver/ICMJE, Chicago author-date, Chicago notes-bibliography, MLA 9th, Harvard (regional variants), IEEE, AMA, ACS, Nature, Lancet; install additional .csl files from the filesystem or by style name from an embedded CSL repository index; citation locators: page, chapter, volume, edition, section, paragraph, verse, figure, folio; suppress author (`-@key`); prefix/suffix; nocite bibliography; multiple bibliographies per document |
| **Home Environment** | Research |
| **Also Accessible From** | Office (bibliography generation in documents) |
| **HI Interface** | Research → Writing → style picker; Insert Citation dialog |
| **Backend / Processing** | `[ORIGINAL]` HI CSL 1.0.2 processor; `[LIMITATION]` conditionals, sorting, and disambiguation are implemented; exotic CSL macros and institutional-author handling are partial |
| **Acceptance Test** | Render the same 5-item bibliography in APA 7th and Vancouver — APA shows "Author (Year). Title. Journal." while Vancouver shows "[1] Author. Title. Journal." numbered entries; install a custom .csl file — it appears in the picker and renders correctly |
| **Status (2026-12-29)** | **PARTIAL** — `app/src/lib/csl.ts` now implements a CSL 1.0.2 subset engine: CSL XML parsing (layouts, macros, names/dates/groups, choose/if, labels, citation-number), reference→CSL item mapping, in-text citations with suppress-author and locators, sorted bibliographies, and `[@key]` document markers rendered to citations plus a bibliography. Ten built-in styles (APA 7th, Vancouver/ICMJE, IEEE, Chicago author-date, MLA 9th, Harvard, AMA, ACS, Nature, Lancet) and custom `.csl` import in Research Writing (style picker, Insert CSL, Insert bibliography). Verified by `app/tests/csl.test.ts` (5 tests) — APA vs Vancouver rendering, locators/suppress-author, marker replacement, custom style import. **Remaining:** full CSL 1.0.2 coverage (disambiguation, locale terms, exotic macros, institutional authors), embedded style repository, note styles. |

### RS-8: Research Publishing — HI Document Renderer

| Field | Value |
|---|---|
| **Capability** | HI-owned scientific document rendering pipeline: render research documents (Markdown with YAML front matter, citations, math, diagrams) to HTML, PDF, and Word (.docx); HTML output: HI-owned template with embedded typography, linked bibliography, rendered equations, resolved cross-references; PDF output: paged layout engine implementing pagination, running headers/footers, page numbers, table of contents, embedded fonts; Word output: OOXML serialisation; document diagnostics panel (unresolved citation keys, undefined cross-references, broken image links) with jump-to-source navigation; render profile selection (page size, citation style, output format) persisted per document |
| **Home Environment** | Research |
| **Also Accessible From** | Code (render technical documentation), Office (publish final documents from the writing surface) |
| **HI Interface** | Research → Writing → Render button, format selector, Output panel; command palette "Render document" |
| **Backend / Processing** | `[ORIGINAL]` HI document renderer: Markdown-to-document-model parser, citation resolution against the HI reference library, math typesetting via `[LIB: KaTeX MIT]` producing print-ready output, and an HI-owned Rust paged layout engine for PDF; Word serialisation via `[LIB: docx MIT]`; `[LIMITATION]` executable code cells (Python/R kernels) are not supported in this phase — code blocks render as formatted listings; very long documents may require a progress indicator |
| **Acceptance Test** | Document containing 3 citations, one block equation, one cross-reference, and one diagram; render to HTML — generated bibliography lists all 3 entries, equation renders, cross-reference resolves to the correct number, diagram embedded; render to PDF — output paginates with page numbers and a TOC; diagnostics panel reports an unresolved `@key` when a citation key is absent from the library |

### RS-9: Literature Review — Evidence Tables and Reading Queues

| Field | Value |
|---|---|
| **Capability** | Evidence table: define columns (text, yes/no, rating, notes, reference-link); populate rows from references or manually; link evidence rows to annotations; sort, filter, search; export CSV; reading queue: add references with priority (high/medium/low); mark status (unread/reading/read/skipped); per-item notes; sort by priority or date added; bulk mark as read; status filters; citation graph: reference connections rendered as a force-directed graph (nodes = items, edges = co-citation and direct citation relationships); zoom/pan; click node — select reference in library; cluster by collection. **Implemented 2026-12-29:** evidence table with column types (text, yes/no, rating, notes, reference-link), manual/reference-linked rows, editable cells, row/column delete and CSV export; reading queue with priority, status, notes, status filter, priority/date sort and bulk mark read, persisted to `review.json`. **Implemented 2026-12-29:** citation graph with direct edges from BibTeX crossref fields, co-citation edges between references that share a collection, deterministic force-directed layout, zoom/pan, node selection and add-to-queue. **Remaining:** evidence row sort/filter/search, annotation links and collection clustering in the graph. |
| **Home Environment** | Research |
| **Also Accessible From** | — |
| **HI Interface** | Research → Review → Evidence Table tab; Reading Queue tab; Citation Graph tab |
| **Backend / Processing** | `[ORIGINAL]` HI literature review model and force-directed graph renderer; `[LIMITATION]` citation relationships derive from BibTeX cross-references and Crossref citation data when network is available — automated citation extraction from PDF text is not implemented in this phase |
| **Acceptance Test** | Evidence table with columns "Study", "Sample Size", "Effect", "Quality"; populate 4 rows; export CSV — 4 rows with correct values; reading queue with 5 items, mark 2 read — queue shows 3 unread; citation graph loads with the correct node count |

### RS-10: Research Data Analysis

| Field | Value |
|---|---|
| **Capability** | Load CSV from workspace (auto-detect separator, encoding, header row); column type detection (numeric, text, date, boolean); descriptive statistics per numeric column: count, mean, median, mode, standard deviation, variance, min, max, range, quartiles (Q1, Q3, IQR), skewness, kurtosis, coefficient of variation; frequency distributions for categorical columns; correlation matrix (Pearson r between numeric column pairs); simple linear regression (X/Y columns: slope, intercept, R²); charts: histogram (bin count selector), scatter (X vs Y, colour by third column), box plot (per group), bar chart (counts or means); export statistics summary as CSV; export charts as PNG |
| **Home Environment** | Research |
| **Also Accessible From** | Office (supplement spreadsheet analysis), Clinical (synthetic cohort analysis) |
| **HI Interface** | Research → Data → analysis canvas; column selector; chart picker |
| **Backend / Processing** | `[ORIGINAL]` HI statistics engine — arithmetic implemented in TypeScript/Rust; charts rendered with the shared HI chart engine from OF-15 |
| **Acceptance Test** | Load a 100-row numeric CSV; computed mean and standard deviation match spreadsheet formula results; histogram with 10 bins — bin counts sum to 100; correlation matrix for 3 columns — Pearson r values match manual calculation |

### RS-11: Annotation Anchoring — Local Engine

| Field | Value |
|---|---|
| **Capability** | HI-owned local anchoring engine underlying RS-5 and OF-23: TextQuoteSelector concept (quote text with prefix/suffix context), TextPositionSelector (character offset within extracted text), RangeSelector (start/end container/offset), PageSelector (PDF page number); fuzzy re-anchor on reopen by searching quote text within ±3 pages of the original page; orphan marking when the quote is no longer found; HI JSON annotation data format |
| **Home Environment** | Research |
| **Also Accessible From** | Office (annotation model reused for Office PDF annotations) |
| **HI Interface** | Transparent to the user — underlies RS-5 and OF-23 |
| **Backend / Processing** | `[ORIGINAL]` HI anchoring engine — an independent implementation; the Hypothesis reference project (BSD-2-Clause) informs anchoring-selector concepts only, and no Hypothesis code or service is used |
| **Acceptance Test** | Annotate a quote on page 5; modify the PDF by inserting 2 pages before it; reopen — the annotation re-finds the quote on what is now page 7 via fuzzy search |

### RS-12: Withdrawn — Zotero, JabRef Application Handoffs

| Field | Value |
|---|---|
| **Capability** | Withdrawn. HI does not provide "Open in Zotero" or "Open in JabRef" actions or any external application handoff. This identifier is retained only for traceability and defines no product interface, no roadmap work, and no capability. All reference management, reading, annotation, citation, and publishing happen in HI-owned surfaces (RS-1 through RS-11). |
| **Home Environment** | Research |
| **Also Accessible From** | — |
| **HI Interface** | None — no entry appears in any menu, toolbar, command palette, settings, or roadmap. |
| **Backend / Processing** | `[WITHDRAWN]` No detection, launch, dependency, or engine call. |
| **Acceptance Test** | No external reference-manager handoff action exists anywhere in HI; all Research workflows pass in HI without Zotero or JabRef installed |

---

## CLINICAL ENVIRONMENT (SYNTHETIC TRAINING ONLY)
### Source projects: OpenEMR · OpenMRS · Synthea · OpenELIS Global · Orthanc

---

### CL-1: Synthetic Patient Generation — HI Generator

| Field | Value |
|---|---|
| **Capability** | Configure: population count (1–100 per run), optional random seed for reproducibility, demographic profile (regional age/sex distribution presets), age range, gender filter; generate via HI's own clinical population simulation engine: probabilistic state machines model life events (birth, ageing, wellness and illness encounters, diagnoses, medication prescriptions, immunisations, procedures, observations, allergies, death) driven by age/sex-stratified prevalence and incidence tables derived from published epidemiological sources; deterministic given the same seed and configuration; outputs HI-owned CSV tables (patients, encounters, conditions, medications, allergies, observations, procedures, immunisations, organisations) written to a designated synthetic partition (`clinical/synthetic/<run-id>/csv/`); run history panel (run ID, seed, count, profile, timestamp, status); delete old runs with confirmation |
| **Home Environment** | Clinical |
| **Also Accessible From** | — |
| **HI Interface** | Clinical → Training → Generate Cohort panel |
| **Backend / Processing** | `[ORIGINAL]` HI synthetic patient generator — simulation engine, prevalence tables, and CSV writers are HI-owned Rust/TypeScript code; the Synthea reference project is studied for module/state-machine patterns only — no Synthea source code, JAR, module JSON, or engine is used; `[LIMITATION]` rare-condition modules and complex multi-morbidity trajectories are deferred to a later sprint |
| **Acceptance Test** | Generate 5 patients with seed 42 under a default demographic profile; CSV tables created in the run folder; patient list shows 5 entries with plausible demographics; regenerate with the same seed and profile — identical patients produced; delete the run — folder removed |

### CL-2: Patient Demographics and Registration

| Field | Value |
|---|---|
| **Capability** | Search patients: by name (partial, case-insensitive), synthetic ID, date of birth; patient list columns: name, DOB, age, gender, synthetic MRN, encounter count; create fictional patient manually: first/last name, DOB, gender, auto-generated MRN, race/ethnicity fields for training realism; duplicate detection by exact name+DOB before creation; patient summary banner (visible whenever a chart is open): name, DOB, age, gender, synthetic MRN, allergy count badges |
| **Home Environment** | Clinical |
| **Also Accessible From** | — |
| **HI Interface** | Clinical → Patients → patient list; New Patient form |
| **Backend / Processing** | `[ORIGINAL]` HI clinical training repository (SQLite domain store; a synthetic_flag column is enforced at the Rust boundary on every table) |
| **Acceptance Test** | Search "john" — matching patients shown; create patient "Jane Test" DOB 1990-01-01; attempt to create the duplicate — warning shown; banner allergy count updates after an allergy is added in CL-4 |

### CL-3: Clinical Chart — Visits and Encounters

| Field | Value |
|---|---|
| **Capability** | Visit model: care episode with type (inpatient/outpatient/emergency/telehealth) and start/end dates; encounters within a visit (type: consult/follow-up/procedure/nursing/lab, datetime, provider, location, reason); create visit and encounters; encounter timeline view (ordered, expandable); encounter detail: chief complaint, vitals (see CL-5), assessment, plan; status open/closed; close encounter requires chief complaint and assessment; reopen encounter (audit logged); discharge visit |
| **Home Environment** | Clinical |
| **Also Accessible From** | — |
| **HI Interface** | Clinical → patient chart → Encounters/Visits tab |
| **Backend / Processing** | `[ORIGINAL]` HI clinical encounter model |
| **Acceptance Test** | Create an outpatient visit with two encounters; fill chief complaint "chest pain", record vitals, write an assessment; close the first encounter — status becomes Closed; reopen — audit event written; close the visit |

### CL-4: Clinical Chart — Problem List, Medications, Allergies, Immunisations

| Field | Value |
|---|---|
| **Capability** | Problem list: ICD-10 coded conditions (search by code or description) and free-text conditions with status (active/inactive/resolved/chronic), onset and resolution dates; edit/delete; medication list: drug name, dose with unit, frequency, route, prescriber, start/stop dates, reason, status (active/discontinued/on-hold); medication interaction visibility: local rules dataset with severity, mechanism, and source provenance (CL-13); allergy list: substance (drug/food/environmental), reaction type (anaphylaxis/rash/GI/respiratory/other), severity (mild/moderate/severe), status, date documented; immunisation record: vaccine, date, lot, site, route, dose, administrator; immunisation schedule gap display based on age and given vaccines |
| **Home Environment** | Clinical |
| **Also Accessible From** | — |
| **HI Interface** | Clinical → patient chart → Problems / Medications / Allergies / Immunisations tabs |
| **Backend / Processing** | `[ORIGINAL]` HI clinical chart model; `[LIMITATION]` schedule-gap checking implements a basic vaccine schedule — national-schedule parity is a later phase |
| **Acceptance Test** | Add ICD-10 "I10" as an active problem; add metoprolol with dose and frequency; add penicillin allergy (anaphylaxis, severe); record an influenza vaccine; mark hypertension "chronic" — status updates |

### CL-5: Clinical Chart — Vital Signs and Observations

| Field | Value |
|---|---|
| **Capability** | Vital signs entry: systolic/diastolic BP, heart rate, respiratory rate, temperature (°C/°F conversion), SpO2, weight (kg/lb), height (cm/in), auto-calculated BMI, pain score (0–10); observation entry from a local concept dictionary: numeric concepts with unit and reference range, coded concepts with allowed answers, text, boolean; auto-computed abnormal flags (normal/low/high/critical-low/critical-high); trend chart for any numeric observation over time with shaded reference range |
| **Home Environment** | Clinical |
| **Also Accessible From** | Research (clinical data visualisation) |
| **HI Interface** | Clinical → patient chart → Observations tab; Vitals section; Trends panel |
| **Backend / Processing** | `[ORIGINAL]` HI clinical observation model; trend charts rendered with the shared HI chart engine; `[LIMITATION]` the concept dictionary is a local editable file rather than a full national dictionary |
| **Acceptance Test** | Record 5 blood pressure observations on different dates (3 normal, 1 high, 1 critical-high); trend chart shows all 5 points with the critical-high point highlighted and the reference band shaded |

### CL-6: Clinical Chart — Orders and Laboratory Results

| Field | Value |
|---|---|
| **Capability** | Lab order entry from an editable local test catalog (test, section, specimen type, turnaround, age/sex reference ranges); priority (routine/urgent/STAT); clinical indication; collecting provider; order status progression ordered → collected → in-progress → resulted; result entry: numeric with unit, text, or coded from allowed values; reference-range comparison with auto-flag (normal/abnormal/critical); result comments; explicit verify action; formatted lab report view; panel results (multiple analytes per order); synthetic observation data imported as resulted labs on chart load |
| **Home Environment** | Clinical |
| **Also Accessible From** | — |
| **HI Interface** | Clinical → patient chart → Orders tab; Lab Results panel |
| **Backend / Processing** | `[ORIGINAL]` HI lab order model and synthetic observation importer |
| **Acceptance Test** | Place a STAT order for a CBC panel with 8 analytes; enter results — two flagged abnormal; verify — status becomes Verified; lab report view lists all 8 results with flags |

### CL-7: Clinical Notes with Structured Templates

| Field | Value |
|---|---|
| **Capability** | Note types: SOAP (Subjective; Objective with auto-pulled vitals; Assessment with ICD-10 search; Plan linked to orders), DAP, H&P (Chief Complaint, HPI, PMH, Medications, Allergies, ROS, Physical Exam), Progress Note, Procedure Note, editable auto-populated Discharge Summary and Referral Letter, Free Text; notes carry author, timestamp, and encounter link; draft/signed status with confirmation on signing; amendment of signed notes adds dated amendment text with reason while preserving the original; note history panel lists all versions; print/export as PDF labelled SYNTHETIC TRAINING |
| **Home Environment** | Clinical |
| **Also Accessible From** | — |
| **HI Interface** | Clinical → patient chart → Notes tab; template selector |
| **Backend / Processing** | `[ORIGINAL]` HI clinical note repository with append-only amendment log (SQLite); PDF export via `[LIB: pdf-lib]` |
| **Acceptance Test** | Write and sign a SOAP note; amend with reason "added allergy" — original preserved in history and amendment shown separately; exported PDF carries the SYNTHETIC TRAINING header |

### CL-8: Clinical Documents — Discharge and Referral

| Field | Value |
|---|---|
| **Capability** | Discharge summary: auto-populated template (demographics, admission/discharge dates, providers, primary and secondary diagnoses, procedure list, medication reconciliation table, follow-up instructions, next appointment), editable before export; referral letter: auto-populated template (demographics, referring provider, requested service, reason, relevant history, current medications, urgency), editable; both export as PDF watermarked SYNTHETIC TRAINING and can transfer to the Office document editor for further editing |
| **Home Environment** | Clinical |
| **Also Accessible From** | Office (open generated document for further editing) |
| **HI Interface** | Clinical → patient chart → Documents tab → Generate buttons |
| **Backend / Processing** | `[ORIGINAL]` HI template/clinical-data merge engine; PDF via `[LIB: pdf-lib]` |
| **Acceptance Test** | Patient with 2 diagnoses, 1 procedure, 3 medications; generate a discharge summary — PDF contains all 3 medications and both diagnoses, watermarked SYNTHETIC TRAINING; "Open in Office" transfers the document into the Office editor |

### CL-9: Clinical Audit Trail

| Field | Value |
|---|---|
| **Capability** | Append-only audit log (SQLite WAL; no DELETE/UPDATE path exists in application code); logged events: patient search (term, result count), chart open, encounter create/close/reopen, note create/sign/amend (note ID, never note text), order create/result/verify, cohort generate (run ID, seed, count), data export (type, item count), login/logout, session lock, PHI gate check; event fields: event ID, UTC ISO-8601 timestamp, actor (ID and display name), action code, object type/ID, outcome, loopback address; audit viewer filterable by date range, actor, action type with pagination; CSV export restricted to the audit-officer role; ordinary users cannot view or delete entries |
| **Home Environment** | Clinical |
| **Also Accessible From** | Shared Infrastructure (audit management surface) |
| **HI Interface** | Clinical → Admin → Audit Trail; Shared Infrastructure → Audit |
| **Backend / Processing** | `[ORIGINAL]` HI AuditSink (append-only Rust write path); `[LIMITATION]` entries are not cryptographically signed in this phase — tamper evidence rests on WAL plus append-only application logic |
| **Acceptance Test** | Perform login, chart open, note create, note sign, cohort generate — 5 audit events written with correct actor/action/timestamp; general-role user cannot open the audit tab; a direct DELETE attempt is rejected at the Rust boundary |

### CL-10: Imaging Study Link and DICOM Support

| Field | Value |
|---|---|
| **Capability** | Attach imaging study references to encounters: study UID, modality, study date, description, series count; study list in the Imaging tab (date, modality, description, series count); when an Orthanc service is configured and online: fetch study details and PNG previews via its REST API and open the study in its web explorer through the system browser; local DICOM tag reader: open a .dcm file from the workspace and display its tag list (PatientName, StudyDate, Modality, SOPClassUID, etc.) |
| **Home Environment** | Clinical |
| **Also Accessible From** | — |
| **HI Interface** | Clinical → patient chart → Imaging tab |
| **Backend / Processing** | `[ORIGINAL]` HI imaging link model and HI DICOM tag reader; `[SERVICE: Orthanc GPL-3.0]` optional REST connector only; `[LIMITATION]` HI stores links and metadata, never DICOM files |
| **Acceptance Test** | Attach a study reference (UID, CT, 3 series) — Imaging tab lists it; with Orthanc online and the study present, a PNG preview fetches; without Orthanc configured, a clear not-configured message appears; opening a .dcm file displays the tag list |

### CL-11: FHIR R4 Synthetic Export

| Field | Value |
|---|---|
| **Capability** | Export synthetic patient data as FHIR R4 JSON bundles: Patient, Condition, MedicationRequest, AllergyIntolerance, Observation, and Encounter resources; single-patient or cohort export; collection bundle type; every resource carries a synthetic meta tag and narrative; output written to the workspace as .json |
| **Home Environment** | Clinical |
| **Also Accessible From** | — |
| **HI Interface** | Clinical → patient chart → Export → FHIR R4 Bundle; Cohort → Export FHIR |
| **Backend / Processing** | `[ORIGINAL]` HI FHIR R4 resource generator; `[LIMITATION]` bundles are for training and integration testing only — they are explicitly synthetic and must not be loaded into production FHIR servers |
| **Acceptance Test** | Patient with 2 conditions, 3 medications, 5 observations; export the bundle — valid FHIR Bundle with 11 resources, each carrying meta.tag system="synthetic" value="training"; Patient resource demographics are correct |

### CL-12: Synthetic Data Reset and PHI Gate

| Field | Value |
|---|---|
| **Capability** | Reset the training environment: delete all patients, encounters, notes, orders, results, and audit entries behind two-step typed confirmation ("RESET"); persistent SYNTHETIC label rendered on every clinical screen header; persistent advisory wherever real data would eventually appear ("PHI blocked until Uganda release gate passes"); PHI gate: Rust-boundary flag check before any clinical write — when the gate has not passed, writes fail with structured error CLINICAL_PHI_GATE_BLOCKED; the gate flag lives in application configuration and is not modifiable from the running application; gate status surfaced in Clinical → Admin → PHI Gate Status |
| **Home Environment** | Clinical |
| **Also Accessible From** | — |
| **HI Interface** | Clinical → Admin → Reset Training Environment; PHI Gate Status panel |
| **Backend / Processing** | `[ORIGINAL]` HI Rust-layer PHI gate and cascade-delete reset |
| **Acceptance Test** | Trigger reset with typed confirmation — all patient data deleted and a reset audit event written; any attempt to create a "real patient" through any path fails with CLINICAL_PHI_GATE_BLOCKED; the SYNTHETIC label is present on every clinical screen |

---

### CL-13: Medication Interaction Visibility

| Field | Value |
|---|---|
| **Capability** | Local HI-owned drug-interaction rules dataset (drug pair, severity, mechanism, management note, source citation, review date); check a synthetic patient's active medication list on chart open and medication change; display interactions with severity and source provenance; no external service call and no network requirement; clinician can acknowledge or dismiss an alert with reason recorded in audit |
| **Home Environment** | Clinical |
| **Also Accessible From** | — |
| **HI Interface** | Clinical → patient chart → Medications tab → Interactions panel |
| **Backend / Processing** | `[ORIGINAL]` HI interaction rule engine and local dataset; deterministic matching, no AI |
| **Acceptance Test** | Add two interacting synthetic medications — interaction shown with severity and source; acknowledge with reason — audit event written; no network call is made |

### CL-14: DICOM Image Viewer

| Field | Value |
|---|---|
| **Capability** | Open local `.dcm` files from the workspace; decode DICOM metadata and pixel data; render image with window/level adjustment, zoom/pan, series navigation when a folder of slices is present; display patient/study/series tags with synthetic labelling; load only files the user selects (no storage of DICOM files in the clinical store) |
| **Home Environment** | Clinical |
| **Also Accessible From** | — |
| **HI Interface** | Clinical → Imaging → DICOM viewer; any `.dcm` file → Open in DICOM viewer |
| **Backend / Processing** | `[ORIGINAL]` HI DICOM parser and image decoder in the Rust backend with Canvas presentation; general-purpose compression primitives only |
| **Acceptance Test** | Open a synthetic `.dcm` file — image renders, window/level changes contrast, tags display; HI stores no DICOM binary in the clinical database; the SYNTHETIC label is shown |

---

## SHARED INFRASTRUCTURE ENVIRONMENT
### Source projects: Nextcloud · Keycloak · Syncthing · Node-RED · Restic

---

### SI-1: Local User Account Management

| Field | Value |
|---|---|
| **Capability** | Create named profiles: unique username, display name, password (Argon2id-hashed, minimum 10 chars, complexity rules); assign roles: general, clinical-care-provider, clinical-administrator, audit-officer, technical-administrator — capabilities enforced at the Rust command boundary; deactivate/reactivate accounts; delete with confirmation; password change (current password required); reset by technical-administrator; session lock timeout (5–60 minutes); audit of login, logout, password change, and role change; last-login display |
| **Home Environment** | Shared Infrastructure |
| **Also Accessible From** | Settings → Accounts (all environments, restricted to technical-administrator) |
| **HI Interface** | Shared Infrastructure → Accounts → user list and role editor |
| **Backend / Processing** | `[ORIGINAL]` HI identity service in the Rust layer (Argon2id password hashing and Argon2id password-based key derivation for DEK wrapping, separate salts and contexts per `docs/PLATFORM_ARCHITECTURE_PLAN.md`; OS credential store for session tokens); `[LIMITATION]` multi-factor authentication (TOTP/WebAuthn) is deferred |
| **Acceptance Test** | Create user "alice" with the general role — a clinical chart action is denied with AUTHORIZATION_DENIED; promote to clinical-care-provider — the clinical action succeeds; deactivate — login fails; every role change appears in the audit trail |

### SI-2: Cross-Environment Full-Text Search

| Field | Value |
|---|---|
| **Capability** | Background indexer: on file create/modify in any environment, extract text (plain text directly; DOCX via text extraction; PDF via the text layer; CSV column values; JSON/YAML/TOML key-value text; SVG label text; source code full text) into a SQLite FTS5 index storing environment, project, path, modification date, and snippet; classification filter — PHI-flagged files are excluded from general search; queries: keywords, exact phrases, field:value filters (environment:office), date ranges, boolean AND/OR/NOT; results grouped by environment with path, project, and highlighted snippet; click opens the file at the match; environment filter chips |
| **Home Environment** | Shared Infrastructure |
| **Also Accessible From** | Command palette (all environments — Ctrl+K file-content search) |
| **HI Interface** | Command palette search → Files section; Shared Infrastructure → Search |
| **Backend / Processing** | `[ORIGINAL]` HI search indexer (background Rust worker) over SQLite FTS5; DOCX text extraction via `[LIB: mammoth BSD-2-Clause]`; `[LIMITATION]` indexing is asynchronous — newly saved files appear within about 30 seconds |
| **Acceptance Test** | Save an Office document containing the unique string "XYZPHOTONICS2025"; after the indexing interval, search from the Research environment — the document appears with the Office environment label and a snippet containing the string; clinical audit entries are excluded from general results |

### SI-3: Backup — HI Backup Engine

| Field | Value |
|---|---|
| **Capability** | HI-owned backup engine: archive all workspace data directories, settings, and project metadata into an encrypted repository; AES-256-GCM encryption of archive contents; content-addressed chunk store with variable-size chunking (rolling hash) for deduplication across backups; snapshot manifests with timestamps, tags, and file lists; background execution with progress reporting (file count, bytes); verify pass recomputes chunk hashes against the manifest; restore writes a pre-restore safety snapshot of current state before overwriting, then restores selected snapshot contents to the workspace; retention policy (keep last N snapshots); repository location is a user-chosen local path |
| **Home Environment** | Shared Infrastructure |
| **Also Accessible From** | Settings → Backup (all environments) |
| **HI Interface** | Shared Infrastructure → Backups → backup management surface |
| **Backend / Processing** | `[ORIGINAL]` HI backup engine — archiver, chunker, manifest format, verifier, and restore workflow are HI-owned Rust code; cryptographic primitives via `[LIB: ring BSD/ISC-style]`; `[LIMITATION]` remote repository backends (S3, B2, SFTP) are deferred; the Restic reference project is studied for repository-format and chunking design — no Restic binary or source is used |
| **Acceptance Test** | Run a backup — encrypted repository files appear under the chosen path; run verify — all chunk hashes match; modify a workspace file; restore the snapshot — the file returns to its backed-up content; a pre-restore safety snapshot exists; run a second backup — deduplication reports mostly shared chunks |

### SI-4: Service Registry and Health Monitoring

| Field | Value |
|---|---|
| **Capability** | Service registry: add named services (name, URL, type: HTTP-JSON/ONLYOFFICE/Grist/Nextcloud/Gitea/Keycloak/Syncthing/Node-RED/Orthanc/custom, description, credentials stored in the OS credential store); edit, delete, enable/disable; health probe: HTTP GET with 5 s timeout, HTTP 2xx success; service-specific probes (ONLYOFFICE /healthcheck, Nextcloud /status.php, Gitea /api/healthz); status display (online/offline/degraded/error) with HTTP code, response time, and last-check timestamp; bulk "Check all"; configurable auto-check interval (1–60 min); per-service capability display; probe history log (last 10 results) |
| **Home Environment** | Shared Infrastructure |
| **Also Accessible From** | Topbar → Services panel (all environments) |
| **HI Interface** | Shared Infrastructure → Services → service cards |
| **Backend / Processing** | `[ORIGINAL]` HI ServiceAdapter HTTP probe and registry persistence |
| **Acceptance Test** | Add a Nextcloud service with a valid URL — probe passes and its status JSON parses; add a service with an unreachable URL — shows offline with error; bulk check probes all registered services; interval-based auto-check fires as configured |

### SI-5: Optional Service — Nextcloud File Provider

| Field | Value |
|---|---|
| **Capability** | Configure Nextcloud server URL and app password (OS credential store); browse remote files via WebDAV PROPFIND (folders, files, modified date, size); display quota; create remote folder (MKCOL); upload workspace files to remote (HTTP PUT, chunked above 5 MB) with progress; download remote files to workspace; delete remote file; rename/move remote file (HTTP MOVE); conflict dialog (keep local/remote/both) when the remote file changed since last sync |
| **Home Environment** | Shared Infrastructure |
| **Also Accessible From** | Office (open Nextcloud files into Office), Research (upload published outputs) |
| **HI Interface** | Shared Infrastructure → Providers → Nextcloud panel |
| **Backend / Processing** | `[SERVICE: Nextcloud AGPL-3.0]` HI ServiceAdapter speaking standard WebDAV verbs; no Nextcloud code is used; `[LIMITATION]` AGPL terms apply to any hosting/deployment of Nextcloud itself — HI only consumes the protocol |
| **Acceptance Test** | Configure URL and app password; browse — file list matches the server UI; upload a local file — it appears remotely; download it back — content matches; delete via HI — removed remotely; the HI workspace store fully functions without Nextcloud configured |

### SI-6: Optional Service — Keycloak OIDC Federation

| Field | Value |
|---|---|
| **Capability** | Configure Keycloak server URL, realm, and public client ID; trigger PKCE authorization-code flow (system browser); exchange the callback code for access and ID tokens held in memory only; display authenticated display name, email, and realm roles; map realm roles to HI roles via a configurable mapping table; refresh tokens before expiry; logout revokes and clears tokens; token expiry countdown; realm health from /health/ready |
| **Home Environment** | Shared Infrastructure |
| **Also Accessible From** | Settings → Identity |
| **HI Interface** | Shared Infrastructure → Identity → Keycloak configuration; login flow overlay |
| **Backend / Processing** | `[ORIGINAL]` HI ServiceAdapter OIDC/PKCE implementation; `[SERVICE: Keycloak Apache-2.0]`; `[LIMITATION]` federation is optional for organizational deployments — HI local accounts work fully without it |
| **Acceptance Test** | With a valid realm configured, trigger login — the browser flow completes and HI shows the username and mapped role; logout clears tokens; realm health reports OK; HI local accounts function without Keycloak |

### SI-7: Optional Service — Syncthing Sync Manager

| Field | Value |
|---|---|
| **Capability** | Configure Syncthing API URL and API key (OS credential store); display system status (version, uptime), this-device ID; folder list (ID, path, label, state: idle/syncing/error/paused, global/local file counts, completion %, out-of-sync count); folder detail with out-of-sync item list; device list (ID, name, connected/disconnected, address, last seen); trigger folder rescan; pause/resume folders; conflict item listing; explicit display that clinical data directories are excluded from sync |
| **Home Environment** | Shared Infrastructure |
| **Also Accessible From** | — |
| **HI Interface** | Shared Infrastructure → Sync → Syncthing panel |
| **Backend / Processing** | `[ORIGINAL]` HI ServiceAdapter → Syncthing REST API connector; `[SERVICE: Syncthing MPL-2.0]`; `[LIMITATION]` clinical directories are excluded by policy and surfaced in the UI |
| **Acceptance Test** | Configure the API key; folder list matches the Syncthing UI; rescan triggers re-indexing; device list shows connection state; the clinical exclusion notice is displayed; HI local storage works without Syncthing |

### SI-8: Optional Service — Node-RED Automation Connector

| Field | Value |
|---|---|
| **Capability** | HI-owned automation rule engine and visual flow editor (reusing the AR-12 graph engine): rule/flow definition (name, trigger, conditions, actions); visual flow canvas with typed nodes; triggers: file-created/modified in environment, schedule (cron), manual; conditions: environment, file extension, user; approved actions: run engine operation, send HI notification, transfer file via WorkspaceStore, export report as PDF; permission scope limited to the creator's data access; dry-run mode logging what would execute; run history (last 20 runs). Optional Node-RED connector (not the HI engine): configure admin URL and credentials; list flows; runtime version and settings summary; start/stop flow tabs with confirmation; open the Node-RED editor in the system browser; deployment status badge |
| **Home Environment** | Shared Infrastructure |
| **Also Accessible From** | — |
| **HI Interface** | Shared Infrastructure → Automation → Node-RED connector section; HI Automation Rules section |
| **Backend / Processing** | `[ORIGINAL]` HI automation rule engine; `[SERVICE: Node-RED Apache-2.0]` admin-API connector; `[LIMITATION]` HI rules are HI's own engine — Node-RED remains a separate optional service |
| **Acceptance Test** | Configure a Node-RED URL — flow list loads with correct tab and node counts; create an HI rule "On Office file save → send notification"; dry-run logs the would-notify entry; enable the rule and save an Office file — the HI notification appears |

### SI-9: Backup Scheduling and Repository Maintenance

| Field | Value |
|---|---|
| **Capability** | Scheduled backups: daily-at-time and weekly day+time schedules executed by HI's own background scheduler (registers an OS helper task where privileges permit); retention policies: keep-last, keep-daily, keep-weekly, keep-monthly with dry-run preview listing what would be deleted; prune of unreferenced chunks from the content-addressed store; repository diff between two snapshots (file-level added/removed/changed); repository statistics (total size, unique size, snapshot count); integrity verification pass over stored chunks |
| **Home Environment** | Shared Infrastructure |
| **Also Accessible From** | Settings → Backup |
| **HI Interface** | Shared Infrastructure → Backups → Schedule and Retention panels |
| **Backend / Processing** | `[ORIGINAL]` HI backup scheduler and repository maintenance engine built on the SI-3 chunk store and manifest format; `[LIMITATION]` OS-scheduler registration may require administrator privilege — without it, schedules run only while HI is open |
| **Acceptance Test** | Set keep-last=3 and run 4 backups; retention dry-run lists the oldest snapshot as deletable; apply retention — 3 snapshots remain; diff two snapshots — changed files listed correctly |

### SI-10: Diagnostics and Support Bundles

| Field | Value |
|---|---|
| **Capability** | Diagnostics panel: HI version and build date, OS version/build, runtime versions (Node, Rust/Tauri, WebView2); engine preflight results for all registered engines (version, readiness, capabilities, error); service health results (status, response time, last check); recent error events (last 20 with timestamp and error code, not stack traces); memory usage (current/peak); workspace disk usage; active sessions; support bundle export: ZIP containing diagnostics JSON, engine report, service report, and settings excluding credentials; redaction replaces home paths with ~, strips credential values, and scrubs clinical identifiers from error text |
| **Home Environment** | Shared Infrastructure |
| **Also Accessible From** | Settings → About → Export Support Bundle |
| **HI Interface** | Shared Infrastructure → Diagnostics panel; Settings → About → Export Support Bundle button |
| **Backend / Processing** | `[ORIGINAL]` HI diagnostics collector and Rust-side redaction filter; `[LIMITATION]` redaction is best-effort — users should review bundles before sharing |
| **Acceptance Test** | Export a support bundle; the ZIP's diagnostics.json contains HI/OS versions and all engine statuses; no home paths (replaced with ~), no credentials, and no patient identifiers appear anywhere in the bundle |

---

### SI-11: Service Lifecycle and Logs

| Field | Value |
|---|---|
| **Capability** | HI-owned local service lifecycle management: register a HI-managed local service, start, stop, restart, status, and view its logs with level filter and search; health check after start; log retention and rotation limits; role-checked actions and audit events; confirm before stop of an active service |
| **Home Environment** | Shared Infrastructure |
| **Also Accessible From** | — |
| **HI Interface** | Shared Infrastructure → Services → Lifecycle and Logs panel |
| **Backend / Processing** | `[ORIGINAL]` HI service supervisor in the Rust backend with child-process lifecycle, log capture, and audit; no reference-project service manager |
| **Acceptance Test** | Start a managed local service — status becomes running; stop it — status stopped; restart — new process ID; log panel shows captured lines; a general-role user cannot stop a service |

### SI-12: File Provider Configuration

| Field | Value |
|---|---|
| **Capability** | Configure WorkspaceStore providers: local volume locations (add, remove, mount as workspace root, capacity display), optional Nextcloud WebDAV, and optional Syncthing folder status; provider-specific capability display; conflict handling when a remote file changed; explicit exclusion of clinical data directories from sync and remote providers by default; provider health and last-sync display |
| **Home Environment** | Shared Infrastructure |
| **Also Accessible From** | Office, Research (open/save from a configured provider) |
| **HI Interface** | Shared Infrastructure → Providers; Settings → File Handling → Providers |
| **Backend / Processing** | `[ORIGINAL]` HI provider registry and WorkspaceStore provider adapters; local volumes native; optional Nextcloud and Syncthing connectors only |
| **Acceptance Test** | Add a local volume as provider — files list and save; configure an optional provider — remote files list; clinical directory is excluded by default and the exclusion cannot be silently disabled |

---

## CROSS-ENVIRONMENT CAPABILITIES — GLOBAL TOOL REGISTRY

Capabilities registered here are implemented once as platform services and surfaced from multiple environments. GTR entries are contextual — they appear in the command palette filtered by the active file type or selection. No GTR entry is surfaced in environments where it is irrelevant.

| ID | Capability | Home Implementation | Accessible From | Context Trigger | Interface Route | Access Control |
|----|-----------|--------------------|-----------------|-----------------|-----------------|-|
| GTR-01 | PDF viewer | RS-4 | All environments | .pdf file open | Command palette; right-click .pdf → Open | Restricted to PHI-cleared users for clinical PDFs |
| GTR-02 | File history browser | WorkspaceStore | All environments | Any file | File → History; command palette "Browse file history" | Per-environment access only |
| GTR-03 | File format conversion | HI format adapters | Office, Code, Research, Architecture Drawing, Design | Convertible file selected | Right-click → Convert to…; command palette "Convert file" | Not surfaced in Clinical (no file export from the PHI store) |
| GTR-04 | Colour palette extraction | DS-14 | Office, Design, Architecture Drawing | Image file selected | Right-click image → Extract palette | — |
| GTR-05 | Full-text search | SI-2 | All environments | Always | Command palette search | PHI excluded; classification-aware |
| GTR-06 | Cross-environment file transfer | WorkspaceStore | All environments | Any file | Command palette "Send to [environment]"; drag file to rail | Clinical files blocked from non-clinical targets |
| GTR-07 | File snapshot history | WorkspaceStore | All environments | Any file | File → History → Snapshots | Per-environment access |
| GTR-08 | Diagram editor | OF-25/OF-26 (HI-owned engine) | Office, Research, Architecture Drawing, Code | .hidiagram or diagram context | Right-click → Open in Diagram Editor; command palette "Create diagram" | Not surfaced in Clinical |
| GTR-09 | Spreadsheet/CSV viewer | OF-11 | Office, Research, Clinical, Architecture Drawing | .csv or .xlsx file | Right-click .csv → Open in Spreadsheet | Clinical CSV is synthetic-flagged |
| GTR-10 | 3D model viewer | AR-11 | Architecture Drawing, Design, Code | .glb/.obj/.stl/.3dm file | Right-click → Open in 3D Viewer; command palette | — |
| GTR-11 | Citation insert | RS-7 | Research, Office | Active in document editor | Command palette "Insert citation"; citation picker shortcut | — |
| GTR-12 | Shared design asset reference | DS-19 | Office, Research, Architecture Drawing, Clinical | In document/drawing context | Insert → Asset from Design Library; command palette | Clinical access limited to non-PHI assets |
| GTR-13 | HTTP client | CD-12 | Code, Shared Infrastructure | Always in Code/SI | Command palette "Open HTTP client" | — |
| GTR-14 | Markdown/plain text editor | CD-1 | All environments | .md/.txt/.yaml/.json file | Command palette "Open as text"; supported text files | — |
| GTR-15 | Audit log view | CL-9/SI-1 | Clinical, Shared Infrastructure | Always | Shared Infrastructure → Audit; Clinical Admin → Audit Trail | Restricted to audit-officer and clinical-administrator roles |
| GTR-16 | Engine status panel | EngineAdapter | All environments | Always | Topbar Engines button; command palette "Engine status" | — |
| GTR-17 | Service health panel | ServiceAdapter | All environments | Always | Topbar Services button; command palette "Service status" | — |
| GTR-18 | Print / export to PDF | HI print service | Office, Research, Architecture Drawing | Document/drawing open | File → Print / Export to PDF | — |
| GTR-19 | Statistical analysis | RS-10 | Research, Office, Clinical | .csv file | Right-click .csv → Analyze data; command palette | Clinical CSV is synthetic-flagged |
| GTR-20 | Cross-environment project context | Project model | All environments | Always | Home overview; command palette "Open project context" | Per-user environment access |
| GTR-21 | Document render (HI renderer) | RS-8 | Research, Code | Research/technical document context | Render button; command palette "Render document" | — |
| GTR-22 | IFC inspection | AR-5 | Architecture Drawing, Research, Shared Infrastructure | .ifc file | Right-click .ifc → Inspect model | — |
| GTR-23 | 3DM inspection | AR-9 | Architecture Drawing, Design | .3dm file | Right-click .3dm → Inspect model | — |
| GTR-24 | PDF annotation | RS-5/OF-23 | Research, Office, Clinical | PDF file open | PDF viewer annotation toolbar; command palette "Add annotation" | Clinical PDFs are synthetic-training only |
| GTR-25 | Keyboard shortcut reference | Folio shell | All environments | Always | F1 → Shortcuts; command palette "Show shortcuts" | — |

---

## INTEGRATION COHERENCE — SHARED PLATFORM CONTRACTS

The following cross-cutting services ensure all seven environments operate as one integrated system rather than independent applications.

### IC-1: Unified Notification Bus

| Field | Value |
|---|---|
| **Capability** | Single notification channel across all environments: toast notifications (info/success/warning/error, configurable auto-dismiss), persistent notification inbox (bell icon, unread count), notification categories (file operations, engine status, service status, build/task results, backup status, clinical training events), mark-read and clear-all, do-not-disturb mode (toasts suppressed, inbox still receives) |
| **Backend / Processing** | `[ORIGINAL]` HI notification bus (Rust broadcast channel → frontend event) |
| **Acceptance Test** | Trigger a build in Code; receive the toast; switch to Office — the inbox badge shows unread; opening the inbox shows the build result |

### IC-2: Per-Document Undo/Redo Framework

| Field | Value |
|---|---|
| **Capability** | Consistent Ctrl+Z / Ctrl+Shift+Z in all environments; every open document or project holds its own independent undo stack; browsable history list (action name, affected object, timestamp) scoped to the current document; jump to any point within the current document's history; undo/redo panel accessible from Edit → History in every environment; switching environments or documents never merges or clears another document's stack |
| **Backend / Processing** | `[ORIGINAL]` HI command pattern — every state mutation is a Command object with execute/undo; each document instance owns its command stack; `[LIMITATION]` undo stacks are not persisted across application restarts |
| **Acceptance Test** | Make 3 edits in the Code editor and 3 in an Office document; undo twice in Office — only the two most recent Office edits revert; switch to Code — its history is intact; switch back — the Office stack sits exactly where it was left |

### IC-3: Cross-Environment Drag and Drop

| Field | Value |
|---|---|
| **Capability** | Drag a file from any environment's file panel onto a navigation-rail environment button; the drop triggers a WorkspaceStore transfer preserving filename, format, modification timestamp, classification tag, and project association; destination access permissions apply immediately; if the destination policy would deny the transferring user access after transfer, a warning and confirmation precede the commit; examples: .md Research→Code, .pdf Office→Research, .svg Design→Office, .dxf Architecture Drawing→Office; the target environment activates and opens the file |
| **Backend / Processing** | `[ORIGINAL]` HI drag-drop protocol — HTML5 DnD events intercepted by the Folio shell and routed to WorkspaceStore transfer with full metadata preservation |
| **Acceptance Test** | Drag a .pdf from the Office file list onto the Research rail button — Research opens, the PDF opens in the viewer, the file lists Office-origin metadata, and the source file still exists in Office |

### IC-4: Unified Project Metadata Schema

| Field | Value |
|---|---|
| **Capability** | Each project carries: project ID (UUID), display name, description, creation date, associated environments, associated files per environment, tags, and a thumbnail generated from the most recent file; projects persist as `.hi/project.json` in the WorkspaceStore project root; the Home overview aggregates projects across all environments; the command palette's "Open project" searches across environments |
| **Backend / Processing** | `[ORIGINAL]` HI project metadata repository |
| **Acceptance Test** | Create project "Kampala Health Centre" in Architecture Drawing and associate a Research .qmd-equivalent research document; the Home project card shows both associated files; searching "Kampala" in the command palette finds the project |

### IC-5: Background Task Manager

| Field | Value |
|---|---|
| **Capability** | One cross-environment task manager showing all running and recent background operations (indexing, backup, indexing, compilation, file transfer, model processing), with progress, cancel where cancellable, error state, and completion notification; task history retained for the session; task manager reachable from the status bar and command palette |
| **Backend / Processing** | `[ORIGINAL]` HI task registry in the Rust backend with progress events to the renderer; uses the notification bus IC-1 |
| **Acceptance Test** | Start a backup and a build — both appear in the task manager with progress; cancel the backup — status becomes cancelled and the build continues; completion notification appears in the inbox |

---

## Sprint S5 implementation evidence (2026-12-27, branch `deepseek/s5-spreadsheets`; hardened in `kiro/s5-integration-review`)

All S5 capabilities are **partial** in `app/src/lib/capability-manifest.generated.json`. HI-owned pure-TS engines live under `app/src/lib/spreadsheet/`; UI is in `app/src/components/SpreadsheetEditor.tsx` and `RelationalDataTool.tsx`; Office routes `.xlsx`/`.ods`/`.csv`/`.tsv` to Sheets and `.hidb` to Data.

| ID | Evidence | Main gaps |
| --- | --- | --- |
| OF-11 | Workbook model + SpreadsheetEditor; XLSX/ODS/CSV round-trip tests in `spreadsheet-io.test.ts`; size-limit rejection tests (100 MB XLSX/ODS) added in `kiro/s5-integration-review` | Split panes, resize UI, Go To special, desktop verification |
| OF-12 | 240 functions, recalculation, arrays/spill, cycles, tables/names; `spreadsheet-formula.test.ts` 10 tests; 3000-row perf test | Complex function edge cases, desktop verification |
| OF-13 | Number formats, cell format, 14 CF rule families, priorities/reorder/stop-if-true, XLSX/ODS round-trip | Format painter, diagonal borders, shrink-to-fit, preset styles UI |
| OF-14 | Sort, autoFilter, validation, tables, sparklines; `spreadsheet-features.test.ts` | Dropdown filter UI, top-10 filter UI, input-message editing |
| OF-15 | SVG charts (9 types), trendlines/labels/combo, SVG/PNG export, round-trip; SVG injection test added in `kiro/s5-integration-review` | 3D charts, desktop verification |
| OF-16 | Pivot build/refresh/showAs/write-to-sheet, round-trip | Calculated fields, slicers |
| OF-17 | Print layout, headers/footers, breaks, preview HTML, PDF export, round-trip; HTML injection fix and injection test added in `kiro/s5-integration-review` | Native print dialog/paper fidelity, desktop verification |
| OF-27 | Typed tables, validation, references, formula columns, undo/redo, CSV export/atomic import; `relational.test.ts` | Single-user JSON only, desktop verification |
| OF-28 | Expression language, FIND/LIST, grid/card/gallery/link views, filters | Thumbnails/link UI, Python-style formulas (out of scope) |
| OF-29 | Forms with visibility/validation, reports + PDF, access rules with permission-denial tests | Public form URL/local server, identity-provider integration |
